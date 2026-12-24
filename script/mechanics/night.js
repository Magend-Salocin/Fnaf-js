/**
 * Représente une nuit de jeu.
 */
class Night {

  /**
     * @param {number} nightNumber Numéro de la nuit (1 à MAX_NIGHT)
     */
    constructor(nightNumber) {
      this.nightNumber = nightNumber;
      this.phoneCallTimeoutId = null;
      this.phoneCallActive = false;
      this.phoneCallSoundId = null;
    }

    /**
     * private
     * 
     * Retourne la configuration d'agressivité
     * des animatroniques pour cette nuit.
     *
     * @returns {Object}
     */
    getDifficultyConfig() {
      return NIGHT_AI_LEVELS[this.nightNumber];
    }

    /**
     * private
     *   
     * Applique les niveaux d'agressivité
     * aux animatroniques.
     */
    applyAnimatronicDifficulty() {
      const difficultyConfig = this.getDifficultyConfig();

      freddy.setAggression(difficultyConfig.freddy);
      bonnie.setAggression(difficultyConfig.bonnie);
      chica.setAggression(difficultyConfig.chica);
      foxy.setAggression(difficultyConfig.foxy);
    }

    /**
     * private
     * 
     * Réinitialise tous les animatroniques
     * dans leur salle de départ.
     */
    resetAnimatronics() {
        clearRoomsState();

        animatronics.forEach(animatronic => {

            animatronic.resetForNight();

            const startRoomKey =
                animatronic.getRoomKey(animatronic.startRoomId);

            if (!startRoomKey || !rooms[startRoomKey]) {
                return;
            }

            rooms[startRoomKey][animatronic.getKey()] = 1;
            rooms[startRoomKey].occupy = 1;
        });

        animatronics.forEach(animatronic => {
            animatronic.draw();
        });
    }

    /**
     * private  
     * 
     * Callback appelée lorsque le message du Phone Guy est terminé.
     */
    onPhoneCallFinished() {

      if(_night !== this.nightNumber) return;


      this.resetAnimatronics();
      this.applyAnimatronicDifficulty();

      isVocalEnd = true;
    }

    /**
     * ND
     * 
     * Indique si le message vocal est terminé.
     *
     * @returns {boolean}
     */
    isPhoneCallFinished() {
        return isVocalEnd;
    }

    isPhoneCallActive() {
      return this.phoneCallActive;
    }

    /**
     * private
     *
     * Retourne l'id du message du Phone Guy de la nuit, dans la langue
     * choisie (les appels anglais portent le suffixe `_en`).
     *
     * @returns {string}
     */
    getPhoneCallSoundId() {
        const lang = window.selectedLanguage || window.FNAF_DEFAULT_LANGUAGE || 'fr';
        // Nuit 5 : l'appel de Cassidy remplace celui de FNAF 1. Pas encore de version anglaise.
        if (this.nightNumber === 5 && lang !== 'en') {
            return `call_5_cassidy_${this.getNight5CallVersion()}`;
        }
        const suffix = lang === 'en' ? '_en' : '';
        return `call_${this.nightNumber}${suffix}`;
    }

    /**
     * private
     *
     * Version de l'appel de Cassidy : 'a' Conviction, 'b' Doute, 'c' Reconnaissance
     * (cf. .github/Projet/Next/Appel_Nuit5.md).
     *
     * Provisoire : tant que les chaînes de découverte et l'écran de correction
     * n'existent pas, l'avancée de l'enquête est estimée par la part des
     * cassettes débloquées, ramenée aux 20 maillons prévus. Seuils : moins de
     * 8 maillons, A ; de 8 à 14, B ; 15 et plus, C.
     * Pour tester une version : window.FORCE_NIGHT5_CALL = 'c' dans les DevTools.
     *
     * @returns {'a'|'b'|'c'}
     */
    getNight5CallVersion() {
        if (['a', 'b', 'c'].includes(window.FORCE_NIGHT5_CALL)) {
            return window.FORCE_NIGHT5_CALL;
        }
        const total = TAPES_LIBRARY.length || 1;
        const links = Math.round((Collectibles.getUnlockedTapes().length / total) * 20);
        const version = links >= 15 ? 'c' : links >= 8 ? 'b' : 'a';
        console.log(`[Night] Appel de Cassidy : version ${version.toUpperCase()} (${links} maillons estimés sur 20)`);
        return version;
    }

    /**
     * private
     *
     * Retourne la durée du message vocal en millisecondes : celle du
     * fichier joué si elle est connue, sinon la durée de référence de la
     * nuit (calée sur les appels anglais, les plus longs).
     *
     * @param {number} durationSeconds - Durée du fichier, NaN si inconnue.
     * @returns {number}
     */
    getPhoneCallDuration(durationSeconds) {

        if (Number.isFinite(durationSeconds)) {
            return durationSeconds * 1000;
        }

        switch (this.nightNumber) {
            case 1: return 206000;
            case 2: return 103000;
            case 3: return 75000;
            case 4: return 65000;
            case 5: return 37000;
            default: return 0;
        }
    }

    /**
     * Joue le message du Phone Guy associé à la nuit courante.
     */
    playPhoneCall() {

        // Mémorisé pour que stopPhoneCall() coupe le bon fichier.
        this.phoneCallSoundId = this.getPhoneCallSoundId();
        const soundExists = hasSound(this.phoneCallSoundId);

        this.phoneCallActive = true;

        if (soundExists) {
            playSound(this.phoneCallSoundId);
        }

        clearTimeout(this.phoneCallTimeoutId);
        this.phoneCallTimeoutId = setTimeout(() => {
          this.finishPhoneCall();
        }, this.getPhoneCallDuration(soundExists ? getSoundDuration(this.phoneCallSoundId) : NaN));
    }

    /**
     * Arrête le message du Phone Guy et déclenche la fin de l'appel.
     */
    stopPhoneCall() {

      if (!this.phoneCallActive) {
        return;
      }

      if (hasSound(this.phoneCallSoundId)) {
          stopSound(this.phoneCallSoundId);
      }

      this.finishPhoneCall();
    }

    /**
     * Termine l'appel téléphonique et déclenche le callback de fin d'appel.
     */
    finishPhoneCall() {
        if (!this.phoneCallActive) {
            return;
        }

        this.phoneCallActive = false;
        clearTimeout(this.phoneCallTimeoutId);
        this.phoneCallTimeoutId = null;
        this.onPhoneCallFinished();
    }
}
/**
 * Raccroche l'appel en cours. Declenche par le telephone du bureau
 * (cf. OFFICE_HOTSPOT_ACTIONS dans office_hotspot.js).
 * @returns {void}
 */
function hangupPhoneFromPanel() {
  if (!currentNight || typeof currentNight.stopPhoneCall !== 'function') {
    return;
  }

  currentNight.stopPhoneCall();
}

/**
  * Démarre la nuit spécifiée, réinitialise l'état du jeu et lance la boucle de jeu.   
 * @param {number} nightNumber - Numéro de la nuit à démarrer (1 à MAX_NIGHT)
 * @returns {void}
 */
function startNight(nightNumber) {

  _night = nightNumber;
  currentNight = new Night(nightNumber);

  currentNight.resetAnimatronics();
  SceneEngine.resetFlags(); // drapeaux posés par les scènes de caméra

  gameWin = false;
  gameEnd = false;
  power = 100;
  currentPowerUsageLevel = POWER_SYSTEM.BASE_USAGE;
  POWER_DISPLAY_CACHE.value = null;
  POWER_DISPLAY_CACHE.usage = null;
  POWER_DISPLAY_CACHE.lang = null;

  resetTimeState();
  resetOfficeState();
  resetCameraState();
  if (typeof RandomEvents !== 'undefined') {
    RandomEvents.resetForNewNight(); // Réinitialise l'état des événements aléatoires
  }
  if (typeof TapeScene !== 'undefined') {
    TapeScene.reset(); // Éjecte toute cassette en cours et referme le lecteur
  }

  updatePowerDisplay();

  stopAllSounds();
  resetThreatAmbience();
  resetRareAmbientSound();
  startAmbientSounds();
  currentNight.playPhoneCall();

  if (gameLoopInterval) {
    clearInterval(gameLoopInterval);
  }
  gameLoopInterval = setInterval(gameLoop, 1000 / 60);
  startRenderLoop();

  console.log(`Nuit ${_night} commencée.`);
}

/**
 * Réinitialise l'état du bureau, y compris les portes, les lumières et la direction de regard.
 */
function resetOfficeState() {
  activeView = 'office';
  activeCamera = '0';
  lastActiveCamera = '1a';
  isUsingCamera = false;

  officeLookDirection = 'center';
  officeLookTargetDirection = 'center';
  officeLookCurrentOffset = OFFICE_LOOK_POSITIONS.center;
  officeLookTargetOffset = OFFICE_LOOK_POSITIONS.center;
  officeLookIsMoving = false;

  document.getElementById('cameraLayout').style.display = 'none';

  doors.left.isClosed = false;
  doors.left.value = 0;
  doors.right.isClosed = false;
  doors.right.value = 0;

  leftLight.value = 0;
  leftLight.on = false;
  rightLight.value = 0;
  rightLight.on = false;
  leftLight.disabled = false;
  rightLight.disabled = false;

  document.getElementById('left-door').src = 'images/_doors/left_door_0.gif';
  document.getElementById('right-door').src = 'images/_doors/right_door_0.gif';
  document.getElementById('left-switch').src = 'images/_switch_door/left_switch_door_0_light_0.png';
  document.getElementById('right-switch').src = 'images/_switch_door/right_switch_door_0_light_0.png';

  showDoors();
  updateOfficeDoorVisibility();
  updateViewDependentHud();
}

/**
 * Réinitialise l'état des caméras, en marquant toutes les caméras comme disponibles et en réinitialisant leur temps restant.
 */
function resetCameraState() {
  cameras.forEach(camera => {
    camera.isAvailable = true;
    camera.remainingTime = 0;
  });
}

/**
 * Réinitialise l'état du temps de jeu, y compris les heures, les minutes et les compteurs de ticks.
 */
function resetTimeState() {
  gameTime.hours = 0;
  gameTime.minutes = 0;
  ticksSinceLastMinute = 0;
  minutesSinceLastTurn = 0;
  currentTurn = 1;
}

/**
 * Réinitialise l'état de toutes les salles, en réinitialisant les compteurs et en mettant à jour l'affichage des caméras.
 */
function clearRoomsState() {
  Object.keys(rooms).forEach(roomKey => {
    rooms[roomKey].b = 0;
    rooms[roomKey].c = 0;
    rooms[roomKey].f = 0;
    rooms[roomKey].occupy = 0;

    const camElement = document.getElementById('cam' + roomKey);
    if (camElement) {
      camElement.style.background = '#555';
    }
  });
}

/**
 * Met fin au jeu, désactive les portes et bloque le jeu.
 */
function nightEndGame() {
  // Désactive les portes et bloque le jeu
  hideDoors();
  updateViewDependentHud();
  stopAllSounds();
  if (typeof TapeScene !== 'undefined' && TapeScene.isOpen()) {
    TapeScene.close(); // La scène ne doit pas masquer un jumpscare / écran de fin
  }
}

/**
 * Vérifie si le joueur a atteint 6 heures du matin et termine la nuit si c'est le cas.
 */
function endGameAt6AM() {
  if (gameTime.hours >= 6) {
    gameWin = true;
    gameEnd = true;
    clearInterval(gameLoopInterval);
    console.log(`Fin de la nuit ${_night} a 6AM.`);

    stopAllSounds();
    currentNight.resetAnimatronics();
    transitionEndNight(_night);
  }
  return gameWin;
}