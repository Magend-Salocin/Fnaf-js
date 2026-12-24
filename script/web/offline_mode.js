/*
 * Écran de chargement et mode hors ligne de la version web.
 *
 * #boot-screen (index.html) couvre la page pendant le chargement des scripts
 * et disparaît une fois le document prêt.
 *
 * Le service worker (sw.js, généré par tools/build-web.js) n'est enregistré
 * qu'en HTTPS hors Electron : les navigateurs le refusent en HTTP, et
 * npm run web ne sert pas sw.js. À chaque lancement, le navigateur vérifie
 * s'il existe une nouvelle version. Si oui et que la partie n'a pas commencé,
 * l'écran affiche « MISE À JOUR » pendant le téléchargement, puis la page se
 * recharge sur la nouvelle version. En pleine partie, rien ne s'affiche : la
 * nouvelle version sert au lancement suivant.
 */
(function () {
  const UPDATE_TEXT = 'MISE À JOUR · UPDATING';
  // Au-delà, on rend la main au joueur même si le téléchargement traîne.
  const UPDATE_TIMEOUT_MS = 30000;
  let updating = false;

  function hideBootScreen() {
    if (!updating) document.getElementById('boot-screen')?.remove();
  }

  function showUpdateScreen() {
    let screen = document.getElementById('boot-screen');
    if (!screen) {
      screen = document.createElement('div');
      screen.id = 'boot-screen';
      screen.innerHTML = '<strong>FNAF JS</strong><span id="boot-screen-text"></span><div class="boot-bar"><i></i></div>';
      document.body.appendChild(screen);
    }
    document.getElementById('boot-screen-text').textContent = UPDATE_TEXT;
  }

  function endUpdate() {
    updating = false;
    if (document.readyState !== 'loading') hideBootScreen();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hideBootScreen);
  } else {
    hideBootScreen();
  }

  if (window.appInfo || location.protocol !== 'https:' || !('serviceWorker' in navigator)) return;

  // Premier lancement : pas d'ancienne version à remplacer, rien à afficher.
  const isUpdate = Boolean(navigator.serviceWorker.controller);
  const gameLaunched = () => document.documentElement.classList.contains('game-launched');

  function watchInstall(worker) {
    if (!worker || !isUpdate || gameLaunched()) return;

    updating = true;
    showUpdateScreen();
    setTimeout(endUpdate, UPDATE_TIMEOUT_MS);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'redundant') endUpdate();
    });
  }

  // La nouvelle version a pris la main (skipWaiting + clients.claim dans sw.js).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating && !gameLaunched()) location.reload();
  });

  navigator.serviceWorker.register('sw.js')
    .then(registration => {
      watchInstall(registration.installing);
      registration.addEventListener('updatefound', () => watchInstall(registration.installing));
    })
    .catch(error => {
      console.warn(`Mode hors ligne indisponible : ${error.message}`);
    });
})();
