
/**
 * Indique si les outils de développement sont disponibles. L'application
 * Electron buildée les désactive (cf. main.js). Hors Electron, `appInfo`
 * n'existe pas : ils restent disponibles en local (file://, npm run web)
 * et sont désactivés sur le site publié (HTTPS).
 * @returns {boolean}
 */
function isDevToolsEnabled() {
  return window.appInfo ? window.appInfo.devToolsEnabled : location.protocol !== 'https:';
}

// Masque le bouton du panneau debug et le lien vers l'éditeur de logs dans
// l'application buildée. Les éléments restent dans le DOM : les écouteurs de
// setupDebugEventListeners() les attendent.
document.addEventListener('DOMContentLoaded', () => {
  if (isDevToolsEnabled()) return;

  ['debug-toggle-btn', 'debug-panel', 'log-editor-link'].forEach(id => {
    const element = document.getElementById(id);
    if (element) element.style.display = 'none';
  });
});

// Écouteurs d'événements
function setupDebugEventListeners() {

  /* DEBUG - Boutons Foxy */
  document.getElementById('debug-foxy-phase1').addEventListener('click', () => debugFoxyPhase1());
  document.getElementById('debug-foxy-phase2').addEventListener('click', () => debugFoxyPhase2());
  document.getElementById('debug-foxy-phase3').addEventListener('click', () => debugFoxyPhase3());
  document.getElementById('debug-foxy-check-cove').addEventListener('click', () => debugFoxyCheckCove());
  document.getElementById('debug-foxy-reset').addEventListener('click', () => debugFoxyReset());

}

/**
 * DEBUG - Déclenche immédiatement le game over "panne de courant + Freddy"
 * en vidant la jauge d'énergie. La gameLoop détecte power < 1 et lance
 * transitionEndNightFreddy() au prochain tick.
 */
function debugGameOverFreddy() {
  power = 0;
}

/**
 * DEBUG - Fait gagner la nuit en cours en avançant l'horloge à 6h00.
 * La gameLoop détecte gameTime.hours >= 6 et lance transitionEndNight()
 * au prochain tick.
 */
function debugWinNight() {
  gameTime.hours = 6;
  gameTime.minutes = 0;
}

/**
 * DEBUG - Ouvre immédiatement l'écran des journaux (JournalViewer), le
 * même que celui affiché en fin de nuit réussie (cf. transitionEndNight()
 * dans render.js), sans attendre 6h00. Comme en fin de nuit, les journaux
 * manquants de la nuit en cours sont débloqués au passage ; le bouton
 * ferme simplement l'écran au lieu de lancer la nuit suivante.
 */
function debugShowJournals() {
  JournalViewer.open(_night, () => {});
  debugRefreshJournalsStatus();
}

/**
 * DEBUG - Débloque tous les journaux du jeu (Collectibles.unlockJournal
 * pour chaque entrée de JOURNALS_LIBRARY), pour pouvoir tester l'écran
 * de fin de nuit sans avoir à déclencher chaque événement aléatoire.
 */
function debugUnlockAllJournals() {
  JOURNALS_LIBRARY.forEach(journal => Collectibles.unlockJournal(journal.code));
  console.log(`[DEBUG] ${JOURNALS_LIBRARY.length} journaux débloqués`);
  debugRefreshJournalsStatus();
}

/**
 * Affiche dans le panneau de debug la liste des journaux débloqués
 * jusqu'ici (persistant, cf. Collectibles).
 */
function debugRefreshJournalsStatus() {
  const statusDiv = document.getElementById('debug-journals-status');
  if (!statusDiv) return;

  const unlockedCodes = Collectibles.getUnlockedJournals();
  const unlocked = JOURNALS_LIBRARY.filter(journal => unlockedCodes.includes(journal.code));

  const list = unlocked.length
    ? unlocked.map(journal => `- ${journal.code} : ${journal.title || '(sans titre)'}`).join('<br/>')
    : '(aucun journal débloqué)';

  statusDiv.innerHTML = `
    <div style="font-weight: bold;">
      JOURNAUX : ${unlocked.length} / ${JOURNALS_LIBRARY.length}
      <br/>${list}
    </div>
  `;
  statusDiv.style.display = 'block';
}



function toggleDebugPanel() {
  const panel = document.getElementById('debug-panel');
  const btn = document.getElementById('debug-toggle-btn');
  if (!panel || !btn) return;
  const isOpen = window.getComputedStyle(panel).display !== 'none';
  panel.style.display = isOpen ? 'none' : 'block';
  btn.classList.toggle('debug-toggle-btn-open', !isOpen);
  // Montre sur le plan la position des animatroniques (style/camera.css).
  document.documentElement.classList.toggle('debug-open', !isOpen);
}



/**
 * Affiche le tour actuel dans le debug panel
 */
function DebugDrawCurrentTurn() {
  const nuitEl = document.getElementById('debug-info-nuit');
  const tourEl = document.getElementById('debug-info-tour');
  if (nuitEl) nuitEl.textContent = `Nuit : ${_night}`;
  if (tourEl) tourEl.textContent = `Tour : ${currentTurn}`;
}
/**
 * DEBUG - Affiche un événement en calques sur sa caméra pour régler son
 * placement. À appeler depuis la console DevTools, nuit en cours :
 *   testA()             FRT-001 à sa position actuelle
 *   testA(1000, 660)    déplace le premier calque puis l'affiche
 * Les valeurs ne sont pas sauvegardées : recopier la ligne affichée dans
 * random_events_data.json.
 */
function testA(x, y, eventId = 'FRT-001') {
  const event = RANDOM_EVENTS[eventId];
  if (!event?.layers) return console.warn(`[testA] ${eventId} n'a pas de calques.`);

  const layer = event.layers[0];
  if (x !== undefined) layer.x = x;
  if (y !== undefined) layer.y = y;

  RandomEvents.forceTrigger(eventId);
  activateCamera(event.cameraId);
  console.log(`[testA] ${eventId} :`, JSON.stringify(layer));
}
