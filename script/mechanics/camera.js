

const CAMERA_DEBUG_CONSTANTS = Object.freeze({
  RECHARGE_SECONDS: 5,
  AUTO_PAN_STEP: 1,
  EMPTY_ROOM_SOUND_CHANCE: 0.2
});

let lastActiveCameraId = null;

let currentSoundCamera = null;

var _pictureGif=null;

function resolveOfficeLookDirectionFromOffset(offset) {
  if (offset <= -0.33) return 'left';
  if (offset >= 0.33) return 'right';
  return 'center';
}

function setOfficeLookTargetOffset(offset) {
  if (activeView !== 'office' || gameEnd) return;

  officeLookTargetOffset = Math.max(-1, Math.min(1, offset));
  officeLookTargetDirection = resolveOfficeLookDirectionFromOffset(officeLookTargetOffset);
}

function updateOfficeLookControls() {
  const controls = document.getElementById('office-look-controls');
  if (!controls) return;

  const shouldShow = activeView === 'office' && !gameEnd;
  controls.classList.toggle('hidden', !shouldShow);
}

/**
 * Panneaux du HUD qui n'apparaissent qu'en vue camera. Dans le bureau ils
 * feraient double emploi : la batterie et la consommation se lisent sur les
 * ecrans du decor, et les cameras se levent en cliquant sur le bloc de
 * moniteurs (cf. office_hotspots.json).
 */
const CAMERA_HUD_PANEL_IDS = Object.freeze(['camera-panel', 'powerUsage', 'usage-status', 'camera-name', 'camera-quick']);

function updateCameraHudVisibility() {
  const shouldShow = activeView === 'camera' && !gameEnd;

  CAMERA_HUD_PANEL_IDS.forEach(id => {
    document.getElementById(id)?.classList.toggle('hidden', !shouldShow);
  });

  // Au doigt, le bloc de moniteurs du bureau est une cible discrète : le
  // bouton de la tablette reste affiché, au même endroit dans les deux vues.
  if (TouchControls.isTouchUi && !gameEnd) {
    document.getElementById('camera-panel')?.classList.remove('hidden');
  }
}

/**
 * Met a jour tout ce qui depend de la vue active : les fleches de
 * panoramique n'ont de sens que dans le bureau, les panneaux du HUD qu'en
 * vue camera. Un seul point d'appel, pour qu'aucun changement de vue
 * n'oublie l'un des deux.
 */
function updateViewDependentHud() {
  updateOfficeLookControls();
  updateCameraHudVisibility();
}

function setOfficeLookDirection(direction) {
  if (!OFFICE_LOOK_POSITIONS.hasOwnProperty(direction)) return;
  setOfficeLookTargetOffset(OFFICE_LOOK_POSITIONS[direction]);
}

function shiftOfficeLook(step) {
  if (activeView !== 'office' || gameEnd || officeLookIsMoving) return;

  const directionOrder = ['left', 'center', 'right'];
  const currentIndex = directionOrder.indexOf(officeLookDirection);
  if (currentIndex < 0) return;

  const nextIndex = Math.max(0, Math.min(directionOrder.length - 1, currentIndex + step));
  setOfficeLookDirection(directionOrder[nextIndex]);
}

/** Instant du dernier pas de l'animation du regard, en ms. */
let officeLookLastUpdate = null;

function updateOfficeLookAnimation() {
  const previousDirection = officeLookDirection;
  const previousMoving = officeLookIsMoving;
  const delta = officeLookTargetOffset - officeLookCurrentOffset;
  const isMovingNow = Math.abs(delta) > 0.004;

  // Rapprochement de 12 % de l'écart par 1/60 s, quel que soit le rythme
  // d'affichage (60 ou 120 images par seconde).
  const now = performance.now();
  const elapsed = officeLookLastUpdate === null ? 1 / 60 : Math.min(0.1, (now - officeLookLastUpdate) / 1000);
  officeLookLastUpdate = now;

  if (isMovingNow) {
    officeLookCurrentOffset += delta * (1 - Math.pow(1 - 0.12, elapsed * 60));
  } else {
    officeLookCurrentOffset = officeLookTargetOffset;
  }

  officeLookDirection = resolveOfficeLookDirectionFromOffset(officeLookCurrentOffset);
  officeLookIsMoving = isMovingNow;

  syncOfficeDoorAnchors();

  if (previousDirection !== officeLookDirection || previousMoving !== officeLookIsMoving) {
    updateOfficeDoorVisibility();
    updateViewDependentHud();
  }
}

/**
 * Derniere valeur ecrite dans le panneau du flux camera, pour ne toucher au
 * DOM que lorsque le texte change et non a chaque frame.
 */
let lastCameraNameSignature = null;

/**
 * Force la reecriture du panneau du flux camera a la prochaine frame. Appele
 * par applyLanguage() quand les libelles changent de langue.
 */
function resetCameraNameDisplay() {
  lastCameraNameSignature = null;
}

/**
 * Met a jour le panneau qui affiche la camera observee et son etat.
 * @param {Object} camera - Camera actuellement affichee
 * @param {boolean} isRecharging - true quand la camera est en recharge
 */
function updateCameraNameDisplay(camera, isRecharging) {
  const valueEl = document.getElementById('camera-name-value');
  const statusEl = document.getElementById('camera-name-status');
  if (!valueEl || !statusEl) return;

  const panels = translations[selectedLanguage]?.panels || {};
  const name = camera?.name ?? '—';
  const status = isRecharging
    ? (panels.cameraFeedRecharge || 'RECHARGE')
    : (panels.cameraFeedLive || 'EN DIRECT');
  const signature = name + '|' + status;
  if (signature === lastCameraNameSignature) return;

  lastCameraNameSignature = signature;
  valueEl.textContent = name;
  statusEl.textContent = status;
  statusEl.classList.toggle('camera-name-status-recharge', isRecharging);
}

function updateCameraPanelState(isOpen) {
  const panel = document.getElementById('camera-panel');
  const statusEl = document.getElementById('camera-panel-status');
  const footerEl = document.getElementById('camera-panel-footer');

  if (!panel || !statusEl || !footerEl) {
    return;
  }

  const lang = window.selectedLanguage || window.FNAF_DEFAULT_LANGUAGE || 'fr';
  const allTranslations = window.FNAF_TRANSLATIONS || {};
  const t = allTranslations[lang] || allTranslations[window.FNAF_DEFAULT_LANGUAGE] || {};
  const onlineLabel = t.panels?.cameraOnline || 'ONLINE';
  const closeLabel = t.panels?.cameraFooterClose || 'CLICK TO CLOSE';
  const readyLabel = t.panels?.cameraStatus || 'READY';
  const openLabel = t.panels?.cameraFooter || 'CLICK TO OPEN';

  if (isOpen) {
    panel.classList.remove('camera-closing');
    panel.classList.add('camera-open');
    statusEl.textContent = onlineLabel;
    footerEl.textContent = closeLabel;
    return;
  }

  panel.classList.remove('camera-open');
  panel.classList.add('camera-closing');
  statusEl.textContent = readyLabel;
  footerEl.textContent = openLabel;

  setTimeout(() => {
    panel.classList.remove('camera-closing');
  }, 350);
}

/**
 * Basculer l'affichage de la caméra (ouvrir/fermer)
 */
function showCloseCamera(){
  if (gameEnd) return;

  const cameraLayout = document.getElementById('cameraLayout');
  // Inverse l'affichage de la caméra
  const willOpen = cameraLayout.style.display !== 'block';
  cameraLayout.style.display = willOpen ? 'block' : 'none';

  if (!willOpen) {
    activeView = 'office'; // Retour à la vue du bureau
    cameraDown(); // Animation de descente de la caméra
    lastActiveCamera = activeCamera; // Sauvegarde la dernière caméra active
    activeCamera = 0; // Désactive la caméra
    playSound("camera_put_down"); // Joue le son de descente de caméra
    stopSound("camera_static"); // Coupe le souffle statique de la tablette
    updateCameraPanelState(false);
  } else {
    hideDoors();
    updateViewDependentHud();
    playSound("camera_toggle"); // Joue le son de basculement de caméra
    // Souffle statique continu tant que la tablette est levée : il sert de
    // masque sonore et signale au joueur que les caméras consomment.
    playSoundLoop("camera_static");
    cameraUp(); // Animation de montée de la caméra
    updateCameraPanelState(true);
  }
}

/**
 * Activer une caméra spécifique
 * @param {string} cameraId - L'identifiant de la caméra à activer
 */
/** Met en surbrillance sur le plan la caméra regardée (#cam1a, #cam3...). */
function highlightMapCamera(cameraId) {
  document.querySelectorAll('#cameraLayout .camera').forEach(element => {
    element.classList.toggle('active', element.id === `cam${cameraId}`);
  });
}

function activateCamera(cameraId) {
  const camera = cameras.find(c => c.id === cameraId);
  if (camera && camera.isAvailable && power > 0) {
      activeView = 'camera'; // Passe en vue caméra
    updateOfficeDoorVisibility();
    updateViewDependentHud();
    activeCamera = cameraId; // Définit la caméra active
    highlightMapCamera(cameraId);
    TouchControls.onCameraChanged(cameraId);
    if (typeof RandomEvents !== 'undefined') {
      RandomEvents.notifyCameraSwitch(cameraId); // Notifie du changement de caméra
    }
    
    // Si la caméra change, joue un son ambiant
    if (lastActiveCameraId !== cameraId) {
      CameraPlaysound(cameraId);
      lastActiveCameraId = activeCamera;
    }

    cameraUsageTimer = camera.maxUsageTime; // Réinitialise le timer d'utilisation
    updatePowerDisplay(); // Met à jour l'affichage de l'énergie
    playSound("camera_cycle"); // Joue le son de changement de caméra
    isUsingCamera = true; // Indique que la caméra est en cours d'utilisation
  }
}


/**
 * Caméra affichée et sa salle, ou null hors vue caméra.
 * @returns {{camera: Object, room: Object}|null}
 */
function getWatchedCameraAndRoom() {
  if (activeView !== 'camera') return null;
  const camera = cameras.find(c => c.id === activeCamera);
  const room = camera && roomsArray.find(r => r.id === camera.roomId);
  return room ? { camera, room } : null;
}

/**
 * Logique de la vue caméra, à pas fixe (1/60 s), appelée par gameLoop() :
 * événements aléatoires, panoramique, temps d'utilisation et recharge. Ne
 * dessine rien : cf. renderActiveView().
 */
function updateCameraLogic() {
  const watched = getWatchedCameraAndRoom();
  if (!watched) return;
  const { camera, room } = watched;

  // Met à jour les événements aléatoires
  if (typeof RandomEvents !== 'undefined') {
    RandomEvents.update(1/60, camera, room);
  }

  // Mise à jour de room.cameraOffset en fonction des touches
  if (isPanningLeft && room.cameraOffset > 0) {
    room.cameraOffset -= panSpeed;
  }
  if (isPanningRight && room.cameraOffset < room.maxCameraOffset) {
    room.cameraOffset += panSpeed;
  }

  room.cameraOffset = Math.max(0, Math.min(room.cameraOffset, room.maxCameraOffset));

  // Panoramique automatique (va-et-vient)
  const nextOffset = room.cameraOffset + (autoPanDirection * CAMERA_DEBUG_CONSTANTS.AUTO_PAN_STEP);
  if (nextOffset <= 0) {
    room.cameraOffset = 0;
    autoPanDirection = 1;
  } else if (nextOffset >= room.maxCameraOffset) {
    room.cameraOffset = room.maxCameraOffset;
    autoPanDirection = -1;
  } else {
    room.cameraOffset = nextOffset;
  }

  if (isUsingCamera) {
    cameraUsageTimer -= 1/60;
    if (cameraUsageTimer <= 0) {
      camera.isAvailable = false;// Désactive la caméra
      camera.remainingTime = CAMERA_DEBUG_CONSTANTS.RECHARGE_SECONDS;// Temps de recharge
      isUsingCamera = false;
    }
  } else {
    camera.remainingTime -= 1/60;
    if (camera.remainingTime <= 0) {
      camera.isAvailable = true;// Réactive la caméra
      cameraUsageTimer = camera.maxUsageTime;
      isUsingCamera = true;
    }
  }
  updateCameraNameDisplay(camera, !isUsingCamera);
}

/**
 * Dessine la vue active, une fois par image affichée (requestAnimationFrame,
 * cf. startRenderLoop()). Le bureau est dessiné sur le canvas ; la vue
 * caméra est une scène DOM posée dessus (script/core/scene_engine.js).
 */
function renderActiveView() {
  if (activeView === 'office') {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawOfficeView(ctx);
    return;
  }

  const watched = getWatchedCameraAndRoom();
  if (!watched) return;
  const { camera, room } = watched;
  SceneEngine.render(activeCamera, room.cameraOffset, !isUsingCamera, camera.remainingTime);
}

/**
 * Animation de montée de la caméra
 */
function cameraUp() {
    const img = document.querySelector('#camera-bg2 img');
    img.src = 'images/_cam/camera_mode_1.gif';
    img.classList.toggle('display-1');

    camTimeout = setTimeout(() => {
        hideDoors();
      updateViewDependentHud();
        img.classList.remove('display-0', 'display-1');
        img.classList.add('display-0');
         
        // Active la dernière caméra utilisée            
        activateCamera(lastActiveCamera);
        
        // Joue le son de basculement
        playSound("camera_toggle"); 
    }, 500);
}

/**
 * Animation de descente de la caméra
 */
function cameraDown() {
    const img = document.querySelector('#camera-bg2 img');
    img.classList.remove('display-0', 'display-1');
    img.classList.add('display-1');
    img.src = 'images/_cam/camera_mode_0.gif';
    showDoors();
    updateViewDependentHud();
    
    // Arrête le son en cours
    stopSound(currentSoundCamera);
    camTimeout = setTimeout(() => {
        img.classList.remove('display-0', 'display-1');
        img.classList.add('display-0');
    }, 500);
}

/**
 * Joue un son aléatoire en fonction de la présence ou non d'un animatronic dans la pièce.
 * @param {string} cameraId - L'identifiant de la caméra associée à la pièce.
 */
function CameraPlaysound(cameraId) {

    stopSound(currentSoundCamera);

    // Vérifie la présence d'un animatronic dans la pièce
    const isAnimatronicPresent = isAnimatronicInRoom(cameraId);
    const room = roomsArray.find(r => r.cameraId === cameraId);
    let randomSound = null;

    if(isAnimatronicPresent && room.name === "Kitchen"){
      const possibleSoundsWithAnimatronic = ["kitchen_b", "kitchen_c", "kitchen_f", "kitchen_drawer"];
      randomSound = possibleSoundsWithAnimatronic[Math.floor(Math.random() * possibleSoundsWithAnimatronic.length)];
    }

    // Chanson pirate tant que Foxy n'a pas quitté Pirate Cove. Soumise à la
    // même probabilité que les autres sons d'ambiance : le joueur surveille
    // cette caméra en permanence, la jouer à chaque coup d'œil la userait.
    if(!randomSound && room.name === "Pirate Cove" && isFoxyInPirateCove()
       && Math.random() < CAMERA_DEBUG_CONSTANTS.EMPTY_ROOM_SOUND_CHANCE){
      randomSound = "pirate_song";
    }

    // Son d'ambiance aléatoire sur la pièce observée : une respiration ou un
    // murmure si un animatronic s'y trouve, un rire lointain sinon. Ne
    // remplace pas le son de cuisine, qui reste prioritaire quand il a été
    // tiré juste au-dessus.
    if(!randomSound && Math.random() < CAMERA_DEBUG_CONSTANTS.EMPTY_ROOM_SOUND_CHANCE){
      const possibleAmbientSounds = isAnimatronicPresent
        ? ["breath_1", "breath_2", "breath_3", "breath_4", "whispering", "robot_voice", "garble_1", "garble_2", "garble_3"]
        : ["laugh_girl1", "laugh_girl1d", "laugh_girl2d", "laugh_girl8d"];
      randomSound = possibleAmbientSounds[Math.floor(Math.random() * possibleAmbientSounds.length)];
    }

    if(randomSound){
      currentSoundCamera = randomSound;
      playSound(randomSound);
    }
  }

/**
 * Efface la vue du bureau : plus aucune image de bureau n'est affichée, le
 * canvas est repeint en noir. Appelé en fin de nuit (cf. transitionEndNight()
 * dans script/app/render.js) pour que le bureau ne réapparaisse pas derrière
 * l'écran des journaux et les fondus.
 */
function clearOfficeView(){
  // L'écran de victoire (5_to_6.gif) n'est pas dessiné sur le canvas : showGif()
  // le pose dans <img id="gameCanvasGif"> et masque le canvas. Il faut donc
  // masquer ce <img> et repeindre le canvas, sinon l'image reste à l'écran
  // derrière les scènes qui suivent la fin de la nuit.
  hideGif();
  hideOfficeAnimations();
  _pictureGif = null;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

/**
 * Dessine la vue du bureau en utilisant une clé d'image spécifique
 * @param {string} officeImageKey - Clé de l'image du bureau à afficher
 */
function drawOfficeViewByPicture(officeImageKey){
  if (loadedTheOfficeImages[officeImageKey] && loadedTheOfficeImages[officeImageKey].complete) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);	
    activeView = 'office';
    updateOfficeDoorVisibility();
    updateViewDependentHud();
    drawOfficeView(ctx,officeImageKey);
  }
}

/**
 * Dessine la vue du bureau
 * @param {CanvasRenderingContext2D} ctx - Contexte de dessin
 * @param {string} officeImageKey - Clé de l'image du bureau à afficher (optionnel)
 */
function drawOfficeView(ctx,officeImageKey=null) {

  // Le bureau se dessine sur le canvas : la scène de caméra, posée dessus,
  // doit disparaître (retour au bureau, jumpscare, fin de nuit).
  SceneEngine.hide();

  updateOfficeLookAnimation();
  // La geometrie des objets cliquables n'est valable que pour l'image
  // effectivement dessinee plus bas : on repart de zero a chaque frame.
  clearOfficeImageLayout();

    // Choisir l'image en fonction de l'état des lumières
    if(officeImageKey == null){
      officeImageKey = getOfficeImageKey();
    }

    if (loadedTheOfficeImages[officeImageKey] && loadedTheOfficeImages[officeImageKey].complete) {
        const picture = loadedTheOfficeImages[officeImageKey];

        // Vérifie si l'image est un GIF
        if (isGif(picture)) {

            hideOfficeAnimations();
            if(_pictureGif != picture){
            // Affiche le GIF à la place du canvas (canvas_gif.js)
            showGif(picture);
            _pictureGif = picture;
            }
        } else {
            // Si ce n'est pas un GIF, dessine l'image normalement
          const drawWidth = canvas.width * (1 + OFFICE_LOOK_PAN_INTENSITY);
          const drawHeight = canvas.height * 1.02;
          const maxHorizontalShift = (drawWidth - canvas.width) / 2;
          const drawX = ((canvas.width - drawWidth) / 2) - (officeLookCurrentOffset * maxHorizontalShift);
          const drawY = (canvas.height - drawHeight) / 2;

          ctx.drawImage(picture, drawX, drawY, drawWidth, drawHeight);
          drawOfficeAnimations(ctx, officeImageKey, drawX, drawY, drawWidth, drawHeight);
          drawOfficeScreens(ctx, officeImageKey, drawX, drawY, drawWidth, drawHeight);
          drawOfficeHotspots(ctx, officeImageKey, drawX, drawY, drawWidth, drawHeight);
            hideGif();
            _pictureGif = null;
        }
    } else {
        // Image du bureau pas encore chargée : on peint le fond, sinon le
        // canvas effacé par renderActiveView() resterait transparent. Dans le cas
        // normal l'image est opaque et couvre tout le canvas, la peindre
        // dessous à chaque frame ne sert à rien.
        ctx.fillStyle = 'darkgray';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

/**
 * Vérifie si un animatronic est présent dans une pièce
 * @param {string} roomKey - Clé de la pièce
 * @returns {boolean} - Vrai si un animatronic est présent
 */
function isAnimatronicInRoom(roomKey) {
    const roomData = rooms[roomKey];

    if (!roomData) return false;

    // Vérifie si au moins un animatronic est présent dans la pièce
    return roomData.b === 1 || roomData.c === 1 || roomData.f === 1 || roomData.foxy === 1;
}

/**
 * Retourne la liste des animatronics présents selon les flags roomData.
 * b -> Bonnie, c -> Chica, f -> Freddy.
 * @param {string} roomKey - Clé de la pièce
 * @returns {string[]} - Noms des animatronics présents
 */
function getAnimatronicsInRoom(roomKey) {
  const roomData = rooms[roomKey];
  if (!roomData) return [];

  const present = [];
  if (roomData.b === 1) present.push('Bonnie');
  if (roomData.c === 1) present.push('Chica');
  if (roomData.f === 1) present.push('Freddy');
  if (roomData.foxy === 1) present.push('Foxy');
  return present;
}