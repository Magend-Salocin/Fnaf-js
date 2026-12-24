// perf_meter.js
// Compteur de performance, activé par ?fps=1 dans l'URL (cf. phase 0 de
// .github/Projet/03 - Technique/Plan_Mobile.md). Affiche en haut à droite :
// - les images par seconde réellement affichées (requestAnimationFrame) ;
// - le temps moyen et le pire temps passé dans le tick de logique
//   (gameLoop) et dans le dessin d'une image (renderActiveView), sur la
//   dernière seconde.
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
  let windowStart = performance.now();
  const timings = {
    gameLoop: { count: 0, total: 0, worst: 0 },
    renderActiveView: { count: 0, total: 0, worst: 0 }
  };

  // Fonctions globales appelées par leur nom : les remplacer sur window
  // suffit pour les chronométrer, sans toucher au code du jeu.
  function wrapTimed(name) {
    if (typeof window[name] !== 'function' || window[name].isPerfWrapped) return;
    const original = window[name];
    const stats = timings[name];
    const wrapped = function () {
      const start = performance.now();
      const result = original.apply(this, arguments);
      const duration = performance.now() - start;
      stats.count++;
      stats.total += duration;
      if (duration > stats.worst) stats.worst = duration;
      return result;
    };
    wrapped.isPerfWrapped = true;
    window[name] = wrapped;
  }

  function formatTiming(label, stats) {
    const average = stats.count ? stats.total / stats.count : 0;
    const text = `${label} ${average.toFixed(2)} ms (max ${stats.worst.toFixed(1)})`;
    stats.count = 0;
    stats.total = 0;
    stats.worst = 0;
    return text;
  }

  function onFrame(now) {
    frames++;
    if (now - windowStart >= 1000) {
      const seconds = (now - windowStart) / 1000;
      panel.textContent =
        `FPS   ${Math.round(frames / seconds)}\n` +
        `${formatTiming('tick ', timings.gameLoop)}\n` +
        `${formatTiming('rendu', timings.renderActiveView)}`;
      frames = 0;
      windowStart = now;
    }
    requestAnimationFrame(onFrame);
  }

  window.addEventListener('load', () => {
    wrapTimed('gameLoop');
    wrapTimed('renderActiveView');
    requestAnimationFrame(onFrame);
  });
})();
