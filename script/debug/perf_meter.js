// perf_meter.js
// Compteur de performance, activé par ?fps=1 dans l'URL (cf. phase 0 de
// .github/Projet/03 - Technique/Plan_Mobile.md). Affiche en haut à droite :
// - les images par seconde réellement affichées (requestAnimationFrame) ;
// - le temps moyen et le pire temps passé dans le tick de jeu (gameLoop),
//   logique et dessin compris, sur la dernière seconde.
// Sans le paramètre, le script ne fait rien : aucun coût en jeu.

(function setupPerfMeter() {
  if (!new URLSearchParams(location.search).has('fps')) return;

  const panel = document.createElement('div');
  panel.id = 'perf-meter';
  panel.style.cssText = [
    'position:fixed', 'top:4px', 'right:4px', 'z-index:2147483647',
    'padding:4px 8px', 'background:rgba(0,0,0,0.75)', 'color:#0f0',
    'font:14px monospace', 'pointer-events:none', 'white-space:pre'
  ].join(';');
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(panel));

  let frames = 0;
  let tickCount = 0;
  let tickTotal = 0;
  let tickWorst = 0;
  let windowStart = performance.now();

  // gameLoop est une fonction globale appelée par son nom : la remplacer sur
  // window suffit pour la chronométrer, sans toucher au code du jeu.
  function wrapGameLoop() {
    if (typeof window.gameLoop !== 'function' || window.gameLoop.isPerfWrapped) return;
    const original = window.gameLoop;
    const wrapped = function () {
      const start = performance.now();
      original.apply(this, arguments);
      const duration = performance.now() - start;
      tickCount++;
      tickTotal += duration;
      if (duration > tickWorst) tickWorst = duration;
    };
    wrapped.isPerfWrapped = true;
    window.gameLoop = wrapped;
  }

  function onFrame(now) {
    frames++;
    if (now - windowStart >= 1000) {
      const seconds = (now - windowStart) / 1000;
      const average = tickCount ? tickTotal / tickCount : 0;
      panel.textContent =
        `FPS  ${Math.round(frames / seconds)}\n` +
        `tick ${average.toFixed(2)} ms (max ${tickWorst.toFixed(1)})`;
      frames = 0;
      tickCount = 0;
      tickTotal = 0;
      tickWorst = 0;
      windowStart = now;
    }
    requestAnimationFrame(onFrame);
  }

  window.addEventListener('load', () => {
    wrapGameLoop();
    requestAnimationFrame(onFrame);
  });
})();
