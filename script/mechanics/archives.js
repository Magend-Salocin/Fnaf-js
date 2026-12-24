// archives.js
// Bureau des archives, ouvert depuis l'écran d'accueil (« Archives »). Le
// bureau du jeu, au calme : pas de nuit, pas d'animatronics, d'énergie ni
// d'horloge, le ventilateur en fond. On y réécoute les cassettes trouvées,
// on relit au terminal les entrées déjà consultées et on feuillette les
// journaux. Rien ne s'y débloque.
//
// La boucle de jeu (gameLoop) ne tourne pas : seule la boucle de rendu
// dessine le bureau. Le bouton menu (☰) recharge la page pour revenir à
// l'accueil.

const Archives = (() => {
  // Ventilateur très bas : la nuit, il varie entre 0,10 et 0,15.
  const FAN_LEVEL = 0.08;
  let active = false;

  function isActive() {
    return active;
  }

  function panelText(key, fallback) {
    return window.FNAF_TRANSLATIONS?.[window.selectedLanguage]?.panels?.[key] || fallback;
  }

  function startFan() {
    playSoundLoop('buzz_fan');
    setSoundTargetLevel('buzz_fan', FAN_LEVEL);
  }

  /** Met à jour les boutons du bureau avec le nombre d'éléments trouvés. */
  function renderPanel() {
    const counts = {
      tapes: Collectibles.getUnlockedTapes().length,
      terminal: LoreCore.listConsultedCommands().length,
      journals: Collectibles.getUnlockedJournals().length
    };
    const labels = {
      tapes: panelText('archivesTapes', 'TAPES'),
      terminal: panelText('archivesTerminal', 'TERMINAL'),
      journals: panelText('archivesJournals', 'JOURNALS')
    };

    Object.keys(counts).forEach(key => {
      const button = document.getElementById(`archives-${key}`);
      button.textContent = `${labels[key]} (${counts[key]})`;
      button.disabled = counts[key] === 0;
    });
  }

  function openJournals() {
    stopSound('buzz_fan');
    JournalViewer.open(undefined, () => {
      JournalViewer.close();
      stopSound(JournalViewer.MUSIC_ID);
      startFan();
    }, panelText('archivesClose', 'CLOSE'));
  }

  function bindPanel() {
    document.getElementById('archives-tapes').addEventListener('click', () => showCloseTapeScene());
    document.getElementById('archives-terminal').addEventListener('click', () => openInfoComputerPanel());
    document.getElementById('archives-journals').addEventListener('click', openJournals);
  }

  /** Quitte l'écran d'accueil pour le bureau des archives. */
  function open() {
    if (active) return;
    active = true;

    document.documentElement.classList.add('archives-mode', 'game-launched');
    hideAppVersion();
    resetTitleButton();
    stopAllSounds();

    document.getElementById('start-screen').classList.add('display-0');
    document.getElementById('__game').classList.add('display-1');

    // État minimal pour dessiner le bureau, sans lancer de nuit.
    gameEnd = false;
    power = 100;
    activeView = 'office';
    setOfficeLookTargetOffset(OFFICE_LOOK_POSITIONS.center);

    setupEventListeners();
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    hideDoors();
    startRenderLoop();

    bindPanel();
    renderPanel();
    startFan();
  }

  return { open, isActive, renderPanel };
})();
