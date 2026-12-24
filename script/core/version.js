// version.js
// Numéro de version affiché en bas à droite de l'écran de langue et de
// l'écran d'accueil (« V1.1 »), pour savoir quelle version tourne. Le commit
// et la date du build sont dans l'infobulle.
// APP_VERSION doit être égal à "version" dans package.json : le build web
// le vérifie. Le build web remplace aussi APP_BUILD par le commit et la date
// de publication ; hors build web (Electron, npm run web), il vaut 'dev'.

const APP_VERSION = '1.1.0';
const APP_BUILD = 'dev';

document.addEventListener('DOMContentLoaded', () => {
  const label = document.createElement('div');
  label.id = 'app-version';
  label.textContent = `V${APP_VERSION.replace(/\.0$/, '')}`;
  label.title = APP_BUILD;
  // Toucher le numéro affiche les dimensions vues par l'appareil : de quoi
  // diagnostiquer un affichage qui ne remplit pas l'écran sur téléphone.
  label.addEventListener('click', toggleScreenDiagnostic);
  document.body.appendChild(label);
});

function toggleScreenDiagnostic() {
  const existing = document.getElementById('screen-diagnostic');
  if (existing) {
    existing.remove();
    return;
  }

  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none;'
    + 'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const probeStyle = getComputedStyle(probe);
  const probeRect = probe.getBoundingClientRect();
  const safeArea = ['Top', 'Right', 'Bottom', 'Left'].map(side => probeStyle[`padding${side}`]).join(' ');
  probe.remove();

  const canvasRect = document.getElementById('gameCanvas')?.getBoundingClientRect();
  const viewport = window.visualViewport;
  const lines = [
    `build ${APP_BUILD}`,
    `inner ${innerWidth} x ${innerHeight}`,
    `visual ${viewport ? `${Math.round(viewport.width)} x ${Math.round(viewport.height)} @ ${viewport.offsetTop.toFixed(1)} x${viewport.scale.toFixed(3)}` : '-'}`,
    `fixed ${Math.round(probeRect.width)} x ${Math.round(probeRect.height)} @ ${Math.round(probeRect.top)}`,
    `screen ${screen.width} x ${screen.height} dpr ${devicePixelRatio}`,
    `canvas ${canvasRect ? `${Math.round(canvasRect.width)} x ${Math.round(canvasRect.height)} @ ${Math.round(canvasRect.top)}` : '-'}`,
    `scroll ${scrollY} / ${document.documentElement.scrollHeight}`,
    `safe ${safeArea}`,
    `standalone ${navigator.standalone ?? matchMedia('(display-mode: standalone)').matches}`
  ];

  const panel = document.createElement('pre');
  panel.id = 'screen-diagnostic';
  panel.textContent = lines.join('\n');
  panel.addEventListener('click', () => panel.remove());
  document.body.appendChild(panel);
}

/** Masque le numéro de version une fois la partie lancée. */
function hideAppVersion() {
  document.getElementById('app-version')?.classList.add('display-0');
}
