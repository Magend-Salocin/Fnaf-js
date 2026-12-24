# Version web, iPhone et clés d'activation

Le jeu est publié sur GitHub Pages, jouable sur iPhone (tactile, hors ligne après une première partie en ligne) et réservé aux testeurs munis d'une clé liée à leur appareil. Electron reste la version PC : la version web n'en dépend pas.

Adresse du site : `https://magend-salocin.github.io/Fnaf-js/`

## Utilisation au quotidien

| Besoin | Commande ou action |
| --- | --- |
| Jouer sur PC | `npm start` |
| Tester sur iPhone sans publier (même Wi-Fi, HTTP, pas de clé, pas de hors ligne) | `npm run web`, puis ouvrir dans Safari l'adresse affichée |
| Publier une nouvelle version | Fusionner `develop` dans `main`, puis `git push` de `main` (le workflow Pages déploie seul). GitHub n'autorise que `main` à publier sur Pages |
| Construire le site en local (contrôle) | `npm run build-web`, résultat dans `_site/` |
| Donner l'accès à quelqu'un | `npm run key -- new XXXX-XXXX "Prénom"`, envoyer la clé affichée (pas de push) |
| Revoir les clés données | `npm run key -- list` |
| Retirer l'accès | `npm run key -- revoke "Prénom"`, puis commit et push |
| Savoir quelle version tourne | Numéro en bas à droite de l'écran de langue et de l'accueil, par exemple `V1.1` (commit et date du build en infobulle, `dev` hors build web). La version vient de `package.json` (`1.1.0`) et de `APP_VERSION` dans `script/core/version.js`, à changer ensemble : le build web refuse de publier s'ils diffèrent |
| Repartir de zéro sur un appareil | Écran d'accueil > Tout effacer : un nouvel identifiant apparaît, il faut une nouvelle clé |

Installer : ouvrir l'adresse du site sur le téléphone. Un écran « Installer l'application » guide le testeur : sur iPhone, Partager > « Sur l'écran d'accueil » ; sur Android, bouton Installer (ou menu ⋮ > « Installer l'application »). L'identifiant et la clé se lisent et se saisissent depuis l'icône : navigateur et application installée ont des données séparées.

## Les briques

### Affichage et contrôles tactiles

- `index.html` fixe la largeur de la page à 1280 px (`<meta name="viewport" content="width=1280">`) : l'iPhone réduit la page à son écran, le jeu garde la mise en page prévue pour 1280x720. En paysage sur un iPhone récent, la hauteur visible fait environ 590 px, au-dessus du minimum de 540 px. Les navigateurs de bureau et Electron ignorent cette balise.
- En portrait sur écran tactile, un écran noir demande de tourner l'appareil (`.rotate-notice`, `style/web.css`).
- Regard dans le bureau : `pointermove` au lieu de `mousemove` (`script/app/main.js`). À la souris rien ne change ; au doigt, on fait glisser le bureau comme une photo (`setupOfficeTouchLook()`) : la vue suit le déplacement du doigt, et un glisser sur 60 % de la largeur va d'un bord à l'autre. Un toucher sans glisser ne tourne pas la vue. Les commandes des portes dépassent du bord au repos : comme dans FNAF, on regarde sur le côté pour les atteindre.
- Plan des caméras : ancré en bas (`bottom: 91px`, `style/camera.css`) au lieu de `top: 475px`, qui le faisait sortir de l'écran en 720 px de haut et plus encore sur téléphone (592 px).
- Commandes tactiles (`script/mechanics/touch_controls.js`) : sur écran tactile (`pointer: coarse`), `<html>` reçoit la classe `touch-ui` (`?touch=1` dans l'adresse la force sur PC, pour tester). On change de caméra par une barre en bas de l'écran (`#camera-quick`, boutons de 66 px dans la page, soit 44 px réels), dès le contact (`pointerdown`). Le plan reste affiché en bas à droite, au-dessus de la barre ; la caméra regardée y clignote en vert, comme dans FNAF 1 (`.camera.active`, aussi à la souris). La position des animatroniques n'y est colorée que panneau debug ouvert. Le terminal et le lecteur de cassettes se ferment par un bouton du style du panneau caméra, en haut à droite, dont le cadre et le voyant clignotent (`#touch-close`) ; leurs croix sont masquées. Pour le lecteur, il affiche « EN LECTURE » pendant qu'une cassette joue, « PRÊT » sinon. Le lecteur est compacté pour tenir dans l'écran et reste centré. Le bouton de la tablette reste affiché dans le bureau. Les zones tactiles des portes et des lumières sont agrandies (`.btndoorAndLight::after`). Toucher un bouton ne fait plus tourner le regard.
- Terminal : le journal se limite à la hauteur disponible (`.retro-shell-log`) et les blancs du gabarit ne comptent plus (`.retro-shell-content`) ; le texte sortait par le haut, en partie sur PC et entièrement sur téléphone. Sur écran tactile, texte et saisie passent à 22 px et les croix de fermeture à 48 px.
- Lumières : `pointerdown`, `pointerup`, `pointerleave` et `pointercancel` (`script/mechanics/door.js`). Sur iPhone, `mousedown` n'arrive qu'au relâché : la lumière ne restait pas allumée tant qu'on appuie.
- Plein écran sur iPhone : `viewport-fit=cover` et barre d'état `black-translucent` font passer la page sous la barre d'état, sans bande vide en haut. Les boutons collés aux bords (☰, fermeture, plan) s'écartent de l'encoche avec `env(safe-area-inset-*)`. Dans Safari, la barre d'adresse reste visible : seule l'application ajoutée à l'écran d'accueil occupe tout l'écran. Le canvas du bureau est fixé sur tout l'écran (`position: fixed`, sous les boutons avec `z-index: -1`) et sa résolution suit sa taille affichée, remesurée après une rotation : dans le flux de la page, il pouvait être poussé vers le bas, et `innerHeight` arrive parfois en retard sur iPhone. Au doigt, la page elle-même est fixée et ne défile plus. Sur iPhone, l'échelle de la page (1280 px réduits à l'écran) est calculée à l'ouverture : lancé en portrait puis tourné, le jeu gardait l'échelle du portrait et une bande noire en haut, jusqu'à un nouvel aller-retour portrait-paysage. `script/web/viewport_fit.js` réécrit la balise viewport avec l'échelle exacte (grand côté de l'écran / 1280 en paysage) au chargement et à chaque rotation, sur écran tactile seulement. Toucher « V1.1 » affiche un relevé des dimensions (fenêtre, écran, canvas, zones sûres, mode application) ; le toucher de nouveau le ferme.
- Micro-animations (`style/micro-animations.css`, CSS seul, opacité et transformations) : dans le bureau, le néon baisse deux fois toutes les 11 s et les coins de l'écran respirent (`#office-ambience`, sous les panneaux, recouvert par les caméras ; sans baisses dans les archives). Les panneaux glissent en place quand ils apparaissent, les boutons s'enfoncent sous le doigt, la caméra choisie pulse dans la barre, le menu d'accueil arrive entrée par entrée et son titre grésille de temps en temps. Les caméras ont aussi leur ambiance, décrite par salle dans `camera_scenes.json` (`ambience`, cf. `Scenes_Cameras.md`) : étoiles suspendues qui se balancent (1A, 2A), lampes qui grésillent (3, 4A), tables éclairées qui respirent (1B), reflets sur le rideau (1C) et les étoiles (2B, 4B), poussière dans le faisceau (4A), lumière qui baisse par moments (1A, 1B, 2A, 2B, 4B, 5, 7). Tout est coupé si le système demande moins d'animations (`prefers-reduced-motion`).
- Portes : elles réagissent dès le contact (`pointerdown`). Leur animation n'est plus un GIF mais une bande de 14 images (`images/_doors/*_bande.png`, générées depuis les GIF par `npm run portes`), préchargée et animée en CSS (`.door-strip.door-anim`). Le GIF, qui ne joue qu'une fois, n'était chargé qu'au premier toucher et ne se rejouait pas toujours : la porte semblait en retard ou immobile.
- Cassettes : un toucher ou un clic sur une cassette l'insère (`script/mechanics/tape.js`). Le glisser-déposer HTML5 ne marche pas au doigt.
- Son : sur écran tactile, pas de bouton de volume, le téléphone règle le son. À sa place, en haut à gauche, un bouton menu ☰ (aussi sur PC, à droite du volume) recharge le jeu pour relancer une partie, après un second toucher de confirmation.
- Terminal : sur écran tactile, il occupe tout l'écran et n'a pas de clavier. Les commandes que liste HELP (`LoreCore.listAvailableCommands()`) deviennent une rangée de boutons sous le journal, qu'on fait glisser du doigt, reconstruits après chaque commande puisque l'heure et les anomalies en ouvrent de nouvelles. Le bouton de fermeture remplace Échap. Les documents s'affichent à 17 px (environ 11 px réels) en Menlo sur iPhone. Toutes les lignes partent du même bord gauche, placé pour centrer une colonne de 66 caractères : les cadres et les colonnes à points des logs restent alignés, et une ligne plus longue ne revient à la ligne qu'au bord de l'écran. Toucher le texte affiche d'un coup ce que la machine à écrire tape encore (indication clignotante en bas pendant la frappe, au clic aussi sur PC). Le journal ne ramène plus en bas si on remonte pour relire. La commande affichée reste marquée dans la rangée.
- `style/web.css` bloque défilement, zoom, sélection de texte et menu au toucher long sur la zone de jeu, pas dans les panneaux (terminal, journal).

### Serveur local (`npm run web`)

`tools/web-server.js` sert `index.html` et les dossiers que le jeu charge (`script/`, `style/`, `templates/`, `images/`, `audio/`, `ressources/`, `web/`), sur toutes les interfaces réseau. Tout autre chemin répond 404 (`package.json`, `.git/`, clé privée). Il gère les requêtes partielles (`Range`) : sans elles, Safari ne lit pas l'audio. Le PC doit rester allumé.

### Publication GitHub Pages

| Fichier | Rôle |
| --- | --- |
| `.github/workflows/pages.yml` | À chaque push sur `main` (ou manuellement, onglet Actions) : `npm ci` (sans le binaire Electron), `node tools/build-web.js`, puis déploiement |
| `tools/build-web.js` | Construit `_site/` : `index.html`, les dossiers du jeu sans `script/core/unused/`, `images/atlas/src/` ni les sources du générateur de voix (`ressources/voix/textes/`, `config.json`, `README.md`), `web/`, `sw.js` à la racine, et `precache-manifest.js` |

Réglage unique sur GitHub : Settings > Pages > Source : GitHub Actions.

#### Allègement des médias au build

Le dépôt garde les originaux (la version PC les utilise) ; seul `_site/` est allégé. Résultat : environ 540 Mo de médias en entrée, 93 Mo publiés, en 15 secondes environ.

| Média | Traitement | Raison |
| --- | --- | --- |
| PNG | WebP qualité 80 (`sharp`), transparence conservée | Gain x10 à x40 sur les décors (4,4 Mo -> 0,1 Mo pour le bureau) ; Safari lit le WebP depuis iOS 14 |
| WAV | MP3 VBR V5 (`ffmpeg-static`) | Gain x8 environ (voix mono : ~65 kb/s) |
| WAV en boucle courte : `Buzz_Fan_Florescent2`, `circus`, `pirate song2` | Gardés en WAV (`KEEP_AS_WAV`) | Le MP3 ajoute un silence à chaque tour de boucle, audible sur un bourdonnement |
| GIF | Inchangés | Joués par le navigateur (`<img>`), comme les WebP animés du bruit des caméras |
| Icônes de `web/` | Inchangées | iOS exige du PNG pour `apple-touch-icon` |

Les références sont réécrites dans le code publié (`.html`, `.js`, `.css`, `.json`) : `.png` devient `.webp` partout (les chemins construits comme `left_switch_door_${…}.png` sont couverts), chaque WAV converti est remplacé par son nom. Conséquence : toute image PNG ajoutée au jeu est convertie automatiquement ; une nouvelle boucle sonore courte doit être ajoutée à `KEEP_AS_WAV`.

`ressources/voix/sorties/` est publié : `index.html` y lit les voix générées (appels de la nuit 5, cassettes). Les premières versions du site l'excluaient par erreur, ces sons y manquaient.

Fichiers supprimés du dépôt (branche `v2/main`), aucun n'étant référencé : images à nom aléatoire à la racine de `images/` et dans `1c_pirate_cove/hidden/`, `images/localisation/`, `images/game/` (98808, 98809, bonnie_gameover, camera_map, camera_toggle, congratulations, game_over, static.gif), `foxy_run.gif`, la copie `__safe_room_left_light_0_right_light_1.png`, `_GAB-002.png`, `images/_cam/camera_screen.png` et `camera_transition.gif`. Les images d'événements signalées « non utilisées » par `tools/check_assets.js` parce que rangées dans le mauvais dossier (FRT-001, FRT-006, FRT-011, JER-021, JER-023, JER-025) sont gardées : à déplacer, pas à jeter.

### Mode hors ligne

| Fichier | Rôle |
| --- | --- |
| `web/sw.js` | Service worker, copié à la racine du site pour couvrir tout le jeu |
| `precache-manifest.js` | Généré au build : liste des fichiers de code et deux empreintes, `version` (code) et `mediaVersion` (images et sons) |
| `script/web/offline_mode.js` | Retire l'écran de chargement, enregistre le service worker (seulement en HTTPS hors Electron) et gère l'écran de mise à jour |

Stratégie choisie pour ne pas imposer 450 Mo au premier lancement :

- le code (HTML, JS, CSS, JSON, TXT, moins de 1 Mo) est téléchargé à l'installation du service worker ;
- chaque image ou son est mis en cache la première fois que le jeu le charge. Le moteur de sons télécharge les sons courts dès l'ouverture de la page (`script/core/sounds.js`, préchargement), donc ils sont en cache après un premier lancement en ligne. Les sons longs (`stream`) et les bruitages rares (`misc`) ne le sont qu'une fois joués. Les images de salles et d'événements ne le sont qu'une fois vues.

Le service worker télécharge le code avec `cache: 'reload'`, sans quoi le cache HTTP de GitHub Pages (10 min) pouvait lui servir d'anciens fichiers.

Écran de chargement : `#boot-screen`, en tête de `<body>` avec ses styles en ligne, couvre la page en noir (« CHARGEMENT · LOADING ») jusqu'à ce que le document soit prêt. La police Google Fonts est chargée sans bloquer l'affichage : hors ligne ou sur un réseau lent, la page restait blanche en l'attendant. Quand le navigateur trouve une nouvelle version au lancement (service worker déjà installé) et que la partie n'a pas commencé (`html.game-launched`, posé par `Start()`), l'écran affiche « MISE À JOUR · UPDATING » pendant le téléchargement, puis la page se recharge sur la nouvelle version (`controllerchange`). En pleine partie, la mise à jour attend le lancement suivant. Au bout de 30 s ou si le téléchargement échoue, l'écran se retire et le joueur garde l'ancienne version.

Conséquence : hors ligne, une image jamais affichée en ligne manque. Pour un testeur, jouer une nuit en ligne suffit à remplir l'essentiel.

Safari lit l'audio par requêtes partielles et attend une réponse 206. Le service worker découpe la réponse en cache ; à la première écoute, il laisse passer la requête partielle et met le fichier entier en cache en parallèle.

Les loaders lisent leurs JSON en `XMLHttpRequest` synchrone, et les navigateurs ne font pas passer ces requêtes par le service worker : hors ligne, le jeu démarrait sans données (vérifié sous Chromium). Le build intègre donc tous les JSON et TXT dans `script/web/preloaded_files.js` (environ 350 Ko, mis en cache avec le code) et l'ajoute à `index.html` ; `script/web/preloaded_xhr.js` sert alors les requêtes synchrones depuis la mémoire. Sans ce fichier (Electron, `npm run web`), le relais ne fait rien.

Une nouvelle version publiée est téléchargée au lancement suivant avec réseau, puis utilisée au lancement d'après. Le cache des médias n'est vidé que si une image ou un son a changé.

### Clés d'activation liées à l'appareil

État actuel : désactivées (`ACCESS_KEY_REQUIRED = false` en tête de `script/web/access_gate.js`), le temps de valider le jeu sur iPhone. Le site s'ouvre directement sur le jeu, sans écran d'installation ni écran de clé. Pour réactiver : remettre `true`, puis publier. Les clés déjà données restent valables.

Principe : signature numérique. L'organisateur signe l'identifiant de l'appareil avec une clé privée ; le jeu vérifie la signature avec la clé publique. Le code est public : sans la clé privée, personne ne fabrique de clé valide, et une clé ne marche que pour l'identifiant signé.

| Fichier | Rôle |
| --- | --- |
| `script/web/access_keys.js` | Identifiant d'appareil (8 caractères sans 0/O ni 1/I), texte signé `fnaf-js:device:<ID>`, vérification ECDSA P-256 / SHA-256 avec Web Crypto. Script classique pour le jeu, module CommonJS pour l'outil |
| `script/web/access_gate.js` | Écran blanc « Test en cours » (FR ou EN selon la langue enregistrée ou celle du téléphone) : identifiant, bouton Copier, champ de clé, mémorisation, revérification à chaque lancement |
| `script/web/access_public_key.js` | Clé publique (JWK), générée par `init`, publiée |
| `script/web/revoked_devices.js` | Identifiants révoqués, générés par `revoke`, publiés |
| `tools/access-key.js` | `init`, `new`, `list`, `revoke` |
| `access-private-key.local.pem` | Clé privée : jamais versionnée (`.gitignore`), exclue du build Electron, à sauvegarder |
| `access-devices.local.json` | Qui a quel appareil et quelle clé : jamais versionné, à sauvegarder |

L'écran n'apparaît qu'en HTTPS hors Electron : ni dans `npm start`, ni avec `npm run web`. La clé collée est nettoyée (espaces, retours à la ligne) ; elle est sensible à la casse.

Écran d'installation : sur écran tactile (`pointer: coarse`) hors application installée (`navigator.standalone` sur iPhone, `display-mode: standalone` ou `fullscreen` ailleurs) et sans clé valide, il remplace l'écran de clé. Sur iPhone, il donne la marche à suivre (Safari ne permet pas d'installer par un bouton). Sur Android, il affiche un bouton Installer quand le navigateur envoie `beforeinstallprompt`, sinon la marche à suivre par le menu. Chrome n'envoie cet événement qu'avec un manifeste complet (icônes 192 et 512 px) et un service worker actif ; au tout premier chargement, le bouton peut donc n'apparaître qu'après quelques secondes. Le lien « Continuer dans le navigateur » mène quand même à l'écran de clé. Une clé déjà valide dans le navigateur ne déclenche pas l'écran.

Tant qu'un de ces écrans est affiché, le reste de la page est masqué (`html.access-pending`) et la page prend la largeur réelle de l'écran. L'écran n'est pas un calque `position: fixed` : sur iPhone, un calque fixe avec le clavier ouvert décale les zones tactiles, et les boutons ne répondaient plus.

Le panneau debug et le lien vers l'éditeur de logs sont masqués sur le site publié (`isDevToolsEnabled()`, `script/debug/debug.js`). Ils restent disponibles avec `npm run web`.

Limites assumées :

- Tout effacer, ou l'effacement des données Safari, change l'identifiant : il faut une nouvelle clé.
- Une révocation n'agit qu'après la mise à jour du cache sur l'appareil.
- L'écran recouvre le jeu sans l'empêcher de se charger : quelqu'un de déterminé peut le retirer, et tous les fichiers du site restent téléchargeables directement. La clé filtre les testeurs, elle ne protège pas le contenu.

### Tout effacer

Lien sur l'écran d'accueil, PC et web. Double confirmation, puis `clearAllData()` (`script/core/reset_data.js`) : `localStorage` (progression, options, langue, identifiant et clé), `sessionStorage`, caches et désinscription du service worker. Le jeu se relance ensuite.

## Tester

1. `npm run web`, ouvrir l'adresse sur l'iPhone : rendu en paysage, regard au doigt, lumières maintenues, portes, caméras, cassettes, terminal, son.
2. Après publication, depuis l'icône : identifiant, clé, relance (la clé est retenue).
3. Jouer une nuit en ligne, fermer l'application, passer en mode avion, relancer.

Vérifié sous Chromium (Electron servant `_site/` en HTTPS simulé) : écran de clé, clé acceptée puis retenue, clé d'un autre appareil ou révoquée refusée, debug masqué, service worker actif, rechargement hors ligne avec données chargées et nuit lancée sans erreur. Reste à vérifier sur un vrai iPhone : tactile, son, hors ligne.

## Problèmes connus et solutions

| Symptôme | Cause | Solution |
| --- | --- | --- |
| Site en 404 | Pages non activé, le workflow échoue à `configure-pages` | Settings > Pages > Source : GitHub Actions, puis relancer le workflow (Actions > Pages > Run workflow) |
| `EADDRINUSE` au lancement de `npm run web` | Port 8080 déjà pris | Arrêter l'autre serveur, ou `npm run web -- --port 8081` |
| Pas de son avec `npm run web` sur iPhone | Serveur sans requêtes partielles | Géré par `tools/web-server.js` ; vérifier que c'est bien lui qui sert |
| Pas de hors ligne ni de clé avec `npm run web` | Service worker et Web Crypto exigent HTTPS | Normal : ils ne concernent que le site publié |
| Clé refusée sur iPhone | Identifiant lu dans Safari mais clé collée dans l'icône (ou l'inverse), ou clé retapée à la main | Tout faire depuis l'icône ; copier-coller la clé |
| Boutons Valider et Copier inactifs sur téléphone | Règle globale `h1` de `style/start-screen.css` (absolu, 500x400 px, blanc) : le titre invisible de l'écran de clé recouvrait les boutons | `.access-title` remet `position`, taille et couleur à zéro (`style/web.css`). Tester au toucher réel (CDP `Input.dispatchTouchEvent`), pas avec `.click()` qui ignore ce qui recouvre |
| Hors ligne, le jeu s'ouvre sans textes ni salles | XHR synchrones hors service worker | `preloaded_files.js` doit être dans `_site/index.html` : le build s'arrête si la balise `preloaded_xhr.js` manque dans `index.html` |
| Sons absents avant le premier toucher | Safari bloque le son tant que l'utilisateur n'a pas touché l'écran | Le choix de la langue sert de premier toucher |

## Dépôt public : précautions

- Le dépôt est public et contient du contenu de la franchise d'origine (titre, noms, musique, images). Pages le rend téléchargeable par n'importe qui qui connaît l'adresse, avec ou sans clé. Publication décidée en connaissance de cause.
- Un fichier supprimé reste dans l'historique : le retirer avec `git filter-repo --path <dossier> --invert-paths`, puis `git push --force`, après avoir sauvegardé le dépôt (`git bundle create sauvegarde.bundle --all`).
- L'adresse e-mail des commits est publique : activer l'adresse masquée de GitHub (Settings > Emails).
- Mention sur l'écran de clé : projet personnel, non commercial, à des fins de découverte.
