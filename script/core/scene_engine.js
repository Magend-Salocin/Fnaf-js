/* ============================================================
   MOTEUR DE SCÈNES DES CAMÉRAS
   ------------------------------------------------------------
   Une scène (script/config/camera_scenes.json) est une pile de
   calques posés en DOM au-dessus du canvas : images selon l'état
   du jeu, animations GIF ou WebP, sprites d'atlas, événements
   aléatoires, overlays, zones d'action touchables, bruit vidéo.

   Le panoramique est un transform sur le conteneur des calques et
   le bruit est une animation pré-générée (npm run bruit) : le
   navigateur compose le tout sur le GPU, le JS ne redessine rien.
   À chaque tick, render() évalue les conditions et ne touche au
   DOM que si quelque chose a changé.

   Format, conditions et actions : .github/Projet/03 - Technique/
   Scenes_Cameras.md.
   ============================================================ */

const SceneEngine = (() => {
  /** Drapeaux posés par les actions des scènes, remis à zéro à chaque nuit. */
  const flags = new Set();

  let root = null;
  let visible = false;
  let current = null;
  let burstTimer = null;

  /* ---------------- Conditions ---------------- */

  /**
   * État du jeu lu par les conditions `when`. Calculé à chaque tick pour
   * la seule caméra affichée.
   */
  function getContext(cameraId) {
    const roomData = (typeof rooms !== 'undefined' && rooms[cameraId]) || {};
    const foxyStatus = (typeof foxy !== 'undefined' && foxy.foxyInstance)
      ? foxy.foxyInstance.getStatus()
      : null;

    return {
      b: roomData.b,
      c: roomData.c,
      f: roomData.f,
      foxy: roomData.foxy,
      foxyPhase: foxyStatus ? foxyStatus.phase : null,
      night: typeof _night !== 'undefined' ? _night : 1,
      lang: window.selectedLanguage || window.FNAF_DEFAULT_LANGUAGE || 'fr',
      hour: typeof gameTime !== 'undefined' ? gameTime.hours : 0,
      power: typeof power !== 'undefined' ? power : 100
    };
  }

  /** Nombre ou texte : égalité. Tableau : une des valeurs. Objet : plage {min, max}. */
  function matchValue(expected, actual) {
    if (Array.isArray(expected)) return expected.includes(actual);
    if (expected !== null && typeof expected === 'object') {
      return (expected.min === undefined || actual >= expected.min)
        && (expected.max === undefined || actual <= expected.max);
    }
    return expected === actual;
  }

  function matches(when, context) {
    if (!when) return true;
    return Object.entries(when).every(([key, expected]) => {
      if (key === 'flag') return [].concat(expected).every(name => flags.has(name));
      if (key === 'notFlag') return [].concat(expected).every(name => !flags.has(name));
      return matchValue(expected, context[key]);
    });
  }

  /* ---------------- Construction du DOM ---------------- */

  function createElement(tag, className, parent) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (parent) parent.appendChild(element);
    return element;
  }

  function createImage(src, className, parent) {
    const image = createElement('img', className, parent);
    image.alt = '';
    image.draggable = false;
    image.decoding = 'async';
    image.src = src;
    return image;
  }

  /** Position explicite d'un calque, en pixels de scène, si elle est donnée. */
  function applyBox(element, layer) {
    if (layer.x === undefined) return;
    element.classList.add('scene-positioned');
    element.style.left = `${layer.x}px`;
    element.style.top = `${layer.y || 0}px`;
    if (layer.w !== undefined) element.style.width = `${layer.w}px`;
    if (layer.h !== undefined) element.style.height = `${layer.h}px`;
  }

  function buildLayer(layer, world, viewport) {
    const parent = layer.type === 'overlay' ? viewport : world;
    const container = createElement('div', `scene-layer scene-layer-${layer.type}`, parent);
    const entry = { layer, container, active: -1 };

    if (layer.type === 'image') {
      // Une balise par état, affichée ou masquée : changer d'état ne
      // recharge ni ne redécode rien, il n'y a pas de clignotement.
      entry.images = (layer.states || [{ src: layer.src }]).map(state => {
        const image = createImage(state.src, 'scene-image', container);
        applyBox(image, layer);
        image.hidden = true;
        return image;
      });
    } else if (layer.type === 'anim' || layer.type === 'overlay') {
      entry.images = [createImage(layer.src, 'scene-image', container)];
      applyBox(entry.images[0], layer);
      entry.images[0].hidden = true;
    } else if (layer.type === 'atlas') {
      entry.canvas = null;
    } else if (layer.type === 'events') {
      entry.eventId = null;
    }
    return entry;
  }

  function buildNoise(noise, viewport) {
    if (!noise?.preset) return null;
    const preset = VIDEO_NOISE.presets[noise.preset] || {};
    const container = createElement('div', 'scene-noise', viewport);
    container.style.opacity = noise.opacity ?? 1;

    createImage(getNoisePresetSrc(noise.preset), 'scene-noise-anim', container);

    if (preset.scanlines) {
      const lines = createElement('div', 'scene-scanlines', container);
      const { spacing, alpha } = preset.scanlines;
      lines.style.backgroundImage =
        `repeating-linear-gradient(to bottom, rgba(255,255,255,${alpha}) 0 1px, transparent 1px ${spacing}px)`;
    }

    if (preset.trackingBand) {
      const track = createElement('div', 'scene-tracking-track', container);
      const band = createElement('div', 'scene-tracking-band', track);
      const { height, alpha, duration } = preset.trackingBand;
      track.style.animationDuration = `${duration}s`;
      band.style.height = `${height * 2}px`;
      band.style.background =
        `linear-gradient(to bottom, rgba(255,255,255,0), rgba(255,255,255,${alpha}), rgba(255,255,255,0))`;
    }
    return container;
  }

  function buildAction(action, world) {
    const button = createElement('button', 'scene-action', world);
    button.type = 'button';
    button.setAttribute('aria-label', action.label || action.id);
    button.style.left = `${action.zone.x}px`;
    button.style.top = `${action.zone.y}px`;
    button.style.width = `${action.zone.w}px`;
    button.style.height = `${action.zone.h}px`;
    button.addEventListener('pointerdown', event => {
      event.stopPropagation();
      runAction(action);
    });
    return { action, button };
  }

  function buildScene(cameraId) {
    const scene = CAMERA_SCENES[cameraId];
    const room = roomsArray.find(r => r.cameraId === cameraId);
    if (!scene || !room) return null;

    const viewport = createElement('div', 'scene-viewport', root);
    viewport.style.width = `${room.width}px`;
    viewport.style.height = `${room.height}px`;
    const world = createElement('div', 'scene-world', viewport);

    const layers = (scene.layers || []).map(layer => buildLayer(layer, world, viewport));
    const actions = (scene.actions || []).map(action => buildAction(action, world));
    buildNoise(scene.noise, viewport);

    const burst = createElement('img', 'scene-burst', viewport);
    burst.alt = '';
    burst.hidden = true;

    const recharge = createElement('div', 'scene-recharge', viewport);
    createImage(getNoisePresetSrc('recharge'), 'scene-noise-anim', recharge);
    const rechargeText = createElement('div', 'scene-recharge-text', recharge);
    recharge.hidden = true;

    return {
      cameraId, scene, room, viewport, world, layers, actions, burst, recharge, rechargeText,
      rechargeLabel: null, sourceX: null
    };
  }

  /* ---------------- Mise à jour ---------------- */

  /** Place la scène au centre de l'écran, à la plus grande taille qui tient. */
  function layout() {
    if (!current || !root) return;
    const { room, viewport } = current;
    const width = root.clientWidth;
    const height = root.clientHeight;
    const scale = Math.min(width / room.width, height / room.height);
    const left = (width - room.width * scale) / 2;
    const top = (height - room.height * scale) / 2;
    viewport.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
  }

  function playTransition(kind) {
    const transition = current?.scene.transitions?.[kind];
    if (!transition?.noise) return;
    const { burst } = current;
    const src = getNoisePresetSrc(transition.noise);
    if (burst.getAttribute('src') !== src) burst.setAttribute('src', src);
    burst.hidden = false;
    clearTimeout(burstTimer);
    burstTimer = setTimeout(() => { burst.hidden = true; }, transition.duration || 200);
  }

  function setActiveImage(entry, index) {
    if (entry.active === index) return false;
    if (entry.active >= 0) entry.images[entry.active].hidden = true;
    if (index >= 0) entry.images[index].hidden = false;
    entry.active = index;
    return true;
  }

  /** Image de base de la scène : la première image affichée d'un calque `image`. */
  function getBaseImage() {
    const entry = current.layers.find(e => e.layer.type === 'image' && e.active >= 0);
    return entry ? entry.images[entry.active] : null;
  }

  function updateAtlasLayer(entry) {
    if (entry.canvas || !SpriteAtlas.isReady(entry.layer.sprites)) return;
    const base = getBaseImage();
    if (!base || !base.naturalWidth) return;
    entry.canvas = SpriteAtlas.renderLayersCanvas(entry.layer.sprites, base, current.room, current.cameraId);
    entry.container.appendChild(entry.canvas);
  }

  function updateEventLayer(entry) {
    const visibleEvent = RandomEvents.getVisibleEvent(current.cameraId);
    let eventId = visibleEvent ? visibleEvent.event.id : null;
    if (eventId === entry.eventId) return;

    let element = null;
    if (visibleEvent?.event.layers) {
      const base = getBaseImage();
      if (base && base.naturalWidth) {
        element = SpriteAtlas.renderLayersCanvas(visibleEvent.event.layers, base, current.room, current.cameraId);
      } else {
        eventId = null; // base pas encore chargée : on réessaie au tick suivant
      }
    } else if (visibleEvent) {
      element = createImage(visibleEvent.image.src, 'scene-image', null);
    }

    entry.container.replaceChildren(...(element ? [element] : []));
    entry.eventId = eventId;
  }

  function updateLayers(context) {
    let stateChanged = false;

    current.layers.forEach(entry => {
      const { layer } = entry;
      if (layer.type === 'image') {
        const states = layer.states || [{}];
        const index = states.findIndex(state => matches(state.when, context));
        const wasShown = entry.active >= 0;
        if (setActiveImage(entry, index) && wasShown) stateChanged = true;
      } else if (layer.type === 'anim' || layer.type === 'overlay') {
        setActiveImage(entry, matches(layer.when, context) ? 0 : -1);
      } else if (layer.type === 'atlas') {
        entry.container.hidden = !matches(layer.when, context);
        if (!entry.container.hidden) updateAtlasLayer(entry);
      } else if (layer.type === 'events') {
        updateEventLayer(entry);
      }
    });

    current.actions.forEach(({ action, button }) => {
      button.hidden = !matches(action.when, context);
    });

    return stateChanged;
  }

  function updatePan(cameraOffset) {
    const base = getBaseImage();
    if (!base || !base.naturalWidth) return;
    const worldWidth = base.naturalWidth * (current.room.height / base.naturalHeight);
    const maxSourceX = Math.max(0, worldWidth - current.room.width);
    const sourceX = Math.round(Math.max(0, Math.min(cameraOffset, maxSourceX)));
    if (sourceX === current.sourceX) return;
    current.sourceX = sourceX;
    current.world.style.transform = `translate3d(${-sourceX}px, 0, 0)`;
  }

  function updateRecharge(isRecharging, remainingSeconds) {
    current.recharge.hidden = !isRecharging;
    if (!isRecharging) return;
    const label = `RECHARGE... (${Math.max(0, Math.ceil(remainingSeconds))}s)`;
    if (label !== current.rechargeLabel) {
      current.rechargeLabel = label;
      current.rechargeText.textContent = label;
    }
  }

  /* ---------------- Actions ---------------- */

  /**
   * Effets d'une action : "playSound:<id>", "flag:<nom>", "unflag:<nom>",
   * "event:<id>". `do` peut être une chaîne ou une liste.
   */
  function runAction(action) {
    [].concat(action.do || []).forEach(effect => {
      const separator = effect.indexOf(':');
      const verb = effect.slice(0, separator);
      const argument = effect.slice(separator + 1);
      switch (verb) {
        case 'playSound': playSound(argument); break;
        case 'flag': flags.add(argument); break;
        case 'unflag': flags.delete(argument); break;
        case 'event': RandomEvents.trigger(argument); break;
        default: console.warn(`[SceneEngine] Effet inconnu : ${effect}`);
      }
    });
  }

  /* ---------------- API ---------------- */

  /**
   * Affiche la caméra et met la scène à jour. À appeler à chaque tick en
   * vue caméra.
   * @param {string} cameraId
   * @param {number} cameraOffset - Panoramique, en pixels de scène
   * @param {boolean} isRecharging
   * @param {number} remainingSeconds - Temps de recharge restant
   */
  function render(cameraId, cameraOffset, isRecharging, remainingSeconds) {
    if (!root) root = document.getElementById('camera-scene');
    if (!root) return;

    let entering = false;
    if (!current || current.cameraId !== cameraId) {
      current?.viewport.remove();
      current = buildScene(cameraId);
      if (!current) return;
      entering = true;
    }

    if (!visible) {
      root.hidden = false;
      visible = true;
      entering = true;
    }
    if (entering) layout();

    const stateChanged = updateLayers(getContext(cameraId));
    updatePan(cameraOffset);
    updateRecharge(isRecharging, remainingSeconds);

    if (entering) playTransition('enter');
    else if (stateChanged) playTransition('stateChange');
  }

  /** Masque la scène (retour au bureau, fin de partie). Sans effet si déjà masquée. */
  function hide() {
    if (!visible) return;
    visible = false;
    root.hidden = true;
  }

  function resetFlags() {
    flags.clear();
  }

  window.addEventListener('resize', () => { if (visible) layout(); });

  return {
    render,
    hide,
    resetFlags,
    setFlag: name => flags.add(name),
    clearFlag: name => flags.delete(name),
    hasFlag: name => flags.has(name)
  };
})();
