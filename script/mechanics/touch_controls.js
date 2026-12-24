// touch_controls.js
// Commandes pour écran tactile. Sur un appareil dont le pointeur principal
// est le doigt (pointer: coarse), <html> reçoit la classe `touch-ui`, que
// style/web.css utilise pour adapter l'interface :
// - le plan des caméras, dont les boutons font environ 14 px réels sur
//   iPhone, est remplacé par une barre de caméras en bas de l'écran ;
// - le bouton de la tablette reste visible dans le bureau ;
// - les zones tactiles des portes et des lumières sont agrandies.
// À la souris, rien ne change.

const TouchControls = (() => {
  const isTouchUi = window.matchMedia('(pointer: coarse)').matches;
  const buttons = new Map();

  if (isTouchUi) document.documentElement.classList.add('touch-ui');

  /** Barre des caméras, construite depuis la liste des caméras du jeu. */
  function buildCameraStrip() {
    const strip = document.getElementById('camera-quick');
    if (!strip || buttons.size > 0) return;

    // Le bureau figure dans `cameras` mais n'a pas de scène : il est exclu.
    cameras.filter(camera => CAMERA_SCENES[camera.id]).forEach(camera => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'camera-quick-btn';
      button.textContent = camera.name.replace(/^cam\s*/i, '');
      button.setAttribute('aria-label', camera.name);
      // pointerdown : la caméra change dès le contact, sans attendre le
      // relâché du doigt.
      button.addEventListener('pointerdown', event => {
        event.preventDefault();
        if (typeof RandomEvents !== 'undefined') RandomEvents.notifyUserInput();
        activateCamera(camera.id);
      });
      strip.appendChild(button);
      buttons.set(camera.id, button);
    });
  }

  /** Met en évidence la caméra affichée. Appelé par activateCamera(). */
  function onCameraChanged(cameraId) {
    buttons.forEach((button, id) => button.classList.toggle('active', id === cameraId));
  }

  return {
    isTouchUi,
    buildCameraStrip,
    onCameraChanged
  };
})();
