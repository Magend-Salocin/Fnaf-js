# Scènes des caméras

Ce que montre chaque caméra est décrit dans `script/config/camera_scenes.json`, sans code. Le moteur (`script/core/scene_engine.js`) pose la scène en DOM au-dessus du canvas : le navigateur compose les images, joue les animations et déplace le panoramique, le JS ne redessine rien.

Dimensions et panoramique restent dans `rooms_config.json` (`width`, `height`, `maxCameraOffset`). Toutes les positions d'une scène sont en pixels de scène : 1200 x 720 pour la plupart des salles, l'image de base faisant 1600 de large.

## Format

```json
"1c": {
  "noise": { "preset": "cam_fort", "opacity": 1 },
  "layers": [
    { "id": "fond", "type": "image", "states": [
      { "when": { "foxyPhase": "TETE_SORTIE" }, "src": "images/rooms/1c_pirate_cove/1c_b0_c0_f0_01.jpg" },
      { "src": "images/rooms/1c_pirate_cove/1c_b0_c0_f0_00.jpg" }
    ]},
    { "id": "rideau", "type": "anim", "src": "images/rooms/1c_pirate_cove/rideau.webp",
      "x": 610, "y": 120, "w": 300, "when": { "night": { "min": 3 } } },
    { "id": "evenements", "type": "events" }
  ],
  "actions": [
    { "id": "radio", "label": "Radio", "zone": { "x": 1200, "y": 300, "w": 120, "h": 90 },
      "when": { "notFlag": "radio_ecoutee" }, "do": ["playSound:radio_static", "flag:radio_ecoutee"] }
  ],
  "transitions": {
    "enter": { "noise": "coupure", "duration": 200 },
    "stateChange": { "noise": "coupure", "duration": 350 }
  }
}
```

Les calques sont empilés dans l'ordre de la liste : le premier est au fond.

## Calques

| Type | Rôle |
|------|------|
| `image` | Image fixe. Avec `states`, la première entrée dont `when` est vrai est affichée ; la dernière, sans `when`, sert de défaut (le validateur le vérifie). Sans `x`, l'image prend toute la hauteur et suit le panoramique. |
| `anim` | GIF ou WebP animé, joué par le navigateur. Affiché quand `when` est vrai. |
| `atlas` | Sprites d'un atlas (`"sprites": [{ "sprite": "foxy/car_front", "x": 1080, "y": 672, "scale": 0.42 }]`, même format que les `layers` des événements, cf. `sprite_atlas.js`). Dessinés une fois dans un canvas à la taille de l'image de base. |
| `events` | Emplacement des événements aléatoires actifs sur cette caméra (image pleine ou calques d'atlas). |
| `overlay` | Image ou animation plein cadre qui ne suit pas le panoramique (vignette, reflet de l'écran). |

`x`, `y`, `w`, `h` placent un calque `image`, `anim` ou `overlay` en pixels de scène. Sans `h`, la hauteur suit les proportions du fichier.

## Ambiance

`ambience` (facultatif) liste de petits mouvements qui évitent une image figée. Ils sont posés juste au-dessus de l'image de base, sous les événements, et suivent le panoramique ; positions en pixels de scène, c'est-à-dire de l'image (1600 x 720 pour la plupart des salles). Tout est en CSS (`style/scenes.css`), coupé avec `prefers-reduced-motion`.

| Type | Champs | Effet |
|------|--------|-------|
| `sway` | `x`, `y`, `w`, `h`, `pivot` [x, y] dans la zone (défaut : milieu du haut), `angle` en degrés (1,5), `duration` en s (5), `phase` en s | La zone de l'image de base oscille autour de son point d'accroche (étoiles suspendues). C'est une copie aux bords fondus de l'image affichée, mise à jour quand l'état change : garder un angle faible et une zone dont les bords sont sombres et unis, sinon le décalage se voit. |
| `glow` | `x`, `y` (centre), `r` (150), `rhythm` : `breathe` ou `buzz`, `color` | Halo de lampe qui respire lentement, ou néon qui grésille par salves. |
| `dim` | `depth` (0,25), `duration` en s (9) | Toute la salle baisse brièvement une fois par cycle, comme une ampoule qui faiblit. Ne suit pas le panoramique. |
| `sparkle` | `points` : [[x, y], ...] | Reflets brefs, décalés, sur des paillettes ou des étoiles. |
| `dust` | `x`, `y`, `w`, `h`, `count` (8) | Poussière qui flotte dans un faisceau. |

Exemple (caméra 4A, la lampe du couloir) :

```json
"ambience": [
  { "type": "glow", "x": 360, "y": 70, "r": 280, "rhythm": "buzz", "color": "rgba(255, 252, 235, 0.3)" },
  { "type": "dust", "x": 160, "y": 40, "w": 420, "h": 380, "count": 10 }
]
```

Le validateur signale un type inconnu ou une zone incomplète.

## Conditions `when`

Toutes les conditions d'un `when` doivent être vraies.

| Clé | Valeur lue |
|-----|------------|
| `b`, `c`, `f` | Présence de Bonnie, Chica, Freddy dans la salle (0 ou 1), comme les noms d'image `_b1_c0_f0` |
| `foxy` | Présence de Foxy (0 ou 1) |
| `foxyPhase` | `INACTIF`, `TETE_SORTIE`, `PRET_A_SORTIR`, `COURSE`, `RETRAIT` |
| `night` | Numéro de la nuit |
| `lang` | `fr` ou `en` |
| `hour` | Heure de jeu, 0 pour minuit |
| `power` | Énergie restante, 0 à 100 |
| `flag`, `notFlag` | Drapeau posé (ou non) par une action ; texte ou liste |

Forme de la valeur attendue : un nombre ou un texte demande l'égalité (`"night": 3`), une liste demande l'une des valeurs (`"foxyPhase": ["INACTIF", "RETRAIT"]`), un objet demande une plage (`"night": { "min": 5 }`, `"power": { "max": 20 }`).

## Actions

Une action est une zone touchable (`zone`, en pixels de scène) qui suit le panoramique. Elle réagit au toucher ou au clic (`pointerdown`), seulement quand son `when` est vrai. `do` est un effet ou une liste d'effets :

| Effet | Résultat |
|-------|----------|
| `playSound:<id>` | Joue un son de `game_sounds.json` |
| `flag:<nom>` | Pose un drapeau, lisible par les conditions |
| `unflag:<nom>` | Retire un drapeau |
| `event:<id>` | Déclenche un événement de `random_events_data.json` |

Les drapeaux sont remis à zéro au début de chaque nuit.

## Bruit et transitions

`noise.preset` désigne un preset de `script/config/video_noise.json` ; `opacity` en règle l'intensité pour la salle. Une scène sans `noise` (la cuisine, caméra 6) n'a pas de bruit.

Les transitions jouent un bruit plein cadre pendant `duration` millisecondes : `enter` à l'ouverture de la tablette ou au changement de caméra, `stateChange` quand l'image d'un calque `image` change pendant qu'on regarde (un animatronic arrive ou part), comme dans FNAF 1.

En recharge, la scène est couverte par le preset `recharge` et le décompte.

### Générer le bruit

```text
npm run bruit             tous les presets
npm run bruit -- cam_fort un seul
```

L'outil (`tools/bruit/generer_bruit.js`) écrit `images/_cam/noise/<preset>.webp`. Les effets reprennent l'ancien bruit dessiné en JS : grain, bandes horizontales, lignes verticales, scintillement, flash. Les fichiers sont rendus à mi-résolution (`output.scale`) et agrandis sans lissage, ce qui garde le grain net et divise le poids. Les scanlines et la bande de balayage ne sont pas dans le fichier : ce sont des dégradés CSS, fixes ou animés, tirés du même preset. Pour régler un preset : modifier le JSON, relancer l'outil, ouvrir `tools/bruit/apercu.html` par `npm run web`.

Le format est WebP et non GIF : le GIF n'a que de la transparence tout ou rien, le grain semi-transparent n'y passe pas.

## Ajouter un contenu

- Nouvelle image d'état : ajouter une entrée dans `states`, avant l'état par défaut.
- Animation : fichier `.webp` ou `.gif` dans le dossier de la salle, calque `anim` avec sa position.
- Objet touchable : une entrée dans `actions`.

Au lancement, `[ConfigValidator]` signale les conditions, effets, presets et types inconnus ; `node tools/check_assets.js` signale les fichiers absents.
