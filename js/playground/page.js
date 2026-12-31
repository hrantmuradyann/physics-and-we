/* ============================================================================
   THE OPTICS PLAYGROUND PAGE  (sections/playground.html, ?view=playground)

   A plain script, loaded on every page like the others. It does nothing
   heavy when the router builds the page in the background
   ("section:ready"): only when the playground comes on screen
   ("view:shown") does it download js/playground/ui/scene.js, and with it
   three.js (vendor/three), once, and draw the table.

   - The ready setups (data-playground-setup, their ids those of
     OpticsEngine.setups) put their parts on the table; the first is on it
     when the page opens. The table (each part's place and settings) lives
     outside the build, so a language switch keeps it.
   - A source, the power meter and the camera (its monitor) have a box on
     the table, joined by a cable (part.box, its place beside the part;
     scene.js): a click on a source's button turns its light on or off.
   - A part or its box is moved by dragging it on the table, and turned by
     the knob on its red ring or the card's "Turned" row (stage P8;
     scene.js); the light is traced again as it moves (schedule(quick)).
   - A click on a part on the table chooses it: the board's card shows its
     name and words (copied from its tile), its settings (CONTROLS), what
     reaches it (showReadouts) and Remove, and the part is ringed on the
     table. A second click or the × lets it go.
   - Adding and removing (stage P9): a click on a tile puts a new part of
     that kind at the free hole nearest the view's middle; with a mouse or
     a pen the tile can be dragged onto the board instead (a see-through
     part shows where it goes). A new source starts off. Remove in the
     card, or Delete on the board, takes the chosen part off; Clear the
     table takes them all. Undo (or Ctrl/Cmd + Z) goes back one placing
     (added, moved, turned, removed, cleared, a setup loaded), up to
     UNDO_STEPS; settings changes are not undone. At most MAX_PARTS parts.
   - The table is kept in localStorage (STORE_KEY) after each change and
     comes back on the next visit; one that no longer loads (an unknown
     part, settings the engine refuses) is dropped for the first setup.
     Once the visitor places a part, no setup button stays pressed.
   - Each change of a setting traces the table again (OpticsEngine.trace),
     at most once a frame (schedule): the beams, each screen's picture
     (detect.image, painted as an eye sees it), each meter's display and
     the camera's picture, on its monitor and on the card.
   - Single photons (stage P10): while a single-photon source is on, it
     sends so many photons a second (part.page.rate; photonTick), or, with
     "Shoots by itself" off (part.page.auto), one for each click on the
     card's "Shoot one photon" or the source's trigger on the table
     (shootOne). For each, the
     page draws which photon detector clicks, by the chances the engine
     gives (detect.counter), or none (the photon is lost), and the scene
     flies a dot along the light's path to there; the detector's lamp
     flashes when it arrives (at once for reduced motion). The clicks and
     the photons sent are counted from 0 again whenever the chances change.
   - The ruby rod: its Fire button, on the card or on its supply on the
     table (fireRod), flashes its lamp. The parts at its two ends decide
     whether it lases (laserOf, OpticsEngine.trace.cavity and ruby.judge),
     and the card says why not. The shot (OpticsEngine.ruby.shoot) plays
     slowed down (js/playground/ui/pulse.js), its beam only as strong as the
     pulse at that moment; while there is a beam the table is traced with
     it, at the pulse's highest power, so the screens and meters see it. Any
     change on the table ends the shot.
   - The eye button (data-playground-eye) switches between the top view
     and the angled one; the hint under the table fits the view shown.
   - Each build (a language switch makes a new one) first destroys the last
     table, which frees its WebGL context.
   - The drawer's tiles show a picture of each part, made once from its 3D
     model (makePictures) and kept for later builds.
   - If the 3D cannot start (no WebGL, or the files did not load), the
     page says so (data-playground-status="failed").
   ========================================================================== */

(function (global) {
  "use strict";

  var ROUTE = "playground";
  var SCENE_URL = "/js/playground/ui/scene.js";
  var DEG = Math.PI / 180;
  var MM = 1e-3;

  // ----- Each part's settings on the card -----
  // type: "switch" (a checkbox), "angle" (0–360°), "choice" (a dropdown of
  // values), "range" (a slider, log or linear, its value rounded to
  // `digits`), "button" (does something at once: action). word: its name in
  // data/playground.json's controls. page: kept by the page, not the engine
  // (the camera's exposure, how a photon source shoots). places: how many
  // decimals a length in cm shows. only: { key, is }, shown only while
  // another setting has that value (the slit's shape).
  var FOCALS = [25, 30, 35, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 400, 500, 750, 1000];
  var FOCAL_CHOICES = FOCALS.slice().reverse().map(function (f) { return -f * MM; })
    .concat(FOCALS.map(function (f) { return f * MM; }));
  var SWITCH_ON = [{ key: "on", type: "switch", word: "on" }];
  // An angle's slider moves in `step` degrees and has marks every `marks`
  // degrees: dragged near one it snaps to it (SNAP), and the ‹ › buttons
  // beside its value jump to the one before or after (the owner's wish:
  // 45°, 90°, 135° easy to set, and 22.5° for the wave plates).
  var TURN = { key: "theta", type: "angle", word: "angle", step: 0.5, marks: 45 };
  var TURN_PLATE = { key: "theta", type: "angle", word: "angle", step: 0.5, marks: 22.5 };
  var SNAP = 2;                   // degrees
  // Every part's last row: which way it points on the table (part.angle,
  // stage P8), not one of its settings.
  var TURNED = { key: "angle", type: "angle", word: "turned", table: true, marks: 45 };
  var DESIGN = { key: "design", type: "choice", word: "design", values: [405e-9, 532e-9, 632.8e-9], unit: "nm" };
  // A round optic's size, its diameter in cm, in 0.1 mm steps; its range
  // is the engine's (parts.js SIZES, filled in by controlsFor). The
  // owner's wish, 2026-12-31: every round part as big as the beam needs.
  var SIZE = { key: "size", type: "range", word: "diameter", unit: "cm", digits: 3, sized: true };
  var SIZE_STEP = 0.1 * MM;
  var CONTROLS = {
    hene: SWITCH_ON,
    green: SWITCH_ON,
    violet: SWITCH_ON,
    lamp: SWITCH_ON,
    // By itself, so many photons a second, or one for each click (the
    // owner's wish, 2026-12-31).
    photonSource: SWITCH_ON.concat([
      { key: "auto", type: "switch", word: "auto", page: true },
      { key: "rate", type: "range", word: "rate", min: 0.5, max: 20, steps: 39, unit: "", digits: 3, page: true, only: { key: "auto", is: true } },
      { key: "shoot", type: "button", word: "shoot", action: "shoot", only: { key: "auto", is: false } }
    ]),
    mirror: [SIZE],
    partMirror: [{ key: "refl", type: "range", word: "reflects", min: 0.1, max: 0.9, steps: 80, unit: "%", digits: 2 }, SIZE],
    oneWayMirror: [TURN, SIZE],
    bsPlate: [SIZE],
    polarizer: [TURN, SIZE],
    halfWave: [TURN_PLATE, DESIGN, SIZE],
    quarterWave: [TURN_PLATE, DESIGN, SIZE],
    lens: [
      { key: "focal", type: "choice", word: "focal", values: FOCAL_CHOICES, unit: "cm" },
      SIZE,                       // never wider than its focal length allows (fitLens)
      { key: "flip", type: "switch", word: "flip" }
    ],
    ruby: [
      { key: "energy", type: "range", word: "energy", min: 0, max: 1000, steps: 100, unit: "J", digits: 3 },
      { key: "fire", type: "button", word: "fire", action: "fire" }
    ],
    iris: [{ key: "diameter", type: "range", word: "diameter", min: 1.4 * MM, max: 25 * MM, unit: "m", digits: 3 }],
    slit: [
      { key: "shape", type: "choice", word: "shape", values: ["slit", "pinhole"] },
      { key: "width", type: "range", word: "width", min: 5e-6, max: 500e-6, log: true, unit: "m", digits: 3, only: { key: "shape", is: "slit" } },
      { key: "diameter", type: "choice", word: "pinholeSize", values: [25e-6, 50e-6, 75e-6, 100e-6], unit: "m", only: { key: "shape", is: "pinhole" } },
      SIZE
    ],
    nd: [{ key: "od", type: "choice", word: "od", values: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 1, 1.3, 1.5, 2, 3, 4], unit: "od" }, SIZE],
    stageMirror: [
      // Steps of 0.1 µm: dragged it goes far, and the arrow keys move it by
      // less than a wavelength, so the rings pass one by one.
      { key: "travel", type: "range", word: "travel", min: 0, max: 12.7 * MM, steps: 127000, unit: "cm", places: 5, digits: 6 }
    ],
    // The card's width and height, their ranges the engine's (SCREEN_SIZES).
    screen: [
      { key: "width", type: "range", word: "screenWidth", unit: "cm", digits: 3, screen: true },
      { key: "height", type: "range", word: "screenHeight", unit: "cm", digits: 3, screen: true }
    ],
    camera: [{ key: "exposure", type: "range", word: "exposure", min: 40e-6, max: 26.8, log: true, unit: "s", digits: 3, page: true }]
  };
  var SCREEN_STEP = 1 * MM;
  var EXPOSURE = 1e-3;            // s: the camera's exposure when a setup puts it down
  var SLIDER_STEPS = 1000;

  // The detectors' pictures: the screen's card, a point every 0.25 mm, or
  // MOST_POINTS of them on a card too big for that, its close-up, 240
  // points wide or high; and the camera's sensor, 1440 × 1080 pixels of
  // 3.45 µm seen through 192 × 144.
  var SCREEN_POINT = 0.25 * MM;
  var MOST_POINTS = 160000;
  var CLOSE_UP_POINTS = 240;
  var CAMERA_GRID = { xMin: -2.484e-3, xMax: 2.484e-3, nx: 192, zMin: -1.863e-3, zMax: 1.863e-3, nz: 144 };
  var DARK = 1e-12;               // W: less than this, where beams cancel, is no light
  var FAINT_FRINGES = 0.1;        // two beams less alike than this show no fringes
  var MOST_FRINGES = 60;          // and more fringes than this across them are too fine to see
  var NOTE_SHARE = 0.01;          // light leaving the table or going back into a laser: noted above 1 %

  // Where a setup puts a box (table frame, m and rad) when the place
  // beside its part (models.js SATELLITES' offset) would be in the way.
  // None needs it now; kept for a setup that will.
  var BOX_PLACES = {};

  var chosenView = "angled";      // survives rebuilds
  var shown = false;              // the playground is the page on screen
  var build = null;               // { container, data, scene, module, starting, onClick, onInput }
  var sceneModule = null;         // a promise of the module, made once
  var pictures = null;            // { id: data URL }, made once
  var PICTURE_SIZE = 160;

  var MAX_PARTS = 40;
  var UNDO_STEPS = 30;
  var STORE_KEY = "playground-table-1";
  var KEEP_DELAY = 300;           // ms: the table is written to localStorage this long after a change
  var MESSAGE_TIME = 4000;        // ms a message on the board stays

  var started = false;            // the table was set up once (restored or the first setup)
  var setupId = null;             // the setup on the table, null once the visitor places parts
  var table = [];                 // its parts: { id, kind, x, y, angle, settings, page, box }
  var chosen = null;              // { kind, id }: id null when no part of that kind is on the table
  var seen = null;                // the last trace and what the detectors saw
  var pending = false;            // a trace waits for the next frame
  var pendingQuick = false;       // ... during a drag (schedule)
  var fullTime = 0;               // ms the last full trace and detectors took
  var QUICK_LIMIT = 30;
  var canvases = {};              // each screen's and camera's picture, by part id (the scene's textures)
  var kept = null;                // the table after the last placing: { setupId, table (JSON) }
  var undoStack = [];             // the ones before it, oldest first
  var keepTimer = 0;
  var messageTimer = 0;
  var carry = null;               // a tile being dragged towards the board
  var carriedAt = -Infinity;      // when the last drag of a tile ended (its click is not an add)
  var photonTimer = 0;            // the single-photon sources' clock (stage P10)
  var PHOTON_TICK = 50;           // ms between two of its ticks
  var photonAt = 0;               // ms: its last tick
  var photonsDue = {};            // by source id: how much of its next photon's wait is over (1: it goes)
  var counts = { sent: {}, clicks: {} };   // photons sent by each source, clicks of each detector
  var countsAt = 0;               // counted from 0 again (the chances changed): a photon on its way then is not counted
  var chanceKey = "";             // the chances they were counted with
  var lasers = {};                // each ruby rod's laser, by part id (laserOf)
  var shot = null;                // the shot being shown: { id, laser, show, startedAt, running, lit }
  var shotTimer = 0;              // its next animation frame
  var LEAST_OUT = 0.02;           // a laser that lets out less than this share of its light has no beam to use
  var sliding = null;             // the slider a pointer is dragging (it snaps to its marks)
  var searchText = "";            // typed in the parts' search box (kept across rebuilds)

  function engine() {
    return global.OpticsEngine;
  }

  function format() {
    return global.LaserUI && global.LaserUI.format;
  }

  function si(value, unit, digits) {
    var f = format();
    return f ? f.si(value, unit, digits || 3) : String(value) + " " + unit;
  }

  function reducedMotion() {
    return !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function each(root, selector, action) {
    Array.prototype.forEach.call(root.querySelectorAll(selector), action);
  }

  function closest(element, selector) {
    return element && element.closest ? element.closest(selector) : null;
  }

  function word(current, path) {
    var content = global.Content;
    var site = global.Site;
    if (!content || !current.data) return "";
    return content.inLang(content.valueAt(current.data, path), site ? site.lang : "en");
  }

  function make(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function status(container, which) {
    each(container, "[data-playground-status]", function (element) {
      element.hidden = element.getAttribute("data-playground-status") !== which;
    });
  }

  function markButtons(container) {
    var other = chosenView === "top" ? "angled" : "top";
    each(container, "[data-playground-eye]", function (button) {
      button.setAttribute("data-view", chosenView);
    });
    each(container, "[data-playground-eye-name]", function (name) {
      name.hidden = name.getAttribute("data-playground-eye-name") !== other;
      if (!name.hidden && name.parentNode) name.parentNode.setAttribute("title", name.textContent);
    });
    each(container, "[data-playground-hint]", function (hint) {
      hint.hidden = hint.getAttribute("data-playground-hint") !== chosenView;
    });
  }

  // ----- The table -----

  function partById(id) {
    for (var i = 0; i < table.length; i++) {
      if (table[i].id === id) return table[i];
    }
    return null;
  }

  function isSource(kind) {
    return engine().sources.KINDS.indexOf(kind) !== -1;
  }

  // The values a part's card keeps besides the engine's settings.
  function pageFor(kind) {
    var page = {};
    if (kind === "camera") page.exposure = EXPOSURE;
    if (kind === "photonSource") {
      page.auto = true;
      page.rate = engine().sources.SOURCES.photonSource.rate;
    }
    return page;
  }

  function loadSetup(id) {
    var E = engine();
    if (!E || !E.setups) return;
    var setup = E.setups.byId(id) || E.setups.LIST[0];
    setupId = setup.id;
    table = setup.parts.map(function (part) {
      var settings = Object.assign({}, E.parts.DEFAULTS[part.kind] || {}, part.settings || {});
      return { id: part.id, kind: part.kind, x: part.x, y: part.y, angle: part.angle, settings: settings, page: pageFor(part.kind) };
    });
    canvases = {};
    seen = null;
    var first = setup.chosen ? partById(setup.chosen) : null;
    chosen = first ? { kind: first.kind, id: first.id } : null;
  }

  // A part with a box on the table (a source's supply, the meter's
  // console) gets its place beside the part (box: { x, y, angle }), once
  // the scene's module is here to say where.
  function giveBoxes(module) {
    var places = BOX_PLACES[setupId] || {};
    table.forEach(function (part) {
      if (part.box !== undefined) return;
      part.box = module.defaultBox(part);
      if (part.box && places[part.id]) part.box = Object.assign({}, places[part.id]);
    });
  }

  // A click on a source's button on the table: its light on or off.
  function pressPower(current, id) {
    var part = partById(id);
    if (!part || !isSource(part.kind)) return;
    part.settings = Object.assign({}, part.settings, { on: part.settings.on === false });
    current.scene.updatePart(part.id, part.settings, part.page);
    if (chosen && chosen.id === id) showControls(current);
    settingChanged();
    schedule();
  }

  // "Shoot one photon" on the card, or the source's trigger on the table.
  function shootOne(current, id) {
    var part = partById(id);
    if (!part || part.kind !== "photonSource" || part.settings.on === false || !seen || !current.scene) return;
    sendPhoton(current, part);
  }

  // ----- Keeping the table: Undo, and localStorage -----

  // After a placing (a part added, moved, turned or removed, the table
  // cleared, a setup loaded): the table before it goes on the Undo list.
  // fromSetup: a setup was just loaded (its button stays pressed).
  function placed(current, fromSetup) {
    var now = JSON.stringify(table);
    if (kept && now === kept.table && kept.setupId === setupId) return;   // nothing moved (a drop put back)
    if (!fromSetup) setupId = null;
    if (kept) {
      undoStack.push(kept);
      if (undoStack.length > UNDO_STEPS) undoStack.shift();
    }
    kept = { setupId: setupId, table: now };
    keepTable();
    showSetups(current);
    showTableButtons(current);
  }

  // A setting changed: kept as it is now (not a step of its own on the Undo list).
  function settingChanged() {
    if (kept) kept = { setupId: kept.setupId, table: JSON.stringify(table) };
    keepTable();
  }

  function undo(current) {
    if (!undoStack.length) return;
    kept = undoStack.pop();
    setupId = kept.setupId;
    table = JSON.parse(kept.table);
    if (chosen && !partById(chosen.id)) chosen = null;
    tableReplaced(current);
  }

  // The whole table is new (Undo, Clear): drawn again and traced.
  function tableReplaced(current) {
    seen = null;
    if (current.scene) {
      giveBoxes(current.module);
      current.scene.setTable(table);
    }
    keepTable();
    showSetups(current);
    showChosen(current);
    showTableButtons(current);
    each(current.container, "[data-playground-board-note]", function (note) { note.hidden = true; });
    schedule();
  }

  // localStorage, a moment after the last change (a slider fires often).
  function keepTable() {
    if (keepTimer) global.clearTimeout(keepTimer);
    keepTimer = global.setTimeout(function () {
      keepTimer = 0;
      try {
        global.localStorage.setItem(STORE_KEY, JSON.stringify({ setupId: setupId, table: table }));
      } catch (error) { /* private browsing or full: the table is just not kept */ }
    }, KEEP_DELAY);
  }

  function isNumber(value) {
    return typeof value === "number" && isFinite(value);
  }

  // The table from the last visit, if it still loads: every part a kind the
  // engine knows, its place numbers, its ids unique, and the engine able to
  // trace it. Anything else: false (the first setup opens instead).
  function restoreTable() {
    var E = engine();
    var saved = null;
    try {
      saved = JSON.parse(global.localStorage.getItem(STORE_KEY));
    } catch (error) {
      return false;
    }
    if (!saved || !Array.isArray(saved.table) || saved.table.length > MAX_PARTS) return false;
    var ids = {};
    var parts = [];
    for (var i = 0; i < saved.table.length; i++) {
      var one = saved.table[i];
      if (!one || typeof one.id !== "string" || ids[one.id] || E.parts.KINDS.indexOf(one.kind) === -1) return false;
      if (!isNumber(one.x) || !isNumber(one.y) || !isNumber(one.angle)) return false;
      ids[one.id] = true;
      // A setting the part no longer has (an older visit's) is left out.
      var settings = Object.assign({}, E.parts.DEFAULTS[one.kind] || {});
      Object.keys(settings).forEach(function (key) {
        if (one.settings && one.settings[key] !== undefined) settings[key] = one.settings[key];
      });
      var page = pageFor(one.kind);
      Object.keys(page).forEach(function (key) {
        var was = one.page ? one.page[key] : undefined;
        if (typeof was === typeof page[key] && (typeof was !== "number" || isNumber(was))) page[key] = was;
      });
      var box = one.box && isNumber(one.box.x) && isNumber(one.box.y) && isNumber(one.box.angle)
        ? { x: one.box.x, y: one.box.y, angle: one.box.angle } : undefined;
      parts.push({ id: one.id, kind: one.kind, x: one.x, y: one.y, angle: one.angle, settings: settings, page: page, box: box });
    }
    try {
      E.trace.run({ parts: parts.map(forEngine), bounds: E.setups.LIGHT_BOUNDS });
    } catch (error) {
      return false;
    }
    table = parts;
    setupId = E.setups.byId(saved.setupId) ? saved.setupId : null;
    return true;
  }

  function showTableButtons(current) {
    each(current.container, "[data-playground-undo]", function (button) { button.disabled = !undoStack.length; });
    each(current.container, "[data-playground-clear]", function (button) { button.disabled = !table.length; });
    each(current.container, "[data-playground-empty]", function (note) { note.hidden = table.length > 0; });
  }

  // A short message on the board, hidden again after a while.
  function showMessage(current, text) {
    var line = current.container.querySelector("[data-playground-message]");
    if (!line) return;
    line.textContent = text;
    line.hidden = false;
    if (messageTimer) global.clearTimeout(messageTimer);
    messageTimer = global.setTimeout(function () {
      messageTimer = 0;
      line.hidden = true;
    }, MESSAGE_TIME);
  }

  function say(current, key) {
    showMessage(current, word(current, "notes." + key));
  }

  // ----- Adding and removing parts -----

  // A new part of this kind: at `spot` ({ x, y, angle, box }, from the
  // scene), or at the free hole nearest the view's middle. Chosen at once;
  // a source starts off (its button turns it on).
  function addKind(current, kind, spot) {
    if (!current.scene) return;
    if (table.length >= MAX_PARTS) {
      say(current, "full");
      return;
    }
    var place = spot || current.scene.freeSpot(kind);
    if (!place) {
      say(current, "noRoom");
      return;
    }
    var settings = Object.assign({}, engine().parts.DEFAULTS[kind] || {});
    if (isSource(kind)) settings.on = false;
    var ids = table.map(function (part) { return part.id; });
    var part = {
      id: current.module.nextId(kind, ids), kind: kind, x: place.x, y: place.y, angle: place.angle,
      settings: settings, page: pageFor(kind), box: place.box
    };
    table.push(part);
    current.scene.addPart(part);
    chosen = { kind: kind, id: part.id, piece: "part" };
    placed(current);
    showChosen(current);
    schedule();
  }

  function removePart(current, id) {
    if (!partById(id)) return;
    table = table.filter(function (part) { return part.id !== id; });
    if (current.scene) current.scene.removePart(id);
    delete canvases[id];
    if (chosen && chosen.id === id) chosen = null;
    placed(current);
    showChosen(current);
    schedule();
  }

  function clearAll(current) {
    if (!table.length) return;
    table = [];
    chosen = null;
    canvases = {};
    placed(current);
    tableReplaced(current);
  }

  // A tile dragged onto the board (a mouse or a pen; a finger on the list
  // scrolls it): a see-through part follows the pointer over the table,
  // and the drop puts a new one there if the place is free.
  function startCarry(current, event) {
    if (event.pointerType === "touch" || event.button !== 0 || !current.scene) return;
    var tile = closest(event.target, "[data-playground-part]");
    if (!tile) return;
    carry = { current: current, kind: tile.getAttribute("data-id"), x: event.clientX, y: event.clientY, pointerId: event.pointerId, moving: false, spot: null };
    global.addEventListener("pointermove", onCarryMove);
    global.addEventListener("pointerup", onCarryUp);
    global.addEventListener("pointercancel", onCarryCancel);
  }

  function onCarryMove(event) {
    if (!carry || event.pointerId !== carry.pointerId) return;
    if (!carry.moving) {
      if (Math.hypot(event.clientX - carry.x, event.clientY - carry.y) <= 5) return;
      carry.moving = true;
      carry.current.container.classList.add("playground--carrying");
    }
    carry.spot = carry.current.scene ? carry.current.scene.ghost(carry.kind, event) : null;
  }

  function endCarry(drop) {
    var was = carry;
    carry = null;
    global.removeEventListener("pointermove", onCarryMove);
    global.removeEventListener("pointerup", onCarryUp);
    global.removeEventListener("pointercancel", onCarryCancel);
    if (!was || !was.moving) return;       // a click: the tile's click adds the part
    carriedAt = now();
    was.current.container.classList.remove("playground--carrying");
    if (was.current.scene) was.current.scene.ghost(null);
    if (!drop || build !== was.current || !was.spot) return;
    if (was.spot.free) addKind(was.current, was.kind, was.spot.place);
    else say(was.current, "taken");
  }

  function onCarryUp(event) {
    if (carry && event.pointerId === carry.pointerId) endCarry(true);
  }

  function onCarryCancel(event) {
    if (carry && event.pointerId === carry.pointerId) endCarry(false);
  }

  function forEngine(part) {
    return { id: part.id, kind: part.kind, x: part.x, y: part.y, angle: part.angle, settings: part.settings };
  }

  // The table as the tracer takes it, `more` added to it (a rod's pulse).
  function forTracer(more) {
    var E = engine();
    return Object.assign({ parts: table.map(forEngine), bounds: E.setups.LIGHT_BOUNDS }, more);
  }

  // ----- Tracing, at most once a frame -----

  // quick: a drag is moving a part, so the beams must follow every frame;
  // the detectors' pictures, meters and readouts too only if the last full
  // trace took under QUICK_LIMIT ms (the prism's lamp and the pinhole take
  // longer: they are done at the drop).
  function schedule(quick) {
    stopShot();
    if (pending) {
      if (!quick) pendingQuick = false;
      return;
    }
    pending = true;
    pendingQuick = !!quick;
    global.requestAnimationFrame(recompute);
  }

  function now() {
    return global.performance ? global.performance.now() : 0;
  }

  // The whole face of a screen, about the beam's height.
  function screenFace(part) {
    var width = part.settings.width;
    var height = part.settings.height;
    return { xMin: -width / 2, xMax: width / 2, zMin: -height / 2, zMax: height / 2 };
  }

  // A grid of points on a face, one every `point` m. An odd number of rows:
  // the middle one lies at the beam's height, so no thin beam falls
  // between two of them.
  function gridOn(face, point) {
    return Object.assign({
      nx: Math.max(2, Math.round((face.xMax - face.xMin) / point)),
      nz: 2 * Math.floor((face.zMax - face.zMin) / point / 2) + 1
    }, face);
  }

  function screenGrid(part) {
    var area = part.settings.width * part.settings.height;
    return gridOn(screenFace(part), Math.max(SCREEN_POINT, Math.sqrt(area / MOST_POINTS)));
  }

  function canvasOf(part) {
    if (!canvases[part.id]) canvases[part.id] = document.createElement("canvas");
    return canvases[part.id];
  }

  // The chosen screen's card shows its light close up, on a piece of the
  // screen: worked out once a trace.
  function closeUpOf(part) {
    if (!seen.closeUps[part.id]) {
      var detect = engine().detect;
      var hits = seen.hits[part.id] || [];
      var face = detect.closeUp({ hits: hits, within: screenFace(part) });
      var width = face.xMax - face.xMin;
      var grid = gridOn(face, Math.max(width, face.zMax - face.zMin) / CLOSE_UP_POINTS);
      seen.closeUps[part.id] = { width: width, image: detect.image({ hits: hits, grid: grid }) };
    }
    return seen.closeUps[part.id];
  }

  // The trace's light as it is seen: pieces of one source that run
  // together added up as waves, so where they cancel there is no beam.
  function lightOf(result) {
    return engine().detect.beams({ segments: result.segments }).map(function (beam) {
      return Object.assign({}, result.segments[beam.index], { index: beam.index, power: beam.power, J: beam.J });
    });
  }

  function meterText(reading) {
    var M = engine().detect.METER;
    if (reading.underRange) return "< " + si(M.min, "W");
    if (reading.overRange) return "> " + si(M.max, "W");
    return si(reading.power, "W");
  }

  function recompute() {
    var quick = pendingQuick;
    pending = false;
    pendingQuick = false;
    var current = build;
    if (!current || !current.scene || !current.module) return;
    var E = engine();
    var started = now();
    try {
      var result = E.trace.run(shot && shot.lit ? withLight(shot.laser, shot.show.pulse.peak) : forTracer());
      var light = lightOf(result);
      if (quick && fullTime > QUICK_LIMIT) {
        current.scene.showLight({ segments: light });
        return;
      }
      var hitsOn = {};
      result.hits.forEach(function (hit) {
        if (!hitsOn[hit.partId]) hitsOn[hit.partId] = [];
        hitsOn[hit.partId].push(hit);
      });
      var found = { result: result, light: light, hits: hitsOn, images: {}, closeUps: {}, readings: {}, shots: {}, counters: {} };
      var screens = [];
      var meters = [];
      var cameras = [];
      var counters = [];
      table.forEach(function (part) {
        var hits = hitsOn[part.id] || [];
        if (part.kind === "screen") {
          var image = E.detect.image({ hits: hits, grid: screenGrid(part) });
          current.module.paintScreen(canvasOf(part), image);
          found.images[part.id] = image;
          screens.push({ id: part.id, canvas: canvasOf(part) });
        } else if (part.kind === "meter") {
          found.readings[part.id] = E.detect.meter({ hits: hits });
          meters.push({ id: part.id, text: meterText(found.readings[part.id]) });
        } else if (part.kind === "camera") {
          found.shots[part.id] = E.detect.camera({ hits: hits, grid: CAMERA_GRID, exposure: part.page.exposure });
          current.module.paintCamera(canvasOf(part), found.shots[part.id]);
          cameras.push({ id: part.id, canvas: canvasOf(part) });
        } else if (part.kind === "photonDetector") {
          found.counters[part.id] = E.detect.counter({ hits: hits });
          counters.push({ id: part.id, lit: found.counters[part.id].lit });
        }
      });
      seen = found;
      var key = chancesKey(found.counters);
      if (key !== chanceKey) {
        chanceKey = key;
        counts = { sent: {}, clicks: {} };
        countsAt += 1;
      }
      current.scene.showLight({ segments: light, screens: screens, meters: meters, cameras: cameras, counters: counters });
      showReadouts(current);
      fullTime = now() - started;
    } catch (error) {
      if (global.console) global.console.error(error);
      return;
    }
    showBoardNotes(current);
  }

  // ----- The ruby rod: a laser the visitor builds -----

  // What the parts on the table make of this rod: { verdict, judged, out,
  // each, inputs, show }. verdict: "mirror" or "turned" (what is missing at
  // an end), "loss" or "weak" (why it will not lase), "closed" (it lases,
  // but the light stays between its mirrors) or "lases". out: the share of
  // the light made that leaves the cavity. each: what leaves each end of
  // the rod for 1 W made. show: its last shot. All of it is worked out
  // again when anything on the table changes.
  function laserOf(part) {
    var E = engine();
    var key = JSON.stringify(table.map(forEngine));
    if (lasers[part.id] && lasers[part.id].key === key) return lasers[part.id];
    var cavity = E.trace.cavity(forTracer({ id: part.id }));
    var inputs = { front: cavity.front.share, back: cavity.back.share, gap: cavity.gap, energy: part.settings.energy };
    var laser = { key: key, id: part.id, inputs: inputs, judged: E.ruby.judge(inputs), out: 0, each: null, show: null };
    laser.verdict = cavity.missing || laser.judged.says;
    if (!cavity.missing) {
      laser.each = E.ruby.ends({ front: inputs.front, back: inputs.back });
      laser.out = E.trace.lightOut({ segments: E.trace.run(withLight(laser, 1)).segments, id: part.id });
      if (laser.verdict === "lases" && laser.out < LEAST_OUT) laser.verdict = "closed";
    }
    lasers[part.id] = laser;
    return laser;
  }

  // The table with the rod's light on it, `power` W of it made in all.
  function withLight(laser, power) {
    return forTracer({ pulse: { id: laser.id, front: laser.each.front * power, back: laser.each.back * power } });
  }

  // A phone's board, where the card covers half of it (css/playground.css).
  function smallBoard() {
    return !!(global.matchMedia && global.matchMedia("(max-width: 639px)").matches);
  }

  // "Fire the lamp" on the card, or the red button on the rod's supply. Its
  // card opens: it says whether it lases, and draws the pulse. On a phone
  // the card would hide the beam, so a message says it instead.
  function fireRod(current, id) {
    var part = partById(id);
    if (!part || part.kind !== "ruby" || !current.scene || (shot && shot.running)) return;
    stopShot();
    var laser = laserOf(part);
    var pulse = engine().ruby.shoot(laser.inputs);
    laser.show = current.module.makeShow(pulse, engine().ruby, reducedMotion());
    shot = { id: id, laser: laser, show: laser.show, startedAt: now(), running: true, lit: false };
    var cardOpen = !!chosen && chosen.id === id;
    if (!cardOpen && smallBoard()) {
      chosen = null;
      showMessage(current, word(current, "ruby." + laser.verdict));
    } else if (!cardOpen) {
      chosen = { kind: part.kind, id: id, piece: "part" };
    }
    showChosen(current);
    shotFrame();
  }

  function shotFrame() {
    var current = build;
    if (!shot) return;
    if (!shown || !current || !current.scene) {
      stopShot();
      return;
    }
    var moment = current.module.momentOf(shot.show, (now() - shot.startedAt) / 1000);
    current.scene.showShot({ id: shot.id, beam: moment.beam, flash: moment.flash, glow: moment.glow, running: moment.running });
    var lit = moment.beam > 0;
    var ended = shot.running && !moment.running;
    shot.running = moment.running;
    if (lit !== shot.lit) {
      shot.lit = lit;
      recompute();                    // the screens and meters see the beam come and go
    }
    if (chosen && chosen.id === shot.id) {
      if (ended) showChosen(current);
      else drawShot(current, moment.t);
    }
    if (moment.over) stopShot();
    else shotTimer = global.requestAnimationFrame(shotFrame);
  }

  // The shot is over, or something on the table changed.
  function stopShot() {
    if (!shot) return;
    var was = shot;
    shot = null;
    global.cancelAnimationFrame(shotTimer);
    if (!build || !build.scene) return;
    build.scene.showShot(null);
    if (was.lit) recompute();
    if (was.running && chosen && chosen.id === was.id) showChosen(build);
  }

  // The pulse's power against time on the rod's card, up to the time t.
  function drawShot(current, t) {
    var picture = current.container.querySelector("[data-playground-figure-canvas]");
    var laser = lasers[chosen.id];
    if (!picture || !laser || !laser.show || !laser.show.lases) return;
    current.module.drawPulse(picture, laser.show, t, word(current, "readouts.pulsePower"));
  }

  // The rod's card: how much light its mirrors lose, the flash it needs,
  // its last pulse, and in words whether it lases or why not.
  function showLaser(current, part, list) {
    var laser = laserOf(part);
    var says = function (key) { return word(current, "readouts." + key); };
    if (laser.verdict !== "mirror" && laser.verdict !== "turned") addRow(list, says("roundTrip"), percent(laser.judged.loss));
    if (laser.judged.threshold !== null) addRow(list, says("flashNeeded"), si(laser.judged.threshold, "J"));
    each(current.container, "[data-playground-meeting]", function (line) {
      line.textContent = word(current, "ruby." + laser.verdict);
      line.hidden = false;
    });
    var show = laser.show;
    // (A page built again shows its card before the scene's module is here.)
    if (!show || !show.lases || !current.module) return;
    var figure = current.container.querySelector("[data-playground-figure]");
    var picture = current.container.querySelector("[data-playground-figure-canvas]");
    var caption = current.container.querySelector("[data-playground-figure-caption]");
    if (!figure || !picture) return;
    picture.setAttribute("data-kind", "pulse");
    if (caption) caption.textContent = says("pulseChart");
    figure.hidden = false;
    var running = shot && shot.id === part.id && shot.running;
    if (running) return;              // shotFrame draws it as it goes
    addRow(list, says("pulseEnergy"), si(show.pulse.energy * laser.out, "J"));
    addRow(list, says("pulsePeak"), si(show.pulse.peak * laser.out, "W"));
    drawShot(current, show.end);
  }

  // ----- Single photons (stage P10) -----

  function isPhotonSource(id) {
    var part = partById(id);
    return !!part && part.kind === "photonSource";
  }

  // The detectors' chances, as one string: when it changes, the counts start again.
  function chancesKey(counters) {
    return Object.keys(counters).sort().map(function (id) {
      return id + ":" + counters[id].chances.map(function (one) {
        return one.source + "=" + one.chance.toFixed(6);
      }).join(",");
    }).join(";");
  }

  // One of the items, each as likely as its weight; null if none weighs anything.
  function pickWeighted(items, weightOf) {
    var total = 0;
    items.forEach(function (item) { total += weightOf(item); });
    if (!(total > 0)) return null;
    var left = Math.random() * total;
    for (var i = 0; i < items.length; i++) {
      left -= weightOf(items[i]);
      if (left < 0) return items[i];
    }
    return items[items.length - 1];
  }

  // Which photon detector clicks for one photon of the source (its id), or
  // null: the photon is lost. At most one clicks: a photon is not split.
  function pickDetector(sourceId) {
    var choices = [];
    var total = 0;
    Object.keys(seen.counters).forEach(function (id) {
      seen.counters[id].chances.forEach(function (one) {
        if (one.source !== sourceId || !(one.chance > 0)) return;
        choices.push({ id: id, chance: one.chance });
        total += one.chance;
      });
    });
    var left = Math.random() * Math.max(1, total);
    for (var i = 0; i < choices.length; i++) {
      left -= choices[i].chance;
      if (left < 0) return choices[i].id;
    }
    return null;
  }

  // The way the photon goes: the trace's segments from the source to the
  // detector that clicks, or, for a lost photon, to one of the places its
  // light ends (weighted by the light that ends there). { points, lam } or null.
  function photonPath(sourceId, target) {
    var segments = seen.result.segments;
    var end = null;
    if (target) {
      var hit = pickWeighted(seen.result.hits.filter(function (one) {
        return one.partId === target && one.source === sourceId;
      }), function (one) { return one.power; });
      if (hit) end = hit.segment;
    } else {
      var ends = seen.light.filter(function (segment) {
        if (segment.source !== sourceId || segment.finish.kind === "optic") return false;
        var on = segment.finish.partId ? partById(segment.finish.partId) : null;
        return !(segment.finish.kind === "detected" && on && on.kind === "photonDetector");
      });
      var last = pickWeighted(ends, function (segment) { return segment.power; });
      if (last) end = last.index;
    }
    if (end === null) return null;
    var chain = [];
    for (var i = end; i !== -1; i = segments[i].parent) chain.unshift(segments[i]);
    var points = [chain[0].start];
    chain.forEach(function (segment) { points.push(segment.end); });
    return { points: points, lam: chain[0].lam };
  }

  function sendPhoton(current, source) {
    var generation = countsAt;
    counts.sent[source.id] = (counts.sent[source.id] || 0) + 1;
    var target = pickDetector(source.id);
    var path = photonPath(source.id, target);
    var arrive = function () {
      if (generation !== countsAt) return;
      if (target && partById(target)) {
        counts.clicks[target] = (counts.clicks[target] || 0) + 1;
        if (build && build.scene) build.scene.flash(target);
      }
      showCounts();
    };
    if (path && !reducedMotion()) current.scene.sendPhoton({ points: path.points, lam: path.lam, onArrive: arrive });
    else arrive();
    showCounts();
  }

  // The chosen part's card, if it shows the counts.
  function showCounts() {
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    if (build && part && (part.kind === "photonSource" || part.kind === "photonDetector")) showReadouts(build);
  }

  // Every single-photon source that is on and shoots by itself sends its
  // photons a second, evenly, while the playground is on screen. A late
  // tick (a busy page) sends one photon at most, not a burst.
  function photonTick() {
    var current = build;
    var passed = (now() - photonAt) / 1000;
    photonAt = now();
    if (!shown || !current || !current.scene || !seen) return;
    if (global.document && global.document.hidden) return;
    table.forEach(function (part) {
      if (part.kind !== "photonSource") return;
      if (part.settings.on === false || !part.page.auto) {
        photonsDue[part.id] = 0;
        return;
      }
      var due = (photonsDue[part.id] || 0) + passed * part.page.rate;
      photonsDue[part.id] = due < 1 ? due : Math.min(due - 1, 1);
      if (due >= 1) sendPhoton(current, part);
    });
  }

  function startPhotons() {
    if (photonTimer) return;
    photonAt = now();
    photonTimer = global.setInterval(photonTick, PHOTON_TICK);
  }

  function stopPhotons() {
    if (photonTimer) global.clearInterval(photonTimer);
    photonTimer = 0;
  }

  function percent(share) {
    return (100 * share).toFixed(1) + " %";
  }

  // ----- What reaches the chosen part -----

  // The light that comes to a part from elsewhere (not the pieces inside
  // it, such as a cube's glass), or, for a source, the light it sends out.
  function lightAt(part) {
    var segments = seen.result.segments;
    return seen.light.filter(function (segment) {
      if (isSource(part.kind)) return segment.parent === -1 && segment.source === part.id;
      if (segment.finish.partId !== part.id || segment.source === part.id) return false;
      return segment.parent === -1 || segments[segment.parent].finish.partId !== part.id;
    });
  }

  function beamDiameter(segment, atEnd) {
    var G = engine().gauss;
    var q = atEnd ? segment.qEnd : segment.qStart;
    var h = G.describe({ q: q.h, lam: segment.lam, m2: segment.m2.h, n: segment.n }).w;
    var v = G.describe({ q: q.v, lam: segment.lam, m2: segment.m2.v, n: segment.n }).w;
    return h + v;           // 2 × their mean
  }

  function polarizationText(current, pieces) {
    var P = engine().polar;
    var J = null;
    pieces.forEach(function (segment) {
      var one = segment.J;
      if (!J) {
        J = one;
        return;
      }
      J = [0, 1].map(function (r) {
        return [0, 1].map(function (c) {
          return { re: J[r][c].re + one[r][c].re, im: J[r][c].im + one[r][c].im };
        });
      });
    });
    if (!J) return "";
    var e = P.ellipse(J);
    var says = function (key) { return word(current, "readouts." + key); };
    if (e.degree < 0.1) return says("unpolarized");
    var partly = e.degree < 0.9 ? says("partly") + ": " : "";
    var chi = Math.abs(e.ellipticity) / DEG;
    var azimuth = e.azimuth / DEG;
    if (azimuth < 0) azimuth += 180;
    var turning = says(e.ellipticity > 0 ? "counterclockwise" : "clockwise");
    if (chi > 40) return partly + says("circular") + ", " + turning;
    var axis = Math.round(azimuth) + "°";
    if (azimuth < 3 || azimuth > 177) axis = says("horizontal");
    else if (Math.abs(azimuth - 90) < 3) axis = says("vertical");
    if (chi < 3) return partly + says("linear") + ", " + axis;
    return partly + says("elliptical") + ", " + axis + ", " + turning;
  }

  function addRow(list, name, value) {
    var row = make("div", "playground-note__row");
    row.appendChild(make("dt", "", name));
    row.appendChild(make("dd", "", value));
    list.appendChild(row);
  }

  function showReadouts(current) {
    var container = current.container;
    var list = container.querySelector("[data-playground-readouts]");
    var figure = container.querySelector("[data-playground-figure]");
    var picture = container.querySelector("[data-playground-figure-canvas]");
    var caption = container.querySelector("[data-playground-figure-caption]");
    var over = container.querySelector("[data-playground-overexposed]");
    if (!list) return;
    while (list.firstChild) list.removeChild(list.firstChild);
    if (figure) figure.hidden = true;
    if (over) over.hidden = true;
    each(container, "[data-playground-meeting]", function (line) { line.hidden = true; });
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    list.hidden = !part || !seen;
    if (!part || !seen) return;
    var says = function (key) { return word(current, "readouts." + key); };

    var pieces = lightAt(part);
    var total = 0;
    var photonShare = 0;
    var strongest = null;
    var photonPower = engine().sources.SOURCES.photonSource.power;
    pieces.forEach(function (segment) {
      if (isPhotonSource(segment.source)) photonShare += segment.power / photonPower;
      else total += segment.power;
      if (!strongest || segment.power > strongest.power) strongest = segment;
    });
    if (part.kind === "ruby") {
      showLaser(current, part, list);
      if (total > DARK) addRow(list, says("arriving"), si(total, "W"));
      return;
    }
    if (part.kind === "photonSource") {
      addRow(list, says("sent"), String(counts.sent[part.id] || 0));
    } else if (part.kind === "photonDetector") {
      var sent = 0;
      Object.keys(counts.sent).forEach(function (id) { sent += counts.sent[id]; });
      var chance = 0;
      (seen.counters[part.id] ? seen.counters[part.id].chances : []).forEach(function (one) { chance += one.chance; });
      addRow(list, says("clicks"), String(counts.clicks[part.id] || 0));
      addRow(list, says("sent"), String(sent));
      addRow(list, says("clickChance"), percent(chance));
      if (total > DARK) addRow(list, says("arriving"), si(total, "W"));
    } else if (photonShare > 0 && total === 0) {
      addRow(list, says("photonsArriving"), says("ofSent").replace("{share}", percent(photonShare)));
    } else {
      addRow(list, says(isSource(part.kind) ? "emitted" : "arriving"), total > DARK ? si(total, "W") : says("none"));
    }
    if (strongest && (total > DARK || photonShare > 0)) {
      addRow(list, says("width"), si(beamDiameter(strongest, !isSource(part.kind)), "m"));
      var polarization = polarizationText(current, pieces);
      if (polarization) addRow(list, says("polarization"), polarization);
    }

    var reading = seen.readings[part.id];
    if (reading) {
      var text = si(reading.power, "W");
      if (reading.underRange) text = says("under");
      if (reading.overRange) text = says("over");
      addRow(list, says("reading"), text);
    }
    showMeeting(current, part, list);
    var shot = seen.shots[part.id];
    var image = seen.images[part.id];
    if (shot) {
      var top = 0;
      shot.counts.forEach(function (count) { top = Math.max(top, count); });
      addRow(list, says("brightest"), top + " / 1023");
      if (over) over.hidden = shot.saturated === 0;
    }
    if ((shot || image) && figure && picture && current.module) {
      if (shot) current.module.paintCamera(picture, shot);
      else current.module.paintScreen(picture, closeUpOf(part).image, true);
      picture.setAttribute("data-kind", shot ? "camera" : "screen");
      if (caption) {
        caption.textContent = shot
          ? says("cameraPicture")
          : says("screenPicture").replace("{width}", centimetres(closeUpOf(part).width));
      }
      figure.hidden = false;
    }
  }

  // Two beams of one source on a detector: their paths, the fringes'
  // contrast, and in words why it is bright, dark or striped there.
  function showMeeting(current, part, list) {
    var hits = seen.hits[part.id] || [];
    if (["screen", "meter", "camera", "photonDetector"].indexOf(part.kind) === -1 || hits.length < 2) return;
    var meet = engine().detect.meeting({ hits: hits });
    if (!meet) return;
    addRow(list, word(current, "meeting.path"), meet.path < 1e-10 ? "0 m" : si(meet.path, "m"));
    addRow(list, word(current, "meeting.contrast"), percent(meet.contrast));
    var says = "partly";
    if (meet.polarization < FAINT_FRINGES) says = "polarizations";
    else if (meet.coherence < FAINT_FRINGES) says = "coherence";
    else if (meet.fringes > MOST_FRINGES) says = "tooFine";
    else if (meet.fringes >= 0.3) says = "fringes";
    else if (meet.step > 0.7) says = "bright";
    else if (meet.step < -0.7) says = "dark";
    each(current.container, "[data-playground-meeting]", function (line) {
      line.textContent = word(current, "meeting." + says);
      line.hidden = false;
    });
  }

  function showBoardNotes(current) {
    if (!seen) return;
    // Each note and the end of the light it is about.
    var ends = { leaves: "leaves", intoLaser: "into-laser", mirrorBack: "mirror-back" };
    var source = 0;
    var amounts = { leaves: 0, intoLaser: 0, mirrorBack: 0 };
    seen.light.forEach(function (segment) {
      if (segment.parent === -1) source += segment.power;
      Object.keys(ends).forEach(function (which) {
        // Only the light that fell on the part, not what went on past it.
        if (segment.finish.kind === ends[which]) amounts[which] += segment.power * segment.finish.share;
      });
    });
    each(current.container, "[data-playground-board-note]", function (note) {
      var amount = amounts[note.getAttribute("data-playground-board-note")] || 0;
      note.hidden = !(source > 0 && amount > NOTE_SHARE * source);
    });
  }

  // ----- The chosen part's settings -----

  function controlsFor(part) {
    return (CONTROLS[part.kind] || []).filter(function (control) {
      if (!control.only) return true;
      var holder = control.only.key in part.page ? part.page : part.settings;
      return holder[control.only.key] === control.only.is;
    }).map(function (control) {
      if (!control.sized && !control.screen) return control;
      var range = control.screen ? engine().parts.SCREEN_SIZES[control.key] : engine().parts.SIZES[part.kind];
      return Object.assign({}, control, {
        min: range.min, max: range.max, steps: Math.round((range.max - range.min) / (control.screen ? SCREEN_STEP : SIZE_STEP))
      });
    }).concat([TURNED]);
  }

  // Is the chosen piece this part's box (the meter's console, a source's
  // supply)? Then "Turned on the table" turns the box, not the part.
  function boxChosen(part) {
    return !!(chosen && chosen.id === part.id && chosen.piece === "box" && part.box);
  }

  function valueOf(part, control) {
    if (control.table) {
      var turned = ((boxChosen(part) ? part.box.angle : part.angle) || 0) % (2 * Math.PI);
      return turned < 0 ? turned + 2 * Math.PI : turned;
    }
    if (control.page) return part.page[control.key];
    var value = part.settings[control.key];
    // A setting a setup or a kept table leaves out has its default.
    return value === undefined ? (engine().parts.DEFAULTS[part.kind] || {})[control.key] : value;
  }

  // A lens no wider than its focal length allows (parts.js lensMaxDiameter):
  // a shorter focal length narrows it, and its slider stops there. Cut to
  // 0.1 mm below the limit, so the engine takes it.
  function fitLens(settings) {
    var parts = engine().parts;
    var widest = Math.floor(parts.lensMaxDiameter(settings.focal) * 1e4) / 1e4;
    var size = settings.size === undefined ? parts.DEFAULTS.lens.size : settings.size;
    return size > widest ? Object.assign({}, settings, { size: widest }) : settings;
  }

  // A length in cm, the owner's wish (2026-12-31): "10 cm", "−2.5 cm",
  // "2.54 cm"; places: the decimals shown, 2 unless given.
  function centimetres(value, places) {
    var cm = Number((Math.abs(value) * 100).toFixed(places || 2));
    return (value < 0 && cm > 0 ? "−" : "") + String(cm) + " cm";
  }

  function valueText(current, control, value) {
    if (control.type === "angle") {
      var step = control.step || 1;
      return String(Math.round(value / DEG / step) * step) + "°";
    }
    if (control.unit === "nm") return String(Math.round(value * 1e10) / 10) + " × 10⁻⁹ m";
    if (control.unit === "cm") return centimetres(value, control.places);
    if (control.unit === "od") return value.toFixed(1);
    if (control.unit === "") return String(value);
    if (control.unit === "%") return String(Math.round(value * 100)) + " %";
    if (control.key === "shape") return word(current, "controls." + value);
    return si(value, control.unit, control.digits || 3);
  }

  function toPosition(control, value) {
    var steps = control.steps || SLIDER_STEPS;
    var share = control.log
      ? Math.log(value / control.min) / Math.log(control.max / control.min)
      : (value - control.min) / (control.max - control.min);
    return Math.round(steps * Math.min(1, Math.max(0, share)));
  }

  function fromPosition(control, position) {
    var share = position / (control.steps || SLIDER_STEPS);
    var value = control.log
      ? control.min * Math.pow(control.max / control.min, share)
      : control.min + (control.max - control.min) * share;
    return value === 0 ? 0 : Number(value.toPrecision(control.digits || 3));
  }

  function showControls(current) {
    var box = current.container.querySelector("[data-playground-controls]");
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    var controls = part ? controlsFor(part) : [];
    box.hidden = controls.length === 0;
    controls.forEach(function (control) {
      var id = "playground-setting-" + control.key;
      var row = make("div", "playground-control");
      if (control.type === "button") {
        var press = make("button", "playground-control__button", word(current, "controls." + control.word));
        press.type = "button";
        press.disabled = part.settings.on === false || !!(shot && shot.running && shot.id === part.id);
        press.setAttribute("data-playground-action", control.action);
        row.appendChild(press);
        box.appendChild(row);
        return;
      }
      var value = valueOf(part, control);
      var label = make("label", "playground-control__name", word(current, "controls." + control.word));
      label.setAttribute("for", id);
      var input;
      if (control.type === "switch") {
        input = make("input", "playground-control__switch");
        input.type = "checkbox";
        input.checked = !!value;
        row.className += " playground-control--switch";
        row.appendChild(input);
        row.appendChild(label);
      } else if (control.type === "choice") {
        input = make("select", "playground-control__choice");
        control.values.forEach(function (option, i) {
          var item = make("option", "", valueText(current, control, option));
          item.value = String(i);
          if (same(option, value)) item.selected = true;
          input.appendChild(item);
        });
        row.appendChild(label);
        row.appendChild(input);
      } else {
        input = make("input", "playground-control__slider");
        input.type = "range";
        input.min = "0";
        if (control.type === "angle") {
          var step = control.step || 1;
          input.max = String(Math.round(360 / step));
          input.value = String(Math.round(value / DEG / step));
        } else {
          input.max = String(control.steps || SLIDER_STEPS);
          input.value = String(toPosition(control, value));
        }
        var shows = make("output", "playground-control__value", valueText(current, control, value));
        shows.setAttribute("for", id);
        row.appendChild(label);
        if (control.marks) {
          var steps = make("span", "playground-control__steps");
          steps.appendChild(markButton(current, -1, id));
          steps.appendChild(shows);
          steps.appendChild(markButton(current, 1, id));
          row.appendChild(steps);
          var ticks = make("datalist", "");
          ticks.id = id + "-marks";
          for (var mark = 0; mark <= 360; mark += control.marks) {
            var tick = make("option", "");
            tick.value = String(Math.round(mark / (control.step || 1)));
            ticks.appendChild(tick);
          }
          row.appendChild(ticks);
          input.setAttribute("list", ticks.id);
        } else {
          row.appendChild(shows);
        }
        row.appendChild(input);
        input.setAttribute("aria-valuetext", shows.textContent);
      }
      input.id = id;
      input.setAttribute("data-playground-setting", control.key);
      box.appendChild(row);
    });
  }

  // ----- Searching the parts -----

  // Shows the tiles whose name, text or group has every word typed (in any
  // order, any case), hides the groups left empty, and says when nothing
  // is found.
  function filterParts(current) {
    var words = searchText.toLowerCase().split(/\s+/).filter(function (one) { return one; });
    var found = 0;
    each(current.container, ".playground-parts__group", function (group) {
      var title = group.querySelector(".playground-parts__group-title");
      var inGroup = 0;
      each(group, "[data-playground-part]", function (tile) {
        var text = ((title ? title.textContent : "") + " " + tile.textContent + " " + (tile.getAttribute("data-id") || "")).toLowerCase();
        var match = words.every(function (one) { return text.indexOf(one) !== -1; });
        var item = closest(tile, ".playground-parts__item") || tile;
        item.hidden = !match;
        if (match) inGroup += 1;
      });
      group.hidden = inGroup === 0;
      found += inGroup;
    });
    var none = current.container.querySelector("[data-playground-search-none]");
    if (none) none.hidden = found > 0;
  }

  function setUpSearch(current) {
    var input = current.container.querySelector("[data-playground-search]");
    if (!input) return;
    input.value = searchText;
    input.placeholder = word(current, "parts.search");
    filterParts(current);
  }

  // A ‹ or › button: to the mark before or after (direction −1 or +1).
  function markButton(current, direction, id) {
    var button = make("button", "playground-control__step", direction < 0 ? "‹" : "›");
    button.type = "button";
    button.setAttribute("data-playground-mark", String(direction));
    button.setAttribute("aria-controls", id);
    button.setAttribute("aria-label", word(current, "controls." + (direction < 0 ? "markBefore" : "markAfter")));
    return button;
  }

  // The mark before or after an angle (degrees), going round past 360°.
  function nextMark(degrees, marks, direction) {
    var at = degrees / marks;
    var next = direction > 0 ? (Math.floor(at + 1e-6) + 1) * marks : (Math.ceil(at - 1e-6) - 1) * marks;
    if (next > 360 + 1e-6) next = marks;
    if (next < -1e-6) next = 360 - marks;
    return next;
  }

  function controlOf(part, key) {
    var found = null;
    controlsFor(part).forEach(function (one) {
      if (one.key === key) found = one;
    });
    return found;
  }

  function stepToMark(current, button) {
    var input = current.container.querySelector("#" + button.getAttribute("aria-controls"));
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    var control = input && part ? controlOf(part, input.getAttribute("data-playground-setting")) : null;
    if (!control || !control.marks) return;
    var step = control.step || 1;
    var degrees = Number(input.value) * step;
    input.value = String(Math.round(nextMark(degrees, control.marks, Number(button.getAttribute("data-playground-mark"))) / step));
    changeSetting(current, input, true);
  }

  // A slider dragged within SNAP of one of its marks goes to the mark
  // (not one moved by the keyboard, which must be able to step past it).
  function snapToMark(part, input) {
    var control = controlOf(part, input.getAttribute("data-playground-setting"));
    if (!control || !control.marks || sliding !== input) return;
    var step = control.step || 1;
    var degrees = Number(input.value) * step;
    var mark = Math.round(degrees / control.marks) * control.marks;
    if (Math.abs(degrees - mark) <= SNAP) input.value = String(Math.round(mark / step));
  }

  // A dropdown's value against the part's (a number from the engine may
  // differ in its last bit: 632.8 × 1e-9).
  function same(a, b) {
    if (typeof a !== "number" || typeof b !== "number") return a === b;
    return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
  }

  function readInput(control, input) {
    if (control.type === "switch") return input.checked;
    if (control.type === "choice") return control.values[Number(input.value)];
    if (control.type === "angle") return Number(input.value) * (control.step || 1) * DEG;
    return fromPosition(control, Number(input.value));
  }

  // done: the change event (a slider let go), not each input while it moves.
  function changeSetting(current, input, done) {
    var key = input.getAttribute("data-playground-setting");
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    if (!key || !part) return;
    var control = controlOf(part, key);
    if (!control) return;
    snapToMark(part, input);
    var value = readInput(control, input);
    if (control.table && boxChosen(part)) {
      part.box = Object.assign({}, part.box, { angle: value });
      if (current.scene) current.scene.movePart(part.id, part.box, "box");
    } else if (control.table) {
      part.angle = value;
      if (current.scene) current.scene.movePart(part.id, { x: part.x, y: part.y, angle: part.angle });
    } else if (control.page) {
      part.page[key] = value;
    } else {
      var change = {};
      change[key] = value;
      part.settings = Object.assign({}, part.settings, change);
      if (part.kind === "lens") {
        part.settings = fitLens(part.settings);
        if (key === "size" && part.settings.size !== value) {
          value = part.settings.size;
          input.value = String(toPosition(control, value));
        }
      }
    }
    var row = closest(input, ".playground-control");
    var shows = row ? row.querySelector(".playground-control__value") : null;
    if (shows) {
      shows.textContent = valueText(current, control, value);
      input.setAttribute("aria-valuetext", shows.textContent);
    }
    // A setting that shows, hides or limits others: the rows made again,
    // the one just used kept in focus for the keyboard.
    if (key === "shape" || key === "auto" || key === "on" || (part.kind === "lens" && key === "focal")) {
      showControls(current);
      var again = current.container.querySelector("#" + input.id);
      if (again) again.focus({ preventScroll: true });
    }
    if (current.scene && !control.table) current.scene.updatePart(part.id, part.settings, part.page);
    if (!control.table) settingChanged();
    else if (done) placed(current);
    schedule(!done);
  }

  // ----- Choosing -----

  function tileFor(container, kind) {
    var found = null;
    each(container, "[data-playground-part]", function (tile) {
      if (tile.getAttribute("data-id") === kind) found = tile;
    });
    return found;
  }

  function showPictures(container) {
    if (!pictures) return;
    each(container, "[data-playground-part]", function (tile) {
      var picture = tile.querySelector("[data-playground-picture]");
      var url = pictures[tile.getAttribute("data-id")];
      if (!picture || !url) return;
      picture.src = url;
      picture.hidden = false;
    });
  }

  // Fill the board's card from the chosen part (or hide it).
  function showChosen(current) {
    var container = current.container;
    var tile = chosen ? tileFor(container, chosen.kind) : null;
    if (!tile || !partById(chosen.id)) chosen = null;
    each(container, "[data-playground-inspect]", function (box) { box.hidden = !chosen; });
    if (tile) {
      var name = tile.querySelector(".playground-part__name");
      var text = tile.querySelector("[data-playground-part-text]");
      each(container, "[data-playground-inspect-name]", function (el) { el.textContent = name ? name.textContent : ""; });
      each(container, "[data-playground-inspect-text]", function (el) { el.textContent = text ? text.textContent : ""; });
    }
    showControls(current);
    showReadouts(current);
    if (current.scene) current.scene.select(chosen ? chosen.id : null, chosen ? chosen.piece : null);
  }

  // From the table: that very part, or its box (piece "box": the ring
  // goes round the box, the card is the part's). A second click lets go.
  function choosePart(current, id, piece) {
    var part = partById(id);
    var which = piece === "box" ? "box" : "part";
    var again = chosen && chosen.id === id && (chosen.piece || "part") === which;
    chosen = !part || again ? null : { kind: part.kind, id: id, piece: which };
    showChosen(current);
  }

  // A part or its box moved (or turned) on the table: its new places, the
  // light traced again (quickly while it moves).
  function movedOnTable(current, id, places, done) {
    var part = partById(id);
    if (!part) return;
    part.x = places.part.x;
    part.y = places.part.y;
    part.angle = places.part.angle;
    if (places.box) part.box = places.box;
    if (done && chosen && chosen.id === id) showControls(current);
    if (done) placed(current);
    schedule(!done);
  }

  function showSetups(current) {
    if (!setupId) {
      each(current.container, "[data-playground-try]", function (line) { line.textContent = ""; });
    }
    each(current.container, "[data-playground-setup]", function (button) {
      var on = button.getAttribute("data-id") === setupId;
      button.setAttribute("aria-pressed", on ? "true" : "false");
      if (!on) return;
      var tryIt = button.querySelector("[data-playground-setup-try]");
      each(current.container, "[data-playground-try]", function (line) {
        line.textContent = tryIt ? tryIt.textContent : "";
      });
    });
  }

  function chooseSetup(current, id) {
    loadSetup(id);
    showSetups(current);
    showChosen(current);
    if (current.scene) {
      giveBoxes(current.module);
      current.scene.setTable(table);
      current.scene.select(chosen ? chosen.id : null, chosen ? chosen.piece : null);
    }
    placed(current, true);
    each(current.container, "[data-playground-board-note]", function (note) { note.hidden = true; });
    schedule();
  }

  // ----- The 3D -----

  function loadModule() {
    if (!sceneModule) {
      sceneModule = import(SCENE_URL).catch(function (error) {
        sceneModule = null;           // the next visit tries again
        throw error;
      });
    }
    return sceneModule;
  }

  function startScene(current) {
    if (current.scene || current.starting) return;
    var host = current.container.querySelector("[data-playground-canvas]");
    if (!host) return;                // the layout did not load: nothing to draw into
    current.starting = true;
    status(current.container, "loading");
    loadModule().then(function (module) {
      current.starting = false;
      if (build !== current) return;  // rebuilt while loading: the new build starts its own
      var alt = current.container.querySelector("[data-playground-alt]");
      var turnOn = current.container.querySelector("[data-playground-turn-on]");
      var shoot = current.container.querySelector("[data-playground-shoot-word]");
      var fire = current.container.querySelector("[data-playground-fire-word]");
      current.module = module;
      current.scene = module.createScene({
        host: host,
        view: chosenView,
        reducedMotion: reducedMotion(),
        label: alt ? alt.textContent : "",
        powerLabel: turnOn ? turnOn.textContent : "",
        shootLabel: shoot ? shoot.textContent : "",
        fireLabel: fire ? fire.textContent : "",
        area: engine().setups.LIGHT_BOUNDS,   // parts go anywhere on the table (the owner, 2026-12-31)
        onPick: function (id, touched) {
          if (build !== current || !id) return;
          if (touched && touched.control === "power") pressPower(current, id);
          else if (touched && touched.control === "shoot") shootOne(current, id);
          else if (touched && touched.control === "fire") fireRod(current, id);
          else choosePart(current, id, touched && touched.piece);
        },
        onMove: function (id, places, done) {
          if (build === current) movedOnTable(current, id, places, done);
        },
        onLetGo: function () {
          if (build !== current) return;
          chosen = null;
          showChosen(current);
        },
        onRemove: function (id) {
          if (build === current) removePart(current, id);
        }
      });
      status(current.container, "none");
      if (!pictures) {
        var ids = [];
        each(current.container, "[data-playground-part]", function (tile) {
          ids.push(tile.getAttribute("data-id"));
        });
        try {
          pictures = module.makePictures(ids, PICTURE_SIZE);
        } catch (error) {
          if (global.console) global.console.error(error);   // the names stay
        }
      }
      showPictures(current.container);
      giveBoxes(module);
      current.scene.setTable(table);
      if (!kept) kept = { setupId: setupId, table: JSON.stringify(table) };   // the first table, boxes and all
      else settingChanged();
      showChosen(current);
      showTableButtons(current);
      schedule();
      if (shown) startPhotons();
    }).catch(function (error) {
      current.starting = false;
      if (build === current) status(current.container, "failed");
      if (global.console) global.console.error(error);
    });
  }

  // The board is pinned below the site's header as the page scrolls: the
  // header's height (two or three rows, by language and width) is handed to
  // css/playground.css as --playground-top.
  function pinBelowHeader(container) {
    var header = document.getElementById("site-header");
    var height = header ? header.getBoundingClientRect().height : 0;
    var sticky = header && global.getComputedStyle && global.getComputedStyle(header).position === "sticky";
    container.style.setProperty("--playground-top", (sticky ? height : 0) + "px");
  }

  // No footer under the playground (the owner, 2026-12-31): on a wide
  // screen the stage is exactly the screen below the header and the parts
  // scroll in their own column (css/playground.css), so nothing ever
  // scrolls and the board never moves. The class on <html> hides the
  // site's footer while this page is on screen.
  function showFooter(show) {
    document.documentElement.classList.toggle("playground-open", !show);
  }

  function onResize() {
    if (!build) return;
    pinBelowHeader(build.container);
  }
  global.addEventListener("resize", onResize);
  global.addEventListener("pointerup", function () { sliding = null; });
  global.addEventListener("pointercancel", function () { sliding = null; });

  function teardown() {
    if (!build) return;
    if (build.scene) build.scene.destroy();
    build.container.removeEventListener("click", build.onClick);
    build.container.removeEventListener("input", build.onInput);
    build.container.removeEventListener("change", build.onInput);
    build.container.removeEventListener("keydown", build.onKey);
    build.container.removeEventListener("pointerdown", build.onPress);
    build.container.removeEventListener("dragstart", build.onDragStart);
    if (carry) endCarry(false);
    stopPhotons();
    build = null;
    stopShot();
  }

  global.addEventListener("section:ready", function (event) {
    if (!event.detail || event.detail.route !== ROUTE) return;
    teardown();
    if (!started) {                   // the last visit's table, or the first setup
      started = true;
      if (!restoreTable()) loadSetup(null);
    }
    var current = { container: event.detail.container, data: event.detail.data, scene: null, module: null, starting: false };
    current.onClick = function (click) {
      var setup = closest(click.target, "[data-playground-setup]");
      if (setup) {
        chooseSetup(current, setup.getAttribute("data-id"));
        return;
      }
      var mark = closest(click.target, "[data-playground-mark]");
      if (mark) {
        stepToMark(current, mark);
        return;
      }
      if (closest(click.target, "[data-playground-action=shoot]")) {
        if (chosen) shootOne(current, chosen.id);
        return;
      }
      if (closest(click.target, "[data-playground-action=fire]")) {
        if (chosen) fireRod(current, chosen.id);
        return;
      }
      var tile = closest(click.target, "[data-playground-part]");
      if (tile) {
        if (now() - carriedAt > 200) addKind(current, tile.getAttribute("data-id"));   // not the end of a drag
        return;
      }
      if (closest(click.target, "[data-playground-inspect-close]")) {
        chosen = null;
        showChosen(current);
        return;
      }
      if (closest(click.target, "[data-playground-remove]")) {
        if (chosen) removePart(current, chosen.id);
        return;
      }
      if (closest(click.target, "[data-playground-undo]")) {
        undo(current);
        return;
      }
      if (closest(click.target, "[data-playground-clear]")) {
        clearAll(current);
        return;
      }
      if (!closest(click.target, "[data-playground-eye]")) return;
      chosenView = chosenView === "top" ? "angled" : "top";
      markButtons(current.container);
      if (current.scene) current.scene.setView(chosenView);
    };
    current.onInput = function (change) {
      if (change.target && change.target.hasAttribute && change.target.hasAttribute("data-playground-search")) {
        searchText = change.target.value;
        filterParts(current);
        return;
      }
      if (change.target && change.target.getAttribute && change.target.hasAttribute("data-playground-setting")) {
        changeSetting(current, change.target, change.type === "change");
      }
    };
    current.onKey = function (key) {
      if (key.target && key.target.hasAttribute && key.target.hasAttribute("data-playground-search")) return;   // its own undo
      if ((key.ctrlKey || key.metaKey) && !key.shiftKey && !key.altKey && (key.key === "z" || key.key === "Z")) {
        key.preventDefault();
        undo(current);
      }
    };
    current.onPress = function (press) {
      if (press.target && press.target.hasAttribute && press.target.hasAttribute("data-playground-setting")) sliding = press.target;
      startCarry(current, press);
    };
    current.onDragStart = function (start) {
      if (closest(start.target, "[data-playground-part]")) start.preventDefault();   // the tile is carried by pointer, not as an image
    };
    current.container.addEventListener("click", current.onClick);
    current.container.addEventListener("input", current.onInput);
    current.container.addEventListener("change", current.onInput);
    current.container.addEventListener("keydown", current.onKey);
    current.container.addEventListener("pointerdown", current.onPress);
    current.container.addEventListener("dragstart", current.onDragStart);
    build = current;
    markButtons(current.container);
    showPictures(current.container);
    showSetups(current);
    showChosen(current);
    showTableButtons(current);
    setUpSearch(current);
    if (shown) {
      pinBelowHeader(current.container);
      startScene(current);
    }   // a language switch while the page is on screen
  });

  global.addEventListener("view:shown", function (event) {
    if (!event.detail) return;
    shown = event.detail.route === ROUTE;
    showFooter(!shown);
    if (!shown) stopPhotons();
    if (shown && build) {
      pinBelowHeader(build.container);
      startScene(build);
      if (build.scene) startPhotons();
    }
  });
})(this);
