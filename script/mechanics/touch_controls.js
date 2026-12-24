// touch_controls.js
// Commandes pour écran tactile. Sur un appareil dont le pointeur principal
// est le doigt (pointer: coarse), <html> reçoit la classe `touch-ui`, que
// style/web.css utilise pour adapter l'interface :
// - le plan des caméras, dont les boutons font environ 14 px réels sur
//   iPhone, est remplacé par une barre de caméras en bas de l'écran ;
// - le plan reste affiché en bas à droite, caméra regardée en surbrillance ;
// - le bouton de la tablette reste visible dans le bureau ;
// - le terminal et le lecteur de cassettes se ferment par un bouton du même
//   style, à la place du panneau caméra (la croix est trop petite au doigt) ;
// - le terminal propose ses commandes en boutons au lieu du clavier ;
// - les zones tactiles des portes et des lumières sont agrandies.
// À la souris, rien ne change. `?touch=1` dans l'adresse force ce mode sur
// PC, pour le tester.

const TouchControls = (() => {
  const isTouchUi = window.matchMedia('(pointer: coarse)').matches
    || new URLSearchParams(location.search).get('touch') === '1';
  const buttons = new Map();
  let closeButton = null;
  let closeAction = null;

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

  function panelText(key, fallback) {
    const lang = window.selectedLanguage || window.FNAF_DEFAULT_LANGUAGE || 'fr';
    return window.FNAF_TRANSLATIONS?.[lang]?.panels?.[key] || fallback;
  }

  /** Construit le bouton de fermeture, sur le modèle de #camera-panel. */
  function buildCloseButton() {
    closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.id = 'touch-close';
    closeButton.hidden = true;
    closeButton.innerHTML = `
      <div class="camera-panel-label"></div>
      <div class="camera-panel-row">
        <div class="camera-panel-status"></div>
        <div class="camera-led"></div>
      </div>
      <div class="camera-panel-footer"></div>`;
    // click et non pointerdown : fermer dès le contact laisserait le
    // relâché du doigt tomber sur le bureau, en dessous.
    closeButton.addEventListener('click', () => {
      const action = closeAction;
      hideCloseButton();
      action?.();
    });
    document.body.appendChild(closeButton);
  }

  /**
   * Affiche le bouton de fermeture d'une fenêtre plein écran (terminal,
   * lecteur de cassettes). Sans effet à la souris.
   * @param {string} labelKey Clé de translations.panels pour le titre
   * @param {Function} onClose Appelée au toucher
   * @param {string} [statusKey] Clé de translations.panels pour l'état
   */
  function showCloseButton(labelKey, onClose, statusKey = 'cameraOnline') {
    if (!isTouchUi) return;
    if (!closeButton) buildCloseButton();

    closeAction = onClose;
    closeButton.querySelector('.camera-panel-label').textContent = panelText(labelKey, '');
    setCloseButtonStatus(statusKey);
    closeButton.querySelector('.camera-panel-footer').textContent = panelText('touchFooterClose', 'TAP TO CLOSE');
    closeButton.hidden = false;
  }

  /** Change l'état affiché (ex. lecteur : prêt, en lecture). */
  function setCloseButtonStatus(statusKey) {
    if (!closeButton) return;
    closeButton.querySelector('.camera-panel-status').textContent = panelText(statusKey, '');
  }

  /** Masque le bouton de fermeture (la fenêtre s'est refermée autrement). */
  function hideCloseButton() {
    closeAction = null;
    if (closeButton) closeButton.hidden = true;
  }

  return {
    isTouchUi,
    panelText,
    buildCameraStrip,
    onCameraChanged,
    showCloseButton,
    setCloseButtonStatus,
    hideCloseButton
  };
})();
