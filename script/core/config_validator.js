/**
 * Validateur de config — audite au démarrage les données chargées depuis
 * script/config/*.json et journalise (console.warn) toute incohérence :
 * IDs dupliqués, salle non mappée à une caméra existante, référence
 * audio invalide, réserve de récompenses incohérente.
 *
 * Ne bloque jamais le jeu : sert uniquement à repérer une erreur de
 * saisie dans les fichiers de données avant qu'elle ne cause un bug
 * silencieux en jeu (événement qui s'efface au chargement, son qui ne
 * joue jamais, salle jamais éligible...). Voir reste_a_faire pour le
 * contexte — les bugs de ce type déjà rencontrés (CHICA-002 dupliqué,
 * roomLabel "Dining" invalide, garble_2 dupliqué) auraient tous été
 * détectés ici.
 */
(function validateGameConfig() {

  const issues = [];

  function report(message) {
    issues.push(message);
  }

  // 1. Événements aléatoires dupliqués (sur les données brutes, avant
  //    dédoublonnage par id dans RANDOM_EVENTS — un id en double y
  //    écrase silencieusement l'entrée précédente).
  if (typeof RANDOM_EVENTS_RAW !== 'undefined') {
    const counts = new Map();
    RANDOM_EVENTS_RAW.forEach(raw => counts.set(raw.id, (counts.get(raw.id) || 0) + 1));
    for (const [id, count] of counts) {
      if (count > 1) {
        report(`Événement aléatoire dupliqué : "${id}" apparaît ${count} fois (une seule entrée survit dans RANDOM_EVENTS, les autres sont silencieusement perdues).`);
      }
    }
  }

  // 2. roomLabel -> cameraId cohérent
  if (typeof RANDOM_EVENTS_RAW !== 'undefined' && typeof EVENT_ROOM_MAP !== 'undefined') {
    const validCameraIds = new Set((typeof cameras !== 'undefined' ? cameras : []).map(c => c.id));
    RANDOM_EVENTS_RAW.forEach(raw => {
      const mapping = EVENT_ROOM_MAP[raw.roomLabel];
      if (!mapping) {
        report(`Événement "${raw.id}" : roomLabel "${raw.roomLabel}" absent de EVENT_ROOM_MAP (l'événement ne sera jamais restreint à une caméra précise).`);
        return;
      }
      if (mapping.cameraId !== null && !validCameraIds.has(mapping.cameraId)) {
        report(`Événement "${raw.id}" : roomLabel "${raw.roomLabel}" pointe vers un cameraId inexistant ("${mapping.cameraId}") — l'événement ne pourra jamais se déclencher.`);
      }
    });
  }

  // 3. requiresEvent pointe vers un événement existant
  if (typeof RANDOM_EVENTS_RAW !== 'undefined') {
    const allIds = new Set(RANDOM_EVENTS_RAW.map(raw => raw.id));
    RANDOM_EVENTS_RAW.forEach(raw => {
      if (raw.requiresEvent && !allIds.has(raw.requiresEvent)) {
        report(`Événement "${raw.id}" : requiresEvent "${raw.requiresEvent}" ne correspond à aucun événement existant.`);
      }
    });
  }

  // 4. Les récompenses ne sont plus portées par les événements (cf.
  //    script/core/rewards.js) : un champ terminal/journal/tape renseigné
  //    serait ignoré par le moteur.
  if (typeof RANDOM_EVENTS_RAW !== 'undefined') {
    RANDOM_EVENTS_RAW.forEach(raw => {
      ['terminal', 'journal', 'tape'].forEach(field => {
        if (raw[field]) {
          report(`Événement "${raw.id}" : champ ${field} "${raw[field]}" ignoré. Les récompenses se déclarent dans rewards_data.json.`);
        }
      });
    });
  }

  // 5. Réserves et chaînes (rewards_data.json) : chaque code existe dans son
  //    catalogue, chaque événement de chaîne existe.
  if (typeof REWARDS_DATA !== 'undefined') {
    const catalogs = {
      tape: new Set((typeof TAPES_LIBRARY !== 'undefined' ? TAPES_LIBRARY : []).map(t => t.code)),
      journal: new Set((typeof JOURNALS_LIBRARY !== 'undefined' ? JOURNALS_LIBRARY : []).map(j => j.code)),
      log: new Set(typeof LOG_FILES !== 'undefined' ? LOG_FILES : [])
    };
    const eventIds = new Set((typeof RANDOM_EVENTS_RAW !== 'undefined' ? RANDOM_EVENTS_RAW : []).map(raw => raw.id));

    Object.entries(REWARDS_DATA.pools).forEach(([child, pool]) => {
      pool.forEach(reward => {
        if (!catalogs[reward.kind]?.has(reward.code)) {
          report(`Réserve ${child} : ${reward.kind} "${reward.code}" inconnu.`);
        }
      });
    });
    REWARDS_DATA.chains.forEach(chain => {
      if (!catalogs.log.has(chain.log)) report(`Chaîne ${chain.name} : log "${chain.log}" inconnu.`);
      if (!catalogs.tape.has(chain.finalTape)) report(`Chaîne ${chain.name} : cassette "${chain.finalTape}" inconnue.`);
      [chain.finalEvent, ...(chain.openEvents || [])].forEach(id => {
        if (id && !eventIds.has(id)) report(`Chaîne ${chain.name} : événement "${id}" inexistant.`);
      });
    });
  }

  // 7. IDs dupliqués dans le catalogue audio (game_sounds.json) — un
  //    doublon rend l'une des deux entrées définitivement inaccessible
  //    via playSound()/getSoundById().
  if (typeof gameSounds !== 'undefined') {
    const counts = new Map();
    gameSounds.forEach(s => counts.set(s.id, (counts.get(s.id) || 0) + 1));
    for (const [id, count] of counts) {
      if (count > 1) {
        report(`Catalogue audio : id "${id}" dupliqué (${count} entrées) — une seule est réellement jouable via playSound("${id}").`);
      }
    }
  }

  // 7bis. mixVolume inexploitable. Le bon niveau d'un son est une question
  //       de mixage, pas de configuration, donc on ne signale que ce qui est
  //       objectivement faux : valeur manquante, négative, ou si haute que le
  //       son sature quel que soit le réglage du joueur.
  if (typeof gameSounds !== 'undefined') {
    const MIX_CEILING = 1.5;

    gameSounds.forEach(s => {
      if (!Number.isFinite(s.mixVolume) || s.mixVolume < 0 || s.mixVolume > MIX_CEILING) {
        report(`Catalogue audio : "${s.id}" a un mixVolume inexploitable (${s.mixVolume}), attendu entre 0 et ${MIX_CEILING}.`);
      }
    });
  }

  // 7ter. Fichier du son. Le moteur lit `src` directement : sans lui, le son
  //       reste muet sans autre signe.
  if (typeof gameSounds !== 'undefined') {
    gameSounds.forEach(s => {
      if (typeof s.src !== 'string' || !s.src) {
        report(`Catalogue audio : "${s.id}" n'a pas de chemin de fichier (src).`);
      }
    });
  }

  // 8. Sons référencés par les événements aléatoires présents dans le
  //    catalogue audio.
  if (typeof RANDOM_EVENTS_RAW !== 'undefined' && typeof gameSounds !== 'undefined') {
    const validSoundIds = new Set(gameSounds.map(s => s.id));
    RANDOM_EVENTS_RAW.forEach(raw => {
      if (raw.sound && !validSoundIds.has(raw.sound)) {
        report(`Événement "${raw.id}" : son "${raw.sound}" introuvable dans game_sounds.json (playSound() échouera silencieusement).`);
      }
    });
  }

  // 9. Sons référencés par les cassettes présents dans le catalogue
  //    audio.
  if (typeof TAPES_LIBRARY !== 'undefined' && typeof gameSounds !== 'undefined') {
    const validSoundIds = new Set(gameSounds.map(s => s.id));
    TAPES_LIBRARY.forEach(tape => {
      if (tape.soundId && !validSoundIds.has(tape.soundId)) {
        report(`Cassette "${tape.code}" : soundId "${tape.soundId}" introuvable dans game_sounds.json.`);
      }
    });
  }

  // 10. Scènes des caméras (camera_scenes.json) : une scène par caméra,
  //     types de calque, conditions et effets connus, presets de bruit
  //     existants, un état par défaut (sans condition) en fin de liste.
  //     La présence des fichiers est vérifiée par tools/check_assets.js.
  if (typeof CAMERA_SCENES !== 'undefined') {
    const LAYER_TYPES = new Set(['image', 'anim', 'atlas', 'events', 'overlay']);
    const CONDITIONS = new Set(['b', 'c', 'f', 'foxy', 'foxyPhase', 'night', 'lang', 'hour', 'power', 'flag', 'notFlag']);
    const EFFECTS = new Set(['playSound', 'flag', 'unflag', 'event']);
    const presets = (typeof VIDEO_NOISE !== 'undefined' ? VIDEO_NOISE.presets : {}) || {};
    const soundIds = typeof gameSounds !== 'undefined' ? new Set(gameSounds.map(s => s.id)) : null;

    const checkWhen = (where, when) => Object.keys(when || {}).forEach(key => {
      if (!CONDITIONS.has(key)) report(`${where} : condition "${key}" inconnue.`);
    });
    const checkPreset = (where, name) => {
      if (name && !presets[name]) report(`${where} : preset de bruit "${name}" absent de video_noise.json.`);
    };

    (typeof cameras !== 'undefined' ? cameras : []).forEach(camera => {
      // Le bureau (safe) figure dans `cameras` mais n'est pas filmé.
      if (camera.id === 'safe') return;
      if (!CAMERA_SCENES[camera.id]) report(`Caméra ${camera.id} : aucune scène dans camera_scenes.json.`);
    });

    Object.entries(CAMERA_SCENES).forEach(([cameraId, scene]) => {
      const where = `Scène ${cameraId}`;
      const room = typeof roomsArray !== 'undefined' ? roomsArray.find(r => r.cameraId === cameraId) : null;
      if (!room) report(`${where} : aucune salle de rooms_config.json n'a cette caméra.`);

      checkPreset(where, scene.noise?.preset);
      Object.entries(scene.transitions || {}).forEach(([kind, t]) => checkPreset(`${where}, transition ${kind}`, t?.noise));

      (scene.layers || []).forEach((layer, index) => {
        const layerWhere = `${where}, calque ${layer.id || index}`;
        if (!LAYER_TYPES.has(layer.type)) report(`${layerWhere} : type "${layer.type}" inconnu.`);
        checkWhen(layerWhere, layer.when);
        if (layer.type === 'image' && layer.states) {
          layer.states.forEach(state => checkWhen(layerWhere, state.when));
          if (layer.states[layer.states.length - 1]?.when) {
            report(`${layerWhere} : le dernier état a une condition ; sans état par défaut, la salle peut rester noire.`);
          }
        }
        if ((layer.type === 'anim' || layer.type === 'overlay') && !layer.src) report(`${layerWhere} : src manquant.`);
        if (layer.type === 'atlas' && !Array.isArray(layer.sprites)) report(`${layerWhere} : liste "sprites" manquante.`);
      });

      (scene.ambience || []).forEach((item, index) => {
        const itemWhere = `${where}, ambiance ${index} (${item.type})`;
        if (!['sway', 'glow', 'dim', 'sparkle', 'dust'].includes(item.type)) report(`${itemWhere} : type inconnu.`);
        if ((item.type === 'sway' || item.type === 'dust') && ![item.x, item.y, item.w, item.h].every(Number.isFinite)) {
          report(`${itemWhere} : zone incomplète (x, y, w, h).`);
        }
        if (item.type === 'glow' && ![item.x, item.y].every(Number.isFinite)) report(`${itemWhere} : position x, y manquante.`);
        if (item.type === 'sparkle' && !Array.isArray(item.points)) report(`${itemWhere} : liste "points" manquante.`);
      });

      (scene.actions || []).forEach(action => {
        const actionWhere = `${where}, action ${action.id}`;
        checkWhen(actionWhere, action.when);
        const zone = action.zone || {};
        if (![zone.x, zone.y, zone.w, zone.h].every(Number.isFinite)) report(`${actionWhere} : zone incomplète (x, y, w, h).`);
        [].concat(action.do || []).forEach(effect => {
          const [verb, argument] = [effect.slice(0, effect.indexOf(':')), effect.slice(effect.indexOf(':') + 1)];
          if (!EFFECTS.has(verb)) report(`${actionWhere} : effet "${effect}" inconnu.`);
          if (verb === 'playSound' && soundIds && !soundIds.has(argument)) report(`${actionWhere} : son "${argument}" introuvable.`);
          if (verb === 'event' && typeof RANDOM_EVENTS !== 'undefined' && !RANDOM_EVENTS[argument]) report(`${actionWhere} : événement "${argument}" inconnu.`);
        });
      });
    });
  }

  if (issues.length > 0) {
    console.warn(`[ConfigValidator] ${issues.length} incohérence(s) détectée(s) dans la configuration :`);
    issues.forEach(issue => console.warn(`  - ${issue}`));
  } else {
    console.log('[ConfigValidator] Configuration cohérente, aucune incohérence détectée.');
  }

})();
