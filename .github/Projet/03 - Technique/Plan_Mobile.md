# Plan de bataille : version mobile

Plan pour passer de l'état archivé fin 2026 à une version jouable et fluide sur téléphone. Chaque phase se termine par un jeu qui marche : on peut s'arrêter entre deux phases et publier.

## Point de départ

- Archive : branche `archive/2026` et tag `v2026` (commit `1bac008`). On n'y touche plus.
- Travail sur `develop`. Publier = avancer `main` sur `develop` (fast-forward) et pousser `main` (cf. [Version_Web.md](Version_Web.md)).
- Appareil de référence : iPhone en paysage, Safari ou application installée. La version PC (Electron) doit continuer à marcher à chaque phase.

## Suivi

| Phase | État |
|-------|------|
| 0 | Fait : compteur `?fps=1` ; mesures ci-dessous |
| 1 | Fait : `npm run bruit`, 5 presets de 60 à 260 Ko |
| 2 | Fait : `camera_scenes.json`, `scene_engine.js`, ancien dessin caméra retiré |
| 3 | Fait : `sounds.js` sur Web Audio (sons longs en streaming), à valider sur iPhone |
| 4 | Fait : dessin en `requestAnimationFrame`, ventilateur en GIF natif (CSS), `GifPlayer` retiré |
| 5 | Fait en partie : barre de caméras, tablette visible dans le bureau, zones des portes agrandies ; viewport réel non fait |
| 6 | À faire |

## Problèmes constatés

| Problème | Cause dans le code |
|----------|--------------------|
| Les caméras rament | `drawParasites()` (`script/loaders/parasites_config.js`) dessine à chaque image des milliers de `fillRect` (bruit blanc), des lignes, et recopie le canvas sur lui-même (`drawImage(ctx.canvas)`), 60 fois par seconde. L'écran de recharge (`drawStaticEffect()`, `camera.js`) ajoute 1 200 `fillRect` par image. |
| Le bureau rame aussi | Le ventilateur passe par `GifPlayer` (`script/core/gif_player.js`), un décodeur GIF en JS qui fait `getImageData`/`putImageData` à chaque image. |
| Tout est redessiné en permanence | `gameLoop` tourne en `setInterval(1000/60)` et efface puis redessine tout le canvas, même quand rien ne bouge. La logique de jeu et le dessin sont mêlés. |
| Pistes son qui ne se lancent pas | Sur iOS, `play()` échoue sur un `<audio>` jamais lancé lors d'un toucher, et le nombre de lectures simultanées est limité. |
| Mixage absent sur iPhone | Sur iOS, `HTMLAudioElement.volume` est en lecture seule (toujours 1). Mixeur, fondus de boucle, nappe de menace et souffle du ventilateur ne font rien. |
| Contrôles pensés pour la souris | Page fixée à 1280 px (`viewport width=1280`), boutons de la version PC, plan des caméras petit, actions en `click`. |

## Phases

| Phase | Contenu | Dépend de |
|-------|---------|-----------|
| 0 | Mesures de référence et outil de mesure | |
| 1 | Générateur de bruit vidéo (outil + presets) | |
| 2 | Moteur de scènes caméra (calques, GIF, actions, transitions) | 1 |
| 3 | Moteur audio Web Audio | |
| 4 | Boucle de rendu et bureau | 2 |
| 5 | Contrôles tactiles et mise en page mobile | 2, 4 |
| 6 | Recette sur appareil et publication | toutes |

Les phases 1 et 3 sont indépendantes et peuvent être menées en parallèle.

---

### Phase 0 : mesurer avant de corriger

Objectif : avoir des chiffres pour savoir si chaque phase améliore quelque chose.

- Ajouter au panneau de debug un compteur d'images par seconde et de durée moyenne d'une image (dessin seul), activable par `?fps=1` dans l'URL.
- Relever, dans Chrome DevTools avec le CPU ralenti 4x et sur l'iPhone (inspecteur web de Safari) : bureau immobile, bureau en regardant à gauche et à droite, caméra 1A, caméra en recharge, passage d'une caméra à l'autre.
- Noter les résultats dans ce fichier, section Mesures.

Critère : un tableau de mesures avant travaux.

Prompt :

```text
Phase 0 du plan .github/Projet/03 - Technique/Plan_Mobile.md. Ajoute un compteur FPS et temps de dessin par image au panneau de debug, activable par ?fps=1, sans coût quand il est désactivé. Puis aide-moi à relever les mesures listées dans la phase 0 (Chrome DevTools, CPU x4) et reporte-les dans la section Mesures du plan.
```

---

### Phase 1 : générateur de bruit vidéo

Objectif : remplacer le bruit calculé en JS par des animations pré-générées, en gardant le rendu actuel et en le rendant réglable par configuration.

Principe :

- Un fichier `script/config/video_noise.json` décrit des presets de bruit. Chaque preset reprend les effets de `drawParasites()` : grain (densité, taille, plage d'opacité), bande de balayage (hauteur, vitesse, opacité), bandes horizontales aléatoires, lignes de balayage fixes, lignes verticales, décalage de synchronisation, flash. S'y ajoutent les paramètres de sortie : dimensions, nombre d'images, cadence, format.
- Un outil `tools/bruit/generer_bruit.js` (Node, `sharp` déjà installé) lit ces presets et produit pour chacun une animation en boucle dans `images/_cam/noise/<preset>.webp` (WebP animé, transparent, bien plus léger qu'un GIF), et un `.gif` de secours. Commande : `npm run bruit` (tous les presets) ou `npm run bruit -- <preset>`. Le tirage aléatoire utilise une graine fixe par preset : relancer l'outil donne le même fichier.
- L'outil produit aussi une planche d'aperçu (`tools/bruit/apercu.html`, à ouvrir depuis le disque) qui montre chaque preset par-dessus une image de caméra, pour régler à l'œil.
- Presets de départ : `cam_leger`, `cam_moyen`, `cam_fort` (calqués sur les valeurs actuelles de `rooms_config.json`, champ `video`), `recharge` (opaque, remplace `drawStaticEffect()`), `coupure` (rafale courte jouée au changement de caméra).
- Dans `rooms_config.json`, le champ `video` de chaque salle devient une référence : `"video": { "noise": "cam_moyen", "opacity": 0.6 }`. Le tremblement (`jitter`) et le scintillement (`flicker`) restent mais passent en animation CSS sur le conteneur de la scène : coût quasi nul.
- Le décalage de synchronisation (recopie de bandes de l'image) ne peut pas être cuit dans un fichier, puisqu'il dépend de l'image dessous. Décision : abandonné. Les transitions de bruit (`coupure`) jouent ce rôle de défaut visible.

À retirer une fois la phase 2 branchée : `drawParasites()`, `generateNoiseTexture()` et son cache `NOISE_TEXTURE_CACHE`, `drawStaticEffect()`.

Critères :

- Le rendu des caméras est visuellement proche de l'actuel (comparaison côte à côte dans l'aperçu).
- Chaque fichier de bruit pèse moins de 300 Ko.
- Plus aucun calcul de bruit en JS pendant le jeu.

Prompt :

```text
Phase 1 du plan .github/Projet/03 - Technique/Plan_Mobile.md. Crée script/config/video_noise.json et tools/bruit/generer_bruit.js (sharp, graine fixe par preset) qui génère des WebP animés transparents en boucle, plus un GIF de secours et une page d'aperçu. Reprends fidèlement les effets de drawParasites() (script/loaders/parasites_config.js) et les valeurs actuelles du champ video de rooms_config.json pour les presets cam_leger, cam_moyen, cam_fort, plus recharge et coupure. Ajoute le script npm "bruit". Ne branche rien dans le jeu à cette étape. Documente l'outil dans le Carnet_Developpeur.
```

---

### Phase 2 : moteur de scènes caméra

Objectif : remplacer le dessin caméra codé en dur par des scènes décrites en JSON, composées de calques, et rendues de façon économe sur mobile.

Aujourd'hui, une vue caméra est assemblée dans `drawWithCamera()` : image choisie par une clé `<cam>_b<0|1>_c<0|1>_f<0|1>`, cas particuliers dans `ROOM_IMAGE_KEY_RESOLVERS` (phase de Foxy, affiche par nuit et par langue), événements aléatoires par `RandomEvents.drawActiveOverlay()` (image pleine ou calques d'atlas), puis bruit. Ajouter un cas demande de modifier le code.

Rendu proposé : chaque scène est une pile d'éléments DOM (`<img>`, `<div>`) dans un conteneur, et le panoramique est un `transform: translateX()` sur ce conteneur. Le navigateur compose les calques sur le GPU : rien n'est redessiné en JS quand seule la position change, et les GIF et WebP animés sont joués nativement. Le canvas reste pour le bureau en attendant la phase 4.

Format d'une scène, dans `script/config/camera_scenes.json` (un seul fichier pour les 11 caméras ; référence à jour : [Scenes_Cameras.md](Scenes_Cameras.md)) :

```json
{
  "camera": "1c",
  "width": 1600,
  "height": 720,
  "pan": { "max": 400, "auto": true, "speed": 0.4 },
  "noise": { "preset": "cam_moyen", "opacity": 0.6, "jitter": 1.2, "flicker": [0.97, 1.05] },
  "layers": [
    { "id": "fond", "type": "image", "states": [
      { "when": { "foxyPhase": "TETE_SORTIE" }, "src": "images/rooms/1c_pirate_cove/1c_b0_c0_f0_01.jpg" },
      { "when": { "foxyPhase": "PRET_A_SORTIR" }, "src": "images/rooms/1c_pirate_cove/1c_b0_c0_f0_02.jpg" },
      { "src": "images/rooms/1c_pirate_cove/1c_b0_c0_f0_00.jpg" }
    ]},
    { "id": "rideau", "type": "anim", "src": "images/rooms/1c_pirate_cove/rideau.webp",
      "x": 610, "y": 120, "w": 300, "h": 420, "when": { "night": [3, 5] } },
    { "id": "evenements", "type": "events" }
  ],
  "actions": [
    { "id": "radio", "zone": { "x": 1200, "y": 300, "w": 120, "h": 90 }, "on": "tap", "do": "playSound:radio_static" }
  ],
  "transitions": {
    "enter": { "noise": "coupure", "duration": 250 },
    "stateChange": { "noise": "coupure", "duration": 150 }
  }
}
```

Types de calque :

| Type | Rôle |
|------|------|
| `image` | Image fixe. Avec `states`, la première entrée dont `when` est vrai est affichée ; la dernière, sans `when`, sert de défaut. |
| `anim` | GIF ou WebP animé natif, positionné en pixels de la scène. |
| `atlas` | Sprite d'un atlas existant (`SpriteAtlas`), pour les décors et accessoires. |
| `events` | Point d'insertion des événements aléatoires actifs sur cette caméra. |
| `overlay` | Image ou animation plein cadre (vignette, reflet, lignes). Le bruit de la scène est un overlay ajouté automatiquement. |

Conditions `when` : `b`, `c`, `f`, `foxy` (présence), `foxyPhase`, `night` (valeur ou plage), `lang`, `hour` (plage), `power` (seuil), `flag` (drapeau posé par un événement ou une récompense). Toutes les conditions d'une entrée doivent être vraies.

Actions : zone touchable en coordonnées de scène, déclencheur `tap` ou `look` (zone visible un certain temps), effet `playSound:<id>`, `event:<id>`, `flag:<nom>`, `terminal:<cmd>`. Cela couvre ce que font aujourd'hui les hotspots du bureau, pour les caméras.

Transitions : à l'entrée sur la caméra et à chaque changement d'état d'un calque `image`, rafale de bruit courte, comme dans FNAF 1 quand un animatronic bouge.

Étapes :

1. Moteur `script/core/scene_engine.js` : construit le DOM d'une scène, évalue les `when` seulement quand l'état du jeu change (déplacement d'animatronic, phase de Foxy, nuit, langue), applique le panoramique par `transform`, gère les transitions.
2. Migration ponctuelle (script jetable, non gardé) : `camera_scenes.json` est produit à partir de `assets.json` (`camerasImages`) et des deux cas de `ROOM_IMAGE_KEY_RESOLVERS`. Il est désormais la seule source ; `camerasImages` et le champ `video` de `rooms_config.json` sont supprimés.
3. Événements aléatoires : `random_events_engine.js` ne dessine plus sur le canvas. Il publie l'événement actif et le moteur de scène l'insère dans le calque `events` (image pleine, calques d'atlas ou animation).
4. Validation : `config_validator.js` vérifie les scènes (fichiers présents, conditions connues, ids uniques, zones dans la scène).
5. Retirer `drawWithCamera()`, `ROOM_IMAGE_KEY_RESOLVERS`, `drawParasites()`, `drawStaticEffect()` et la partie caméra de `camerasImages`.

Critères :

- Les 11 caméras s'affichent comme avant pour tous les états (présences, phases de Foxy, affiche par nuit et langue, événements).
- Ajouter une image d'état, une animation ou une zone d'action se fait sans toucher au JS.
- En vue caméra, aucun dessin canvas : le profil de performance ne montre plus de travail JS par image hors logique de jeu.

Prompt :

```text
Phase 2 du plan .github/Projet/03 - Technique/Plan_Mobile.md. Lis d'abord la section phase 2, puis camera.js (drawWithCamera, ROOM_IMAGE_KEY_RESOLVERS, onCamera), random_events_engine.js (drawActiveRandomEventOverlay), sprite_atlas.js, assets.json et rooms_config.json. Propose-moi le format définitif des scènes et le découpage en commits avant d'écrire le moteur. Ensuite : scene_engine.js en DOM avec panoramique par transform, convertisseur tools/scenes/migrer_scenes.js, branchement des événements aléatoires, validation dans config_validator.js. Vérifie chaque caméra et chaque état avec les boutons de debug avant de retirer l'ancien code.
```

---

### Phase 3 : moteur audio Web Audio

Objectif : des sons qui se lancent à coup sûr sur iPhone, avec un mixage qui fonctionne.

- Un seul `AudioContext`, créé au chargement et repris (`resume()`) au premier toucher ou clic. Un message discret « Touchez pour activer le son » si le contexte est suspendu au lancement d'une nuit.
- Chaque son passe par un `GainNode` ; le volume final reste `global × groupe × mixVolume × gain dynamique`, comme aujourd'hui, mais appliqué au nœud de gain, donc effectif sur iOS.
- Sons courts et boucles d'ambiance : téléchargés et décodés (`decodeAudioData`) au préchargement, joués par `AudioBufferSourceNode`. Les boucles utilisent `loop` avec `loopStart`/`loopEnd` quand le fichier boucle proprement, sinon le fondu croisé actuel, recalculé sur l'horloge de l'`AudioContext` (plus de `setInterval` de 100 ms).
- Sons longs (cassettes, appels, fins) : restent en `<audio>`, branchés au graphe par `createMediaElementSource` pour que le volume passe aussi par un `GainNode`. On évite ainsi de décoder des minutes de son en mémoire.
- L'API publique ne change pas : `playSound`, `stopSound`, `playSoundLoop`, `stopAllSounds`, `setSoundDynamicGain`, `setSoundTargetLevel`, les fonctions du mixeur. `tape.js` et `tape_analyser.js` sont à reprendre avec soin : ils lisent `gameSounds[].element`, et l'analyseur branche déjà les cassettes au graphe par `createMediaElementSource`, ce qu'un élément n'accepte qu'une fois. Le moteur doit partager ces sources avec l'analyseur au lieu d'en créer de nouvelles.
- Les balises `<audio>` des sons courts disparaissent de `index.html` : le catalogue `game_sounds.json` suffit. Mettre à jour la procédure `/ajouter-son` et `son.md`.
- Electron utilise le même moteur : un seul code.

Critères :

- Sur iPhone : ambiance de bureau, souffle de la tablette, nappe de menace, sons de caméra, portes et lumières se lancent dès la première nuit, sans exception dans la console.
- Le curseur de volume et les groupes du mixeur changent réellement le niveau sur iPhone.
- Les boucles ne présentent ni coupure ni claquement.

Prompt :

```text
Phase 3 du plan .github/Projet/03 - Technique/Plan_Mobile.md. Réécris le moteur de script/core/sounds.js sur la Web Audio API en gardant exactement son API publique. Lis d'abord son.md, .claude/rules (audio), game_sounds.json, tape.js et tape_analyser.js pour repérer tout ce qui dépend de gameSounds[].element. Sons courts et boucles en AudioBuffer, sons longs en MediaElementSource, déverrouillage au premier toucher. Mets à jour son.md, la procédure d'ajout de son et index.html.
```

---

### Phase 4 : boucle de rendu et bureau

Objectif : ne dessiner que ce qui change, au rythme de l'écran.

- Séparer logique et dessin : la logique de jeu garde un pas fixe de 1/60 s (horloge, énergie, IA), le dessin passe en `requestAnimationFrame`. Quand l'onglet est caché, le jeu se met en pause au lieu de rattraper le temps.
- Bureau : redessiner le canvas seulement quand le regard bouge, qu'une lumière ou une porte change, ou qu'une animation est visible. Limiter la résolution du canvas (`devicePixelRatio` plafonné à 1,5 sur mobile).
- Ventilateur et autres animations du bureau : WebP animé natif posé en DOM au-dessus du canvas, à la position calculée aujourd'hui par `office_animation.js` (assombrissement et masque cuits dans le fichier par l'outil de la phase 1 ou par `sharp`). `GifPlayer` est retiré.
- À terme, le bureau peut passer sur le moteur de scènes de la phase 2 (fond selon lumières et pouvoir, portes, écrans, hotspots en actions). À décider après la phase 5, selon le gain mesuré.

Réalisé (différences avec le prévu) :

- Ventilateur : pas de fichier cuit. Le GIF d'origine est posé en DOM ; recadrage, assombrissement (`filter: brightness`) et ellipse adoucie (`mask-image`) sont faits en CSS à partir de `office_animations.json`, inchangé.
- Le bureau est encore redessiné à chaque image : les zones cliquables pulsent en continu. Le coût JS d'un dessin est de 0,26 ms ; le gros gain vient de la suppression de `getImageData`/`putImageData`, qui forçaient une relecture du GPU.
- Pas de plafond de `devicePixelRatio` à poser : le canvas est déjà à la résolution CSS (`canvas.width = innerWidth`), sans multiplication par le ratio de l'écran.
- `hideGif()`, appelé à chaque image, ne touche plus le DOM si rien ne change.
- Le regard du bureau avance au même rythme à 60 et 120 images par seconde.

Critères :

- 60 images par seconde stables en vue caméra et bureau sur l'iPhone de référence, ou au moins 30 sans à-coups.
- Bureau immobile : aucune image redessinée.

Prompt :

```text
Phase 4 du plan .github/Projet/03 - Technique/Plan_Mobile.md. Sépare la logique de jeu (pas fixe 1/60 s, game_loop.js et night.js) du dessin (requestAnimationFrame, dessin seulement si l'état visible a changé), plafonne le devicePixelRatio sur mobile, et remplace GifPlayer pour le ventilateur par un WebP animé en DOM. Compare avec les mesures de la phase 0 et reporte les nouvelles.
```

---

### Phase 5 : contrôles tactiles et mise en page mobile

Objectif : un jeu qui se joue au pouce, en paysage, sans viser.

Pistes, à confirmer avec les retours de jeu sur téléphone :

- Viewport : abandonner `width=1280` pour une mise en page à la taille réelle de l'écran, avec une interface qui s'adapte (unités `vh`/`dvh`, `env(safe-area-inset-*)` pour l'encoche).
- Portes et lumières : grands boutons sur les bords gauche et droit, à portée des pouces ; lumière en appui maintenu, comme dans FNAF 1.
- Tablette : bouton large en bas de l'écran, ou glissé vers le haut.
- Regard dans le bureau : glisser au doigt, déjà en place ; vérifier la sensibilité.
- Plan des caméras : boutons d'au moins 44 px réels, plan agrandi ou caméras en liste sur petits écrans.
- Écoute de `pointerdown` plutôt que `click` pour les actions de jeu (réaction immédiate), et retour visuel au toucher.
- Plein écran ou application installée (PWA) : vérifier le comportement en mode standalone.

Réalisé, sans retour de jeu sur téléphone (à ajuster après la recette) :

- Barre de caméras en bas de l'écran à la place du plan, au doigt seulement (`touch_controls.js`, `style/web.css`). Le plan ne permettait pas des zones de 44 px réels : 2A et 2B sont à 30 px réels l'une de l'autre.
- Bouton de la tablette visible aussi dans le bureau, au même endroit pour ouvrir et fermer.
- Zones tactiles des portes et des lumières agrandies, sans changer l'affichage.
- Toucher un bouton ne fait plus tourner le regard.
- Non fait : le viewport réel. Toute l'interface est placée en pixels pour une page de 1280 px ; la reprendre est une refonte du HUD, à décider après la recette sur iPhone.

Critères :

- Une nuit complète jouée sur iPhone sans toucher raté ni zoom involontaire.
- Les zones tactiles font au moins 44 px réels.

Prompt :

```text
Phase 5 du plan .github/Projet/03 - Technique/Plan_Mobile.md. Voici mes retours de jeu sur téléphone : <retours>. Propose une mise en page mobile (croquis ASCII des écrans bureau et caméra) avant de coder. Ensuite : viewport réel, boutons portes et lumières aux pouces, tablette, plan des caméras, pointerdown, safe-area. La version PC doit rester inchangée.
```

---

### Phase 6 : recette et publication

- Jouer les nuits 1 à 5 sur iPhone et sur PC ; vérifier les fins, le terminal, les cassettes, le journal.
- Mettre à jour [Version_Web.md](Version_Web.md), [son.md](son.md) et le Carnet du développeur.
- Décider de la réactivation de la clé d'accès (`ACCESS_KEY_REQUIRED` dans `script/web/access_gate.js`).
- Publier : avancer `main` sur `develop` et pousser. Poser un tag (`mobile-1.0`).

## Décisions à prendre

- Prise : rendu DOM pour les scènes caméra (phase 2).
- Prise : décalage de synchronisation abandonné (phase 1).
- Passage du bureau sur le moteur de scènes (fin de phase 4).
- Liste précise des problèmes de contrôles (phase 5).

## Mesures

Temps JS d'un tick de dessin (`onCamera()`), moyenne sur 120 à 300 appels, Chrome sur PC, canvas de 1920 x 911. Ce temps ne compte pas la rastérisation du canvas, qui est le gros du coût sur iPhone pour les milliers de petits rectangles du bruit : le gain réel sur téléphone est plus grand que ce que montre le tableau. Les images par seconde ne sont pas mesurables dans le navigateur piloté (affichage bridé) : à relever sur l'iPhone avec `?fps=1`.

| Situation | Avant (archive v2026) | Après phase 2 | iPhone |
|-----------|----------------------|---------------|--------|
| Bureau immobile | 0,10 ms | inchangé | |
| Caméra 1A | 0,80 ms | 0,06 ms | |
| Caméra en recharge | 2,75 ms | 0,06 ms | |
