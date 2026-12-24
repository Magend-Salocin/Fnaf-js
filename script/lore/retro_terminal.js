/**
 * Sons du terminal.
 *
 * Les clips du catalogue sont des ambiances : 8 s pour la frappe, 27 s pour
 * le demarrage, 34 s pour le parasite. Joues tels quels sur un evenement
 * d'interface, ils se superposent, ne s'arretent jamais et continuent apres
 * la fermeture de la fenetre. On n'en joue donc qu'un extrait, de la duree
 * de l'effet visuel qu'ils accompagnent.
 *
 * `owned` dit si le son appartient au terminal. Un son possede est coupe des
 * que la fenetre se ferme, ou qu'elle se ferme normalement ou que la sequence
 * s'interrompt en cours de route. Le son de bascule ne l'est pas : c'est le
 * `camera_toggle` du jeu, partage avec la tablette, et c'est justement celui
 * du clic de fermeture, il doit pouvoir finir.
 */
const TERMINAL_CUES = Object.freeze({
    boot:   { id: "terminal-start",           durationMs: 2600, owned: true },
    toggle: { id: "camera_toggle",            durationMs: 500,  owned: false },
    typing: { id: "terminal-keyboard-typing", durationMs: 150,  owned: true },
    glitch: { id: "terminal-glitch",          durationMs: 420,  owned: true },
    noise:  { id: "terminal-static",          durationMs: 520,  owned: true }
});

/**
 * Les sons que la fermeture du terminal doit couper. Deduit de TERMINAL_CUES :
 * un son ajoute a la table avec `owned: true` rejoint le groupe sans autre
 * modification.
 */
const TERMINAL_OWNED_CUES = Object.freeze(
    Object.values(TERMINAL_CUES).filter(cue => cue.owned)
);

const TerminalAudio = (() => {

    /** Minuteurs de coupure en cours, par identifiant de son. */
    const timers = new Map();

    function cancelTimer(id) {
        if (!timers.has(id)) return;
        clearTimeout(timers.get(id));
        timers.delete(id);
    }

    /** Joue un extrait du son, coupe apres sa duree utile. */
    function play(cue) {
        if (typeof playSound !== "function") return;

        cancelTimer(cue.id);
        playSound(cue.id);
        timers.set(cue.id, setTimeout(() => {
            stopSound(cue.id);
            timers.delete(cue.id);
        }, cue.durationMs));
    }

    /** Fait tourner le son en boucle jusqu'a l'appel de stop(). */
    function hold(cue) {
        if (typeof playSoundLoop !== "function") return;

        cancelTimer(cue.id);
        playSoundLoop(cue.id);
    }

    function stop(cue) {
        cancelTimer(cue.id);
        if (typeof stopSound === "function") stopSound(cue.id);
    }

    /**
     * Coupe tous les sons possedes par le terminal. A appeler sur chaque
     * chemin de fermeture : sans cela, un clip entame juste avant la
     * fermeture continue de jouer dans le bureau.
     */
    function stopAll() {
        TERMINAL_OWNED_CUES.forEach(stop);
    }

    return { play, hold, stop, stopAll };

})();

/**
 * Session du terminal : ce qui survit a la fermeture de la fenetre.
 *
 * La fenetre est detruite a chaque fermeture (overlay.remove()), donc rien
 * ne peut vivre dedans. Le journal affiche et l'historique des commandes
 * sont gardes ici et rejoues a la reouverture, comme une console qu'on
 * reduit au lieu de la quitter.
 */
const ShellSession = {

    /** Lignes affichees, dans l'ordre : { text, lineClass }. */
    transcript: [],

    /** Commandes tapees, pour le rappel aux fleches haut/bas. */
    history: [],

    /** Vrai des la premiere ouverture : evite de rejouer HELP ensuite. */
    opened: false,

    /** Au-dela, on oublie les plus anciennes lignes. */
    maxLines: 200,

    record(text, lineClass) {
        this.transcript.push({ text, lineClass });
        if (this.transcript.length > this.maxLines) {
            this.transcript.splice(0, this.transcript.length - this.maxLines);
        }
    },

    clear() {
        this.transcript = [];
    }
};

class RetroTerminal {

    static show(content, options = {}) {

        const settings = {
            title: options.title || "SYSTEM",
            width: options.width || "800px",
            allowHtml: options.allowHtml || false,
            onClose:
                typeof options.onClose === "function"
                    ? options.onClose
                    : null
        };

        const overlay = document.createElement("div");
        overlay.className = "retro-terminal-overlay";

        const terminal = document.createElement("div");
        terminal.className = "retro-terminal";
        terminal.style.width = settings.width;

        terminal.innerHTML = `
            <div class="retro-header">
                <span>${settings.title}</span>
                <button class="retro-close">✕</button>
            </div>

            <div class="retro-screen">
                <div class="retro-content"></div>
                <span class="retro-cursor">█</span>
            </div>

            <div class="retro-footer">FAZBEAR ENTERTAINMENT // TERMINAL DE SECURITE <span>MODELE FZ-11</span></div>
        `;

        overlay.appendChild(terminal);
        document.body.appendChild(overlay);

        TerminalAudio.play(TERMINAL_CUES.boot);

        const contentNode =
            terminal.querySelector(".retro-content");

        const closeButton =
            terminal.querySelector(".retro-close");

        let isClosed = false;

        const close = () => {

            if (isClosed) {
                return;
            }

            isClosed = true;

            // Sans cela, le demarrage et les parasites continuent de jouer
            // dans le bureau une fois la fenetre refermee.
            TerminalAudio.stopAll();

            overlay.remove();
            TouchControls.hideCloseButton();

            settings.onClose?.();
        };

        // Les fermetures passent par handle.close : shell() le remplace pour
        // arrêter aussi ses minuteries.
        const handle = {
            overlay,
            terminal,
            content: contentNode,
            close
        };

        const closeWithSound = () => {
            TerminalAudio.play(TERMINAL_CUES.toggle);
            handle.close();
        };

        closeButton.addEventListener("click", closeWithSound);

        // Au doigt, la croix est trop petite : un bouton du style du
        // panneau caméra la remplace (script/mechanics/touch_controls.js).
        TouchControls.showCloseButton("terminalLabel", closeWithSound);

        overlay.addEventListener(
            "click",
            e => {

                if (e.target === overlay) {
                    handle.close();
                }
            }
        );

        if (settings.allowHtml) {
            contentNode.innerHTML = content;
        } else {
            contentNode.textContent = content;
        }

        return handle;
    }

    static menu(options = {}) {

        let selected = 0;

        const items =
            options.items || [];

        const columns =
            options.columns || items.length;

        const html =
            RetroTerminal.buildMenu(
                items,
                options.header
            );

        let terminal;

        const cleanup = () => {

            document.removeEventListener(
                "keydown",
                keyHandler
            );
        };

        terminal = RetroTerminal.show(
            html,
            {
                title:
                    options.title || "SYSTEM",

                width:
                    options.width || "980px",

                allowHtml: true,

                onClose: cleanup
            }
        );

        const choices = [
            ...terminal.content.querySelectorAll(
                ".terminal-choice-card"
            )
        ];

        const updateSelection = (
            withSound = true
        ) => {

            choices.forEach(
                (choice, index) => {

                    choice.classList.toggle(
                        "selected",
                        index === selected
                    );

                }
            );

            if (withSound) {
                TerminalAudio.play(TERMINAL_CUES.typing);
            }
        };

        const select = index => {

            if (
                index < 0 ||
                index >= choices.length
            ) {
                return;
            }

            selected = index;

            updateSelection();
        };

        const validate = () => {

            cleanup();

            terminal.close();

            items[selected]
                ?.onSelect?.();
        };

        const keyHandler = e => {

            switch (e.key) {

                case "ArrowLeft":

                    select(selected - 1);

                    break;

                case "ArrowRight":

                    select(selected + 1);

                    break;

                case "ArrowUp":

                    select(selected - columns);

                    break;

                case "ArrowDown":

                    select(selected + columns);

                    break;

                case "Enter":

                    validate();

                    break;
            }
        };

        document.addEventListener(
            "keydown",
            keyHandler
        );

        choices.forEach(
            (choice, index) => {

                choice.addEventListener(
                    "click",
                    () => {

                        if (
                            selected === index
                        ) {

                            validate();

                            return;
                        }

                        select(index);
                    }
                );
            }
        );

        updateSelection(false);

        return terminal;
    }

    /* =========================================================
       SHELL — mode commande texte libre

       options.onCommand(rawInput) doit renvoyer soit :
         - null / undefined            -> rien ne s'affiche
         - { text, glitch, root, sequence, forceClose }

       text       : texte affiché en réponse (string ou null)
       glitch     : déclenche un effet visuel + sonore de "secret trouvé"
       root       : déclenche RetroTerminal.rootSequence() à la place
       sequence   : étapes temporisées (voir playSequence)
       forceClose : ferme le terminal juste après affichage

       options.typewriter      : true/false (défaut true)
       options.typewriterSpeed : ms entre chaque caractère (défaut 16)
       options.ambientGlitch   : true/false (défaut true) perturbations
                                  aléatoires (visuel + son + corruption
                                  de texte) tant que le terminal est ouvert
       ========================================================= */

    static shell(options = {}) {

        const history = ShellSession.history;
        let historyIndex = history.length;

        const typewriterEnabled = options.typewriter !== false;
        const typewriterSpeed = options.typewriterSpeed || 16;

        const html = `
            <div class="retro-shell-log"></div>
            <div class="retro-shell-inputline">
                <span class="retro-shell-prompt">&gt;</span>
                <input
                    type="text"
                    class="retro-shell-input"
                    autocomplete="off"
                    spellcheck="false"
                />
            </div>
            <div class="retro-shell-commands"></div>
        `;

        const terminal = RetroTerminal.show(html, {
            title: options.title || "SYSTEM",
            width: options.width || "900px",
            allowHtml: true,
            onClose: options.onClose || null
        });

        // .retro-content est en pre-wrap : sans cette classe, les retours à la
        // ligne du gabarit ci-dessus s'affichaient comme des lignes vides et
        // poussaient le journal hors du cadre (cf. .retro-shell-content).
        terminal.content.classList.add("retro-shell-content");

        const log = terminal.content.querySelector(".retro-shell-log");
        const input = terminal.content.querySelector(".retro-shell-input");
        const commandBar = terminal.content.querySelector(".retro-shell-commands");

        // Au doigt, le clavier virtuel cache la moitié de l'écran : les
        // commandes disponibles (options.quickCommands, la liste de HELP)
        // deviennent des boutons et la ligne de saisie disparaît.
        const useCommandButtons =
            TouchControls.isTouchUi && typeof options.quickCommands === "function";
        terminal.content.classList.toggle("retro-shell-touch", useCommandButtons);

        // Le journal suit le texte tant qu'on est en bas. Si on remonte
        // pour relire, il ne nous y ramène plus à chaque lettre.
        let followOutput = true;
        log.addEventListener("scroll", () => {
            followOutput = log.scrollTop + log.clientHeight >= log.scrollHeight - 40;
        }, { passive: true });

        const scrollToBottom = () => {
            setTimeout(() => {
                if (followOutput) log.scrollTop = log.scrollHeight;
            }, 0);
        };

        /* Textes en cours de frappe. Toucher le journal les termine d'un
           coup : un long document se lit sans attendre la machine à écrire. */
        const activeTypers = new Set();
        const skipHint = document.createElement("div");
        skipHint.className = "retro-shell-skip";
        skipHint.hidden = true;
        skipHint.textContent = TouchControls.panelText("terminalSkip", "TAP TO SHOW ALL");
        log.after(skipHint);

        const updateSkipHint = () => {
            skipHint.hidden = activeTypers.size === 0;
        };

        // click et non pointerdown : faire défiler le journal du doigt ne
        // doit pas compter comme un toucher.
        log.addEventListener("click", () => {
            [...activeTypers].forEach(typer => typer.finish());
        });

        const printLine = (text, lineClass = "", remember = true) => {
            const line = document.createElement("div");
            line.className = `retro-shell-line ${lineClass}`.trim();
            line.textContent = text;
            log.appendChild(line);
            if (remember) ShellSession.record(text, lineClass);
            scrollToBottom();
            return line;
        };

        /**
         * Reaffiche le journal conserve, d'un coup et sans bruit : on
         * retrouve l'ecran tel qu'on l'avait laisse, sans rejouer la
         * machine a ecrire ligne par ligne.
         */
        const replayTranscript = () => {
            ShellSession.transcript.forEach(entry => {
                const line = document.createElement("div");
                line.className = `retro-shell-line ${entry.lineClass}`.trim();
                // typeOut transforme les sauts de ligne en <br> : on fait
                // pareil pour que le rendu soit identique a l'original.
                entry.text.split("\n").forEach((part, index) => {
                    if (index > 0) line.appendChild(document.createElement("br"));
                    line.appendChild(document.createTextNode(part));
                });
                log.appendChild(line);
            });
            scrollToBottom();
        };

        /* -----------------------------------------------------
           Affichage lettre par lettre. Les retours à la ligne
           du texte source deviennent des <br> dans un même bloc,
           pour un rendu "machine à écrire" continu.
           ----------------------------------------------------- */
        const typeOut = (text, lineClass = "", onDone = null) => {

            const wrapper = document.createElement("div");
            wrapper.className = `retro-shell-line ${lineClass}`.trim();
            log.appendChild(wrapper);
            ShellSession.record(text, lineClass);
            scrollToBottom();

            if (!typewriterEnabled) {
                wrapper.textContent = text;
                scrollToBottom();
                onDone?.();
                return wrapper;
            }

            const chars = text.split("");
            let i = 0;
            let tickTimer = null;

            const appendChar = ch => {
                if (ch === "\n") {
                    wrapper.appendChild(document.createElement("br"));
                } else {
                    wrapper.appendChild(document.createTextNode(ch));
                }
            };

            const typer = {
                cancel() {
                    clearTimeout(tickTimer);
                    wrapper.classList.remove("retro-shell-typing");
                },
                finish() {
                    clearTimeout(tickTimer);
                    while (i < chars.length) appendChar(chars[i++]);
                    activeTypers.delete(typer);
                    updateSkipHint();
                    wrapper.classList.remove("retro-shell-typing");
                    TerminalAudio.stop(TERMINAL_CUES.typing);
                    scrollToBottom();
                    onDone?.();
                }
            };

            activeTypers.add(typer);
            updateSkipHint();
            wrapper.classList.add("retro-shell-typing");
            TerminalAudio.hold(TERMINAL_CUES.typing);

            const tick = () => {

                if (i >= chars.length) {
                    typer.finish();
                    return;
                }

                appendChar(chars[i]);
                i += 1;

                scrollToBottom();

                tickTimer = setTimeout(tick, typewriterSpeed);
            };

            tick();

            return wrapper;
        };

        /* -----------------------------------------------------
           Joue une séquence temporisée dans le log : chaque étape
           apparaît après un délai, lettre par lettre (sauf les
           étapes "flash" qui apparaissent instantanément puis
           disparaissent seules après flashDuration).
           ----------------------------------------------------- */
        /**
         * Etapes encore en attente. L'ecran etant efface a chaque commande,
         * il faut pouvoir les annuler : sinon la fin d'une sequence viendrait
         * s'ecrire dans l'ecran de la commande suivante.
         */
        let sequenceTimers = [];

        const playSequence = (sequence = []) => {

            let elapsed = 0;

            sequence.forEach(step => {

                elapsed += step.delay || 0;

                sequenceTimers.push(setTimeout(() => {

                    if (step.glitch) {
                        RetroTerminal.glitchPulse(terminal.terminal);
                        TerminalAudio.play(TERMINAL_CUES.glitch);
                    }

                    const cls =
                        `${step.glitch ? "retro-shell-secret" : ""} ${step.flash ? "retro-shell-flash" : ""}`.trim();

                    if (step.flash) {

                        const node = printLine(step.text || "", cls, false);
                        scrollToBottom();

                        setTimeout(() => {
                            node.remove();
                            scrollToBottom();
                        }, step.flashDuration || 1000);

                    } else {
                        typeOut(step.text || "", cls, () => {
                            scrollToBottom();
                        });
                    }

                }, elapsed));
            });
        };

        /**
         * Vide l'écran et le journal conservé, et annule les étapes de
         * séquence encore en attente.
         */
        const clearScreen = () => {

            sequenceTimers.forEach(clearTimeout);
            sequenceTimers = [];

            // Arrête les frappes en cours sans écrire leur fin.
            activeTypers.forEach(typer => typer.cancel?.());
            activeTypers.clear();
            updateSkipHint();
            TerminalAudio.stop(TERMINAL_CUES.typing);

            log.innerHTML = "";
            followOutput = true;
            ShellSession.clear();
            scrollToBottom();
        };

        /* -----------------------------------------------------
           CLEAR / CLS — efface tout l'écran du terminal
           ----------------------------------------------------- */
        const handleClear = () => {

            clearScreen();

            if (typeof playSound === "function") {
                TerminalAudio.play(TERMINAL_CUES.toggle);
            }
        };

        const runCommand = raw => {

            if (raw.trim() === "") return;

            const cmdUpper = raw.trim().toUpperCase();

            history.push(raw);
            historyIndex = history.length;

            if (cmdUpper === "CLEAR" || cmdUpper === "CLS") {
                handleClear();
                return;
            }

            // Chaque commande repart d'un ecran vide : on ne lit que sa
            // reponse, et c'est elle qu'on retrouve a la reouverture.
            clearScreen();
            lastCommand = cmdUpper;

            printLine(`> ${raw}`, "retro-shell-echo");

            const result =
                typeof options.onCommand === "function"
                    ? options.onCommand(raw)
                    : null;

            renderCommandButtons();

            if (!result) return;

            if (result.root) {
                terminal.close();
                RetroTerminal.rootSequence(
                    options.rootLines || [],
                    options.rootOptions || {}
                );
                return;
            }

            if (result.sequence) {
                playSequence(result.sequence);
            }

            if (result.glitch) {
                RetroTerminal.glitchPulse(terminal.terminal);
                TerminalAudio.play(TERMINAL_CUES.glitch);
            }

            if (result.text) {
                typeOut(result.text, result.glitch ? "retro-shell-secret" : "");
            }

            if (result.forceClose) {
                setTimeout(() => terminal.close(), 900);
            }
        };

        // Reconstruite après chaque commande : l'heure et les anomalies
        // ouvrent de nouvelles archives en cours de nuit.
        let lastCommand = null;

        function renderCommandButtons() {
            if (!useCommandButtons) return;

            commandBar.replaceChildren(...options.quickCommands().map(cmd => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "retro-shell-command";
                button.classList.toggle("active", cmd.toUpperCase() === lastCommand);
                button.textContent = cmd;
                button.addEventListener("click", () => runCommand(cmd));
                return button;
            }));
        }

        const handleSubmit = () => {
            const raw = input.value;
            if (raw.trim() === "") return;

            input.value = "";
            runCommand(raw);
        };

        // Ouverture de la fenetre : soit on retrouve l'ecran laisse en
        // l'etat, soit c'est la premiere fois et la session s'ouvre sur
        // l'introduction puis la liste des commandes.
        if (ShellSession.opened) {
            replayTranscript();
        } else {
            ShellSession.opened = true;
            if (options.intro) {
                typeOut(options.intro, "", () => runCommand("HELP"));
            }
        }

        if (useCommandButtons) {
            renderCommandButtons();
        } else {
            input.focus();
        }

        /* -----------------------------------------------------
           ÉVÉNEMENT ALÉATOIRE SPONTANÉ (narratif)
           Tant que le terminal est ouvert, on vérifie périodiquement
           si un événement ambiant doit se déclencher seul, sans
           qu'aucune commande n'ait été tapée (ex : 1% de chance
           "Connexion perdue...").
           ----------------------------------------------------- */
        let idleTimer = null;

        if (typeof options.idleEvent === "function") {

            idleTimer = setInterval(() => {

                const sequence = options.idleEvent();

                if (sequence) {
                    playSequence(sequence);
                }

            }, options.idleIntervalMs || 20000);
        }

        /* -----------------------------------------------------
           PERTURBATIONS AMBIANTES (purement cosmétiques)
           Flicker visuel + son + corruption temporaire de quelques
           caractères déjà affichés, à intervalle aléatoire. Ne
           dépend d'aucune logique de lore : c'est de l'ambiance.
           ----------------------------------------------------- */
        const ambientEnabled = options.ambientGlitch !== false;
        let ambientTimer = null;

        const corruptVisibleText = (durationMs = 150) => {

            const walker = document.createTreeWalker(log, NodeFilter.SHOW_TEXT);
            const nodes = [];
            let n;

            while ((n = walker.nextNode())) {
                if (n.textContent.trim().length > 1) {
                    nodes.push(n);
                }
            }

            if (nodes.length === 0) return;

            const glitchChars = "#%$▓▒░@&*";
            const affected = [];
            const count = Math.min(nodes.length, 3);

            for (let i = 0; i < count; i += 1) {

                const node = nodes[Math.floor(Math.random() * nodes.length)];
                const original = node.textContent;
                const arr = original.split("");
                const pos = Math.floor(Math.random() * arr.length);

                arr[pos] = glitchChars[Math.floor(Math.random() * glitchChars.length)];
                node.textContent = arr.join("");

                affected.push({ node, original });
            }

            setTimeout(() => {
                affected.forEach(({ node, original }) => {
                    node.textContent = original;
                });
            }, durationMs);
        };

        const triggerAmbientGlitch = () => {

            const roll = Math.random();

            terminal.terminal.classList.add("retro-static-flicker");
            setTimeout(() => {
                terminal.terminal.classList.remove("retro-static-flicker");
            }, 220);

            TerminalAudio.play(roll < 0.5 ? TERMINAL_CUES.glitch : TERMINAL_CUES.noise);

            if (roll < 0.6) {
                corruptVisibleText(150 + Math.random() * 150);
            }
        };

        const scheduleAmbient = () => {

            const delay = 7000 + Math.random() * 16000;

            ambientTimer = setTimeout(() => {
                triggerAmbientGlitch();
                scheduleAmbient();
            }, delay);
        };

        if (ambientEnabled) {
            scheduleAmbient();
        }

        const originalClose = terminal.close;
        terminal.close = () => {
            if (idleTimer) clearInterval(idleTimer);
            if (ambientTimer) clearTimeout(ambientTimer);
            // Une sequence en cours ecrirait dans un journal detache du
            // document, et reapparaitrait tronquee a la reouverture.
            sequenceTimers.forEach(clearTimeout);
            sequenceTimers = [];
            originalClose();
        };

        input.addEventListener("keydown", e => {

            if (e.key === "Enter") {
                handleSubmit();
                return;
            }

            if (e.key === "ArrowUp") {
                e.preventDefault();
                if (historyIndex > 0) {
                    historyIndex -= 1;
                    input.value = history[historyIndex] || "";
                }
                return;
            }

            if (e.key === "ArrowDown") {
                e.preventDefault();
                if (historyIndex < history.length) {
                    historyIndex += 1;
                    input.value = history[historyIndex] || "";
                }
                return;
            }
        });

        if (!useCommandButtons) {
            terminal.terminal.addEventListener("click", () => input.focus());
        }

        return terminal;
    }

    /* =========================================================
       GLITCH PULSE — petit effet visuel quand un secret est trouvé
       ========================================================= */

    static glitchPulse(terminalNode) {

        terminalNode.classList.add("retro-glitch-pulse");

        setTimeout(() => {
            terminalNode.classList.remove("retro-glitch-pulse");
        }, 350);
    }

    /* =========================================================
       ROOT SEQUENCE — séquence finale dépouillée
       Aucun chrome, aucun curseur, juste du texte qui apparaît
       ligne par ligne sur fond noir, fermeture au clic/touche
       à la fin uniquement.
       ========================================================= */

    static rootSequence(lines = [], options = {}) {

        const overlay = document.createElement("div");
        overlay.className = "retro-root-overlay";

        const screen = document.createElement("div");
        screen.className = "retro-root-screen";

        overlay.appendChild(screen);
        document.body.appendChild(overlay);

        TerminalAudio.play(TERMINAL_CUES.boot);

        let finished = false;
        const lineDelay = options.lineDelay || 1400;

        const close = () => {
            if (!finished) return;
            // Une sequence courte peut se fermer avant la fin du demarrage :
            // sans cela, il continuerait de jouer dans le bureau.
            TerminalAudio.stopAll();
            overlay.remove();
            options.onClose?.();
        };

        overlay.addEventListener("click", close);
        document.addEventListener("keydown", function escClose(e) {
            if (finished && e.key === "Enter") {
                close();
                document.removeEventListener("keydown", escClose);
            }
        });

        lines.forEach((line, index) => {

            setTimeout(() => {

                const p = document.createElement("div");
                p.className = "retro-root-line";
                p.textContent = line;
                screen.appendChild(p);

                requestAnimationFrame(() => {
                    p.classList.add("visible");
                });

                screen.scrollTop = screen.scrollHeight;

                if (index === lines.length - 1) {
                    finished = true;
                }

            }, index * lineDelay);
        });
    }

    /* =========================================================
       END OF NIGHT GLITCH — séquence plein écran de fin de nuit
       Affiche des lignes, puis fait MUTER une ligne en place
       (ex: "Aucune anomalie détectée." -> "1 anomalie détectée.")
       puis bascule sur un texte court ("ERREUR"), puis noir total.
       Se résout automatiquement, aucune interaction requise.
       ========================================================= */

    static endOfNightGlitch(options = {}) {

        const {
            initialLines = [],
            holdBeforeMorph = 2500,
            morphLineIndex = initialLines.length - 1,
            morphTo = "",
            holdAfterMorph = 1200,
            thenText = "",
            holdThenText = 1500,
            holdBlack = 1000,
            onComplete = null
        } = options;

        const overlay = document.createElement("div");
        overlay.className = "retro-root-overlay";

        const screen = document.createElement("div");
        screen.className = "retro-root-screen";

        overlay.appendChild(screen);
        document.body.appendChild(overlay);

        const lineNodes = initialLines.map(text => {
            const p = document.createElement("div");
            p.className = "retro-root-line";
            p.textContent = text;
            screen.appendChild(p);
            requestAnimationFrame(() => p.classList.add("visible"));
            return p;
        });

        setTimeout(() => {

            const target = lineNodes[morphLineIndex];

            if (target) {
                target.classList.add("retro-glitch-pulse");
                TerminalAudio.play(TERMINAL_CUES.typing);
                setTimeout(() => {
                    target.textContent = morphTo;
                }, 120);
            }

            setTimeout(() => {

                screen.innerHTML = "";

                const errorLine = document.createElement("div");
                errorLine.className = "retro-root-line retro-root-error";
                errorLine.textContent = thenText;
                screen.appendChild(errorLine);
                requestAnimationFrame(() => errorLine.classList.add("visible"));

                setTimeout(() => {

                    screen.innerHTML = "";

                    setTimeout(() => {
                        TerminalAudio.stopAll();
                        overlay.remove();
                        onComplete?.();
                    }, holdBlack);

                }, holdThenText);

            }, holdAfterMorph);

        }, holdBeforeMorph);

        return { overlay, screen };
    }

    static buildMenu(
        items = [],
        header = ""
    ) {

        return `

            ${header}

            <div class="terminal-status-grid">

                ${items.map(item => `

                    <div class="terminal-choice-card">

                        <div class="terminal-choice-label">
                            ${item.label || ""}
                        </div>

                        <div class="terminal-choice-title">
                            ${item.icon || ""}
                        </div>

                        <div class="terminal-choice-status">

                            <span class="${item.statusClass || ""}">
                                ${item.status || ""}
                            </span>

                        </div>

                        <div class="terminal-choice-hint">
                            ${item.hint || ""}
                        </div>

                    </div>

                `).join("")}

            </div>

        `;
    }
}