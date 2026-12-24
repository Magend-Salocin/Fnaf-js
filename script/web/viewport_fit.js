// viewport_fit.js
// La page fait 1280 px de large (balise viewport de index.html) et le
// téléphone la réduit pour qu'elle tienne dans l'écran. Sur iPhone, cette
// échelle est calculée à l'ouverture : lancé en portrait puis tourné en
// paysage, le jeu gardait l'échelle du portrait et laissait une bande noire
// en haut, jusqu'à un nouvel aller-retour portrait-paysage.
// On donne donc l'échelle exacte à chaque changement d'orientation.

(() => {
  if (!matchMedia('(pointer: coarse)').matches) return;

  const PAGE_WIDTH = 1280;
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;

  function isLandscape() {
    if (screen.orientation?.type) return screen.orientation.type.startsWith('landscape');
    if (typeof window.orientation === 'number') return Math.abs(window.orientation) === 90;
    return matchMedia('(orientation: landscape)').matches;
  }

  function fitViewport() {
    // screen.width et screen.height ne suivent pas la rotation sur iPhone :
    // le grand côté est la largeur en paysage.
    const shortSide = Math.min(screen.width, screen.height);
    const longSide = Math.max(screen.width, screen.height);
    const scale = ((isLandscape() ? longSide : shortSide) / PAGE_WIDTH).toFixed(4);
    meta.setAttribute('content',
      `width=${PAGE_WIDTH}, initial-scale=${scale}, minimum-scale=${scale}, `
      + `maximum-scale=${scale}, user-scalable=no, viewport-fit=cover`);
    if (typeof resizeCanvas === 'function') setTimeout(resizeCanvas, 50);
  }

  fitViewport();
  window.addEventListener('orientationchange', () => setTimeout(fitViewport, 100));
  screen.orientation?.addEventListener('change', fitViewport);
})();
