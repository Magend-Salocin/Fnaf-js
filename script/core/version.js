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
  document.body.appendChild(label);
});

/** Masque le numéro de version une fois la partie lancée. */
function hideAppVersion() {
  document.getElementById('app-version')?.classList.add('display-0');
}
