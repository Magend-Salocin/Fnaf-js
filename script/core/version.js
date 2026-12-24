// version.js
// Numéro de version affiché en bas à droite de l'écran de langue et de
// l'écran d'accueil, pour savoir quelle version tourne (iPhone, PC).
// APP_VERSION doit être égal à "version" dans package.json : le build web
// le vérifie. Le build web remplace aussi APP_BUILD par le commit et la date
// de publication ; hors build web (Electron, npm run web), il vaut 'dev'.

const APP_VERSION = '2.0.0';
const APP_BUILD = 'dev';

document.addEventListener('DOMContentLoaded', () => {
  const label = document.createElement('div');
  label.id = 'app-version';
  label.textContent = `v${APP_VERSION} · ${APP_BUILD}`;
  document.body.appendChild(label);
});

/** Masque le numéro de version une fois la partie lancée. */
function hideAppVersion() {
  document.getElementById('app-version')?.classList.add('display-0');
}
