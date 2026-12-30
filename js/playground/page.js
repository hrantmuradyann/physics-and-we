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
   - A source and the power meter have a box on the table, joined by a
     cable (part.box, its place beside the part; scene.js): a click on a
     source's button turns its light on or off.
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
     the camera's picture.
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
  // `digits`). word: its name in data/playground.json's controls. page:
  // kept by the page, not the engine (the stage's two screws, which add up
  // to its travel; the camera's exposure). shape: shown only for that
  // shape of the slit.
  var FOCALS = [25, 30, 35, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 400, 500, 750, 1000];
  var FOCAL_CHOICES = FOCALS.slice().reverse().map(function (f) { return -f * MM; })
    .concat(FOCALS.map(function (f) { return f * MM; }));
  var SWITCH_ON = [{ key: "on", type: "switch", word: "on" }];
  var TURN = { key: "theta", type: "angle", word: "angle" };
  // Every part's last row: which way it points on the table (part.angle,
  // stage P8), not one of its settings.
  var TURNED = { key: "angle", type: "angle", word: "turned", table: true };
  var DESIGN = { key: "design", type: "choice", word: "design", values: [405e-9, 532e-9, 632.8e-9], unit: "nm" };
  var CONTROLS = {
    hene: SWITCH_ON,
    green: SWITCH_ON,
    violet: SWITCH_ON,
    lamp: SWITCH_ON,
    polarizer: [TURN],
    halfWave: [TURN, DESIGN],
    quarterWave: [TURN, DESIGN],
    lens: [
      { key: "focal", type: "choice", word: "focal", values: FOCAL_CHOICES, unit: "m" },
      { key: "flip", type: "switch", word: "flip" }
    ],
    iris: [{ key: "diameter", type: "range", word: "diameter", min: 1.4 * MM, max: 25 * MM, unit: "m", digits: 3 }],
    slit: [
      { key: "shape", type: "choice", word: "shape", values: ["slit", "pinhole"] },
      { key: "width", type: "range", word: "width", min: 5e-6, max: 500e-6, log: true, unit: "m", digits: 3, shape: "slit" },
      { key: "diameter", type: "choice", word: "pinholeSize", values: [25e-6, 50e-6, 75e-6, 100e-6], unit: "m", shape: "pinhole" }
    ],
    nd: [{ key: "od", type: "choice", word: "od", values: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 1, 1.3, 1.5, 2, 3, 4], unit: "od" }],
    stageMirror: [
      { key: "coarse", type: "range", word: "travel", min: 0, max: 12.7 * MM, steps: 1270, unit: "m", digits: 4, page: true },
      { key: "fine", type: "range", word: "fine", min: 0, max: 1e-6, unit: "m", digits: 3, page: true }
    ],
    camera: [{ key: "exposure", type: "range", word: "exposure", min: 40e-6, max: 26.8, log: true, unit: "s", digits: 3, page: true }]
  };
  var TRAVEL_MAX = 12.7 * MM;
  var EXPOSURE = 1e-3;            // s: the camera's exposure when a setup puts it down
  var SLIDER_STEPS = 1000;

  // The detectors' pictures: the screen's card (its size from models.js,
  // through scene.js) and the camera's sensor, 1440 × 1080 pixels of
  // 3.45 µm seen through 192 × 144.
  var SCREEN_PIXELS = { nx: 160, nz: 200 };
  var CAMERA_GRID = { xMin: -2.484e-3, xMax: 2.484e-3, nx: 192, zMin: -1.863e-3, zMax: 1.863e-3, nz: 144 };
  var NOTE_SHARE = 0.01;          // light leaving the table or going back into a laser: noted above 1 %

  // Where a setup puts a box (table frame, m and rad) when the place
  // beside its part (models.js SATELLITES' offset) would be in the way:
  // the turned meter's console out of the straight beam, and the showroom's
  // boxes clear of its rows.
  var BOX_PLACES = {
    halfWavePbs: { meterTurned: { x: -0.02, y: 0.22, angle: 0.8 } },
    showroom: {
      hene: { x: -0.56, y: 0.34, angle: -Math.PI / 2 },
      green: { x: -0.13, y: 0.4, angle: 0 },
      violet: { x: 0.12, y: 0.4, angle: 0 },
      lamp: { x: 0.55, y: 0.4, angle: Math.PI },
      meter: { x: 0.1, y: -0.5, angle: 0.5 }
    }
  };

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
  var screenCanvases = {};        // each screen's picture, by part id (the scene's texture)
  var kept = null;                // the table after the last placing: { setupId, table (JSON) }
  var undoStack = [];             // the ones before it, oldest first
  var keepTimer = 0;
  var messageTimer = 0;
  var carry = null;               // a tile being dragged towards the board
  var carriedAt = -Infinity;      // when the last drag of a tile ended (its click is not an add)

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
  function pageFor(kind, settings) {
    var page = {};
    if (kind === "stageMirror") {
      page.coarse = settings.travel;
      page.fine = 0;
    }
    if (kind === "camera") page.exposure = EXPOSURE;
    return page;
  }

  function loadSetup(id) {
    var E = engine();
    if (!E || !E.setups) return;
    var setup = E.setups.byId(id) || E.setups.LIST[0];
    setupId = setup.id;
    table = setup.parts.map(function (part) {
      var settings = Object.assign({}, E.parts.DEFAULTS[part.kind] || {}, part.settings || {});
      return { id: part.id, kind: part.kind, x: part.x, y: part.y, angle: part.angle, settings: settings, page: pageFor(part.kind, settings) };
    });
    screenCanvases = {};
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
    current.scene.updatePart(part.id, part.settings);
    if (chosen && chosen.id === id) showControls(current);
    settingChanged();
    schedule();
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
      var settings = Object.assign({}, E.parts.DEFAULTS[one.kind] || {}, one.settings || {});
      var page = pageFor(one.kind, settings);
      Object.keys(page).forEach(function (key) {
        if (one.page && isNumber(one.page[key])) page[key] = one.page[key];
      });
      var box = one.box && isNumber(one.box.x) && isNumber(one.box.y) && isNumber(one.box.angle)
        ? { x: one.box.x, y: one.box.y, angle: one.box.angle } : undefined;
      parts.push({ id: one.id, kind: one.kind, x: one.x, y: one.y, angle: one.angle, settings: settings, page: page, box: box });
    }
    try {
      E.trace.run({ parts: parts.map(forEngine), bounds: E.setups.BOUNDS });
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

  // A short message on the board (notes.<key>), hidden again after a while.
  function say(current, key) {
    var line = current.container.querySelector("[data-playground-message]");
    if (!line) return;
    line.textContent = word(current, "notes." + key);
    line.hidden = false;
    if (messageTimer) global.clearTimeout(messageTimer);
    messageTimer = global.setTimeout(function () {
      messageTimer = 0;
      line.hidden = true;
    }, MESSAGE_TIME);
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
      settings: settings, page: pageFor(kind, settings), box: place.box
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
    delete screenCanvases[id];
    if (chosen && chosen.id === id) chosen = null;
    placed(current);
    showChosen(current);
    schedule();
  }

  function clearAll(current) {
    if (!table.length) return;
    table = [];
    chosen = null;
    screenCanvases = {};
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

  // ----- Tracing, at most once a frame -----

  // quick: a drag is moving a part, so the beams must follow every frame;
  // the detectors' pictures, meters and readouts too only if the last full
  // trace took under QUICK_LIMIT ms (the prism's lamp and the pinhole take
  // longer: they are done at the drop).
  function schedule(quick) {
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

  function screenGrid(card) {
    return {
      xMin: -card.halfWidth, xMax: card.halfWidth, nx: SCREEN_PIXELS.nx,
      zMin: card.bottom, zMax: card.top, nz: SCREEN_PIXELS.nz
    };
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
      var result = E.trace.run({ parts: table.map(forEngine), bounds: E.setups.BOUNDS });
      if (quick && fullTime > QUICK_LIMIT) {
        current.scene.showLight({ segments: result.segments });
        return;
      }
      var hitsOn = {};
      result.hits.forEach(function (hit) {
        if (!hitsOn[hit.partId]) hitsOn[hit.partId] = [];
        hitsOn[hit.partId].push(hit);
      });
      var found = { result: result, images: {}, readings: {}, shots: {} };
      var screens = [];
      var meters = [];
      table.forEach(function (part) {
        var hits = hitsOn[part.id] || [];
        if (part.kind === "screen") {
          var image = E.detect.image({ hits: hits, grid: screenGrid(current.module.SCREEN_CARD) });
          if (!screenCanvases[part.id]) screenCanvases[part.id] = document.createElement("canvas");
          current.module.paintScreen(screenCanvases[part.id], image);
          found.images[part.id] = image;
          screens.push({ id: part.id, canvas: screenCanvases[part.id] });
        } else if (part.kind === "meter") {
          found.readings[part.id] = E.detect.meter({ hits: hits });
          meters.push({ id: part.id, text: meterText(found.readings[part.id]) });
        } else if (part.kind === "camera") {
          found.shots[part.id] = E.detect.camera({ hits: hits, grid: CAMERA_GRID, exposure: part.page.exposure });
        }
      });
      seen = found;
      current.scene.showLight({ segments: result.segments, screens: screens, meters: meters });
      fullTime = now() - started;
    } catch (error) {
      if (global.console) global.console.error(error);
      return;
    }
    showReadouts(current);
    showBoardNotes(current);
  }

  // ----- What reaches the chosen part -----

  var beamsByKind = {};
  function sourceField(segment) {
    var part = partById(segment.source);
    if (!part) return null;
    if (!beamsByKind[part.kind]) beamsByKind[part.kind] = engine().sources.beamsOf(part.kind);
    var beam = beamsByKind[part.kind][segment.sample];
    return beam ? beam.J : null;
  }

  // The light that comes to a part from elsewhere (not the pieces inside
  // it, such as a cube's glass), or, for a source, the light it sends out.
  function lightAt(part) {
    var segments = seen.result.segments;
    return segments.filter(function (segment) {
      if (isSource(part.kind)) return segment.parent === -1 && segment.source === part.id;
      if (segment.finish.partId !== part.id) return false;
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
      var field = sourceField(segment);
      if (!field) return;
      var one = P.transform(segment.jones, field);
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
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    list.hidden = !part || !seen;
    if (!part || !seen) return;
    var says = function (key) { return word(current, "readouts." + key); };

    var pieces = lightAt(part);
    var total = 0;
    var strongest = null;
    pieces.forEach(function (segment) {
      total += segment.power;
      if (!strongest || segment.power > strongest.power) strongest = segment;
    });
    addRow(list, says(isSource(part.kind) ? "emitted" : "arriving"), total > 0 ? si(total, "W") : says("none"));
    if (strongest) {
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
      else current.module.paintScreen(picture, image);
      picture.setAttribute("data-kind", shot ? "camera" : "screen");
      if (caption) caption.textContent = says(shot ? "cameraPicture" : "screenPicture");
      figure.hidden = false;
    }
  }

  function showBoardNotes(current) {
    if (!seen) return;
    var source = 0;
    var leaving = 0;
    var back = 0;
    seen.result.segments.forEach(function (segment) {
      if (segment.parent === -1) source += segment.power;
      if (segment.finish.kind === "leaves") leaving += segment.power;
      if (segment.finish.kind === "into-laser") back += segment.power;
    });
    each(current.container, "[data-playground-board-note]", function (note) {
      var which = note.getAttribute("data-playground-board-note");
      var amount = which === "leaves" ? leaving : back;
      note.hidden = !(source > 0 && amount > NOTE_SHARE * source);
    });
  }

  // ----- The chosen part's settings -----

  function controlsFor(part) {
    return (CONTROLS[part.kind] || []).filter(function (control) {
      return !control.shape || control.shape === part.settings.shape;
    }).concat([TURNED]);
  }

  function valueOf(part, control) {
    if (control.table) {
      var turned = (part.angle || 0) % (2 * Math.PI);
      return turned < 0 ? turned + 2 * Math.PI : turned;
    }
    return control.page ? part.page[control.key] : part.settings[control.key];
  }

  function valueText(current, control, value) {
    if (control.type === "angle") return Math.round(value / DEG) + "°";
    if (control.unit === "nm") return String(Math.round(value * 1e10) / 10) + " × 10⁻⁹ m";
    if (control.unit === "od") return value.toFixed(1);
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
      var value = valueOf(part, control);
      var row = make("div", "playground-control");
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
          input.max = "360";
          input.value = String(Math.round(value / DEG));
        } else {
          input.max = String(control.steps || SLIDER_STEPS);
          input.value = String(toPosition(control, value));
        }
        var shows = make("output", "playground-control__value", valueText(current, control, value));
        shows.setAttribute("for", id);
        row.appendChild(label);
        row.appendChild(shows);
        row.appendChild(input);
        input.setAttribute("aria-valuetext", shows.textContent);
      }
      input.id = id;
      input.setAttribute("data-playground-setting", control.key);
      box.appendChild(row);
    });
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
    if (control.type === "angle") return Number(input.value) * DEG;
    return fromPosition(control, Number(input.value));
  }

  // done: the change event (a slider let go), not each input while it moves.
  function changeSetting(current, input, done) {
    var key = input.getAttribute("data-playground-setting");
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    if (!key || !part) return;
    var control = null;
    controlsFor(part).forEach(function (one) {
      if (one.key === key) control = one;
    });
    if (!control) return;
    var value = readInput(control, input);
    if (control.table) {
      part.angle = value;
      if (current.scene) current.scene.movePart(part.id, { x: part.x, y: part.y, angle: part.angle });
    } else if (control.page) {
      part.page[key] = value;
      if (part.kind === "stageMirror") {
        part.settings = Object.assign({}, part.settings, { travel: Math.min(TRAVEL_MAX, part.page.coarse + part.page.fine) });
      }
    } else {
      var change = {};
      change[key] = value;
      part.settings = Object.assign({}, part.settings, change);
    }
    var row = closest(input, ".playground-control");
    var shows = row ? row.querySelector(".playground-control__value") : null;
    if (shows) {
      shows.textContent = valueText(current, control, value);
      input.setAttribute("aria-valuetext", shows.textContent);
    }
    if (key === "shape") showControls(current);
    if (current.scene && !control.table) current.scene.updatePart(part.id, part.settings);
    if (!control.table) settingChanged();
    else if (done) placed(current);
    schedule();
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
      current.module = module;
      current.scene = module.createScene({
        host: host,
        view: chosenView,
        reducedMotion: reducedMotion(),
        label: alt ? alt.textContent : "",
        powerLabel: turnOn ? turnOn.textContent : "",
        area: engine().setups.BOUNDS,
        onPick: function (id, touched) {
          if (build !== current || !id) return;
          if (touched && touched.control === "power") pressPower(current, id);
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

  function onResize() {
    if (build) pinBelowHeader(build.container);
  }
  global.addEventListener("resize", onResize);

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
    build = null;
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
      if (change.target && change.target.getAttribute && change.target.hasAttribute("data-playground-setting")) {
        changeSetting(current, change.target, change.type === "change");
      }
    };
    current.onKey = function (key) {
      if ((key.ctrlKey || key.metaKey) && !key.shiftKey && !key.altKey && (key.key === "z" || key.key === "Z")) {
        key.preventDefault();
        undo(current);
      }
    };
    current.onPress = function (press) { startCarry(current, press); };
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
    if (shown) {
      pinBelowHeader(current.container);
      startScene(current);
    }   // a language switch while the page is on screen
  });

  global.addEventListener("view:shown", function (event) {
    if (!event.detail) return;
    shown = event.detail.route === ROUTE;
    if (shown && build) {
      pinBelowHeader(build.container);
      startScene(build);
    }
  });
})(this);
