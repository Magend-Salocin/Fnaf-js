// Au doigt, pas de réglage du son : le volume du téléphone suffit, le jeu
// garde son volume d'usine.
if (!TouchControls.isTouchUi) _loadAudioMixerState();
_syncMixerUI();

// Dans la boucle gameLoop, ajoute :
function triggerRandomEvents() {
  // Exemple : Déclencher un événement aléatoire dans l'entrée (room.id === 1)
  if (Math.random() < 0.002) { // 0.2% de chance par frame
    activeEvents[1] = {
      type: 'event',
      frameCount: 120, // 2 secondes à 60 FPS
      currentFrame: 0,
      imageIndex: Math.floor(Math.random() * loadedRoomImages[1].events.length)
    };
  }

  // Gestion des événements en cours
  for (const roomId in activeEvents) {
    const event = activeEvents[roomId];
    event.currentFrame++;
    if (event.currentFrame >= event.frameCount) {
      delete activeEvents[roomId];
    }
  }
}


// Boucle de jeu
function gameLoop() {

    if (!gameEnd) {
      drainPowerByUsage(1 / 60);
      updatePowerDisplay();
      updateThreatAmbience(1 / 60);
      updateFanFlutter(1 / 60);
      if (typeof RandomEvents !== 'undefined') {
        // Déclencheurs "Silence" et "Heure" : évalués quelle que soit la vue.
        RandomEvents.updateGlobal(1 / 60);
      }
    }

    if(!gameEnd){
      updateCameraLogic();
    }

    // Le jeu est terminé (jumpscare / game over) : on fige entièrement
    // l'horloge et l'affichage du tour, plutôt que de continuer à les
    // mettre à jour en arrière-plan derrière l'écran de fin.
    if (gameEnd) return;

    // Gestion du temps (heures:minutes)
    ticksSinceLastMinute++;
    if (ticksSinceLastMinute >= TICKS_PER_MINUTE) {
        ticksSinceLastMinute = 0;
        gameTime.minutes++;
        minutesSinceLastTurn++; // Incrémente le compteur de minutes depuis le dernier tour

        tryPlayRareAmbientSound(); // Tirage du son d'ambiance rare

        // Vérifie si 5 minutes se sont écoulées (tour de jeu)
        if (minutesSinceLastTurn >= MINUTES_PER_TURN) {
            minutesSinceLastTurn = 0;
            currentTurn++;
            // console.log(`=== Tour ${currentTurn} (${formatGameTime(gameTime)}) ===`);

            if(!gameEnd){
              onNewTurn(currentTurn); // Appelle la fonction pour gérer le tour
            }
        }else{
          //Pour chaque minute
          if(!gameEnd){
            animatronics.forEach(animatronic => animatronic.attack());
          }
        }

        // Vérifie si l'heure est 6AM
        if (endGameAt6AM() && !gameWin) {
            return; // Arrête la boucle si la partie est terminée
        }

        if(power < 1 && !gameEnd){
           gameEnd=true;
           transitionEndNightFreddy();
        }

        if (gameTime.minutes >= MINUTES_PER_HOUR) {
            gameTime.minutes = 0;
            gameTime.hours = (gameTime.hours + 1) % 24;
        }
    }

    drawGameTime(); // Affiche l'heure dans #time-status
    DebugDrawCurrentTurn(); // Affiche le tour actuel dans le debug panel
}


/**
 * Boucle d'affichage : dessine la vue active à chaque image de l'écran.
 * La logique de jeu reste dans gameLoop(), à pas fixe. Arrêtée en fin de
 * partie : les écrans de fin (jumpscares, 6 h) se dessinent eux-mêmes et ne
 * doivent pas être recouverts par le bureau. Le navigateur la suspend quand
 * la page est cachée.
 */
let renderFrameId = null;

function renderFrame() {
  if (gameEnd) {
    renderFrameId = null;
    return;
  }
  renderActiveView();
  renderFrameId = requestAnimationFrame(renderFrame);
}

function startRenderLoop() {
  if (renderFrameId === null) renderFrameId = requestAnimationFrame(renderFrame);
}

/*
 * Gère les actions à effectuer à chaque nouveau tour
 * @param {number} turn - Numéro du tour actuel
 */
function onNewTurn(currentTurn) {
  if(isVocalEnd) {
    animatronics.forEach(animatronic => animatronic.move());
  }
}

/*
 * Le canvas est fixé sur tout l'écran (style.css, #gameCanvas) : on cale sa
 * résolution sur la taille où il est réellement affiché. innerHeight peut
 * être en retard sur iPhone (rotation, lancement depuis l'écran d'accueil)
 * et laissait une bande noire en haut.
 */
function resizeCanvas() {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
}

// iOS publie la nouvelle taille un peu après la rotation : on remesure
// encore une fois une fois l'écran stabilisé.
window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 350));
window.visualViewport?.addEventListener('resize', resizeCanvas);

/** Libellé du bouton de retour à l'écran titre, dans la langue choisie. */
function titleButtonText(key, fallback) {
    return window.FNAF_TRANSLATIONS?.[window.selectedLanguage]?.panels?.[key] || fallback;
}

let titleConfirmTimer = null;

function resetTitleButton() {
    clearTimeout(titleConfirmTimer);
    const button = document.getElementById('title-btn');
    if (!button) return;
    button.classList.remove('title-btn-confirm');
    button.setAttribute('aria-label', titleButtonText('titleButton', 'MENU'));
    document.getElementById('title-btn-text').textContent = '';
}

/**
 * Retour à l'écran titre pour relancer une partie. Un premier toucher
 * demande confirmation (3 s), pour qu'un geste accidentel ne coupe pas la
 * nuit. Le rechargement repart d'un état propre, comme au lancement, et
 * passe chercher une nouvelle version au passage.
 */
function returnToTitle() {
    const button = document.getElementById('title-btn');
    // Hors nuit (bureau des archives), rien à perdre : pas de confirmation.
    if (!Archives.isActive() && !button.classList.contains('title-btn-confirm')) {
        button.classList.add('title-btn-confirm');
        document.getElementById('title-btn-text').textContent = titleButtonText('titleConfirm', 'CONFIRM?');
        titleConfirmTimer = setTimeout(resetTitleButton, 3000);
        return;
    }
    location.reload();
}

function Start(){
    hideAppVersion();
    resetTitleButton();
    // Une mise à jour trouvée en pleine partie attend le prochain lancement (offline_mode.js).
    document.documentElement.classList.add('game-launched');
    document.getElementById('start-screen').classList.add('display-0');
    document.querySelector('.preloader').classList.remove('display-0', 'display-1')
    document.querySelector('.transition').classList.remove('display-0', 'display-1')
   
    transitionScreen(_night);
}

function gamestart(){
    // Appelle la fonction au chargement et au redimensionnement de la fenêtre
    window.addEventListener('load', resizeCanvas);
    window.addEventListener('resize', resizeCanvas);

    setupEventListeners();

    // Démarre la nuit courante avec une réinitialisation complète
    startNight(_night);

    resizeCanvas();

    // Démarre le compteur d'heures (1 tick = 1/60s)
    hourInterval = setInterval(() => {
        // La gestion des heures est déjà dans gameLoop, donc cet intervalle n'est pas nécessaire.
        // On peut le supprimer ou l'utiliser pour d'autres mises à jour moins fréquentes.
    }, 1000/60);
}