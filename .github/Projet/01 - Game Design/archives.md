# Bureau des archives

Entrée « Archives » de l'écran d'accueil, sous « Lancer la partie ». Le bureau du jeu au calme : on y revoit ce qu'on a trouvé pendant les nuits, sans rien débloquer de nouveau.

Code : `script/mechanics/archives.js` (`Archives.open()`), styles `style/archives.css`.

## Ce qu'on y trouve

| Bouton | Contenu | Source |
| --- | --- | --- |
| CASSETTES (n) | Le lecteur VX-90, avec les cassettes débloquées | `Collectibles.getUnlockedTapes()` |
| TERMINAL (n) | Les entrées déjà consultées en nuit, plus HELP | `LoreCore.listConsultedCommands()` |
| JOURNAUX (n) | Les journaux débloqués, bouton FERMER | `Collectibles.getUnlockedJournals()` |

Un bouton dont le compteur vaut 0 est désactivé. La radio et l'ordinateur du décor ouvrent aussi le lecteur et le terminal ; le bloc de moniteurs est inerte (condition `duringNight` dans `office_hotspots.json`).

## Règles

- Pas de nuit : `gameLoop` ne tourne pas. Pas d'animatronics, d'énergie, d'horloge, de portes ni de caméras. Seule la boucle de rendu dessine le bureau, tamisé (`filter: brightness(0.7)`), avec le ventilateur.
- Son : le ventilateur (`buzz_fan`) seul, à 0,08 (0,10 à 0,15 la nuit). Il s'arrête pendant les journaux, qui ont leur musique.
- Terminal : une entrée compte comme consultée quand son nom de marquage (`markFound` du log, sinon le nom de la commande) est dans la progression du terminal. Elle s'affiche sans verrou de nuit ni d'heure. Une commande jamais lancée en nuit répond « ENTREE NON ARCHIVEE. » : les archives ne servent pas à découvrir.
- Rien ne s'y débloque et rien n'y est sauvegardé.
- Le bouton menu (☰) recharge la page pour revenir à l'accueil, sans confirmation (il n'y a pas de nuit à perdre).
