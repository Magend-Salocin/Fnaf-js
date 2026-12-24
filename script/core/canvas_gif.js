// canvas_gif.js
// Les écrans animés du bureau (jumpscares, coupure de courant, 6 h) sont des
// GIF : le canvas ne sait pas les jouer. showGif() les affiche dans
// <img id="gameCanvasGif"> à la place du canvas, hideGif() rend la main au
// canvas. Le DOM n'est touché que si l'état change : hideGif() est appelé à
// chaque image du bureau.

let _shownCanvasGifSrc = null;

function showGif(image) {
  if (_shownCanvasGifSrc === image.src) return;
  _shownCanvasGifSrc = image.src;
  document.getElementById('gameCanvasGif').src = image.src;
  document.getElementById('gameCanvas').style.display = 'none';
  document.getElementById('gameCanvasGif').style.display = 'block';
}

function hideGif() {
  if (_shownCanvasGifSrc === null) return;
  _shownCanvasGifSrc = null;
  document.getElementById('gameCanvasGif').removeAttribute('src');
  document.getElementById('gameCanvasGif').style.display = 'none';
  document.getElementById('gameCanvas').style.display = 'block';
}

function isGif(image) {
  return image.src.toLowerCase().endsWith('.gif');
}
