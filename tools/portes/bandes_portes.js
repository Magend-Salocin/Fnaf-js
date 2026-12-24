/*
 * npm run portes : découpe les animations des portes (images/_doors/*.gif)
 * en bandes verticales PNG, une image sous l'autre (<nom>_bande.png).
 *
 * Les GIF ne jouent qu'une fois : réaffichés, les navigateurs sautaient
 * souvent à leur dernière image, et la porte semblait ne pas bouger. La
 * bande est animée en CSS (style/style.css, .door-anim), ce qui la rejoue
 * à chaque toucher. À relancer si un GIF de porte change.
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const DIR = path.join(__dirname, '..', '..', 'images', '_doors');

async function toStrip(file) {
  const source = path.join(DIR, file);
  const { width, pageHeight, pages } = await sharp(source, { animated: true }).metadata();
  // Une GIF animée se lit comme une seule image haute de toutes ses pages.
  const output = path.join(DIR, file.replace(/\.gif$/, '_bande.png'));
  await sharp(source, { animated: true }).png({ compressionLevel: 9, palette: true }).toFile(output);
  const size = Math.round(fs.statSync(output).size / 1024);
  console.log(`${path.basename(output)} : ${pages} images de ${width} x ${pageHeight}, ${size} Ko`);
}

(async () => {
  const gifs = fs.readdirSync(DIR).filter(file => file.endsWith('.gif'));
  for (const file of gifs) await toStrip(file);
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
