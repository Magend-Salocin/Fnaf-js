// camera_scenes.js
// Charge les scènes des caméras (camera_scenes.json) et les presets de bruit
// vidéo (video_noise.json). Pour modifier une scène ou un bruit, éditer le
// JSON, pas ce fichier. Rendu : script/core/scene_engine.js.

function loadJsonConfigSync(path, fallback) {
  try {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", path, false);
    xhr.send(null);
    // En file://, un chargement réussi renvoie le statut 0.
    if (xhr.status !== 0 && xhr.status !== 200) {
      console.error(`[CameraScenes] ${path} : statut HTTP ${xhr.status}`);
      return fallback;
    }
    return JSON.parse(xhr.responseText);
  } catch (err) {
    console.error(`[CameraScenes] Impossible de charger ${path}`, err);
    return fallback;
  }
}

const CAMERA_SCENES = loadJsonConfigSync("script/config/camera_scenes.json", { scenes: {} }).scenes;
const VIDEO_NOISE = loadJsonConfigSync("script/config/video_noise.json", { output: {}, presets: {} });

/**
 * Chemin du fichier généré pour un preset de bruit (cf. npm run bruit).
 * @param {string} presetName
 * @returns {string}
 */
function getNoisePresetSrc(presetName) {
  return `${VIDEO_NOISE.output.dir || 'images/_cam/noise'}/${presetName}.webp`;
}

/**
 * Toutes les images et animations déclarées par les scènes, pour le
 * préchargement.
 * @returns {string[]}
 */
function getCameraSceneSources() {
  const sources = new Set();
  Object.values(CAMERA_SCENES).forEach(scene => {
    (scene.layers || []).forEach(layer => {
      if (layer.src) sources.add(layer.src);
      (layer.states || []).forEach(state => state.src && sources.add(state.src));
    });
    if (scene.noise?.preset) sources.add(getNoisePresetSrc(scene.noise.preset));
    Object.values(scene.transitions || {}).forEach(t => t?.noise && sources.add(getNoisePresetSrc(t.noise)));
  });
  sources.add(getNoisePresetSrc('recharge'));
  return [...sources];
}
