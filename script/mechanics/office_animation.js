// office_animation.js
// Anime des objets du decor dans l'image du bureau : aujourd'hui la grille
// du ventilateur, dont seule la partie utile de spinning_fan.gif est reprise.
// Les zones viennent de office_animations.json ; elles sont normalisees,
// donc l'animation suit le panoramique du bureau et disparait sur les images
// qui ne la declarent pas (coupure de courant, jumpscares).
//
// Chaque animation est un element DOM pose au-dessus du canvas
// (#office-animations) : le navigateur joue le GIF lui-meme. Le recadrage
// (`source`), l'assombrissement (`brightness`) et la decoupe en ellipse
// (`shape`, `feather`) sont faits en CSS. Le JS ne fait que replacer
// l'element quand le bureau bouge.

/** Elements des animations, indexes par id. */
const officeAnimationElements = {};

/**
 * Cree les elements des animations du bureau. A appeler une fois au
 * demarrage : le GIF est ainsi telecharge avant la premiere nuit.
 */
function preloadOfficeAnimations() {
  const layer = document.getElementById('office-animations');
  if (!layer) return;

  getDeclaredOfficeAnimations().forEach(animation => {
    const container = document.createElement('div');
    container.className = 'office-animation';
    container.hidden = true;

    if (animation.shape === 'ellipse') {
      // Opaque jusqu'a (1 - feather) du rayon, puis fondu vers le bord :
      // une decoupe nette laisserait une marche visible sur le decor.
      const solid = Math.round((1 - Math.min(Math.max(animation.feather ?? 0, 0), 1)) * 100);
      const mask = `radial-gradient(closest-side, #000 ${solid}%, transparent 100%)`;
      container.style.webkitMaskImage = mask;
      container.style.maskImage = mask;
    }

    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    // Le GIF a ete exporte d'un rendu plus clair que le bureau actuel.
    image.style.filter = `brightness(${animation.brightness ?? 1})`;
    image.src = animation.gif;
    container.appendChild(image);
    layer.appendChild(container);

    officeAnimationElements[animation.id] = { container, image, signature: null };
  });
}

/** Masque toutes les animations (vue sans bureau, ecran de fin...). */
function hideOfficeAnimations() {
  Object.values(officeAnimationElements).forEach(entry => {
    if (entry.container.hidden) return;
    entry.container.hidden = true;
    entry.signature = null;
  });
}

/**
 * Place une animation sur sa zone, en pixels CSS. La source du GIF est
 * etiree a la taille de la zone, le reste du GIF deborde et est coupe.
 */
function placeOfficeAnimation(entry, animation, box) {
  const { container, image } = entry;
  const gifWidth = image.naturalWidth;
  const gifHeight = image.naturalHeight;
  if (!gifWidth) return; // GIF pas encore charge : replace au prochain dessin

  const source = animation.source || { x: 0, y: 0, width: gifWidth, height: gifHeight };
  const scaleX = box.width / source.width;
  const scaleY = box.height / source.height;

  container.style.left = `${box.x}px`;
  container.style.top = `${box.y}px`;
  container.style.width = `${box.width}px`;
  container.style.height = `${box.height}px`;
  image.style.left = `${-source.x * scaleX}px`;
  image.style.top = `${-source.y * scaleY}px`;
  image.style.width = `${gifWidth * scaleX}px`;
  image.style.height = `${gifHeight * scaleY}px`;
  container.hidden = false;
}

/**
 * Place les animations du bureau sur l'image qui vient d'etre dessinee.
 * Les coordonnees sont celles passees a ctx.drawImage(), en pixels canvas :
 * les animations suivent exactement le panoramique. Le DOM n'est touche que
 * si la position a change.
 * @param {CanvasRenderingContext2D} ctx - Contexte de dessin (non utilise, garde la signature des autres calques)
 * @param {string} officeImageKey - Cle de l'image du bureau affichee
 * @param {number} drawX - Abscisse de l'image dessinee
 * @param {number} drawY - Ordonnee de l'image dessinee
 * @param {number} drawWidth - Largeur de l'image dessinee
 * @param {number} drawHeight - Hauteur de l'image dessinee
 */
function drawOfficeAnimations(ctx, officeImageKey, drawX, drawY, drawWidth, drawHeight) {
  const visible = new Set();

  getOfficeAnimations(officeImageKey).forEach(animation => {
    const entry = officeAnimationElements[animation.id];
    if (!entry) return;
    visible.add(animation.id);

    const signature = [officeImageKey, drawX, drawY, drawWidth, drawHeight, canvas.width, canvas.height].join('|');
    if (signature === entry.signature) return;

    // Pixels canvas -> pixels CSS : le canvas peut etre affiche a une autre
    // taille que sa resolution.
    const rect = canvas.getBoundingClientRect();
    const ratioX = rect.width / canvas.width;
    const ratioY = rect.height / canvas.height;
    placeOfficeAnimation(entry, animation, {
      x: rect.left + (drawX + animation.rect.x * drawWidth) * ratioX,
      y: rect.top + (drawY + animation.rect.y * drawHeight) * ratioY,
      width: animation.rect.width * drawWidth * ratioX,
      height: animation.rect.height * drawHeight * ratioY
    });
    if (!entry.container.hidden) entry.signature = signature;
  });

  Object.entries(officeAnimationElements).forEach(([id, entry]) => {
    if (!visible.has(id) && !entry.container.hidden) {
      entry.container.hidden = true;
      entry.signature = null;
    }
  });
}
