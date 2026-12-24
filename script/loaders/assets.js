//asset.js
// Charge les chemins des images du bureau (the_office) depuis assets.json.
// Pour ajouter/modifier un chemin, edite le JSON, pas ce fichier. Les
// images des cameras sont declarees par les scenes (camera_scenes.json).
//
// Rappel salles -> cameras :
// Backstage		Cam 5
// Dining Area		Cam 1A, 1B, 1C
// East Hall		Cam 4A, 4B
// Pirates Cove		Cam 7
// Restrooms		Cam 3
// Show Stage		Cam 1A, 1B, 1C
// Supply Closet	Cam 6
// The Office		(Pas de caméra)
// West Hall		Cam 2A, 2B

function loadAssetsConfigSync() {
  try {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "script/config/assets.json", false);
    xhr.send(null);
    // En file://, un chargement reussi renvoie status 0 (pas de vrai code HTTP).
    if (xhr.status !== 0 && xhr.status !== 200) {
      console.error(`[Assets] assets.json : statut HTTP ${xhr.status}`);
      return { theOffice: {} };
    }
    return JSON.parse(xhr.responseText);
  } catch (err) {
    console.error("[Assets] Impossible de charger assets.json", err);
    return { theOffice: {} };
  }
}

const _assetsConfigData = loadAssetsConfigSync();
const the_office = _assetsConfigData.theOffice;

const loadedTheOfficeImages = {}; // Objet pour stocker les images de the_office

// Images des scenes de camera, gardees en memoire pour que le cache du
// navigateur les ait deja quand une camera s'ouvre.
const preloadedCameraSceneImages = [];

// Fonction pour précharger les images
async function preloadImages() {
  getCameraSceneSources().forEach(src => {
    const img = new Image();
    img.src = src;
    preloadedCameraSceneImages.push(img);
  });

  // Charger les images de the_office
  for (const key in the_office) {
    const path = the_office[key];
    if (typeof path === 'string') {
      const img = new Image();
      img.src = path;
      loadedTheOfficeImages[key] = img;
    }
  }
}
