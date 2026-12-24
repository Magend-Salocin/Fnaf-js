// #region Gestion des lumières

/**
 * Objets représentant l'état et la configuration des lumières gauche et droite.
 * @property {number} value - État actuel de la lumière (0 = éteinte, 1 = allumée).
 * @property {boolean} on - Indique si la lumière est allumée.
 * @property {string} side - Côté de la lumière ('left' ou 'right').
 * @property {boolean} disabled - Indique si la lumière est désactivée.
 * @property {string} toggleId - ID de l'élément DOM associé au bouton de basculement.
 */
const leftLight = {
    value: 0,
    on: false,
    side: 'left',
    disabled: false,
    toggleId: 'left-light-toggle'
};

const rightLight = {
    value: 0,
    on: false,
    side: 'right',
    disabled: false,
    toggleId: 'right-light-toggle'
};


/**
 * Objet représentant l'état et la configuration des portes gauche et droite.
 * @property {boolean} isClosed - Indique si la porte est fermée.
 * @property {number} value - État actuel de la porte (0 = ouverte, 1 = fermée).
 * @property {HTMLElement} element - Élément DOM associé à la porte.
 */
const doors = {
    left: { isClosed: false, value: 0, element: document.getElementById('_left') },
    right: { isClosed: false, value: 0, element: document.getElementById('_right') }
};

/**
 * Animations des portes : bandes verticales de 14 images tirées des GIF
 * d'origine (npm run portes, tools/portes/bandes_portes.js). Un GIF qui ne
 * joue qu'une fois ne se rejouait pas toujours quand on le réaffichait :
 * la porte semblait ne pas bouger. La bande est animée en CSS
 * (.door-strip.door-anim, style/style.css) et préchargée ici, pour que le
 * premier toucher ne la télécharge pas.
 * Bande `_1` : la porte se ferme ; bande `_0` : elle s'ouvre.
 */
const doorStripSources = side => [0, 1].map(value => `images/_doors/${side}_door_${value}_bande.png`);
const preloadedDoorStrips = ['left', 'right'].flatMap(doorStripSources).map(src => {
    const image = new Image();
    image.src = src;
    return image;
});

/**
 * Affiche une porte dans l'état `value` (0 ouverte, 1 fermée).
 * @param {string} side 'left' ou 'right'
 * @param {number} value État final de la porte
 * @param {boolean} animate Joue l'animation, sinon affiche la dernière image
 */
function renderDoor(side, value, animate) {
    const element = document.getElementById(`${side}-door`);
    if (!element) return;

    element.style.backgroundImage = `url("${doorStripSources(side)[value]}")`;
    element.classList.remove('door-anim');
    if (!animate) return;
    // Relit la mise en page pour que l'animation reparte du début.
    void element.offsetWidth;
    element.classList.add('door-anim');
}

function setDoorPanelVisibility(side, isVisible) {
    const door = doors[side];
    if (!door || !door.element) return;

    door.element.classList.remove('display-0', 'display-1');
    door.element.classList.add(isVisible ? 'display-1' : 'display-0');
}


/**
 * Configure les écouteurs d'événements pour basculer une lumière.
 * @param {Object} light - Objet représentant une lumière (gauche ou droite).
 */
function setupLightToggle(light) {
    const toggle = document.getElementById(light.toggleId);

    toggle.addEventListener('pointerdown', event => {
        if (light.disabled) return;
        // Au doigt, le navigateur capture le pointeur : sans libération,
        // pointerleave n'arrive pas quand le doigt glisse hors du bouton.
        if (toggle.hasPointerCapture(event.pointerId)) toggle.releasePointerCapture(event.pointerId);

        light.value = 1;
        light.on = true;
        updatePowerDisplay();
        processLightActivity(light.value, light.side);

        // Un animatronic éclairé derrière la vitre. Le test porte sur celui
        // qui attend de ce côté-ci : Bonnie à gauche, Chica à droite.
        const animatronicAtDoor = light.side === 'left' ? bonnie : chica;
        if (animatronicAtDoor.isInSafeRoom()) {
            playSound("window_scare");
        }
    });

    // Événements pointer : la lumière reste allumée tant que le doigt ou le
    // bouton de la souris appuie (sur iPhone, mousedown n'arrive qu'au relâché).
    const switchOff = () => {
        if (light.disabled) return;
        light.value = 0;
        light.on = false;
        processLightActivity(light.value, light.side);
    };
    toggle.addEventListener('pointerup', switchOff);
    toggle.addEventListener('pointercancel', switchOff);
    toggle.addEventListener('pointerleave', switchOff);
}

/**
 * Traite l'activité d'une lumière (mise à jour de l'interface et des sons).
 * @param {number} state - État de la lumière (0 ou 1).
 * @param {string} pos - Position de la lumière ('left' ou 'right').
 */
function processLightActivity(state, pos) {
    if (power > 0 && !rightLight.disabled && !leftLight.disabled) {
         const switchImg = document.querySelector(`.${pos}-switch > img`);
        if (pos === 'left') {
            switchImg.src = `images/_switch_door/left_switch_door_${doors.left.value}_light_${leftLight.value}.png`;
        } else {
            switchImg.src = `images/_switch_door/right_switch_door_${doors.right.value}_light_${rightLight.value}.png`;
        }
        state ? playSoundLoop("light_on") : stopSound("light_on");
    }else{
        stopSound("light_on");
        playSound("door_light_disabled");
      
    }
}

// #endregion

// #region Gestion des portes


/**
 * Cache les deux portes en appliquant la classe CSS 'display-0'.
 */
function hideDoors() {
    setDoorPanelVisibility('left', false);
    setDoorPanelVisibility('right', false);
}

/**
 * Affiche les deux portes en appliquant la classe CSS 'display-1'.
 */
function showDoors() {
    setDoorPanelVisibility('left', true);
    setDoorPanelVisibility('right', true);
    updateOfficeDoorVisibility();
}

function syncOfficeDoorAnchors() {
    const drawWidth = canvas.width * (1 + OFFICE_LOOK_PAN_INTENSITY);
    const maxHorizontalShift = (drawWidth - canvas.width) / 2;
    const drawX = ((canvas.width - drawWidth) / 2) - (officeLookCurrentOffset * maxHorizontalShift);

    const applyAnchor = (element) => {
        if (!element) return;
        element.style.left = `${drawX}px`;
        element.style.width = `${drawWidth}px`;
    };

    applyAnchor(doors.left?.element);
    applyAnchor(doors.right?.element);
}

function updateOfficeDoorVisibility() {
    if (activeView !== 'office' || gameEnd) {
        hideDoors();
        return;
    }

    syncOfficeDoorAnchors();

    // Les panneaux sont ancrés aux bords de l'image : le scroll les fait entrer/sortir de l'écran.
    setDoorPanelVisibility('left', true);
    setDoorPanelVisibility('right', true);
}

/**
 * Bascule l'état d'une porte (ouverte/fermée) et met à jour l'interface.
 * @param {string} location - Position de la porte ('left' ou 'right').
 */
function toggleDoor(location) {

    if (power <= 0 || leftLight.disabled || rightLight.disabled) {
        playSound("door_light_disabled");
        return;
    }

    playSound("door_sound");
    const door = doors[location];
    
    door.value= door.value ? 0 : 1;
    door.isClosed = !door.isClosed;

    updatePowerDisplay();

    // Mise à jour des images
    const lightState = location === 'right' ? rightLight.value : leftLight.value;
    document.getElementById(`${location}-switch`).src =`images/_switch_door/${location}_switch_door_${door.value}_light_${lightState}.png`;
    renderDoor(location, door.value, true);
}

/**
 * Détermine la clé de l'image du bureau en fonction de l'état des lumières et des personnages.
 * @returns {string} Clé de l'image à afficher.
 */
function getOfficeImageKey() {
    // Exemple : Choisir une image en fonction de l'état des lumières

    if(power > 0 ){

        // Cas spéciaux pour Bonnie et Chica
        if (bonnie.isInSafeRoom() && leftLight.on) {
            return 'safe_room_bonny_right_door_scare';
        }
        if (chica.isInSafeRoom() && rightLight.on) {
            return 'safe_room_chika_left_door_scare';
        }

        // Construction d'une clé temporaire pour le switch
        const leftOn = leftLight.on ? '1' : '0';
        const rightOn = rightLight.on ? '1' : '0';
        return `safe_room_left_light_${leftOn}_right_light_${rightOn}`;
    }
}
// #endregion