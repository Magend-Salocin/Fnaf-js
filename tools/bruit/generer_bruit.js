#!/usr/bin/env node
/**
 * Générateur du bruit vidéo des caméras.
 *
 * Lit les presets de script/config/video_noise.json et produit pour chacun
 * une animation WebP en boucle, transparente sauf si le preset a un fond.
 * Le moteur de scènes la pose par-dessus l'image de la caméra : le
 * navigateur la joue, le JS ne calcule plus rien.
 *
 * Usage :
 *   npm run bruit             tous les presets
 *   npm run bruit -- recharge un seul preset
 *
 * Écrit aussi tools/bruit/apercu.html (à ouvrir directement depuis le
 * disque), qui montre chaque preset sur une image de caméra, avec les
 * scanlines et la bande de balayage jouées en CSS comme dans le jeu.
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.resolve(__dirname, '..', '..');
const CONFIG_PATH = path.join(ROOT, 'script', 'config', 'video_noise.json');

/** Générateur pseudo-aléatoire à graine (mulberry32). */
function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tire un nombre dans [min, max]. */
function between(random, [min, max]) {
  return min + random() * (max - min);
}

/**
 * Image RGBA en alpha non prémultiplié, avec un remplissage de rectangle
 * composé « par-dessus » (source-over), comme fillRect sur un canvas.
 */
class Frame {
  /**
   * @param {number} width - Largeur du fichier, en pixels
   * @param {number} height - Hauteur du fichier, en pixels
   * @param {string|null} background - Couleur de fond, null = transparent
   * @param {number} scale - Pixels de scène par pixel de fichier
   */
  constructor(width, height, background, scale) {
    this.width = width;
    this.height = height;
    this.scale = scale;
    this.pixels = new Float32Array(width * height * 4);
    if (background) {
      const [r, g, b] = parseHexColor(background);
      for (let i = 0; i < this.pixels.length; i += 4) {
        this.pixels[i] = r;
        this.pixels[i + 1] = g;
        this.pixels[i + 2] = b;
        this.pixels[i + 3] = 1;
      }
    }
  }

  /** Rectangle en pixels de scène ; au moins un pixel de fichier. */
  fillRect(x, y, width, height, gray, alpha) {
    x /= this.scale;
    y /= this.scale;
    width = Math.max(1, width / this.scale);
    height = Math.max(1, height / this.scale);
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(this.width, Math.ceil(x + width));
    const y1 = Math.min(this.height, Math.ceil(y + height));
    const color = gray / 255;

    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const i = (py * this.width + px) * 4;
        const baseAlpha = this.pixels[i + 3];
        const outAlpha = alpha + baseAlpha * (1 - alpha);
        if (outAlpha === 0) continue;
        for (let c = 0; c < 3; c++) {
          this.pixels[i + c] = (color * alpha + this.pixels[i + c] * baseAlpha * (1 - alpha)) / outAlpha;
        }
        this.pixels[i + 3] = outAlpha;
      }
    }
  }

  toBuffer() {
    const bytes = Buffer.alloc(this.pixels.length);
    for (let i = 0; i < this.pixels.length; i++) {
      bytes[i] = Math.round(Math.min(1, Math.max(0, this.pixels[i])) * 255);
    }
    return bytes;
  }
}

function parseHexColor(hex) {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map(channel => channel / 255);
}

/**
 * Dessine une image du preset. Les effets suivent l'ordre de l'ancien
 * drawParasites() : bandes, grain, lignes verticales, flash. Les scanlines,
 * fixes, sont un dégradé CSS du moteur de scènes. `width` et `height` sont
 * en pixels de scène : Frame convertit vers la résolution du fichier.
 */
function drawFrame(preset, width, height, scale, random) {
  const frame = new Frame(Math.round(width / scale), Math.round(height / scale), preset.background, scale);
  const flicker = Math.min(1, between(random, preset.flicker || [1, 1]));

  if (preset.bands) {
    const count = Math.max(1, Math.floor(height / preset.bands.density));
    for (let i = 0; i < count; i++) {
      frame.fillRect(0, random() * height, width, between(random, preset.bands.height), 255,
        between(random, preset.bands.alpha) * flicker);
    }
  }

  if (preset.grain) {
    const count = Math.floor((width * height) / preset.grain.density);
    for (let i = 0; i < count; i++) {
      const size = Math.round(between(random, preset.grain.size));
      frame.fillRect(random() * width, random() * height, size, size, 200,
        between(random, preset.grain.alpha) * flicker);
    }
  }

  if (preset.verticalLines) {
    const count = Math.floor(width / preset.verticalLines.density);
    for (let i = 0; i < count; i++) {
      frame.fillRect(random() * width, 0, 1, height, 255, preset.verticalLines.alpha * flicker);
    }
  }

  if (preset.flashChance && random() < preset.flashChance) {
    frame.fillRect(0, 0, width, height, 255, 0.06);
  }

  return frame;
}

async function generatePreset(name, preset, output) {
  const { width, height } = output;
  const scale = output.scale || 1;
  const random = createRandom(preset.seed);
  const frames = [];

  for (let i = 0; i < preset.frames; i++) {
    const frame = drawFrame(preset, width, height, scale, random);
    const raw = { width: frame.width, height: frame.height, channels: 4 };
    frames.push(await sharp(frame.toBuffer(), { raw }).png().toBuffer());
  }

  const delay = Math.round(1000 / preset.fps);
  const target = path.join(ROOT, output.dir, `${name}.webp`);
  await sharp(frames, { join: { animated: true } })
    .webp({ loop: 0, delay: frames.map(() => delay), quality: preset.quality ?? output.quality, alphaQuality: preset.quality ?? output.quality })
    .toFile(target);

  const sizeKb = Math.round(fs.statSync(target).size / 1024);
  console.log(`${name.padEnd(10)} ${preset.frames} images, ${sizeKb} Ko -> ${path.relative(ROOT, target)}`);
}

const PREVIEW_BACKGROUND = 'images/rooms/1a_show_stage/1a_b1_c1_f1.jpg';

/** Page d'aperçu : un cadre par preset, mêmes effets CSS que style/scenes.css. */
function writePreview(config) {
  const frames = Object.entries(config.presets).map(([name, preset]) => {
    const src = `../../${config.output.dir}/${name}.webp`;
    const lines = preset.scanlines
      ? `<div class="lines" style="background-image:repeating-linear-gradient(to bottom, rgba(255,255,255,${preset.scanlines.alpha}) 0 1px, transparent 1px ${preset.scanlines.spacing}px)"></div>`
      : '';
    const band = preset.trackingBand
      ? `<div class="track" style="animation-duration:${preset.trackingBand.duration}s"><div class="band" style="height:${preset.trackingBand.height * 2}px;background:linear-gradient(rgba(255,255,255,0),rgba(255,255,255,${preset.trackingBand.alpha}),rgba(255,255,255,0))"></div></div>`
      : '';
    return `<figure><div class="frame"><img class="bg" src="../../${PREVIEW_BACKGROUND}" alt=""><img class="noise" src="${src}" alt="">${lines}${band}</div><figcaption>${name}</figcaption></figure>`;
  }).join('\n');

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Aperçu du bruit vidéo</title>
<style>
body { margin: 0; padding: 16px; background: #111; color: #ddd; font: 14px monospace; display: flex; flex-wrap: wrap; gap: 16px; }
figure { margin: 0; }
.frame { position: relative; width: 600px; height: 360px; overflow: hidden; background: #000; }
.frame > * { position: absolute; inset: 0; width: 100%; height: 100%; }
.bg { object-fit: cover; object-position: left; }
.noise { image-rendering: pixelated; }
.track { animation: track linear infinite; }
.band { position: absolute; left: 0; right: 0; top: 0; transform: translateY(-100%); }
@keyframes track { from { transform: translateY(0); } to { transform: translateY(110%); } }
</style></head><body>
<!-- Généré par npm run bruit : ne pas éditer. -->
${frames}
</body></html>
`;
  fs.writeFileSync(path.join(__dirname, 'apercu.html'), html);
}

async function main() {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const requested = process.argv[2];
  const names = requested ? [requested] : Object.keys(config.presets);

  for (const name of names) {
    if (!config.presets[name]) {
      console.error(`Preset inconnu : ${name}. Presets : ${Object.keys(config.presets).join(', ')}`);
      process.exitCode = 1;
      return;
    }
  }

  fs.mkdirSync(path.join(ROOT, config.output.dir), { recursive: true });
  for (const name of names) {
    await generatePreset(name, config.presets[name], config.output);
  }
  writePreview(config);
  console.log('Aperçu : tools/bruit/apercu.html');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
