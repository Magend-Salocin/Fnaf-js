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

function openInfoComputerPanel() {
  if (gameEnd) return;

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

  

  // pointermove : survol à la souris, glisser au doigt (tactile). Un simple
  // toucher n'émet pas de pointermove : pointerdown oriente aussi le regard.
  document.addEventListener('pointermove', handleOfficeMouseLook);
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') handleOfficeMouseLook(event);
  });

  /*Objets cliquables du bureau (poste de radio...)*/
  document.addEventListener('pointermove', handleOfficeHotspotPointerMove);
  document.addEventListener('mouseleave', handleOfficeHotspotPointerLeave);
  canvas.addEventListener('click', (event) => handleOfficeHotspotClick(event.clientX, event.clientY));

  /*Debug*/
  setupDebugEventListeners();
}