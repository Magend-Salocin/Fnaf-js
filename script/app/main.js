//main.js

// Chargement des scripts dans l'ordre
document.addEventListener('DOMContentLoaded',async () => {
    setupLanguageScreen();
    preloadImages(); // Précharge les images des salles
    preloadOfficeAnimations(); // Précharge les GIF animés du bureau (ventilateur...)
    if (typeof RandomEvents !== 'undefined') {
      RandomEvents.preload(); // Précharge les images des événements aléatoires
    }
});

document.addEventListener('keydown', (e) => {
  if (typeof RandomEvents !== 'undefined') {
    RandomEvents.notifyUserInput(); // Notifie de l'activité utilisateur (GAB-006)
  }
  if (activeView === 'camera') {
    if (e.key === 'ArrowLeft') isPanningLeft = true;
    if (e.key === 'ArrowRight') isPanningRight = true;
    return;
  }

  if (activeView === 'office') {
    if (e.key === 'ArrowLeft') {
      shiftOfficeLook(-1);
    }
    if (e.key === 'ArrowRight') {
      shiftOfficeLook(1);
    }
  }
});

document.addEventListener('keyup', (e) => {
  if (typeof RandomEvents !== 'undefined') {
    RandomEvents.notifyUserInput(); // Notifie de l'activité utilisateur (GAB-006)
  }
  if (e.key === 'ArrowLeft') isPanningLeft = false;
  if (e.key === 'ArrowRight') isPanningRight = false;
});

function handleOfficeMouseLook(event) {
  if (typeof RandomEvents !== 'undefined') {
    RandomEvents.notifyUserInput(); // Notifie de l'activité utilisateur (GAB-006)
  }
  if (activeView !== 'office' || gameEnd) return;
  // Un bouton du HUD (tablette, volume...) ne doit pas faire tourner le
  // regard : au doigt, le toucher passe aussi par pointerdown sur la page.
  if (event.target instanceof Element && event.target.closest('button')) return;

  const viewportWidth = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
  const pointerX = Math.max(0, Math.min(viewportWidth, event.clientX));
  const normalizedX = (pointerX / viewportWidth) * 2 - 1;
  setOfficeLookTargetOffset(normalizedX);
}

/**
 * Regard au doigt : on fait glisser le bureau comme une photo. La vue suit
 * le déplacement du doigt, pas sa position : un glisser sur 60 % de la
 * largeur de l'écran va d'un bord à l'autre. Un toucher sans glisser ne
 * tourne pas la vue (il sert aux portes, au terminal, à la radio).
 */
function setupOfficeTouchLook() {
  const DRAG_WIDTH_FOR_FULL_PAN = 0.6;
  const TAP_TOLERANCE_PX = 10;
  let drag = null;

  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    if (activeView !== 'office' || gameEnd) return;
    if (event.target instanceof Element && event.target.closest('button, .btndoorAndLight')) return;
    drag = { startX: event.clientX, startOffset: officeLookTargetOffset, moving: false };
  });

  document.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerType === 'mouse' || !event.isPrimary) return;

    const deltaX = event.clientX - drag.startX;
    if (!drag.moving && Math.abs(deltaX) < TAP_TOLERANCE_PX) return;
    drag.moving = true;

    if (typeof RandomEvents !== 'undefined') RandomEvents.notifyUserInput();
    const viewportWidth = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
    // Le regard va de -1 à 1 : une largeur de glisser vaut 2. Glisser vers
    // la droite fait apparaître la gauche du bureau.
    setOfficeLookTargetOffset(drag.startOffset - (deltaX / (viewportWidth * DRAG_WIDTH_FOR_FULL_PAN)) * 2);
  });

  const endDrag = () => { drag = null; };
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);
}

function openInfoComputerPanel() {
  if (gameEnd) return;

  if (Archives.isActive()) {
    RetroTerminal.shell({
      title: "ARCHIVES // CONSULTATION",
      intro: "Archives locales.\nSeules les entrees deja consultees sont disponibles.",
      onCommand: raw => LoreCore.handleArchiveCommand(raw),
      quickCommands: () => ['HELP', ...LoreCore.listConsultedCommands()],
      typewriterSpeed: 14,
      ambientGlitch: false
    });
    return;
  }

  RetroTerminal.shell({
      title: "ARCHIVES // ACCES NON REFERENCE",
      intro: "Connexion établie...\nTapez HELP pour les commandes publiques.",
      onCommand: raw => LoreCore.handleCommand(raw),
      quickCommands: () => LoreCore.listAvailableCommands(),
      idleEvent: () => LoreCore.idleEvent(),
      idleIntervalMs: 5000,
      typewriterSpeed: 14,
      ambientGlitch: true
  });
}

// Écouteurs d'événements
function setupEventListeners() {
  document.getElementById('cam1a').addEventListener('click', () => activateCamera("1a"));
  document.getElementById('cam1b').addEventListener('click', () => activateCamera("1b"));
  document.getElementById('cam1c').addEventListener('click', () => activateCamera("1c"));
  document.getElementById('cam2a').addEventListener('click', () => activateCamera("2a"));
  document.getElementById('cam2b').addEventListener('click', () => activateCamera("2b"));
  document.getElementById('cam3').addEventListener('click', () => activateCamera("3"));
  document.getElementById('cam4a').addEventListener('click', () => activateCamera("4a"));
  document.getElementById('cam4b').addEventListener('click', () => activateCamera("4b"));
  document.getElementById('cam5').addEventListener('click', () => activateCamera("5"));
  document.getElementById('cam6').addEventListener('click', () => activateCamera("6"));
  document.getElementById('cam7').addEventListener('click', () => activateCamera("7"));

  
  document.getElementById('camera-panel').addEventListener('click', () => showCloseCamera());
  TouchControls.buildCameraStrip();

  /*Gestion des portes*/
  // pointerdown : au doigt, click n'arrive qu'au relâché, la porte
  // semblait en retard.
  document.getElementById('left-door-toggle').addEventListener('pointerdown', () => toggleDoor('left'));
  document.getElementById('right-door-toggle').addEventListener('pointerdown', () => toggleDoor('right'));
  
  /*Gestion des lumières*/
  setupLightToggle(leftLight);
  setupLightToggle(rightLight);

  

  // Souris : le regard suit la position du pointeur. Doigt : on fait
  // glisser le bureau (setupOfficeTouchLook).
  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') handleOfficeMouseLook(event);
  });
  setupOfficeTouchLook();

  /*Objets cliquables du bureau (poste de radio...)*/
  document.addEventListener('pointermove', handleOfficeHotspotPointerMove);
  document.addEventListener('mouseleave', handleOfficeHotspotPointerLeave);
  canvas.addEventListener('click', (event) => handleOfficeHotspotClick(event.clientX, event.clientY));

  /*Debug*/
  setupDebugEventListeners();
}