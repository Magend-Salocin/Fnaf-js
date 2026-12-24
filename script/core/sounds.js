/**
 * =============================================
 * GESTION CENTRALISÉE DES SONS POUR FNAF 1
 * =============================================
 * Ce module gère la lecture, l'arrêt et le volume
 * de tous les effets sonores et musiques du jeu.
 *
 * Le catalogue vient de script/config/game_sounds.json (chargé par
 * script/loaders/data.js dans `gameSounds`) : chaque entrée donne le chemin
 * de son fichier, aucune balise <audio> n'est nécessaire dans index.html.
 */


// ---------------------------------------------
// 1. MOTEUR WEB AUDIO
// ---------------------------------------------
/**
 * Tout le son du jeu passe par un seul AudioContext. Chaque son du catalogue
 * a son GainNode, qui porte le volume final : c'est ce qui rend le mixer
 * effectif sur iPhone, où HTMLAudioElement.volume est en lecture seule.
 *
 * Deux modes de lecture, choisis par le champ `stream` de game_sounds.json :
 * - par défaut, le fichier est téléchargé et décodé en mémoire (AudioBuffer),
 *   puis joué par un AudioBufferSourceNode : démarrage immédiat, boucles
 *   programmées sur l'horloge audio ;
 * - `stream: true` (appels, cassettes, musiques et bruitages longs) : lu par
 *   un élément <audio> créé ici et branché au graphe par
 *   createMediaElementSource. On évite ainsi de garder des minutes de son
 *   décodé en mémoire, ce qu'un iPhone supporte mal.
 *
 * Electron et la version web utilisent le même moteur.
 */
const AudioContextClass = window.AudioContext || window.webkitAudioContext;
const _audioContext = AudioContextClass ? new AudioContextClass() : null;

if (!_audioContext) {
    console.error('[Sons] Web Audio indisponible : le jeu restera muet.');
}

// iOS 17 et plus : sans ce réglage, le bouton silencieux de l'iPhone coupe
// le Web Audio, alors qu'il laissait passer les balises <audio>.
if (navigator.audioSession) {
    try { navigator.audioSession.type = 'playback'; } catch (error) { /* réglage facultatif */ }
}

/**
 * Catégorie décodée seulement à sa première lecture. Ce sont les bruitages
 * des événements cachés et du terminal : rares, nombreux, et inutiles en
 * mémoire tant qu'ils n'ont pas servi. Leur première lecture part avec le
 * délai du décodage.
 */
const LAZY_SOUND_CATEGORY = 'misc';

/** Nombre de fichiers téléchargés et décodés en même temps au préchargement. */
const PRELOAD_PARALLEL_JOBS = 3;

/**
 * iOS refuse play() sur un <audio> qui n'a jamais été lancé pendant un geste
 * du joueur, même plus tard dans la partie. Les éléments des sons longs y
 * sont donc lancés au premier toucher, sur un son vide (SILENT_AUDIO_SRC),
 * puis rendus à leur fichier : iOS garde l'autorisation quand le fichier
 * change. Les autres navigateurs autorisent toute la page après un premier
 * geste.
 */
const STREAM_UNLOCK_REQUIRED = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** 10 ms de silence (WAV 8 kHz, 16 bits) : de quoi déverrouiller sans bruit. */
const SILENT_AUDIO_SRC = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

/** Événements qui comptent comme un geste du joueur pour les navigateurs. */
const AUDIO_UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];

/** Sons du catalogue indexés par identifiant. */
const _soundsById = new Map();

/** Décodages en cours ou terminés, par fichier : deux ids peuvent partager un fichier. */
const _bufferCache = new Map();

/**
 * AudioContext partagé du jeu (l'analyseur des cassettes s'y branche).
 * @returns {AudioContext|null}
 */
function getAudioContext() {
    return _audioContext;
}

/**
 * Nœud qui porte le signal d'un son après le mixer (son GainNode). Sert à
 * brancher une mesure, comme les instruments du lecteur de cassettes, sans
 * créer une seconde source sur l'élément audio, ce que l'API interdit.
 * @param {string} id - Identifiant du son.
 * @returns {GainNode|null}
 */
function getSoundSourceNode(id) {
    return _soundsById.get(id)?.gainNode ?? null;
}

/**
 * Vrai si le son existe dans le catalogue.
 * @param {string} id - Identifiant du son.
 * @returns {boolean}
 */
function hasSound(id) {
    return _soundsById.has(id);
}

/**
 * Durée d'un son en secondes, si elle est déjà connue (métadonnées lues pour
 * un son long, fichier décodé pour les autres).
 * @param {string} id - Identifiant du son.
 * @returns {number} Durée, ou NaN si elle n'est pas encore connue.
 */
function getSoundDuration(id) {
    const soundInfo = _soundsById.get(id);
    if (soundInfo?.element) return soundInfo.element.duration;
    return soundInfo?.buffer ? soundInfo.buffer.duration : NaN;
}

/**
 * Reprend l'AudioContext s'il est suspendu. Les navigateurs le créent
 * suspendu tant que le joueur n'a pas touché la page ; iOS le suspend aussi
 * quand l'application passe en arrière-plan.
 */
function _resumeAudioContext() {
    if (_audioContext && _audioContext.state !== 'running') {
        _audioContext.resume().catch(() => {});
    }
}

/**
 * Premier geste du joueur, puis chacun des suivants : reprend le contexte,
 * déverrouille les sons longs sur iOS et relance ceux qu'un refus de lecture
 * a laissés à l'arrêt. Les sons courts n'ont rien à relancer : programmés sur
 * un contexte suspendu, ils partent dès qu'il reprend.
 */
function _onUserGesture() {
    _resumeAudioContext();

    gameSounds.forEach(soundInfo => {
        const element = soundInfo.element;
        if (!element) return;

        if (soundInfo.streamWanted && element.paused && !element.ended) {
            element.play().catch(() => {});
        } else if (STREAM_UNLOCK_REQUIRED) {
            _unlockStreamElement(soundInfo);
        }
    });
}

/**
 * Rend à un élément audio son vrai fichier s'il joue encore le son vide du
 * déverrouillage.
 * @param {{element: HTMLAudioElement, src: string, silentSrc?: boolean}} soundInfo
 */
function _restoreStreamSource(soundInfo) {
    if (!soundInfo.silentSrc) return;
    soundInfo.silentSrc = false;
    soundInfo.element.src = soundInfo.src;
}

/**
 * Lance un élément audio sur un son vide pendant un geste du joueur, pour
 * qu'iOS accepte ensuite de le jouer hors geste, puis lui rend son fichier.
 * Le vrai fichier n'est jamais lancé : sur iPhone, `muted` et le GainNode à
 * 0 ne suffisaient pas, et les quarante sons longs (musiques, appels,
 * cassettes) partaient ensemble au premier toucher.
 * @param {{element: HTMLAudioElement, src: string, silentSrc?: boolean, streamUnlocked?: boolean, streamUnlocking?: boolean, streamWanted?: boolean}} soundInfo
 */
function _unlockStreamElement(soundInfo) {
    if (soundInfo.streamUnlocked || soundInfo.streamUnlocking || soundInfo.streamWanted) return;

    const element = soundInfo.element;
    soundInfo.streamUnlocking = true;
    soundInfo.silentSrc = true;
    element.muted = true;
    element.src = SILENT_AUDIO_SRC;

    element.play()
        .then(() => {
            soundInfo.streamUnlocked = true;
            if (!soundInfo.streamWanted) element.pause();
        })
        .catch(() => {})
        .finally(() => {
            soundInfo.streamUnlocking = false;
            // Le jeu l'a peut-être lancé entre-temps : _playStream a alors
            // déjà rendu le fichier et retiré le muet.
            if (!soundInfo.streamWanted) {
                _restoreStreamSource(soundInfo);
                element.muted = false;
            }
        });
}

/**
 * Télécharge un fichier en mémoire. XMLHttpRequest plutôt que fetch() :
 * fetch() ne lit pas les fichiers en file:// sous Electron, où un chargement
 * réussi renvoie le statut 0.
 * @param {string} src - Chemin du fichier.
 * @returns {Promise<ArrayBuffer>}
 */
function _requestArrayBuffer(src) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', src, true);
        xhr.responseType = 'arraybuffer';
        xhr.onload = () => {
            const loaded = xhr.status === 200
                || (xhr.status === 0 && xhr.response && xhr.response.byteLength > 0);
            if (loaded) resolve(xhr.response);
            else reject(new Error(`statut ${xhr.status}`));
        };
        xhr.onerror = () => reject(new Error('requête impossible'));
        xhr.send();
    });
}

/**
 * Décode un fichier audio. Forme à callbacks, la seule que connaissent les
 * anciens Safari ; la promesse renvoyée par les navigateurs récents est
 * neutralisée pour ne pas signaler deux fois une erreur.
 * @param {ArrayBuffer} data
 * @returns {Promise<AudioBuffer>}
 */
function _decodeAudio(data) {
    return new Promise((resolve, reject) => {
        const result = _audioContext.decodeAudioData(data, resolve, reject);
        if (result && typeof result.catch === 'function') result.catch(() => {});
    });
}

/**
 * Charge et décode le fichier d'un son, une seule fois par fichier.
 * @param {{src: string, buffer?: AudioBuffer|null}} soundInfo
 * @returns {Promise<AudioBuffer|null>} null si le fichier est illisible.
 */
function _loadSoundBuffer(soundInfo) {
    if (soundInfo.buffer) return Promise.resolve(soundInfo.buffer);

    if (!_bufferCache.has(soundInfo.src)) {
        const pending = _requestArrayBuffer(soundInfo.src)
            .then(_decodeAudio)
            .catch(error => {
                console.error(`[Sons] Chargement impossible de "${soundInfo.src}" :`, error);
                return null;
            });
        _bufferCache.set(soundInfo.src, pending);
    }

    return _bufferCache.get(soundInfo.src).then(buffer => {
        soundInfo.buffer = buffer;
        return buffer;
    });
}

/**
 * Appelle `start` avec le fichier décodé du son : tout de suite s'il est
 * prêt, sinon à la fin du décodage, sauf si le son a été arrêté ou relancé
 * entre-temps.
 * @param {{playToken: number, buffer?: AudioBuffer|null}} soundInfo
 * @param {(buffer: AudioBuffer) => void} start
 */
function _whenBufferReady(soundInfo, start) {
    if (soundInfo.buffer) {
        start(soundInfo.buffer);
        return;
    }

    const token = soundInfo.playToken;
    _loadSoundBuffer(soundInfo).then(buffer => {
        if (buffer && soundInfo.playToken === token) start(buffer);
    });
}

/**
 * Arrête une source et la débranche. Une source déjà finie ne lève pas
 * d'erreur utile : on l'ignore.
 * @param {AudioBufferSourceNode} source
 */
function _stopSource(source) {
    source.onended = null;
    try { source.stop(); } catch (error) { /* déjà arrêtée */ }
    source.disconnect();
}

/**
 * Prépare un son du catalogue : son GainNode, et pour un son long son
 * élément <audio> branché au graphe.
 * @param {{id: string, src: string, stream?: boolean}} soundInfo
 */
function _setupSound(soundInfo) {
    _soundsById.set(soundInfo.id, soundInfo);
    soundInfo.playToken = 0;
    if (!_audioContext) return;

    soundInfo.gainNode = _audioContext.createGain();
    soundInfo.gainNode.connect(_audioContext.destination);

    if (!soundInfo.stream) return;

    const element = new Audio();
    element.preload = 'metadata';
    element.src = soundInfo.src;
    // Un son long qui finit seul ne doit pas être relancé au toucher suivant.
    element.addEventListener('ended', () => { soundInfo.streamWanted = false; });

    soundInfo.element = element;
    soundInfo.mediaSource = _audioContext.createMediaElementSource(element);
    soundInfo.mediaSource.connect(soundInfo.gainNode);
}

/**
 * Télécharge et décode à l'avance les sons courts, quelques-uns à la fois
 * pour ne pas bloquer le chargement de la page sur mobile. Les sons longs se
 * lisent en continu et les bruitages rares attendent leur première lecture.
 */
function _preloadSoundBuffers() {
    if (!_audioContext) return;

    const queue = gameSounds.filter(soundInfo => !soundInfo.stream && soundInfo.category !== LAZY_SOUND_CATEGORY);
    let next = 0;
    const loadNext = () => {
        if (next >= queue.length) return null;
        return _loadSoundBuffer(queue[next++]).then(loadNext);
    };

    for (let i = 0; i < PRELOAD_PARALLEL_JOBS; i++) loadNext();
}

/** Prépare tout le catalogue et branche le déverrouillage au premier geste. */
function _initSoundEngine() {
    gameSounds.forEach(_setupSound);
    _preloadSoundBuffers();

    AUDIO_UNLOCK_EVENTS.forEach(type => document.addEventListener(type, _onUserGesture, true));
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) _pauseAudioInBackground();
        else _resumeAudioFromBackground();
    });
    // iOS n'envoie pas toujours visibilitychange quand on quitte l'application
    // installée : pagehide et pageshow couvrent ce cas.
    window.addEventListener('pagehide', _pauseAudioInBackground);
    window.addEventListener('pageshow', _resumeAudioFromBackground);
}

/** Sons longs mis en pause par le passage en arrière-plan, à relancer au retour. */
const _streamsPausedInBackground = new Set();

/**
 * Coupe le son quand le jeu passe en arrière-plan (autre application,
 * écran verrouillé). Suspendre le contexte fige les sons courts et les
 * boucles là où ils en sont. Les sons longs sont mis en pause en plus :
 * sinon, muets, ils continueraient d'avancer et l'appel ou la cassette
 * reprendrait plus loin.
 */
function _pauseAudioInBackground() {
    if (!_audioContext) return;
    gameSounds.forEach(soundInfo => {
        const element = soundInfo.element;
        if (element && !element.paused) {
            element.pause();
            _streamsPausedInBackground.add(soundInfo);
        }
    });
    _audioContext.suspend().catch(() => {});
}

/**
 * Reprend le son au retour au premier plan. Si iOS refuse la reprise sans
 * geste du joueur, le premier toucher la relance (_onUserGesture) : les sons
 * longs gardent `streamWanted`.
 */
function _resumeAudioFromBackground() {
    if (document.hidden) return;
    _resumeAudioContext();
    _streamsPausedInBackground.forEach(soundInfo => {
        // Arrêté entre-temps par le jeu (stopSound) : on ne le relance pas.
        if (soundInfo.streamWanted) soundInfo.element.play().catch(() => {});
    });
    _streamsPausedInBackground.clear();
}


// ---------------------------------------------
// 2. GESTION DU VOLUME GLOBAL
// ---------------------------------------------
/**
 * Réglages d'usine du mixer, seule référence du jeu.
 *
 * Les groupes sont neutres : l'équilibre entre les sons est entièrement porté
 * par le `mixVolume` de chaque entrée de game_sounds.json, calé sur le tableau
 * de référence FNAF 1. Un groupe réglé ailleurs qu'à 1 est une préférence du
 * joueur, pas une correction du mixage. Le volume général est le seul niveau
 * d'écoute à ajuster, et le seul réglage proposé au joueur (sur PC : sur
 * écran tactile, il reste à sa valeur d'usine et le téléphone règle le son).
 */
const AUDIO_MIXER_DEFAULTS = Object.freeze({
    globalVolume: 0.5,
    groups: Object.freeze({
        voice: 1,
        ambient: 1,
        metallic: 1,
        abnormal: 1
    })
});

/**
 * Volume général du jeu (0.0 à 1.0).
 * @type {number}
 */
let globalVolume = AUDIO_MIXER_DEFAULTS.globalVolume;

/**
 * Clé de sauvegarde. La version est incrémentée quand les réglages d'usine
 * changent, pour qu'un ancien enregistrement ne remette pas des valeurs
 * calées sur un mixage qui n'existe plus.
 */
const AUDIO_MIXER_STORAGE_KEY = 'fnaf_audio_mixer_v3';

/**
 * Volumes par groupe de sons (0.0 à 1.0).
 */
const audioGroupVolumes = { ...AUDIO_MIXER_DEFAULTS.groups };

/** Volume avant mute (pour restauration). */
let _volumeBeforeMute = globalVolume;
/** Etat mute. */
let _isMuted = false;

/**
 * Définit le volume global pour tous les sons.
 * @param {number} volume - Niveau de volume (0.0 à 1.0).
 */
function setGlobalVolume(volume) {
    globalVolume = Math.max(0, Math.min(1, volume)); // Limite entre 0 et 1
    _applyVolumeToAllSounds();
    _saveAudioMixerState();
    //console.log(`Volume global défini à : ${globalVolume}`);
}

/**
 * Sauvegarde les volumes du mixer.
 */
function _saveAudioMixerState() {
    try {
        const payload = {
            globalVolume,
            groups: audioGroupVolumes
        };
        localStorage.setItem(AUDIO_MIXER_STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
        console.warn('Impossible de sauvegarder le mixer audio :', error);
    }
}

/**
 * Remet le mixer aux réglages d'usine et oublie les réglages sauvegardés.
 * C'est la sortie de secours quand les curseurs ont été déplacés au point de
 * ne plus savoir d'où on part.
 */
function resetAudioMixer() {
    globalVolume = AUDIO_MIXER_DEFAULTS.globalVolume;
    _volumeBeforeMute = globalVolume;
    _isMuted = false;

    Object.assign(audioGroupVolumes, AUDIO_MIXER_DEFAULTS.groups);

    try {
        localStorage.removeItem(AUDIO_MIXER_STORAGE_KEY);
    } catch (error) {
        console.warn('Impossible d\'effacer le mixer audio sauvegarde :', error);
    }

    _syncMixerUI();
    console.log('Mixer audio remis aux réglages par défaut.');
}

/**
 * Recharge les volumes sauvegardés du mixer.
 */
function _loadAudioMixerState() {
    try {
        const raw = localStorage.getItem(AUDIO_MIXER_STORAGE_KEY);
        if (!raw) return;

        const parsed = JSON.parse(raw);

        // Une valeur absente ou aberrante laisse le réglage d'usine en place
        // plutôt que de propager un enregistrement abîmé.
        if (Number.isFinite(parsed?.globalVolume)) {
            globalVolume = Math.max(0, Math.min(1, parsed.globalVolume));
            _volumeBeforeMute = globalVolume;
        }

        if (parsed?.groups && typeof parsed.groups === 'object') {
            Object.keys(audioGroupVolumes).forEach(group => {
                if (Number.isFinite(parsed.groups[group])) {
                    audioGroupVolumes[group] = Math.max(0, Math.min(1, parsed.groups[group]));
                }
            });
        }
    } catch (error) {
        console.warn('Impossible de charger le mixer audio sauvegarde :', error);
    }
}

/**
 * Retourne le groupe audio logique d'un son.
 * @param {{category?: string}} soundInfo
 * @returns {'voice'|'ambient'|'metallic'|'abnormal'}
 */
function getAudioGroupForSound(soundInfo) {
    const category = soundInfo?.category;

    if (category === 'voice' || category === 'call') return 'voice';
    if (category === 'ambiance' || category === 'victory') return 'ambient';
    if (category === 'camera' || category === 'door' || category === 'kitchen' || category === 'movement') return 'metallic';
    if (category === 'gameover' || category === 'breath' || category === 'misc') return 'abnormal';

    return 'ambient';
}

/**
 * Calcule le volume final d'un son (global * groupe * mix individuel).
 * @param {{mixVolume?: number, category?: string}} soundInfo
 * @returns {number}
 */
function getFinalSoundVolume(soundInfo) {
    const mixVolume = Number.isFinite(soundInfo?.mixVolume) ? soundInfo.mixVolume : 1;
    const group = getAudioGroupForSound(soundInfo);
    const groupVolume = audioGroupVolumes[group] ?? 1;
    // Gain piloté par le jeu (cf. ambiance de menace). Vaut 1 pour tous les
    // sons que le jeu ne module pas dynamiquement.
    const dynamicGain = Number.isFinite(soundInfo?.dynamicGain) ? soundInfo.dynamicGain : 1;

    return Math.max(0, Math.min(1, globalVolume * groupVolume * mixVolume * dynamicGain));
}

/**
 * Règle le gain dynamique d'un son et l'applique immédiatement.
 * @param {string} id - Identifiant du son.
 * @param {number} gain - Gain entre 0.0 et 1.0.
 */
function setSoundDynamicGain(id, gain) {
    const soundInfo = _soundsById.get(id);
    if (!soundInfo) {
        console.warn(`Gain dynamique : son "${id}" introuvable.`);
        return;
    }

    soundInfo.dynamicGain = Math.max(0, Math.min(1, gain));
    _applySoundVolume(soundInfo);
}

/**
 * Règle le niveau visé d'un son en valeur absolue plutôt qu'en gain. Le
 * mixVolume du son sert de plafond : viser au-dessus revient à viser le
 * plafond.
 * @param {string} id - Identifiant du son.
 * @param {number} level - Niveau visé, dans l'échelle des mixVolume.
 */
function setSoundTargetLevel(id, level) {
    const soundInfo = _soundsById.get(id);
    if (!soundInfo) {
        console.warn(`Niveau visé : son "${id}" introuvable.`);
        return;
    }

    const mixVolume = Number.isFinite(soundInfo.mixVolume) ? soundInfo.mixVolume : 1;
    setSoundDynamicGain(id, mixVolume > 0 ? level / mixVolume : 0);
}

/**
 * Applique le volume calculé au GainNode d'un son. Les fondus croisés des
 * boucles ont leurs propres nœuds, en amont : les deux se multiplient.
 * @param {{gainNode?: GainNode}} soundInfo
 */
function _applySoundVolume(soundInfo) {
    if (!soundInfo?.gainNode) return;

    const gain = soundInfo.gainNode.gain;
    const now = _audioContext.currentTime;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(getFinalSoundVolume(soundInfo), now);
}

/**
 * Applique les volumes à tous les sons.
 */
function _applyVolumeToAllSounds() {
    gameSounds.forEach(soundInfo => _applySoundVolume(soundInfo));
}

/**
 * Définit le volume d'un groupe audio.
 * @param {'voice'|'ambient'|'metallic'|'abnormal'} group
 * @param {number} volume
 */
function setAudioGroupVolume(group, volume) {
    if (!(group in audioGroupVolumes)) {
        console.warn(`Groupe audio inconnu : ${group}`);
        return;
    }

    const normalized = Math.max(0, Math.min(1, volume));
    audioGroupVolumes[group] = normalized;

    _applyVolumeToAllSounds();
    _updateAudioGroupUI(group, normalized);
    _saveAudioMixerState();
}

/**
 * Accès rapide pour régler plusieurs groupes à la fois.
 * @param {{voice?: number, ambient?: number, metallic?: number, abnormal?: number}} volumes
 */
function setAudioMixerVolumes(volumes) {
    Object.keys(audioGroupVolumes).forEach(group => {
        if (typeof volumes?.[group] === 'number') {
            audioGroupVolumes[group] = Math.max(0, Math.min(1, volumes[group]));
            _updateAudioGroupUI(group, audioGroupVolumes[group]);
        }
    });

    _applyVolumeToAllSounds();
    _saveAudioMixerState();
}

/**
 * Handler HTML pour les sliders de groupes.
 * @param {'voice'|'ambient'|'metallic'|'abnormal'} group
 * @param {string|number} value
 */
function onAudioGroupSliderChange(group, value) {
    const vol = Number(value) / 100;
    setAudioGroupVolume(group, vol);
}

// ---------------------------------------------
// CONTRÔLEUR DE VOLUME (UI)
// ---------------------------------------------

/**
 * Affiche / masque le panneau de volume.
 */
function toggleVolumePanel() {
    const panel = document.getElementById('volume-panel');
    if (panel) panel.classList.toggle('hidden');
}

/**
 * Appelé par le slider HTML quand l'utilisateur change le volume.
 * @param {string|number} value - Valeur 0–100 du slider.
 */
function onVolumeSliderChange(value) {
    const vol = Number(value) / 100;
    _volumeBeforeMute = vol;
    _isMuted = false;

    setGlobalVolume(vol);
    _updateVolumeUI(vol);
}

/**
 * Active / désactive le mute.
 */
function toggleMute() {
    if (_isMuted) {
        // Démute
        _isMuted = false;
        setGlobalVolume(_volumeBeforeMute);
        _updateVolumeUI(_volumeBeforeMute);
    } else {
        // Mute
        _volumeBeforeMute = globalVolume;
        _isMuted = true;
        setGlobalVolume(0);
        _updateVolumeUI(0);
    }
}

/**
 * Met à jour l'affichage du slider et du label.
 * @param {number} vol - Volume 0.0 à 1.0.
 */
function _updateVolumeUI(vol) {
    const slider = document.getElementById('volume-slider');
    const label  = document.getElementById('volume-label');
    const btn    = document.getElementById('volume-btn');
    const muteBtn = document.getElementById('volume-mute-btn');

    const pct = Math.round(vol * 100);

    if (slider) slider.value = pct;
    if (label)  label.textContent = pct + '%';

    // Icône du bouton principal
    if (btn) {
        if (vol === 0)      btn.textContent = '🔇';
        else if (vol < 0.4) btn.textContent = '🔉';
        else                btn.textContent = '🔊';
    }
    // Icône mute
    if (muteBtn) muteBtn.textContent = _isMuted ? '🔕' : '🔈';
}

/**
 * Met à jour l'affichage d'un groupe dans l'UI.
 * @param {'voice'|'ambient'|'metallic'|'abnormal'} group
 * @param {number} vol
 */
function _updateAudioGroupUI(group, vol) {
    const slider = document.getElementById(`volume-${group}-slider`);
    const label = document.getElementById(`volume-${group}-label`);
    const pct = Math.round(vol * 100);

    if (slider) slider.value = pct;
    if (label) label.textContent = pct + '%';
}

/**
 * Synchronise les sliders/labels au chargement.
 */
function _syncMixerUI() {
    _updateVolumeUI(globalVolume);
    Object.entries(audioGroupVolumes).forEach(([group, vol]) => _updateAudioGroupUI(group, vol));
    _applyVolumeToAllSounds();
}


/**
 * Applique le volume global et l'égaliseur individuel à un élément audio.
 * Un élément du catalogue passe par son GainNode ; un élément étranger au
 * catalogue ne reçoit que le volume global (sans effet sur iPhone).
 * @param {HTMLAudioElement} audioElement - Élément audio à configurer.
 */
function applyGlobalVolume(audioElement) {
    if (!audioElement) return;

    const soundInfo = gameSounds.find(s => s.element === audioElement);
    if (soundInfo) {
        _applySoundVolume(soundInfo);
    } else {
        audioElement.volume = globalVolume;
    }
}

// ---------------------------------------------
// 3. FONCTIONS DE LECTURE ET D'ARRÊT PAR ID
// ---------------------------------------------
/**
 * Élément audio d'un son long (`stream: true`), pour suivre sa lecture
 * (currentTime, duration, événements ended et timeupdate).
 * @param {string} id - Identifiant du son.
 * @returns {HTMLAudioElement|undefined} - Élément audio, ou undefined pour un
 *   son inconnu ou un son court, qui n'a pas d'élément.
 */
function getSoundById(id) {
    return _soundsById.get(id)?.element;
}

/**
 * Durée du recouvrement entre deux passages d'une boucle, en secondes.
 * Ramenée au quart de la durée du son s'il est plus court.
 */
const LOOP_CROSSFADE_SECONDS = 1.5;

/**
 * Joue un son en boucle par son identifiant.
 *
 * Une boucle qui redémarre le fichier net fait entendre la fin s'arrêter
 * puis le début repartir, d'autant plus que les ambiances longues du jeu se
 * terminent par un fondu vers le silence. On fait donc jouer le son en
 * passages successifs, chacun démarrant avant la fin du précédent, avec un
 * fondu croisé entre les deux. Tout est programmé sur l'horloge de
 * l'AudioContext, à l'échantillon près.
 *
 * Un son long (`stream: true`) boucle par son élément <audio>, sans fondu :
 * réserver ce mode aux musiques dont la jointure ne s'entend pas.
 * @param {string} id - Identifiant du son.
 */
function playSoundLoop(id) {
    const soundInfo = _soundsById.get(id);
    if (!soundInfo) {
        console.error(`Erreur : son avec l'id "${id}" non trouvé.`);
        return;
    }

    // Arrête le son s'il est déjà en cours
    stopSound(id);
    if (!_audioContext) return;
    _applySoundVolume(soundInfo);

    if (soundInfo.element) {
        _playStream(soundInfo, true);
        return;
    }

    _whenBufferReady(soundInfo, buffer => _startLoopPlayer(soundInfo, buffer));
}

/**
 * Démarre une boucle en fondu croisé : le premier passage tout de suite, le
 * suivant déjà programmé pour entrer pendant la fin du premier.
 * @param {object} soundInfo
 * @param {AudioBuffer} buffer
 */
function _startLoopPlayer(soundInfo, buffer) {
    const crossfade = Math.min(LOOP_CROSSFADE_SECONDS, buffer.duration / 4);
    const player = {
        buffer,
        crossfade,
        period: buffer.duration - crossfade,
        nextStart: _audioContext.currentTime,
        voices: new Set()
    };

    soundInfo.loopPlayer = player;
    _scheduleLoopPass(soundInfo, player, false);
    _scheduleLoopPass(soundInfo, player, true);
}

/**
 * Programme le passage suivant d'une boucle à `player.nextStart`. Il entre
 * en fondu (sauf le tout premier) et sort en fondu pendant le recouvrement
 * avec le passage d'après. À sa fin, il programme un nouveau passage : il y
 * en a ainsi toujours un d'avance, avec au moins la moitié de la durée du son
 * de marge, sans minuterie.
 * @param {object} soundInfo
 * @param {{buffer: AudioBuffer, crossfade: number, period: number, nextStart: number, voices: Set}} player
 * @param {boolean} fadeIn - Faux pour le premier passage, qui part à plein niveau.
 */
function _scheduleLoopPass(soundInfo, player, fadeIn) {
    const { buffer, crossfade } = player;
    const start = player.nextStart;
    const end = start + buffer.duration;
    player.nextStart = start + player.period;

    const gain = _audioContext.createGain();
    gain.gain.setValueAtTime(fadeIn ? 0 : 1, start);
    if (fadeIn) gain.gain.linearRampToValueAtTime(1, start + crossfade);
    gain.gain.setValueAtTime(1, end - crossfade);
    gain.gain.linearRampToValueAtTime(0, end);
    gain.connect(soundInfo.gainNode);

    const source = _audioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);

    const voice = { source, gain };
    player.voices.add(voice);

    source.onended = () => {
        player.voices.delete(voice);
        gain.disconnect();
        if (soundInfo.loopPlayer === player) _scheduleLoopPass(soundInfo, player, true);
    };

    source.start(start);
}

/**
 * Arrête et oublie la boucle d'un son, s'il en a une.
 * @param {{loopPlayer?: {voices: Set}}} soundInfo
 */
function _stopLoopPlayer(soundInfo) {
    const player = soundInfo?.loopPlayer;
    if (!player) return;

    soundInfo.loopPlayer = null;
    player.voices.forEach(({ source, gain }) => {
        _stopSource(source);
        gain.disconnect();
    });
    player.voices.clear();
}

/**
 * Lance l'élément <audio> d'un son long depuis le début.
 * @param {{id: string, element: HTMLAudioElement, streamWanted?: boolean}} soundInfo
 * @param {boolean} loop
 */
function _playStream(soundInfo, loop) {
    const element = soundInfo.element;

    // Demandé pendant le déverrouillage : l'élément joue encore le son vide.
    _restoreStreamSource(soundInfo);
    element.loop = loop;
    element.currentTime = 0;
    element.muted = false;
    soundInfo.streamWanted = true;

    element.play().catch(error => {
        // Arrêté avant d'avoir démarré : rien d'anormal.
        if (error.name === 'AbortError') return;
        // Lecture refusée hors geste du joueur : _onUserGesture la relancera.
        if (error.name === 'NotAllowedError') {
            console.warn(`[Sons] "${soundInfo.id}" attend un toucher pour démarrer.`);
            return;
        }
        console.error("Erreur de lecture :", error, "(son id:", soundInfo.id, ")");
    });
}

/**
 * Joue un son de Foxy (avec limitation pour éviter les répétitions)
 * @param {string} soundId - ID du son à jouer
 * @param {string} message - Message de log
 */
function playFoxySound(soundId, message) {
    console.log(`[Foxy] ${message}`);
    playSound(soundId);
}

/**
 * Joue un son une seule fois. Si l'AudioContext attend encore le premier
 * geste du joueur, le son part dès qu'il reprend.
 * @param {string} id - Identifiant du son.
 */
function playSound(id) {
    const soundInfo = _soundsById.get(id);
    if (!soundInfo) {
        console.error(`Erreur : son avec l'id "${id}" non trouvé.`);
        return;
    }

    // Arrête le son s'il est déjà en cours
    stopSound(id);
    if (!_audioContext) return;
    _applySoundVolume(soundInfo);

    if (soundInfo.element) {
        _playStream(soundInfo, false);
        return;
    }

    _whenBufferReady(soundInfo, buffer => {
        const source = _audioContext.createBufferSource();
        source.buffer = buffer;
        source.connect(soundInfo.gainNode);
        source.onended = () => {
            if (soundInfo.oneShot === source) soundInfo.oneShot = null;
            source.disconnect();
        };
        soundInfo.oneShot = source;
        source.start();
    });
}

/**
 * Arrête un son spécifique par son identifiant.
 * @param {string} id - Identifiant du son.
 */
function stopSound(id) {
    const soundInfo = _soundsById.get(id);
    if (!soundInfo) return;

    // Annule une lecture qui attendrait la fin d'un décodage.
    soundInfo.playToken++;
    _stopLoopPlayer(soundInfo);

    if (soundInfo.oneShot) {
        _stopSource(soundInfo.oneShot);
        soundInfo.oneShot = null;
    }

    if (soundInfo.element) {
        soundInfo.streamWanted = false;
        soundInfo.element.pause();
        soundInfo.element.currentTime = 0;
    }
}

/**
 * Arrête tous les sons en cours de lecture.
 */
function stopAllSounds() {
    gameSounds.forEach(soundInfo => stopSound(soundInfo.id));
    console.log("Tous les sons ont été arrêtés.");
}

/**
 * Démarre les sons d'ambiance du jeu.
 */
function startAmbientSounds() {
    if (!gameStarted) {
        // Trois couches : le ventilateur du bureau, l'ambiance de fond de la
        // nuit, et la nappe de menace dont le volume suit les animatronics.
        playSoundLoop("buzz_fan");
        playSoundLoop("cold_presc");
        playSoundLoop("ambience1");
        console.log("Sons d'ambiance démarrés avec volume global :", globalVolume);
    }
}


// ---------------------------------------------
// 4. AMBIANCE DE MENACE
// ---------------------------------------------
/**
 * Reprend le comportement de FNAF 1 : la nappe sonore inquiétante monte par
 * paliers selon le nombre d'animatronics en position d'attaque, et sature
 * quand Freddy est juste derrière la porte. Le palier donne un gain
 * dynamique, multiplié ensuite par le mixer habituel (global × groupe × mix).
 */
const THREAT_AMBIENCE_ID = "ambience1";

/** Gain par nombre de menaces ; au-delà du dernier palier, on reste à 1. */
const THREAT_AMBIENCE_STEPS = [0, 0.30, 0.50, 0.75, 1];

/** Gain forcé quand Freddy attend devant le bureau. */
const THREAT_AMBIENCE_FREDDY_GAIN = 1;

/** Vitesse de transition entre deux paliers, en gain par seconde. */
const THREAT_AMBIENCE_FADE_PER_SECOND = 0.5;

/** Gain courant, interpolé vers le palier cible à chaque frame. */
let _threatAmbienceGain = 0;

/**
 * Calcule le gain cible à partir de l'état des animatronics.
 * @returns {number} Gain entre 0.0 et 1.0.
 */
function getThreatAmbienceTargetGain() {
    if (typeof getOfficeThreatState !== 'function') return 0;

    const { threatCount, freddyAtOffice } = getOfficeThreatState();

    if (freddyAtOffice) return THREAT_AMBIENCE_FREDDY_GAIN;

    const step = Math.min(threatCount, THREAT_AMBIENCE_STEPS.length - 1);
    return THREAT_AMBIENCE_STEPS[step];
}

/**
 * Fait glisser l'ambiance de menace vers son palier cible.
 * À appeler à chaque frame de la boucle de jeu.
 * @param {number} deltaSeconds - Temps écoulé depuis la frame précédente.
 */
function updateThreatAmbience(deltaSeconds) {
    const target = getThreatAmbienceTargetGain();
    const maxStep = THREAT_AMBIENCE_FADE_PER_SECOND * deltaSeconds;
    const delta = target - _threatAmbienceGain;

    if (Math.abs(delta) <= 0.001) {
        if (_threatAmbienceGain === target) return;
        _threatAmbienceGain = target;
    } else {
        _threatAmbienceGain += Math.sign(delta) * Math.min(Math.abs(delta), maxStep);
    }

    setSoundDynamicGain(THREAT_AMBIENCE_ID, _threatAmbienceGain);
}

/**
 * Remet l'ambiance de menace au silence (début de nuit).
 */
function resetThreatAmbience() {
    _threatAmbienceGain = 0;
    setSoundDynamicGain(THREAT_AMBIENCE_ID, 0);
}

// ---------------------------------------------
// 5. RESPIRATION DU VENTILATEUR
// ---------------------------------------------
/**
 * Le ventilateur du bureau tourne en boucle toute la nuit. À volume
 * rigoureusement constant, l'oreille finit par le gommer. On le fait donc
 * dériver lentement entre deux niveaux, assez peu pour qu'aucune variation
 * ne s'entende, assez pour que la boucle reste vivante.
 */
const FAN_SOUND_ID = "buzz_fan";
const FAN_LEVEL_MIN = 0.02;
const FAN_LEVEL_MAX = 0.06;

/**
 * Périodes des deux oscillations, en secondes. Volontairement premières entre
 * elles : leur somme ne se répète qu'au bout de 77 s, donc la dérive ne
 * s'entend jamais comme un cycle.
 */
const FAN_FLUTTER_PERIODS = [7, 11];

/** Temps écoulé dans le cycle de dérive, en secondes. */
let _fanFlutterTime = 0;

/**
 * Fait dériver le volume du ventilateur.
 * À appeler à chaque frame de la boucle de jeu.
 * @param {number} deltaSeconds - Temps écoulé depuis la frame précédente.
 */
function updateFanFlutter(deltaSeconds) {
    const cycle = FAN_FLUTTER_PERIODS[0] * FAN_FLUTTER_PERIODS[1];
    _fanFlutterTime = (_fanFlutterTime + deltaSeconds) % cycle;

    const wave = FAN_FLUTTER_PERIODS
        .reduce((sum, period) => sum + Math.sin(2 * Math.PI * _fanFlutterTime / period), 0)
        / FAN_FLUTTER_PERIODS.length;

    const middle = (FAN_LEVEL_MIN + FAN_LEVEL_MAX) / 2;
    const amplitude = (FAN_LEVEL_MAX - FAN_LEVEL_MIN) / 2;

    setSoundTargetLevel(FAN_SOUND_ID, middle + amplitude * wave);
}

// ---------------------------------------------
// 6. SON D'AMBIANCE RARE
// ---------------------------------------------
/**
 * La musique de cirque est un son d'ambiance rare. Elle ne sert aucune
 * information au joueur : son seul rôle est de tomber sans prévenir, une fois
 * de temps en temps, sur une nuit par ailleurs silencieuse. Elle ne se
 * déclenche donc qu'une fois par nuit au maximum.
 */
const RARE_AMBIENT_SOUND_ID = "circus";

/**
 * Probabilité tirée à chaque minute de jeu. Une nuit dure 360 minutes de jeu,
 * ce qui donne environ une nuit sur trois avec le son.
 */
const RARE_AMBIENT_CHANCE_PER_MINUTE = 0.001;

/** Vrai dès que le son a été joué cette nuit. */
let _rareAmbientPlayed = false;

/**
 * Tire au sort le son d'ambiance rare.
 * À appeler une fois par minute de jeu.
 */
function tryPlayRareAmbientSound() {
    if (_rareAmbientPlayed) return;
    if (Math.random() >= RARE_AMBIENT_CHANCE_PER_MINUTE) return;

    _rareAmbientPlayed = true;
    playSound(RARE_AMBIENT_SOUND_ID);
}

/**
 * Rend le son d'ambiance rare à nouveau tirable (début de nuit).
 */
function resetRareAmbientSound() {
    _rareAmbientPlayed = false;
}

/**
 * Démarre les sons de l'écran d'accueil. C'est darkness_music, la musique de
 * menu du jeu d'origine ; le thème ajouté reste réservé au journal.
 */
function startMenuSounds() {
    if (!gameStarted) {
        playSoundLoop("menu_start");
        console.log("Sons du menu principal démarrés avec volume global :", globalVolume);
    }
}



_initSoundEngine();
