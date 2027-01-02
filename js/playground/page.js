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
     name and words (copied from its tile), its settings (CONTROLS), each
     with a "?" that says what it does (helpFor), what
     reaches it (showReadouts) and Remove, and the part is ringed on the
     table. A second click or the × lets it go.
   - Adding and removing (stage P9): a click on a tile puts a new part of
     that kind at the free hole nearest the view's middle; with a mouse or
     a pen the tile can be dragged onto the board instead (a see-through
     part shows where it goes). A new source starts off. Remove in the
     card, or Delete on the board, takes the chosen part off; Clear the
     table takes them all. Undo (or Ctrl/Cmd + Z) goes back one placing
     (added, moved, turned, removed, cleared, a setup loaded), up to
     UNDO_STEPS; settings changes are not undone. Redo (Ctrl/Cmd + Shift + Z,
     Ctrl + Y) goes forward again until something is changed. Duplicate on the
     card puts another part like the chosen one beside it. At most MAX_PARTS parts.
   - The ruler (data-playground-ruler) measures along the table: only a tool
     of the board (scene.js setRuler), no part, and never kept.
   - Save a picture (data-playground-save) downloads the board as a PNG.
   - Copy link (data-playground-link) puts the whole table in an address
     (table.js); opening one shows that table, and Undo brings back the
     visitor's own (openLink).
   - The table is kept in localStorage (STORE_KEY) after each change and
     comes back on the next visit; one that no longer loads (table.js check)
     is dropped for the first setup.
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
     A photon that lands on the photon camera leaves a dot there, its place
     drawn by the light's brightness (detect.landing). More than one photon
     a tick: only the first is seen flying, the others arrive at once.
   - The laser media (a ruby or Nd:YAG rod, the helium-neon tube): what
     pumps each one and whether the mirrors make it a laser
     (OpticsEngine.rods.light, kept until the table changes), each time the
     table is traced; its card says so, or why not. Turning a lamp or a pump
     laser on opens the card of the rod it pumps.
   - The notes (isNote) lie on the table under the light: only the page
     knows them, never the engine (optics). What one says and its looks
     are in part.page; a ready setup's note shows the words of
     setups.notes until the visitor writes on it (noteText).
   - Infrared light is drawn in a false colour, with a note on the board; a
     screen stays dark under it, as for the eye.
   - See the polarization (data-playground-polarization) draws marks along
     the beams that show how their light swings (ui/arrows.js).
   - Lights off (data-playground-dark) makes the room dark, so the beams and
     everything that gives light glow. It changes only how the table is
     drawn: the traced light, the screens' pictures and the readings stay.
   - A click on a beam, where no part is, opens a small label there with its
     colour, power, width and polarization (showBeam); a click elsewhere, a
     change of the table or Esc closes it.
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
  // values; names: their words in controls), "range" (a slider, log or
  // linear, its value rounded to `digits`), "text" (a few lines to write),
  // "button" (does something at once: action). word: its name in
  // data/playground.json's controls. page: kept by the page, not the engine
  // (the camera's exposure, how a photon source shoots). places: how many
  // decimals a length in cm shows. only: { key, is }, shown only while
  // another setting has that value, or one of them (the slit's shape).
  var FOCALS = [25, 30, 35, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 400, 500, 750, 1000];
  var FOCAL_CHOICES = FOCALS.slice().reverse().map(function (f) { return -f * MM; })
    .concat(FOCALS.map(function (f) { return f * MM; }));
  var SWITCH_ON = [{ key: "on", type: "switch", word: "on" }];
  // An angle's slider moves in `step` degrees and has marks every `marks`
  // degrees: dragged near one it snaps to it (SNAP), and the ‹ › buttons
  // beside its value jump to the one before or after (the owner's wish:
  // 45°, 90°, 135° easy to set, and 22.5° for the wave plates).
  var TURN = { key: "theta", type: "angle", word: "polarAngle", step: 0.5, marks: 45 };
  var TURN_PLATE = { key: "theta", type: "angle", word: "plateAngle", step: 0.5, marks: 22.5 };
  var SNAP = 2;                   // degrees
  var NEAR_DESIGN = 2e-9;         // m: the doubling crystal takes light this near its own colour
  var STRAIGHT_IN = 3 * DEG;      // and this near its axis: half as much green at 3°
  // Every part's last row: which way it points on the table (part.angle,
  // stage P8), not one of its settings.
  var TURNED = { key: "angle", type: "angle", word: "turned", table: true, marks: 45 };
  // Written as the engine writes them: 405e-9 is not 405 * 1e-9 to the last
  // digit, and the engine refused it.
  var DESIGN = { key: "design", type: "choice", word: "design", values: [405 * 1e-9, 532 * 1e-9, 632.8 * 1e-9], unit: "nm" };
  // A round optic's size, its diameter in cm, in 0.1 mm steps; its range
  // is the engine's (parts.js SIZES, filled in by controlsFor). The
  // owner's wish, 2026-12-31: every round part as big as the beam needs.
  var SIZE = { key: "size", type: "range", word: "diameter", unit: "cm", digits: 3, sized: true };
  var SIZE_STEP = 0.1 * MM;
  // A laser rod's length, in 0.5 mm steps.
  var LENGTH = { key: "length", type: "range", word: "length", min: 5 * MM, max: 75 * MM, steps: 140, unit: "cm", digits: 3 };
  var CONTROLS = {
    hene: SWITCH_ON,
    green: SWITCH_ON,
    violet: SWITCH_ON,
    // Any colour, in steps of 1 nm (the engine's range, sources.js tunable).
    tunable: SWITCH_ON.concat([
      { key: "lam", type: "range", word: "wavelength", min: 400e-9, max: 700e-9, steps: 300, unit: "nm", digits: 3 }
    ]),
    infrared: SWITCH_ON.concat([
      { key: "power", type: "range", word: "power", min: 0.1, max: 2, steps: 19, unit: "W", digits: 3 }
    ]),
    lamp: SWITCH_ON,
    gasLamp: SWITCH_ON.concat([{
      key: "gas", type: "choice", word: "gas", values: ["hydrogen", "helium", "neon", "sodium", "mercury"],
      names: { hydrogen: "gasHydrogen", helium: "gasHelium", neon: "gasNeon", sodium: "gasSodium", mercury: "gasMercury" }
    }]),
    // By itself, so many photons a second, or one for each click (the
    // owner's wish, 2026-12-31).
    photonSource: SWITCH_ON.concat([
      { key: "auto", type: "switch", word: "auto", page: true },
      { key: "rate", type: "range", word: "rate", min: 0.5, max: 1000, log: true, unit: "", digits: 2, page: true, only: { key: "auto", is: true } },
      { key: "shoot", type: "button", word: "shoot", action: "shoot", only: { key: "auto", is: false } }
    ]),
    pairSource: SWITCH_ON.concat([
      { key: "auto", type: "switch", word: "auto", page: true },
      { key: "rate", type: "range", word: "pairRate", min: 0.5, max: 1000, log: true, unit: "", digits: 2, page: true, only: { key: "auto", is: true } },
      { key: "shoot", type: "button", word: "shootPair", action: "shoot", only: { key: "auto", is: false } }
    ]),
    mirror: [SIZE],
    curvedMirror: [{ key: "focal", type: "choice", word: "focal", values: [0.05, 0.1, 0.2, 0.5, 1, -0.05, -0.1, -0.25], unit: "cm" }, SIZE],
    partMirror: [{ key: "refl", type: "range", word: "reflects", min: 0.1, max: 0.99, steps: 89, unit: "%", digits: 2 }, SIZE],
    dichroic: [
      { key: "passes", type: "choice", word: "passes", values: ["pump", "laser"], unit: "passes" },
      { key: "line", type: "choice", word: "line", values: [694.3e-9, 1064e-9], unit: "line" },
      SIZE
    ],
    oneWayMirror: [TURN, SIZE],
    bsPlate: [SIZE],
    polarizer: [TURN, SIZE],
    halfWave: [TURN_PLATE, DESIGN, SIZE],
    quarterWave: [TURN_PLATE, DESIGN, SIZE],
    sugarTube: [
      { key: "sugar", type: "range", word: "sugar", min: 0, max: 80, steps: 80, unit: "grams", digits: 2 },
      { key: "length", type: "choice", word: "length", values: [0.1, 0.2], unit: "cm" }
    ],
    faraday: [{ key: "design", type: "choice", word: "design", values: [532 * 1e-9, 632.8 * 1e-9, 1064 * 1e-9], unit: "nm" }],
    doubler: [TURN],
    calcite: [{ key: "side", type: "choice", word: "side", values: ["left", "right"], names: { left: "sideLeft", right: "sideRight" } }],
    lens: [
      { key: "focal", type: "choice", word: "focal", values: FOCAL_CHOICES, unit: "cm" },
      SIZE,                       // never wider than its focal length allows (fitLens)
      { key: "flip", type: "switch", word: "flip" }
    ],
    cylinderLens: [
      { key: "focal", type: "choice", word: "focal", values: FOCAL_CHOICES, unit: "cm" },
      { key: "curved", type: "choice", word: "curved", values: ["across", "up"], names: { across: "curvedAcross", up: "curvedUp" } },
      SIZE
    ],
    glassBlock: [{ key: "glass", type: "choice", word: "glass", values: ["nbk7", "nsf11"], names: { nbk7: "glassOrdinary", nsf11: "glassDense" } }],
    // The laser media and their pumps; the ranges are the engine's (media.js,
    // pumping.js LAMP, sources.js).
    ruby: [LENGTH],
    ndYag: [LENGTH],
    heneTube: SWITCH_ON.concat([
      { key: "current", type: "range", word: "current", min: 0.5e-3, max: 15e-3, steps: 145, unit: "A", digits: 3 }
    ]),
    flashlamp: SWITCH_ON.concat([
      { key: "power", type: "range", word: "lampPower", min: 1e3, max: 200e3, log: true, unit: "W", digits: 3 }
    ]),
    pumpDiode: SWITCH_ON.concat([
      { key: "power", type: "range", word: "power", min: 1, max: 30, steps: 58, unit: "W", digits: 3 }
    ]),
    pumpGreen: SWITCH_ON.concat([
      { key: "power", type: "range", word: "power", min: 1, max: 18, steps: 34, unit: "W", digits: 3 }
    ]),
    iris: [{ key: "diameter", type: "range", word: "diameter", min: 1.4 * MM, max: 25 * MM, unit: "m", digits: 3 }],
    slit: [
      // Which of its three tiles it came from (SHAPES): not on the card.
      { key: "shape", type: "choice", values: ["slit", "double", "pinhole"], byTile: true },
      // The double slit's two, middle to middle, in steps of 0.01 mm (the
      // engine's range, parts.js SLITS); their width stays below it (fitSlits).
      { key: "separation", type: "range", word: "separation", min: 100e-6, max: 1 * MM, steps: 90, unit: "m", digits: 3, only: { key: "shape", is: "double" } },
      { key: "width", type: "range", word: "width", min: 5e-6, max: 500e-6, log: true, unit: "m", digits: 3, only: { key: "shape", is: ["slit", "double"] } },
      { key: "diameter", type: "choice", word: "pinholeSize", values: [25e-6, 50e-6, 75e-6, 100e-6], unit: "m", only: { key: "shape", is: "pinhole" } },
      SIZE
    ],
    slide: [SIZE],
    // Its range the engine's (parts.js BALL).
    ball: [{ key: "diameter", type: "range", word: "diameter", min: 1 * MM, max: 10 * MM, steps: 90, unit: "cm", digits: 2 }],
    nd: [{ key: "od", type: "choice", word: "od", values: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 1, 1.3, 1.5, 2, 3, 4], unit: "od" }, SIZE],
    colourFilter: [
      {
        key: "colour", type: "choice", word: "filterColour", values: ["red", "green", "blue"],
        names: { red: "filterRed", green: "filterGreen", blue: "filterBlue" }
      },
      SIZE
    ],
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
    photonCamera: [
      // Of entangled pairs only (withPairs: shown while their source is on the table).
      { key: "together", type: "switch", word: "together", page: true, withPairs: true },
      { key: "clearPicture", type: "button", word: "clearPicture", action: "clearPicture" }
    ],
    camera: [{ key: "exposure", type: "range", word: "exposure", min: 40e-6, max: 26.8, log: true, unit: "s", digits: 3, page: true }]
  };
  var MORE_SETUPS = ["doubleSlit", "poisson", "brewster", "lensImage", "eraser", "meeting", "green"];   // shown after "Show more"
  var moreSetups = false;         // is the longer list open?

  // What was added from 2027-01-02 on, shown on a green background (the
  // owner's wish, to see it all at a glance): parts by kind, ready setups by
  // id, and new settings of older parts as "kind.key". To turn everything to
  // normal: css/playground.css, "New since".
  var NEW = {
    parts: [
      "gasLamp", "colourFilter", "spectrometer", "photonCamera",
      "glassBlock", "rightPrism", "curvedMirror", "cylinderLens", "slide",
      "tunable", "infrared", "sugarTube", "faraday", "doubleSlit",
      "pairSource", "doubler", "calcite", "ball"
    ],
    setups: [
      "brewster", "green", "doubleSlit", "lensImage", "eraser", "meeting",
      "poisson"
    ],
    settings: [
      "photonSource.rate"
    ]
  };
  // Three tiles are one part, the engine's "slit", with one opening each (the
  // owner's wish, 2027-01-02: a part of its own for each): a tile's id and
  // its shape. Every other tile's id is its part's kind.
  var SHAPES = { slit: "slit", doubleSlit: "double", pinhole: "pinhole" };

  function kindOfTile(id) {
    return SHAPES[id] ? "slit" : id;
  }

  // The tile of a part on the table.
  function tileIdOf(part) {
    if (part.kind !== "slit") return part.kind;
    var shape = part.settings.shape || "slit";
    return Object.keys(SHAPES).filter(function (id) { return SHAPES[id] === shape; })[0];
  }

  // Each setting has a "?" that says what it does (the owner's wish,
  // 2026-12-31), its words in data/playground.json's help: "diameter-lens"
  // for one kind, "turned-mirror" for a group of kinds, else "diameter".
  var HELP_GROUPS = {
    source: ["hene", "green", "violet", "tunable", "infrared", "lamp", "gasLamp", "photonSource", "pairSource", "pumpDiode", "pumpGreen"],
    mirror: ["mirror", "stageMirror", "partMirror", "dichroic", "oneWayMirror", "curvedMirror", "bsPlate"],
    medium: ["ruby", "ndYag", "heneTube"],
    note: ["note", "notePage", "noteTape", "noteArrow"]
  };

  // The names a setting's help may have, the closest first.
  function helpNames(kind, control, isBox) {
    if (isBox) return [control.word + "-box"];
    var names = [control.word + "-" + kind];
    Object.keys(HELP_GROUPS).forEach(function (group) {
      if (HELP_GROUPS[group].indexOf(kind) !== -1) names.push(control.word + "-" + group);
    });
    return names.concat(control.word);
  }

  // The notes to write on (the owner's wish, 2026-12-31): flat on the
  // table, far below the beams, so they are the page's alone: the engine
  // never hears of them (optics). Their sizes, papers and shapes are
  // ui/note.js's, by name; a new note has the first of each.
  var NOTE_LENGTH = 100;          // letters
  var NOTE_TEXT = { key: "text", type: "text", word: "noteText", page: true };
  // A choice of one of a note's looks: names = { its name in note.js: its word }.
  function noteChoice(key, word, names) {
    return { key: key, type: "choice", word: word, values: Object.keys(names), names: names, page: true };
  }
  var NOTE_COLOUR = noteChoice("colour", "noteColour", { yellow: "noteYellow", pink: "notePink", blue: "noteBlue", green: "noteGreen" });
  CONTROLS.note = [
    NOTE_TEXT,
    noteChoice("size", "noteSize", { small: "noteSmall", wide: "noteWide", large: "noteLarge" }),
    NOTE_COLOUR
  ];
  CONTROLS.notePage = [
    NOTE_TEXT,
    noteChoice("size", "noteSize", { small: "pageSmall", large: "pageLarge" }),
    noteChoice("paper", "notePaper", { grid: "paperGrid", lined: "paperLined", plain: "paperPlain" }),
    noteChoice("colour", "noteColour", { white: "noteWhite", cream: "noteCream" })
  ];
  CONTROLS.noteTape = [
    NOTE_TEXT,
    noteChoice("size", "noteSize", { small: "tapeSmall", wide: "tapeWide", large: "tapeLarge" }),
    noteChoice("colour", "noteColour", { masking: "noteMasking", white: "noteWhite", blue: "noteBlue", green: "noteGreen" })
  ];
  CONTROLS.noteArrow = [
    NOTE_TEXT,
    noteChoice("points", "notePoints", { right: "pointsRight", left: "pointsLeft" }),
    noteChoice("size", "noteSize", { small: "arrowSmall", large: "arrowLarge" }),
    NOTE_COLOUR
  ];

  function isNote(kind) {
    return HELP_GROUPS.note.indexOf(kind) !== -1;
  }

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
  // The spectrometer's picture on its box (its display is 19.6 × 12 cm) and
  // on the card, and how many of its lines the card names.
  var SPECTRUM_ON_BOX = { width: 1024, height: 627 };
  var SPECTRUM_ON_CARD = { width: 720, height: 480 };
  var MOST_LINES = 7;
  var DARK = 1e-12;               // W: less than this, where beams cancel, is no light
  var FAINT_FRINGES = 0.1;        // two beams less alike than this show no fringes
  var MOST_FRINGES = 60;          // and more fringes than this across them are too fine to see
  var NOTE_SHARE = 0.01;          // light leaving the table or going back into a laser: noted above 1 %

  // Where a setup puts a box (table frame, m and rad) when the place
  // beside its part (models.js SATELLITES' offset) would be in the way or
  // out of sight: { a setup's id: { a part's id: its box } }.
  var BOX_PLACES = {
    lasers: { yagMeter: { x: 0.5, y: -0.27, angle: -0.5 } }      // in front of the meter the view cuts it off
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
  var READING_TIME = 70;          // ms a letter: a long one stays longer
  var MESSAGE_TIME = 4000;        // ms a message on the board stays
  var NOTE_TIME = 6000;           // the same for a note or a hint (showNote), which comes by itself: time to notice it
  var NOTE_READING_TIME = 100;    // ms a letter
  var NOTE_FADE = 400;            // ms; css/playground.css [data-leaving]

  var started = false;            // the table was set up once (restored or the first setup)
  var setupId = null;             // the setup on the table, null once the visitor places parts
  var table = [];                 // its parts: { id, kind, x, y, angle, settings, page, box }
  var copied = null;              // the part Ctrl/Cmd + C copied, as it was then
  var chosen = null;              // { kind, id }: id null when no part of that kind is on the table
  var openHelp = null;            // the setting whose "?" is open: { part: its part's id, word }
  var seen = null;                // the last trace and what the detectors saw
  var pending = false;            // a trace waits for the next frame
  var pendingQuick = false;       // ... during a drag (schedule)
  var fullTime = 0;               // ms the last full trace and detectors took
  var QUICK_LIMIT = 30;
  // By photon camera id: { dots (ui/photon-picture.js), together (of these, those whose
  // partner was caught), chances: the light it was made with }.
  var photographs = {};
  // Finding the lasers on a table took longer than this (ms; bare glass in a
  // rod's light: many faint ways round it): a drag then moves only the part,
  // and the light follows when it is let go.
  var SLOW_LASERS = 200;
  var canvases = {};              // each screen's and camera's picture, by part id (the scene's textures)
  var tableNumber = 0;            // one more for each setup, challenge or link opened (kept with each Undo step)
  var kept = null;                // the table after the last placing: { setupId, table (JSON) }
  var steps = global.PlaygroundTable ? global.PlaygroundTable.createHistory(UNDO_STEPS) : null;   // the ones before it (Undo) and after it (Redo)
  var tableReader = null;         // tables()
  var LINK_KEY = "#table=";
  var linkText = linkInAddress(); // the table of the link this page was opened with, until it is on the table
  var fromLink = null;            // `kept` as the last link put it there
  var linkRestored = false;       // the table kept from the last visit is a link's, untouched
  var ownTable = null;            // `kept` before that link: the visitor's own
  var keepTimer = 0;
  var noteTimers = new Map();     // a note on the board: the timer that takes it away (showNote)
  var messageTimer = 0;
  var carry = null;               // a tile being dragged towards the board
  var carriedAt = -Infinity;      // when the last drag of a tile ended (its click is not an add)
  var photonTimer = 0;            // the single-photon sources' clock (stage P10)
  var PHOTON_TICK = 50;           // ms between two of its ticks
  var photonAt = 0;               // ms: its last tick
  var MOST_TOGETHER = 6;          // rows of two detectors on the pair source's card
  var COUNT_EVERY = 200;          // ms: the card's counts are written no more often
  var countsDue = false;          // new counts for the chosen part's card
  var countsShown = -Infinity;    // ms: when it last showed them
  var photonsDue = {};            // by pair source, or "every …" for the single-photon sources of one rate: how much of the next photon's wait is over (1: it goes)
  var counts = { sent: {}, clicks: {}, together: {} };   // photons (or pairs) sent by each source, clicks of each detector, and of two for one pair (togetherKey)
  var countsAt = 0;               // counted from 0 again (the chances changed): a photon on its way then is not counted
  var chanceKey = "";             // the chances they were counted with
  var pairsKey = "";              // of these, those of the pairs' photons (forgetPartners)
  var rods = { key: "", ways: "", loops: null, time: 0, found: null };   // what the laser media on the table do (rodsNow)
  var showPolarization = false;   // the marks on the beams (See the polarization); survives rebuilds
  var lightsOff = false;          // the room's lights (Lights off); survives rebuilds
  var challenge = null;           // the id of the challenge the visitor has opened
  var challengeSaid = false;      // it was done since then, and the board has said so
  var challengesDone = null;      // { id: true }, from localStorage (readChallenges)
  var CHALLENGES_KEY = "playground-challenges-done";
  var soundOn = false;            // photon detectors click aloud; off on every visit (browsers want a press first)
  var clicks = null;              // their sound (ui/click-sound.js), while it is on
  var aiming = null;              // the id of the mirror whose light the next click gives a target
  var rulerOn = false;            // the ruler is out; survives rebuilds
  // What a wavelength's colour is called (the borders are soft to the eye).
  var COLOUR_NAMES = [
    { below: 450e-9, name: "violet" }, { below: 495e-9, name: "blue" }, { below: 570e-9, name: "green" },
    { below: 590e-9, name: "yellow" }, { below: 620e-9, name: "orange" }, { below: Infinity, name: "red" }
  ];
  var LEAST_OUT = 0.02;           // a laser that lets out less than this share of its light has no beam to use
  var ALL_LOST = 1 - 1e-9;        // a round that loses this share of the light keeps none
  var WRONG_COLOUR = 0.05;        // a rod that takes in less than this share of its pump's beam: the wrong colour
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
  }

  // How to move about in this view.
  function showHint(container) {
    each(container, "[data-playground-hint]", function (hint) {
      showNote(hint, hint.getAttribute("data-playground-hint") === chosenView);
    });
  }

  // A note on the board: once `wanted` it stays long enough to be read, then
  // it goes (the owner's wish, 2027-01-02). It comes back only after it was
  // not wanted for a while: the same thing is not said again and again.
  function showNote(note, wanted) {
    if (wanted === note.hasAttribute("data-wanted")) return;
    if (noteTimers.has(note)) global.clearTimeout(noteTimers.get(note));
    noteTimers.delete(note);
    note.removeAttribute("data-leaving");
    note.hidden = !wanted;
    if (!wanted) {
      note.removeAttribute("data-wanted");
      return;
    }
    note.setAttribute("data-wanted", "");
    var time = Math.max(NOTE_TIME, NOTE_READING_TIME * note.textContent.length);
    noteTimers.set(note, global.setTimeout(function () {
      note.setAttribute("data-leaving", "");
      noteTimers.set(note, global.setTimeout(function () {
        noteTimers.delete(note);
        note.hidden = true;
      }, NOTE_FADE));
    }, time));
  }

  function markSwitches(container) {
    each(container, "[data-playground-dark]", function (button) {
      button.setAttribute("aria-pressed", lightsOff ? "true" : "false");
    });
    each(container, "[data-playground-polarization]", function (button) {
      button.setAttribute("aria-pressed", showPolarization ? "true" : "false");
    });
    each(container, "[data-playground-polarization-note]", function (note) { showNote(note, showPolarization); });
    each(container, "[data-playground-ruler]", function (button) {
      button.setAttribute("aria-pressed", rulerOn ? "true" : "false");
    });
    each(container, "[data-playground-ruler-note]", function (note) { showNote(note, rulerOn); });
    each(container, "[data-playground-sound]", function (button) {
      button.setAttribute("aria-pressed", soundOn ? "true" : "false");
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

  // Has it a button that turns its light on and off?
  function hasSwitch(kind) {
    return "on" in (engine().parts.DEFAULTS[kind] || {});
  }

  // Is it a rod or a tube with a laser medium?
  function isMedium(kind) {
    return engine().media.KINDS.indexOf(kind) !== -1;
  }

  // Can the eye see light of this wavelength?
  function isVisible(lam) {
    return !global.LaserUI || !global.LaserUI.materials || global.LaserUI.materials.beam(lam).visible;
  }

  // The values a part's card keeps besides the engine's settings.
  function pageFor(kind) {
    var page = {};
    if (kind === "camera") page.exposure = EXPOSURE;
    var source = engine().sources.SOURCES[kind];
    if (source && source.photons) {
      page.auto = true;
      page.rate = source.rate;
    }
    if (kind === "photonCamera") page.together = false;
    if (isNote(kind)) {
      CONTROLS[kind].forEach(function (control) { page[control.key] = control.values ? control.values[0] : ""; });
      page.words = "";            // a ready setup's note: its words' name in setups.notes, until the visitor writes on it
    }
    return page;
  }

  function loadSetup(id) {
    var E = engine();
    if (!E || !E.setups) return;
    var setup = E.setups.byId(id) || E.setups.LIST[0];
    setupId = setup.id;
    challenge = null;
    table = setup.parts.map(function (part) {
      return fullPart(part, (setup.pages || {})[part.id]);
    }).concat((setup.notes || []).map(function (note) {
      var page = Object.assign(pageFor("note"), { words: note.id, size: note.size, colour: note.colour });
      return { id: note.id, kind: "note", x: note.x, y: note.y, angle: note.angle, settings: {}, page: page };
    }));
    canvases = {};
    photographs = {};
    seen = null;
    var first = setup.chosen ? partById(setup.chosen) : null;
    chosen = first ? { kind: first.kind, id: first.id } : null;
  }

  // A part of a ready setup or a challenge with every setting it has.
  function fullPart(part, page) {
    return {
      id: part.id, kind: part.kind, x: part.x, y: part.y, angle: part.angle,
      settings: Object.assign({}, engine().parts.DEFAULTS[part.kind] || {}, part.settings || {}),
      page: Object.assign(pageFor(part.kind), page)
    };
  }

  // What a note says: the visitor's own words, or a ready setup's.
  function noteText(current, page) {
    return page.words ? word(current, "setups.notes." + page.words) : page.text;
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

  // A click on the button of a source, a lamp or the gas tube on the table:
  // its light on or off.
  function pressPower(current, id) {
    var part = partById(id);
    if (!part || !hasSwitch(part.kind)) return;
    part.settings = Object.assign({}, part.settings, { on: part.settings.on === false });
    current.scene.updatePart(part.id, part.settings, part.page);
    if (part.settings.on) tellLaser(current, part);
    if (chosen && chosen.id === id) showControls(current);
    settingChanged(current);
    schedule();
  }

  // "Shoot one photon" on the card, or the source's trigger on the table.
  function shootOne(current, id) {
    var part = partById(id);
    if (!part || !sendsPhotons(part.kind) || part.settings.on === false || !seen || !current.scene) return;
    sendFrom(current, part, 1);
  }

  function sendFrom(current, source, many) {
    if (source.kind === "pairSource") sendPairs(current, source, many);
    else sendPhotons(current, [source.id], many);
  }

  // ----- Keeping the table: Undo, and localStorage -----

  // After a placing (a part added, moved, turned or removed, the table
  // cleared, a setup loaded): the table before it goes on the Undo list.
  // fromSetup: a setup was just loaded (its button stays pressed).
  function placed(current, fromSetup) {
    var now = JSON.stringify(table);
    if (kept && now === kept.table && kept.setupId === setupId && (kept.challenge || null) === challenge) return;   // nothing moved (a drop put back)
    if (fromSetup) tableNumber += 1;
    else setupId = null;
    if (kept) steps.add(kept);
    kept = { setupId: setupId, table: now, challenge: challenge, number: tableNumber };
    keepTable();
    showSetups(current);
    showTableButtons(current);
  }

  // A setting changed: kept as it is now (not a step of its own on the Undo list).
  // After Undo, it leaves nothing to redo: Redo would take it away again.
  function settingChanged(current) {
    steps.changed();
    showTableButtons(current);
    keepNow();
  }

  function keepNow() {
    if (kept) kept = { setupId: kept.setupId, table: JSON.stringify(table), challenge: challenge, number: tableNumber };
    keepTable();
  }

  // One step back, or (forward) the one just undone again.
  function undo(current, forward) {
    if (!kept) return;             // the table is still loading
    var state = forward ? steps.redo(kept) : steps.undo(kept);
    if (!state) return;
    kept = state;
    setupId = kept.setupId;
    table = JSON.parse(kept.table);
    if ((kept.challenge || null) !== challenge) openChallenge(current, kept.challenge || null);
    if (chosen && !partById(chosen.id)) chosen = null;
    tableReplaced(current);
    // Back on another table, its parts may be out of sight; a step on the
    // same table leaves the view alone.
    if (kept.number !== tableNumber && current.scene) current.scene.frameTable();
    tableNumber = kept.number;
  }

  // The whole table is new (Undo, Clear): drawn again and traced.
  function tableReplaced(current) {
    seen = null;
    hideMessage(current);
    if (current.scene) {
      giveBoxes(current.module);
      current.scene.setTable(table);
    }
    keepTable();
    showSetups(current);
    showChosen(current);
    showTableButtons(current);
    schedule();
  }

  // localStorage, a moment after the last change (a slider fires often).
  function keepTable() {
    if (keepTimer) global.clearTimeout(keepTimer);
    keepTimer = global.setTimeout(function () {
      keepTimer = 0;
      try {
        global.localStorage.setItem(STORE_KEY, JSON.stringify({
          setupId: setupId, table: table, linked: kept && kept === fromLink ? true : undefined,
          before: ownTable && kept !== ownTable ? { setupId: ownTable.setupId, table: JSON.parse(ownTable.table) } : undefined
        }));
      } catch (error) { /* private browsing or full: the table is just not kept */ }
    }, KEEP_DELAY);
  }

  // Reads and writes tables (js/playground/table.js), made once.
  function tables() {
    if (!tableReader) {
      tableReader = global.PlaygroundTable.create({
        engine: engine(), controls: CONTROLS, isNote: isNote, pageFor: pageFor, maxParts: MAX_PARTS, noteLength: NOTE_LENGTH
      });
    }
    return tableReader;
  }

  // The table from the last visit, if it still loads (table.js check).
  // Anything else: false (the first setup opens instead). If that visit
  // opened a link, the visitor's own table from before it is there too,
  // and Undo brings it back.
  function restoreTable() {
    var saved = null;
    try {
      saved = JSON.parse(global.localStorage.getItem(STORE_KEY));
    } catch (error) {
      return false;
    }
    if (!saved || !Array.isArray(saved.table)) return false;
    saved.table.slice().forEach(function (one) {
      if (one && one.kind === "ruby" && one.settings && typeof one.settings.power === "number" &&
          saved.table.length < MAX_PARTS) saved.table.push(lampOfOldRuby(one));
    });
    var found = tables().check(saved);
    if (!found) return false;
    table = found.table;
    setupId = found.setupId;
    var own = saved.before ? tables().check(saved.before) : null;
    if (own) {
      ownTable = { setupId: own.setupId, table: JSON.stringify(own.table), number: -1 };   // a table of its own, as its number says
      steps.add(ownTable);
      linkRestored = saved.linked === true;
    }
    return true;
  }

  // ----- A table in a link -----

  // The address ends in #table=… (table.js): the part after the # never
  // leaves the browser, and the router does not read it. It is taken once,
  // here as this file loads (the router then tidies the address), or when
  // a link is pasted into a tab that has the playground open.
  function linkInAddress() {
    var hash = global.location ? String(global.location.hash || "") : "";
    return hash.indexOf(LINK_KEY) === 0 ? hash.slice(LINK_KEY.length) : null;
  }

  // The table of the link opened, over the visitor's own: one step for
  // Undo. Their own also stays in localStorage beside it (keepTable), so
  // Undo finds it on the next visit too.
  function openLink(current) {
    var text = linkText;
    linkText = null;
    if (text === null) return;
    var opened = tables().read(text);
    if (!opened) {
      say(current, "badLink");
      return;
    }
    if (!fromLink || kept !== fromLink) ownTable = kept;     // not a link's table nobody touched
    table = opened.table;
    setupId = opened.setupId;
    openChallenge(current, null);
    chosen = null;
    canvases = {};
    photographs = {};
    giveBoxes(current.module);
    placed(current, true);
    fromLink = kept;
    tableReplaced(current);
    current.scene.frameTable();
    say(current, "fromLink");
  }

  function copyLink(current) {
    if (!current.module) return;
    var link = global.location.origin + global.location.pathname + "?view=" + ROUTE + LINK_KEY +
      tables().write(table, setupId, current.module.defaultBox);
    var byHand = function () {
      if (build === current) showLink(current, link);
    };
    showLink(current, null);
    if (!global.navigator.clipboard) {          // a page not on https
      byHand();
      return;
    }
    global.navigator.clipboard.writeText(link).then(function () {
      if (build === current) say(current, "linkCopied");
    }, byHand);
  }

  // The link in a field, to copy by hand (null: put away).
  // The list of what the keyboard does (the owner, 2027-01-02). Closed while
  // the focus is in it, the focus goes back to its button.
  function showKeys(current, open) {
    var button = current.container.querySelector("[data-playground-keys]");
    each(current.container, "[data-playground-keys-box]", function (box) {
      if (!open && button && box.contains(document.activeElement)) button.focus({ preventScroll: true });
      box.hidden = !open;
    });
    if (button) button.setAttribute("aria-expanded", String(open));
  }

  function showLink(current, link) {
    each(current.container, "[data-playground-link-box]", function (box) { box.hidden = link === null; });
    each(current.container, "[data-playground-link-field]", function (field) {
      field.value = link || "";
      if (link === null) return;
      field.focus({ preventScroll: true });
      field.select();
    });
  }

  // ----- The challenges -----
  //
  // Each has a goal for the light and a table to start from
  // (OpticsEngine.challenges). Only the one the visitor has opened is
  // checked, after a full trace: so never in the middle of a drag.

  function readChallenges() {
    if (challengesDone) return;
    challengesDone = {};
    try {
      var saved = JSON.parse(global.localStorage.getItem(CHALLENGES_KEY));
      if (saved && typeof saved === "object") challengesDone = saved;
    } catch (error) { /* private browsing, or not ours: none done */ }
  }

  function openChallenge(current, id) {
    challenge = id;
    challengeSaid = false;
    showChallenges(current);
  }

  function showChallenges(current) {
    readChallenges();
    var count = 0;
    var all = 0;
    each(current.container, "[data-playground-challenge]", function (button) {
      var id = button.getAttribute("data-id");
      var isDone = challengesDone[id] === true;
      all += 1;
      if (isDone) count += 1;
      button.setAttribute("aria-expanded", id === challenge ? "true" : "false");
      button.parentNode.hidden = challenge !== null && id !== challenge;
      button.parentNode.querySelector("[data-playground-challenge-body]").hidden = id !== challenge;
      button.querySelector("[data-playground-challenge-tick]").toggleAttribute("hidden", !isDone);
      var says = button.querySelector("[data-playground-challenge-done]");
      says.hidden = !isDone;
      says.textContent = word(current, "challenges.doneWord");
    });
    each(current.container, "[data-playground-challenge-lead]", function (line) { line.hidden = challenge !== null; });
    each(current.container, "[data-playground-challenge-word]", function (element) {
      element.textContent = word(current, "challenges." + element.getAttribute("data-playground-challenge-word"));
    });
    each(current.container, "[data-playground-challenge-count]", function (line) { line.textContent = count + " / " + all; });
  }

  // The challenge's starting table over the visitor's own: one step for Undo.
  function startChallenge(current, id) {
    if (!current.module) return;
    table = engine().challenges.byId(id).parts.map(function (part) { return fullPart(part); });
    setupId = null;
    chosen = null;
    canvases = {};
    photographs = {};
    openChallenge(current, id);
    giveBoxes(current.module);
    placed(current, true);
    tableReplaced(current);
    current.scene.frameTable();
  }

  function closeChallenge(current) {
    openChallenge(current, null);
    keepNow();
  }

  // `found` is the last full trace and what the detectors saw (recompute).
  function checkChallenge(current, found, rodsFound) {
    if (!challenge || challengeSaid) return;
    var done = engine().challenges.done({
      id: challenge, segments: found.result.segments, hits: found.result.hits, rods: rodsFound,
      light: found.light.map(function (beam) { return { index: beam.index, power: beam.power, J: beam.J }; })
    });
    if (!done) return;
    challengeSaid = true;
    challengesDone[challenge] = true;
    try {
      global.localStorage.setItem(CHALLENGES_KEY, JSON.stringify(challengesDone));
    } catch (error) { /* private browsing or full: the tick is not kept for the next visit */ }
    showChallenges(current);
    say(current, "challengeDone");
  }

  // ----- A picture of the table -----

  function savePicture(current) {
    if (!current.scene) return;
    var name = "optics-table" + (setupId ? "-" + setupId : "") + ".png";
    current.scene.picture().then(function (blob) {
      if (!blob) {
        say(current, "noPicture");
        return;
      }
      var address = global.URL.createObjectURL(blob);
      var link = make("a", "");
      link.href = address;
      link.download = name;
      link.click();
      global.setTimeout(function () { global.URL.revokeObjectURL(address); }, 10000);
    });
  }

  // ----- The ruler -----

  function setRuler(current, on) {
    rulerOn = on;
    markSwitches(current.container);
    if (current.scene) current.scene.setRuler(on);
  }

  // "27.5 cm · 45°"
  function rulerText(distance, angle) {
    return centimetres(distance) + " · " + String(Number((angle / DEG).toFixed(1))) + "°";
  }

  // Until 2026-12-31 a ruby rod had its lamp in it: a table kept from then
  // gets a flashlamp beside the rod, set as that lamp was.
  function lampOfOldRuby(ruby) {
    var beside = engine().pumping.LAMP.nearest;
    return {
      id: ruby.id + "-lamp", kind: "flashlamp",
      x: ruby.x - beside * Math.sin(ruby.angle), y: ruby.y + beside * Math.cos(ruby.angle), angle: ruby.angle,
      settings: { on: ruby.settings.on === true, power: ruby.settings.power }, page: {}, box: undefined
    };
  }

  function showTableButtons(current) {
    each(current.container, "[data-playground-undo]", function (button) { button.disabled = !steps.canUndo(); });
    each(current.container, "[data-playground-redo]", function (button) { button.disabled = !steps.canRedo(); });
    each(current.container, "[data-playground-clear]", function (button) { button.disabled = !table.length; });
    var catches = table.some(function (part) { return catchesPhotons(part.kind); });
    each(current.container, "[data-playground-sound]", function (button) { button.hidden = !catches; });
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
    }, Math.max(MESSAGE_TIME, READING_TIME * text.length));
  }

  // What it said was about a table that is gone.
  function hideMessage(current) {
    if (messageTimer) global.clearTimeout(messageTimer);
    messageTimer = 0;
    each(current.container, "[data-playground-message]", function (line) { line.hidden = true; });
  }

  function say(current, key) {
    showMessage(current, word(current, "notes." + key));
  }

  // ----- Adding and removing parts -----

  // A new part of this tile: at `spot` ({ x, y, angle, box }, from the
  // scene), or at the free hole nearest the view's middle. Chosen at once;
  // a source starts off (its button turns it on).
  function addKind(current, tileId, spot) {
    if (!current.scene) return;
    var kind = kindOfTile(tileId);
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
    if (SHAPES[tileId]) settings.shape = SHAPES[tileId];
    if (hasSwitch(kind)) settings.on = false;
    var ids = table.map(function (part) { return part.id; });
    var part = {
      id: current.module.nextId(kind, ids), kind: kind, x: place.x, y: place.y, angle: place.angle,
      settings: settings, page: pageFor(kind), box: place.box
    };
    putDown(current, part);
    if (isNote(kind) && !smallBoard()) startWriting(current);
  }

  function putDown(current, part) {
    table.push(part);
    current.scene.addPart(part);
    chosen = { kind: part.kind, id: part.id, piece: "part" };
    placed(current);
    showChosen(current);
    schedule();
  }

  // Another one like it, settings and all (a source that is on, on; a note
  // with its writing), at the nearest place with room for it. Chosen at once.
  function duplicatePart(current, id) {
    var part = partById(id);
    if (part) putCopy(current, part);
  }

  // Ctrl/Cmd + C and V (the owner, 2027-01-02): the chosen part as it is now;
  // pasted as often as wanted, even when the first one is gone.
  function copyPart() {
    var part = chosen && partById(chosen.id);
    if (part) copied = JSON.parse(JSON.stringify(part));
    return !!part;
  }

  function putCopy(current, part) {
    if (!current.scene) return;
    if (table.length >= MAX_PARTS) {
      say(current, "full");
      return;
    }
    var first = partById(part.id);
    var isThere = first && first.kind === part.kind;
    var place = isThere ? current.scene.freeSpotBeside(part.id) : current.scene.freeSpot(part.kind);
    if (!place) {
      say(current, "noRoom");
      return;
    }
    var ids = table.map(function (one) { return one.id; });
    putDown(current, {
      id: current.module.nextId(part.kind, ids), kind: part.kind, x: place.x, y: place.y, angle: place.angle,
      settings: Object.assign({}, part.settings), page: Object.assign({}, part.page), box: place.box
    });
  }

  // A new note: the pen is ready in its card (not on a phone, where
  // the keyboard would cover the board).
  function startWriting(current) {
    var box = current.container.querySelector("textarea[data-playground-setting]");
    if (box) box.focus({ preventScroll: true });
  }

  function removePart(current, id) {
    if (!partById(id)) return;
    table = table.filter(function (part) { return part.id !== id; });
    if (current.scene) current.scene.removePart(id);
    delete canvases[id];
    delete photographs[id];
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
    photographs = {};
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
    carry = { current: current, tile: tile.getAttribute("data-id"), x: event.clientX, y: event.clientY, pointerId: event.pointerId, moving: false, spot: null };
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
    carry.spot = carry.current.scene ? carry.current.scene.ghost(kindOfTile(carry.tile), event) : null;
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
    if (was.spot.free) addKind(was.current, was.tile, was.spot.place);
    else say(was.current, "taken");
  }

  function onCarryUp(event) {
    if (carry && event.pointerId === carry.pointerId) endCarry(true);
  }

  function onCarryCancel(event) {
    if (carry && event.pointerId === carry.pointerId) endCarry(false);
  }

  // The parts light can meet: all but the notes.
  function optics(parts) {
    return parts.filter(function (part) { return !isNote(part.kind); });
  }

  function forEngine(part) {
    return { id: part.id, kind: part.kind, x: part.x, y: part.y, angle: part.angle, settings: part.settings };
  }

  // The table as the tracer takes it, `more` added to it (the rods' light).
  function forTracer(more) {
    var E = engine();
    return Object.assign({ parts: optics(table).map(forEngine), bounds: E.setups.LIGHT_BOUNDS }, more);
  }

  // ----- Tracing, at most once a frame -----

  // quick: a drag is moving a part, so the beams must follow every frame;
  // the detectors' pictures, meters and readouts too only if the last full
  // trace took under QUICK_LIMIT ms (the prism's lamp and the pinhole take
  // longer: they are done at the drop).
  function schedule(quick) {
    if (build) hideBeam(build);      // the light it read is changing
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
      var hits = visibleHits(part.id, seen.hits);
      var face = detect.closeUp({ hits: hits, within: screenFace(part) });
      var width = face.xMax - face.xMin;
      var grid = gridOn(face, Math.max(width, face.zMax - face.zMin) / CLOSE_UP_POINTS);
      seen.closeUps[part.id] = { width: width, image: detect.image({ hits: hits, grid: grid }) };
    }
    return seen.closeUps[part.id];
  }

  // Does most of a screen's light fall on its front? The close-up shows the
  // side the light falls on.
  function litFromFront(part) {
    var front = 0;
    visibleHits(part.id, seen.hits).forEach(function (hit) {
      var side = hit.dir.x * hit.along.y - hit.dir.y * hit.along.x;
      front += side > 0 ? hit.power : -hit.power;
    });
    return front > 0;
  }

  // The light on a screen that the eye can see.
  function visibleHits(id, hitsOn) {
    return (hitsOn[id] || []).filter(function (hit) { return isVisible(hit.lam); });
  }

  // The trace's light as it is seen: pieces of one source that run
  // together added up as waves, so where they cancel there is no beam.
  function lightOf(result) {
    return engine().detect.beams({ segments: result.segments }).map(function (beam) {
      return Object.assign({}, result.segments[beam.index], { index: beam.index, power: beam.power, J: beam.J });
    });
  }

  // The spectrometer's picture (ui/spectrum.js) on a canvas of this size.
  function paintSpectrum(current, canvas, spectrum, size) {
    if (canvas.width !== size.width) canvas.width = size.width;
    if (canvas.height !== size.height) canvas.height = size.height;
    current.module.paintSpectrum(canvas, spectrum);
  }

  // The sharp colours of a light, [{ lam, power }], in nm from the longest:
  // "656.3, 486.1, 434.0, 410.2 nm"; of many only the strongest, then "…".
  function linesText(current, lines) {
    var strongest = lines.slice().sort(function (a, b) { return b.power - a.power; });
    var few = strongest.slice(0, MOST_LINES).sort(function (a, b) { return b.lam - a.lam; });
    var numbers = few.map(function (line) { return (line.lam * 1e9).toFixed(1); }).join(", ");
    return word(current, "readouts.nanometres").replace("{lines}", numbers + (lines.length > few.length ? ", …" : ""));
  }

  function meterText(reading) {
    var M = engine().detect.METER;
    if (reading.underRange) return "< " + si(M.min, "W");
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
      if (quick && rods.time > SLOW_LASERS && rods.ways !== laserWays()) return;
      var lit = rodsNow();
      var result = E.trace.run(forTracer({ rods: lit.forTrace }));
      var light = lightOf(result);
      var pumps = {};
      var glowing = Object.keys(lit.rods).map(function (id) {
        pumps[id] = lit.rods[id].pump;
        return { id: id, lit: pumps[id] !== null };
      });
      if (quick && fullTime > QUICK_LIMIT) {
        current.scene.showLight({ segments: light, pumps: pumps, rods: glowing });
        return;
      }
      var hitsOn = {};
      result.hits.forEach(function (hit) {
        if (!hitsOn[hit.partId]) hitsOn[hit.partId] = [];
        hitsOn[hit.partId].push(hit);
      });
      var found = { result: result, light: light, hits: hitsOn, images: {}, closeUps: {}, readings: {}, shots: {}, spectra: {}, counters: {}, volleys: {} };
      var screens = [];
      var meters = [];
      var cameras = [];
      var counters = [];
      table.forEach(function (part) {
        var hits = hitsOn[part.id] || [];
        if (part.kind === "screen") {
          var image = E.detect.image({ hits: visibleHits(part.id, hitsOn), grid: screenGrid(part) });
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
        } else if (part.kind === "spectrometer") {
          found.spectra[part.id] = E.detect.spectrum({ hits: hits });
          paintSpectrum(current, canvasOf(part), found.spectra[part.id], SPECTRUM_ON_BOX);
          cameras.push({ id: part.id, canvas: canvasOf(part) });
        } else if (part.kind === "photonDetector") {
          found.counters[part.id] = E.detect.counter({ hits: hits });
          counters.push({ id: part.id, lit: found.counters[part.id].lit });
        } else if (part.kind === "photonCamera") {
          found.counters[part.id] = E.detect.photonCamera({ hits: hits });
          photographOf(current, part.id, lightOnSensor(found.counters[part.id]));
          paintPhotograph(current, part.id, found.counters[part.id].lit);
          cameras.push({ id: part.id, canvas: canvasOf(part) });
        }
      });
      seen = found;
      var key = chancesKey(found.counters) + volleysText();
      if (key !== chanceKey) {
        chanceKey = key;
        counts = { sent: {}, clicks: {}, together: {} };
        countsAt += 1;
      }
      var pairsNow = Object.keys(found.counters).sort().map(function (id) { return id + pairsText(found.counters[id]); }).join(";");
      // With the source off, or out of sight, the pictures stay as they are.
      if (pairsNow.indexOf("&") !== -1 && pairsNow !== pairsKey) {
        pairsKey = pairsNow;
        forgetPartners(current);
      }
      current.scene.showLight({
        segments: light, pumps: pumps, rods: glowing, screens: screens, meters: meters, cameras: cameras, counters: counters
      });
      showReadouts(current);
      fullTime = now() - started;
      if (!quick) checkChallenge(current, found, lit.rods);
    } catch (error) {
      if (global.console) global.console.error(error);
      return;
    }
    showBoardNotes(current);
  }

  // ----- The laser media: lasers the visitor builds -----

  // The table without what only makes a pump stronger or weaker: the ways
  // the light can go round (lasers.loops) do not depend on it.
  function withoutPower(part) {
    var settings = Object.assign({}, part.settings);
    delete settings.on;
    delete settings.power;
    delete settings.current;
    return { id: part.id, kind: part.kind, x: part.x, y: part.y, angle: part.angle, settings: settings };
  }

  function laserWays() { return JSON.stringify(optics(table).map(withoutPower)); }

  // What the laser media on the table do: OpticsEngine.rods.light's answer,
  // worked out again only when something on the table has changed.
  function rodsNow() {
    var E = engine();
    var key = JSON.stringify(optics(table).map(forEngine));
    if (rods.key === key && rods.found) return rods.found;
    var ways = laserWays();
    if (rods.ways !== ways) rods = { ways: ways, loops: null, time: 0 };
    if (!rods.loops && table.some(function (part) { return isMedium(part.kind); })) {
      var started = now();
      rods.loops = E.lasers.loops(forTracer());
      rods.time = now() - started;
    }
    rods.found = E.rods.light(forTracer({ loops: rods.loops }));
    rods.key = key;
    return rods.found;
  }

  // What one of them does, as a word of data/playground.json's laser block:
  // whether it lases, or what is missing.
  function verdictOf(part) {
    var rod = rodsNow().rods[part.id];
    if (rod.says === "noPump") return rod.kind === "heneTube" ? "off" : "noPump";
    if (rod.says === "open") return rod.bare ? "mirror" : "turned";
    if (rod.says === "loss" || rod.says === "weak") {
      // A one-way mirror turns what it sends back by 90°, and takes that in
      // the next time: no laser with it as an end mirror.
      if (rod.loss > ALL_LOST && table.some(function (one) { return one.kind === "oneWayMirror"; })) return "oneWay";
      if (rod.pump === "laser" && rod.takes < WRONG_COLOUR) return "wrongColour";
      if (rod.pump === "laser" && rod.gain < 0) return "absorbs";
    }
    if (rod.says === "lases" && seen && laserPower(part) + greenPower() < LEAST_OUT * rod.made) return "closed";
    return rod.says;
  }

  // Its laser light that leaves the mirrors, W.
  function laserPower(part) {
    return engine().trace.lightOut({ segments: seen.result.segments, id: part.id });
  }

  // The green light that doubling crystals make of laser light, W: it gets out
  // of mirrors that keep the infrared in.
  function greenPower() {
    var crystals = seen.result.crystals;
    return Object.keys(crystals).reduce(function (sum, id) { return sum + crystals[id].made; }, 0);
  }

  // A phone's board, where the card covers half of it (css/playground.css).
  var PHONE_CARD = 0.55;        // how much of a phone's board an open card takes (css/playground.css)
  function smallBoard() {
    return !!(global.matchMedia && global.matchMedia("(max-width: 639px)").matches);
  }

  // A lamp, a pump laser or the gas tube was turned on by its button on the
  // table: the card of what it pumps opens, as it says whether that lases, or
  // why not. On a phone the card would hide the beam, so a message says it.
  function tellLaser(current, pump) {
    var media = table.filter(function (part) {
      return isMedium(part.kind) && rodsNow().rods[part.id].pumps.some(function (one) { return one.id === pump.id; });
    });
    if (!media.length || (chosen && chosen.id === media[0].id)) return;
    if (smallBoard()) {
      showMessage(current, word(current, "laser." + verdictOf(media[0])));
      return;
    }
    chosen = { kind: media[0].kind, id: media[0].id, piece: "part" };
    showChosen(current);
  }

  // A sentence on the card, under its numbers.
  function sayOnCard(current, text) {
    each(current.container, "[data-playground-meeting]", function (line) {
      line.textContent = text;
      line.hidden = false;
    });
  }

  // The card of a rod or tube: the pump light it takes in and needs, how much
  // its mirrors lose, its laser's power, and in words whether it lases or why
  // not.
  function showLaser(current, part, list) {
    var rod = rodsNow().rods[part.id];
    var verdict = verdictOf(part);
    var says = function (key) { return word(current, "readouts." + key); };
    if (rod.light > 0) addRow(list, says("pumpLight"), si(rod.light, "W"));
    if (rod.light > 0 && rod.needs !== null) addRow(list, says("pumpNeeded"), si(rod.needs * rod.light, "W"));
    if (rod.pump === "current") addRow(list, says("gainTrip"), percent(Math.exp(2 * rod.unloaded) - 1));
    if (rod.says !== "open") addRow(list, says("roundTrip"), percent(rod.loss));
    if (rod.says === "lases") addRow(list, says("laserPower"), si(laserPower(part), "W"));
    else if (rod.glow > 0) addRow(list, says("glowPower"), si(rod.glow, "W"));
    sayOnCard(current, word(current, "laser." + verdict));
  }

  // The flashlamp's card: how much of its light the rods beside it take in.
  function showLamp(current, part, list) {
    var found = rodsNow().rods;
    var light = 0;
    Object.keys(found).forEach(function (id) {
      found[id].pumps.forEach(function (one) {
        if (one.id === part.id) light += one.light;
      });
    });
    if (light > 0) addRow(list, word(current, "readouts.intoRod"), si(light, "W"));
    else if (part.settings.on) sayOnCard(current, word(current, "laser.lampAlone"));
  }

  // ----- Single photons (stage P10) -----

  function isPhotonSource(id) {
    var part = partById(id);
    return !!part && sendsPhotons(part.kind);
  }

  // A source of single photons, or of entangled pairs of them.
  function sendsPhotons(kind) {
    return kind === "photonSource" || kind === "pairSource";
  }

  // The power the trace gives a photon source's beam (each of the pair source's two).
  function photonPower() {
    return engine().sources.SOURCES.photonSource.power;
  }

  // Does it catch single photons, each at most once (photons.js, pairs.js)?
  function catchesPhotons(kind) {
    return kind === "photonDetector" || kind === "photonCamera";
  }

  // The detectors' chances, as one string: when it changes, the counts start again.
  function chancesKey(counters) {
    return Object.keys(counters).sort().map(function (id) {
      return id + ":" + counters[id].chances.map(function (one) {
        return one.source + "=" + one.chance.toFixed(6);
      }).join(",") + pairsText(counters[id]);
    }).join(";") + meetText(counters);
  }

  // Where a pair's photons meet, their chances can change with nothing else
  // changing (one of them comes a little later).
  function meetText(counters) {
    return table.filter(function (part) { return part.kind === "pairSource"; }).map(function (part) {
      var found = engine().pairs.ends({ counters: counters, source: part.id });
      return found ? "~" + found.both.map(function (one) { return one.chance.toFixed(6); }).join(",") : "";
    }).join("");
  }

  // Nor do single photons from several sources: who sends with whom, and the
  // chances that two detectors click.
  function volleysText() {
    return volleysNow().filter(function (ids) { return ids.length > 1; }).map(function (ids) {
      return "^" + ids.join("+") + volleyOf(ids).both.map(function (one) { return one.chance.toFixed(6); }).join(",");
    }).join("");
  }

  function pairsText(counter) {
    return counter.pairs.map(function (one) {
      return "&" + one.source + one.photon + "=" + one.answer.map(function (value) { return value.toFixed(6); }).join(",");
    }).join("");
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

  // A photon camera's picture. Its dots all fell in the same light: other
  // light on the sensor starts a new one. With no photons on their way to it
  // (the source off, a hand in the beam) the picture stays as it is.
  function photographOf(current, id, chances) {
    var shot = photographs[id];
    if (!shot || (chances.length && shot.chances.length && !sameLight(shot.chances, chances))) {
      shot = photographs[id] = { dots: current.module.newPicture(), together: current.module.newPicture(), chances: [] };
    }
    if (chances.length) shot.chances = chances;
    return shot;
  }

  // The light on a photon camera: its chances, each with its places, a pair's
  // photons too. sums: what sameLight compares.
  function lightOnSensor(counter) {
    return counter.chances.map(function (one) {
      return { source: one.source, chance: one.chance, places: one.places, sums: [one.places.sums] };
    }).concat(counter.pairs.map(function (one) {
      return { source: one.source + "#" + one.photon, chance: one.answer[0], places: one.places, sums: one.places.sums };
    }));
  }

  // The dots whose partner was caught depend on what stands on the partner's
  // way too: with another answer there, they start again.
  function forgetPartners(current) {
    Object.keys(photographs).forEach(function (id) {
      if (!partById(id) || !seen.counters[id]) return;
      photographs[id].together = current.module.newPicture();
      paintPhotograph(current, id, seen.counters[id].lit);
    });
  }

  // The picture the card's switch asks for.
  function dotsOf(part) {
    return part.page.together && hasPairs() ? photographs[part.id].together : photographs[part.id].dots;
  }

  function hasPairs() {
    return table.some(function (part) { return part.kind === "pairSource"; });
  }

  // Are these chances, with their places, the same light?
  function sameLight(before, after) {
    return before.length === after.length && before.every(function (one, i) {
      var other = after[i];
      var all = one.sums[0][one.sums[0].length - 1];
      return one.source === other.source && Math.abs(one.chance - other.chance) < 1e-6 &&
        ["xMin", "xMax", "zMax"].every(function (edge) { return Math.abs(one.places[edge] - other.places[edge]) < 1e-9; }) &&
        one.sums.every(function (sums, k) {
          return sums.every(function (sum, n) { return Math.abs(sum - other.sums[k][n]) < 1e-6 * all; });
        });
    });
  }

  // blinded: ordinary light on it, the whole picture white.
  function paintPhotograph(current, id, blinded) {
    var part = partById(id);
    if (part) current.module.paintPicture(canvasOf(part), dotsOf(part), blinded);
  }

  // "Clear the picture" on the card.
  function clearPicture(current, id) {
    if (!photographs[id] || !current.module) return;
    photographs[id].dots = current.module.newPicture();
    photographs[id].together = current.module.newPicture();
    showNewDots(current, id);
    showReadouts(current);
  }

  // New dots: on the monitor, and on the card if it is open.
  function showNewDots(current, id) {
    var part = partById(id);
    if (!part || !current.scene) return;
    paintPhotograph(current, id, !!(seen && seen.counters[id] && seen.counters[id].lit));
    current.scene.showPicture(id, canvasOf(part));
    if (chosen && chosen.id === id) copyPhotograph(current, part);
  }

  function copyPhotograph(current, part) {
    var picture = current.container.querySelector("[data-playground-figure-canvas]");
    var from = canvasOf(part);
    if (!picture) return;
    if (picture.width !== from.width) picture.width = from.width;
    if (picture.height !== from.height) picture.height = from.height;
    picture.getContext("2d").drawImage(from, 0, 0);
  }

  // The way the photon goes: the trace's segments from the source to the
  // detector that clicks, or, for a lost photon, to one of the places its
  // light ends (weighted by the light that ends there). { points, lam } or null.
  // ofPair (a pair's photon only): { photon (0 or 1), stokes: its polarization }.
  function photonPath(sourceId, target, ofPair) {
    var segments = seen.result.segments;
    var light = seen.light;
    var hits = seen.result.hits;
    if (ofPair) {
      var detect = engine().detect;
      var isIts = function (piece) { return piece.source === sourceId && piece.sample === ofPair.photon; };
      hits = detect.polarizedAs({ pieces: hits.filter(isIts), stokes: ofPair.stokes });
      // Every piece keeps its number, which is how they name each other.
      segments = segments.map(function (piece) {
        return isIts(piece) ? detect.polarizedAs({ pieces: [piece], stokes: ofPair.stokes })[0] : Object.assign({}, piece, { source: null });
      });
      light = lightOf({ segments: segments });
    }
    var end = null;
    if (target) {
      var hit = pickWeighted(hits.filter(function (one) {
        return one.partId === target && one.source === sourceId;
      }), function (one) { return one.power; });
      if (hit) end = hit.segment;
    } else {
      var ends = light.filter(function (segment) {
        if (segment.source !== sourceId || segment.finish.kind === "optic") return false;
        var on = segment.finish.partId ? partById(segment.finish.partId) : null;
        return !(segment.finish.kind === "detected" && on && catchesPhotons(on.kind));
      });
      ends = ends.concat(takenInside(segments, sourceId));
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

  // The light that ends inside a part, such as a polarizer: what comes to it
  // and does not go on. [{ index, power }]
  function takenInside(segments, sourceId) {
    var goesOn = {};
    segments.forEach(function (segment) { goesOn[segment.parent] = (goesOn[segment.parent] || 0) + segment.power; });
    var taken = [];
    segments.forEach(function (segment, i) {
      // Rounds between two mirrors stand for one another: their own powers say nothing.
      if (segment.source !== sourceId || segment.finish.kind !== "optic" || segment.rounds) return;
      var power = segment.power - (goesOn[i] || 0);
      if (power > 1e-3 * segment.power) taken.push({ index: i, power: power });
    });
    return taken;
  }

  // ----- Photons sent at the same moment -----
  //
  // Single-photon sources that shoot by themselves at the same rate share one
  // clock, as those in a lab that one laser sets off: their photons go at the
  // same moment, and can meet (photons.js). At another rate, or sent by hand,
  // a photon goes alone.

  // The ids of the sources that send a photon when this one does, itself too.
  function sentWith(source) {
    if (!source.page.auto) return [source.id];
    return table.filter(function (part) {
      return part.kind === "photonSource" && part.settings.on !== false && part.page.auto && part.page.rate === source.page.rate;
    }).map(function (part) { return part.id; });
  }

  // Those ids for every single-photon source that is on, each list once.
  function volleysNow() {
    var volleys = [];
    table.forEach(function (part) {
      if (part.kind !== "photonSource" || part.settings.on === false) return;
      if (!volleys.some(function (ids) { return ids.indexOf(part.id) !== -1; })) volleys.push(sentWith(part));
    });
    return volleys;
  }

  // What can happen to the photons these sources send at one moment
  // (photons.js together), worked out once for each new light.
  function volleyOf(ids) {
    var key = ids.join("+");
    if (!seen.volleys[key]) seen.volleys[key] = engine().photons.together({ counters: seen.counters, sources: ids });
    return seen.volleys[key];
  }

  // So many photons at once from each of these sources, which send theirs at
  // the same moment. Only the first ones are seen on their way, as more would
  // only be a blur.
  function sendPhotons(current, ids, many) {
    var hitCameras = {};
    for (var i = 0; i < many; i++) {
      var ends = [];
      volleyOf(ids).groups.forEach(function (group) {
        var targets = engine().photons.draw({ group: group, counters: seen.counters, random: [Math.random(), Math.random()] });
        group.sources.forEach(function (source, k) { ends.push({ source: source, target: targets[k] }); });
      });
      var volley = { key: ids.join("+"), ends: ends, flying: ends.length };
      ends.forEach(function (end, k) {
        counts.sent[end.source] = (counts.sent[end.source] || 0) + 1;
        var path = i === 0 && !reducedMotion() ? photonPath(end.source, end.target) : null;
        if (path) flyPhoton(current, end.target, path, arrives.bind(null, volley, k, 0));
        else if (arrives(volley, k, PHOTON_TICK / 1000)) hitCameras[end.target] = true;
      });
    }
    Object.keys(hitCameras).forEach(function (id) { showNewDots(current, id); });
    countsDue = true;
  }

  // So many entangled pairs at once: pairs.js draws where the two photons of
  // each end. The first pair is seen, both dots leaving together.
  function sendPairs(current, source, many) {
    var hitCameras = {};
    for (var i = 0; i < many; i++) {
      counts.sent[source.id] = (counts.sent[source.id] || 0) + 1;
      var random = [];
      while (random.length < 8) random.push(Math.random());
      var ends = engine().pairs.draw({ counters: seen.counters, source: source.id, random: random });
      var pair = { key: source.id, ends: ends, flying: 2 };
      for (var photon = 0; photon < 2; photon++) {
        var end = pair.ends[photon];
        var path = i === 0 && !reducedMotion() ? photonPath(source.id, end.target, { photon: photon, stokes: end.stokes }) : null;
        if (path) flyPhoton(current, end.target, path, arrives.bind(null, pair, photon, 0));
        else if (arrives(pair, photon, PHOTON_TICK / 1000)) hitCameras[end.target] = true;
      }
    }
    Object.keys(hitCameras).forEach(function (id) { showNewDots(current, id); });
    countsDue = true;
  }

  // One photon of a volley (a pair, or those several sources sent at one
  // moment) is at its end: the detector clicks, or the camera gets a dot; once
  // all are, those detectors have clicked together. Two photons on one
  // detector: it clicks once. volley: { key, ends: [{ target, … }], flying }.
  // true: a camera's picture is to be drawn again. spread: see soundOf.
  function arrives(volley, which, spread) {
    var end = volley.ends[which];
    volley.flying -= 1;
    end.done = true;
    if (volley.flying === 0) countTogether(volley);
    var part = end.target && partById(end.target);      // null: lost, or the detector was just taken off
    if (!part) return false;
    if (part.kind === "photonCamera") {
      var dot = end.source ? addDotOn(end.target, end.source) : addDotAt(end.target, end, volley.ends[1 - which].target !== null);
      if (dot) soundOf(end.target, spread);
      return dot;
    }
    var another = volley.ends.some(function (one) { return one.target === end.target && !one.done; });
    if (!another) clickOf(end.target, spread);
    return false;
  }

  function countTogether(volley) {
    var ids = [];
    volley.ends.forEach(function (end) {
      if (end.target && ids.indexOf(end.target) === -1) ids.push(end.target);
    });
    ids.forEach(function (id, i) {
      ids.slice(i + 1).forEach(function (other) {
        var key = togetherKey(volley.key, id, other);
        counts.together[key] = (counts.together[key] || 0) + 1;
      });
    });
  }

  function togetherKey(sourceId, id1, id2) {
    return JSON.stringify([sourceId].concat([id1, id2].sort()));
  }

  // Every two detectors that can click for one pair of this source, with
  // the chance that they do: [{ ids: [id, id], chance }], the likeliest first.
  function togetherOf(sourceId) {
    var met = engine().pairs.ends({ counters: seen.counters, source: sourceId });
    if (met) return met.both.sort(function (a, b) { return b.chance - a.chance; });
    var ends = [[], []];
    table.forEach(function (part) {
      (seen.counters[part.id] ? seen.counters[part.id].pairs : []).forEach(function (one) {
        if (one.source === sourceId && one.answer[0] > 1e-6) ends[one.photon].push({ id: part.id, answer: one.answer });
      });
    });
    var chances = {};
    ends[0].forEach(function (a) {
      ends[1].forEach(function (b) {
        if (a.id === b.id) return;
        var key = togetherKey(sourceId, a.id, b.id);
        if (!chances[key]) chances[key] = { ids: [a.id, b.id], chance: 0 };
        chances[key].chance += engine().pairs.together({ one: a.answer, other: b.answer });
      });
    });
    return Object.keys(chances).map(function (key) { return chances[key]; })
      .sort(function (a, b) { return b.chance - a.chance; });
  }

  // A, B, C … for the detectors that catch photons of pairs, or of sources that
  // send theirs at the same moment, in the order they were put on the table: the
  // cards call them so where there are more than two.
  function letterOf(id) {
    var volleys = volleysNow().filter(function (ids) { return ids.length > 1; });
    var ids = table.filter(function (part) {
      return seen.counters[part.id] && (seen.counters[part.id].pairs.length > 0 ||
        volleys.some(function (sources) { return volleyOf(sources).clicks[part.id] > 0; }));
    }).map(function (part) { return part.id; });
    return ids.length > 2 && ids.indexOf(id) !== -1 ? String.fromCharCode(65 + ids.indexOf(id)) : "";
  }

  // arrive: called at its end; true if it left a dot on the camera there.
  function flyPhoton(current, target, path, arrive) {
    var generation = countsAt;
    current.scene.sendPhoton({
      points: path.points, lam: path.lam,
      onArrive: function () {
        if (generation !== countsAt || !build) return;      // the light has changed since
        if (arrive()) showNewDots(build, target);
        countsDue = true;
      }
    });
  }

  // Its click, each detector's at its own pitch. spread (s): photons counted
  // together are heard one by one, at random within that time.
  function soundOf(id, spread) {
    if (!clicks || !shown || (global.document && global.document.hidden)) return;
    var catchers = table.filter(function (part) { return catchesPhotons(part.kind); });
    clicks.click(catchers.indexOf(partById(id)), spread);
  }

  // The button's press is what lets the browser make a sound.
  function setSound(current, on) {
    soundOn = on;
    if (clicks) clicks.close();
    clicks = null;
    if (on && current.module) clicks = current.module.createClicks(global.AudioContext || global.webkitAudioContext);
    if (on && !clicks) soundOn = false;
    markSwitches(current.container);
  }

  function clickOf(id, spread) {
    counts.clicks[id] = (counts.clicks[id] || 0) + 1;
    soundOf(id, spread);
    if (build && build.scene) build.scene.flash(id);
  }

  function addDotOn(id, sourceId) {
    var counter = seen && seen.counters[id];
    var from = counter && counter.chances.filter(function (one) { return one.source === sourceId; })[0];
    if (!from) return false;
    return addDotAt(id, engine().detect.landing({ places: from.places, random: [Math.random(), Math.random(), Math.random()] }), false);
  }

  // withPartner: its partner was caught too.
  function addDotAt(id, spot, withPartner) {
    if (!seen || !seen.counters[id] || seen.counters[id].lit || !photographs[id] || !build || !build.module) return false;
    var size = engine().detect.PHOTON_CAMERA.size;
    // Its picture is seen from the front, as the camera's: X runs to the left.
    var x = 0.5 - spot.x / size;
    var z = spot.z / size + 0.5;
    build.module.addDot(photographs[id].dots, x, z);
    if (withPartner) build.module.addDot(photographs[id].together, x, z);
    return true;
  }

  // The chosen part's card, if it shows the counts and there are new ones.
  function showCounts() {
    if (!countsDue || now() - countsShown < COUNT_EVERY) return;
    countsDue = false;
    countsShown = now();
    var part = chosen && chosen.id ? partById(chosen.id) : null;
    if (build && part && (sendsPhotons(part.kind) || catchesPhotons(part.kind))) showReadouts(build);
  }

  // Every single-photon source that is on and shoots by itself sends its
  // photons a second, evenly, while the playground is on screen. A late
  // tick (a busy page) sends the photons of two ticks at most, not a burst.
  function photonTick() {
    var current = build;
    var passed = Math.min(now() - photonAt, 2 * PHOTON_TICK) / 1000;
    photonAt = now();
    if (!shown || !current || !current.scene || !seen) return;
    if (global.document && global.document.hidden) return;
    table.forEach(function (part) {
      if (part.kind !== "pairSource") return;
      if (part.settings.on === false || !part.page.auto) {
        photonsDue[part.id] = 0;
        return;
      }
      var pairs = dueNow(part.id, passed * part.page.rate);
      if (pairs > 0) sendPairs(current, part, pairs);
    });
    volleysNow().forEach(function (ids) {
      var page = partById(ids[0]).page;
      if (!page.auto) return;
      var many = dueNow("every " + page.rate, passed * page.rate);
      if (many > 0) sendPhotons(current, ids, many);
    });
    showCounts();
  }

  // How many go now on this clock, which has gone on by so much of a photon's wait.
  function dueNow(clock, passed) {
    var due = (photonsDue[clock] || 0) + passed;
    photonsDue[clock] = due - Math.floor(due);
    return Math.floor(due);
  }

  function startPhotons() {
    if (photonTimer) return;
    photonAt = now();
    photonTimer = global.setInterval(photonTick, PHOTON_TICK);
    if (clicks) clicks.wake();
  }

  function stopPhotons() {
    if (photonTimer) global.clearInterval(photonTimer);
    photonTimer = 0;
    if (clicks) clicks.quiet();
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
    if (!pieces.length) return "";
    return polarizationWords(current, engine().polar.sum(pieces.map(function (segment) { return segment.J; })));
  }

  function polarizationWords(current, J) {
    var e = engine().polar.named(J);
    var says = function (key) { return word(current, "readouts." + key); };
    if (e.shape === "unpolarized") return says("unpolarized");
    var partly = e.partly ? says("partly") + ": " : "";
    var azimuth = e.azimuth / DEG;
    if (azimuth < 0) azimuth += 180;
    var turning = says(e.ellipticity > 0 ? "counterclockwise" : "clockwise");
    if (e.shape === "circular") return partly + says("circular") + ", " + turning;
    var axis = Math.round(azimuth) + "°";
    if (azimuth < 3 || azimuth > 177) axis = says("horizontal");
    else if (Math.abs(azimuth - 90) < 3) axis = says("vertical");
    if (e.shape === "linear") return partly + says("linear") + ", " + axis;
    return partly + says("elliptical") + ", " + axis + ", " + turning;
  }

  function addRow(list, name, value) {
    var row = make("div", "playground-note__row");
    row.appendChild(make("dt", "", name));
    row.appendChild(make("dd", "", value));
    list.appendChild(row);
  }

  var COUNTING = ["photonSource", "pairSource", "photonDetector", "photonCamera"];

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
    // Counts of photons change all the time: a screen reader would never stop.
    list.setAttribute("aria-live", part && COUNTING.indexOf(part.kind) !== -1 ? "off" : "polite");
    list.hidden = !part || !seen || isNote(part.kind);    // no light comes to a note
    if (list.hidden) return;
    // Counts that run all the time are not read out to a screen reader.
    list.setAttribute("aria-live", sendsPhotons(part.kind) || catchesPhotons(part.kind) ? "off" : "polite");
    var says = function (key) { return word(current, "readouts." + key); };

    var pieces = lightAt(part);
    var total = 0;
    var photonShare = 0;
    var senders = {};              // the photons' sources, a pair source's two ends apart
    var strongest = null;
    pieces.forEach(function (segment) {
      if (isPhotonSource(segment.source)) {
        photonShare += segment.power / photonPower();
        senders[segment.source + "#" + segment.sample] = true;
      } else {
        total += segment.power;
      }
      if (!strongest || segment.power > strongest.power) strongest = segment;
    });
    photonShare /= Math.max(1, Object.keys(senders).length);
    if (isMedium(part.kind)) {
      showLaser(current, part, list);
      if (total > DARK) addRow(list, says("arriving"), si(total, "W"));
      return;
    }
    if (part.kind === "flashlamp") {
      showLamp(current, part, list);
      return;
    }
    if (part.kind === "photonSource") {
      addRow(list, says("sent"), String(counts.sent[part.id] || 0));
      showVolley(current, part, list);
    } else if (part.kind === "pairSource") {
      showPairs(current, part, list);
    } else if (part.kind === "photonDetector") {
      if (letterOf(part.id)) addRow(list, says(hasPairs() ? "itsLetter" : "itsLetterHere"), letterOf(part.id));
      addRow(list, says("clicks"), String(counts.clicks[part.id] || 0));
      if (hasPairs()) addRow(list, says("pairsSent"), String(sentBy("pairSource")));
      if (!hasPairs() || sentBy("photonSource") > 0) addRow(list, says("sent"), String(sentBy("photonSource")));
      addRow(list, says(chanceWord("clickChance")), percent(chanceOn(part.id)));
      if (total > DARK) addRow(list, says("arriving"), si(total, "W"));
    } else if (part.kind === "photonCamera") {
      if (letterOf(part.id)) addRow(list, says(hasPairs() ? "itsLetter" : "itsLetterHere"), letterOf(part.id));
      addRow(list, says("caught"), String(photographs[part.id] ? dotsOf(part).caught : 0));
      addRow(list, says(chanceWord("dotChance")), percent(chanceOn(part.id)));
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
      if (!isVisible(strongest.lam)) addRow(list, says("colour"), says("infrared"));
    }

    var reading = seen.readings[part.id];
    if (reading) {
      var text = si(reading.power, "W");
      if (reading.underRange) text = says("under");
      addRow(list, says("reading"), text);
    }
    if (part.kind === "gasLamp" && total > DARK) {
      addRow(list, says("itsColours"), linesText(current, engine().sources.beamsOf("gasLamp", part.settings)));
    }
    if (part.kind === "tunable" && strongest) {
      addRow(list, says("colour"), colourText(current, { from: strongest.lam, to: strongest.lam }));
    }
    if (part.kind === "doubler") showDoubling(current, part, pieces, list);
    if (part.kind === "sugarTube" || part.kind === "faraday") showTurn(current, part, pieces, list);
    showMeeting(current, part, list);
    var spectrum = seen.spectra[part.id];
    if (spectrum && spectrum.lines.length) addRow(list, says("linesSeen"), linesText(current, spectrum.lines));
    if (spectrum && figure && picture && current.module) {
      paintSpectrum(current, picture, spectrum, SPECTRUM_ON_CARD);
      picture.setAttribute("data-kind", "spectrum");
      if (caption) caption.textContent = says(spectrum.decades ? "spectrumSteps" : "spectrumPicture");
      figure.hidden = false;
    }
    if (part.kind === "photonCamera" && seen.counters[part.id]) {
      if (seen.counters[part.id].lit) sayOnCard(current, word(current, "notes.blinded"));
      if (figure && picture) {
        copyPhotograph(current, part);
        picture.setAttribute("data-kind", "photons");
        if (caption) caption.textContent = seen.counters[part.id].lit ? "" : says("photonPicture");
        figure.hidden = false;
      }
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
      else current.module.paintScreen(picture, closeUpOf(part).image, true, litFromFront(part));
      picture.setAttribute("data-kind", shot ? "camera" : "screen");
      if (caption) {
        caption.textContent = shot
          ? says("cameraPicture")
          : says("screenPicture").replace("{width}", centimetres(closeUpOf(part).width));
      }
      figure.hidden = false;
    }
  }

  // How much green light the doubling crystal makes, and in a sentence what
  // it needs when that is next to nothing.
  function showDoubling(current, part, pieces, list) {
    var light = seen.result.crystals[part.id];
    if (!light) return;      // just put on the table: the light is traced in the next frame
    var crystal = engine().doubling.CRYSTAL;
    var right = pieces.filter(function (segment) {
      return segment.power > DARK && Math.abs(segment.lam - crystal.design) < NEAR_DESIGN;
    });
    addRow(list, word(current, "readouts.greenMade"), light.made > 0 ? si(light.made, "W") : word(current, "readouts.none"));
    var arriving = 0;
    var straight = false;
    right.forEach(function (segment) {
      arriving += segment.power;
      var along = Math.cos(part.angle) * segment.dir.x + Math.sin(part.angle) * segment.dir.y;
      if (Math.acos(Math.min(1, Math.abs(along))) < STRAIGHT_IN) straight = true;
    });
    var verdict = "makes";
    if (!right.length) verdict = "colour";
    else if (!straight) verdict = "turned";
    else if (light.along < 0.05 * arriving) verdict = "polarization";
    else if (light.made < 1e-3 * light.along) verdict = "weak";
    sayOnCard(current, word(current, "doubling." + verdict));
  }

  // How far the sugar water or the magnet's crystal turns the light that
  // comes to it, for the one colour or from the longest to the shortest.
  function showTurn(current, part, pieces, list) {
    var lit = pieces.filter(function (segment) { return segment.power > DARK; });
    if (!lit.length) return;
    var says = function (key) { return word(current, "readouts." + key); };
    var lams = lit.map(function (segment) { return segment.lam; });
    // The magnet turns light that comes against its arrow the other way.
    var against = part.kind === "faraday" && Math.cos(part.angle) * lit[0].dir.x + Math.sin(part.angle) * lit[0].dir.y < 0;
    var turnOf = function (lam) {
      var turn = engine().parts.turnThrough({ kind: part.kind, settings: part.settings, lam: lam });
      return against ? -turn : turn;
    };
    var degrees = function (turn) { return String(Math.round(Math.abs(turn) / DEG * 10) / 10) + "°"; };
    var least = turnOf(Math.max.apply(null, lams));
    var most = turnOf(Math.min.apply(null, lams));
    if (degrees(most) === "0°") {
      addRow(list, says("turns"), "0°");
      return;
    }
    var by = degrees(least);
    if (degrees(most) !== by) by = says("turnsFromTo").replace("{least}", by).replace("{most}", degrees(most));
    addRow(list, says("turns"), says(most > 0 ? "turnsCounterclockwise" : "turnsClockwise").replace("{angle}", by));
  }

  // How many photons or pairs the sources of this kind have sent.
  function sentBy(kind) {
    return table.reduce(function (sum, part) { return sum + (part.kind === kind ? counts.sent[part.id] || 0 : 0); }, 0);
  }

  // How likely one photon is to end on this detector; of a pair, one of its two.
  function chanceOn(id) {
    var counter = seen.counters[id];
    if (!counter) return 0;
    var chance = singleChanceOn(id);
    counter.pairs.forEach(function (one) { chance += one.answer[0]; });
    // A pair whose photons both end here clicks it once.
    table.forEach(function (part) {
      var met = part.kind === "pairSource" ? engine().pairs.ends({ counters: seen.counters, source: part.id }) : null;
      if (met && partById(id) && partById(id).kind === "photonDetector") chance -= met.same[id] || 0;
    });
    return chance;
  }

  // Of all the photons the single-photon sources send, the share that makes
  // this detector click (two at the same moment: once), or that leaves a dot.
  function singleChanceOn(id) {
    var isCamera = partById(id) && partById(id).kind === "photonCamera";
    var caught = 0;
    var sent = 0;
    volleysNow().forEach(function (ids) {
      var page = partById(ids[0]).page;
      var often = page.auto ? page.rate : 1;
      sent += often * ids.length;
      if (!isCamera) {
        caught += often * (volleyOf(ids).clicks[id] || 0);
        return;
      }
      seen.counters[id].chances.forEach(function (one) {
        if (ids.indexOf(one.source) !== -1) caught += often * one.chance;
      });
    });
    return sent > 0 ? caught / sent : 0;
  }

  // "… per photon", or "… per pair" where pairs are the only photons.
  function chanceWord(name) {
    return hasPairs() && !table.some(function (part) { return part.kind === "photonSource"; }) ? name + "Pair" : name;
  }

  // The pair source's card: how many pairs, and how often both photons of a
  // pair were caught, for each two detectors.
  function showPairs(current, part, list) {
    addRow(list, word(current, "readouts.pairsSent"), String(counts.sent[part.id] || 0));
    showTogether(current, list, part.id, togetherOf(part.id), "togetherChance");
  }

  // The card of a single-photon source that sends its photons at the same
  // moment as others: how often two detectors click for them.
  function showVolley(current, part, list) {
    var ids = part.settings.on === false ? [] : sentWith(part);
    if (ids.length < 2) return;
    var both = volleyOf(ids).both.slice().sort(function (a, b) { return b.chance - a.chance; });
    showTogether(current, list, ids.join("+"), both, "togetherChanceEach");
  }

  // both: [{ ids: [id, id], chance }]; key: who sent the photons (togetherKey).
  function showTogether(current, list, key, both, chanceName) {
    var says = function (name) { return word(current, "readouts." + name); };
    both.slice(0, MOST_TOGETHER).forEach(function (one) {
      var count = String(counts.together[togetherKey(key, one.ids[0], one.ids[1])] || 0);
      if (both.length === 1) {
        addRow(list, says("together"), count);
        addRow(list, says(chanceName), percent(one.chance));
      } else {
        var names = says("togetherTwo").replace("{one}", letterOf(one.ids[0])).replace("{other}", letterOf(one.ids[1]));
        addRow(list, names, count + " (" + percent(one.chance) + ")");
      }
    });
  }

  // ----- A beam clicked on the table -----

  // The small label at the place clicked: its light's colour, power, width
  // and polarization there (beam-pick.js readBeam).
  function showBeam(current, light, point) {
    var box = current.container.querySelector("[data-playground-beam]");
    if (!box || !current.scene) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    var says = function (key) { return word(current, "readouts." + key); };
    var list = make("dl", "playground-beam__list");
    addRow(list, says("colour"), colourText(current, light));
    if (isPhotonSource(light.source)) {
      addRow(list, says("photonsHere"), says("ofSent").replace("{share}", percent(light.power / photonPower())));
    } else {
      addRow(list, says("power"), si(light.power, "W"));
    }
    addRow(list, says("widthHere"), si(light.width, "m"));
    addRow(list, says("polarization"), polarizationWords(current, light.J));
    box.appendChild(list);
    if (light.others > 0) {
      box.appendChild(make("p", "playground-beam__others", says("othersHere").replace("{count}", String(light.others))));
    }
    current.scene.pin(box, point);
  }

  function hideBeam(current) {
    if (current.scene) current.scene.pin(null);
  }

  // "red, 632.8 × 10⁻⁹ m", "white light", or the colours a prism or a
  // coating left together.
  function colourText(current, light) {
    var says = function (key) { return word(current, "readouts." + key); };
    var length = function (lam) { return valueText(current, { unit: "nm" }, lam); };
    if (light.white) return says("white");
    if (light.to - light.from > 1e-9) {
      return says("mixture").replace("{from}", length(light.from)).replace("{to}", length(light.to));
    }
    if (!isVisible(light.from)) return says("infrared") + ", " + length(light.from);
    var colour = COLOUR_NAMES.filter(function (one) { return light.from < one.below; })[0];
    return says(colour.name) + ", " + length(light.from);
  }

  // Two beams of one source on a detector: their paths, the fringes'
  // contrast, and in words why it is bright, dark or striped there.
  function showMeeting(current, part, list) {
    var hits = seen.hits[part.id] || [];
    if (["screen", "meter", "camera", "photonDetector", "photonCamera"].indexOf(part.kind) === -1 || hits.length < 2) return;
    if (part.page.together && hasPairs()) return;      // its words are about all the photons, not about those shown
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
    sayOnCard(current, word(current, "meeting." + says));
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
        // A pumped rod always glows out of both ends: nothing to say.
        if (which === "leaves" && /Glow$/.test(segment.sourceKind)) return;
        // Only the light that fell on the part, not what went on past it.
        if (segment.finish.kind === ends[which]) amounts[which] += segment.power * segment.finish.share;
      });
    });
    var infrared = seen.light.some(function (segment) {
      return segment.parent === -1 && !isVisible(segment.lam) && !/Glow$/.test(segment.sourceKind);
    });
    each(current.container, "[data-playground-board-note]", function (note) {
      var which = note.getAttribute("data-playground-board-note");
      showNote(note, which === "infrared" ? infrared : source > 0 && amounts[which] > NOTE_SHARE * source);
    });
  }

  // ----- The chosen part's settings -----

  function controlsFor(part) {
    return (CONTROLS[part.kind] || []).filter(function (control) {
      if (control.byTile) return false;
      if (control.withPairs && !hasPairs()) return false;
      if (!control.only) return true;
      var holder = control.only.key in part.page ? part.page : part.settings;
      return [].concat(control.only.is).indexOf(holder[control.only.key]) !== -1;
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
    if (control.page) return part.page[control.key];      // a note's text: showControls asks noteText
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

  // Two slits with metal left between them (parts.js slitMaxWidth): slits
  // brought closer get narrower, and their width's slider stops there.
  function fitSlits(settings) {
    var parts = engine().parts;
    var all = Object.assign({}, parts.DEFAULTS.slit, settings);
    if (all.shape !== "double") return settings;
    var widest = parts.slitMaxWidth(all.separation);
    return all.width > widest ? Object.assign({}, settings, { width: widest }) : settings;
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
    if (control.names) return word(current, "controls." + control.names[value]);
    if (control.unit === "nm") return String(Math.round(value * 1e10) / 10) + " × 10⁻⁹ m";
    if (control.unit === "passes") return word(current, value === "laser" ? "controls.passesLaser" : "controls.passesPump");
    if (control.unit === "line") {
      return word(current, "controls." + (value < 900e-9 ? "lineRuby" : "lineNdYag")) + ", " + valueText(current, { unit: "nm" }, value);
    }
    if (control.unit === "cm") return centimetres(value, control.places);
    if (control.unit === "grams") return String(value) + " " + word(current, "controls.grams");
    if (control.unit === "od") return value.toFixed(1);
    if (control.unit === "") return String(value);
    if (control.unit === "%") return String(Math.round(value * 100)) + " %";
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
      if (NEW.settings.indexOf(part.kind + "." + control.key) !== -1) row.className += " playground-new";
      if (control.type === "button") {
        var press = make("button", "playground-control__button", word(current, "controls." + control.word));
        press.type = "button";
        press.disabled = part.settings.on === false;
        press.setAttribute("data-playground-action", control.action);
        row.appendChild(press);
        box.appendChild(row);
        return;
      }
      var value = valueOf(part, control);
      var label = make("label", "playground-control__name", word(current, "controls." + control.word));
      label.setAttribute("for", id);
      var title = make("span", "playground-control__title");
      title.appendChild(label);
      var help = helpFor(current, part, control, id + "-help");
      if (help) title.appendChild(help.button);
      var input;
      if (control.type === "switch") {
        input = make("input", "playground-control__switch");
        input.type = "checkbox";
        input.checked = !!value;
        row.className += " playground-control--switch";
        row.appendChild(input);
        row.appendChild(title);
      } else if (control.type === "text") {
        input = make("textarea", "playground-control__text");
        input.rows = 3;
        input.maxLength = NOTE_LENGTH;
        input.value = noteText(current, part.page);
        row.appendChild(title);
        row.appendChild(input);
      } else if (control.type === "choice") {
        input = make("select", "playground-control__choice");
        control.values.forEach(function (option, i) {
          var item = make("option", "", valueText(current, control, option));
          item.value = String(i);
          if (same(option, value)) item.selected = true;
          input.appendChild(item);
        });
        row.appendChild(title);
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
        row.appendChild(title);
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
      if (help) row.appendChild(help.text);
      box.appendChild(row);
    });
  }

  // ----- What a setting does: its "?" -----

  // The "?" beside a setting's name and the words it opens under the
  // setting: { button, text }, or null for a setting without words.
  function helpFor(current, part, control, id) {
    var says = "";
    helpNames(part.kind, control, !!control.table && boxChosen(part)).forEach(function (name) {
      if (!says) says = word(current, "help." + name);
    });
    if (!says) return null;
    var open = !!openHelp && openHelp.part === part.id && openHelp.word === control.word;
    var button = make("button", "playground-control__help", "?");
    button.type = "button";
    button.setAttribute("data-playground-help", control.word);
    button.setAttribute("aria-label", word(current, "controls." + control.word) + ". " + word(current, "controls.explain"));
    button.setAttribute("aria-expanded", String(open));
    button.setAttribute("aria-controls", id);
    var text = make("p", "playground-control__help-text", says);
    text.id = id;
    text.hidden = !open;
    return { button: button, text: text };
  }

  // A click on a "?" opens its words and closes the ones open before, or
  // closes its own.
  function toggleHelp(current, pressed) {
    var opens = pressed.getAttribute("aria-expanded") !== "true";
    openHelp = opens && chosen ? { part: chosen.id, word: pressed.getAttribute("data-playground-help") } : null;
    each(current.container, "[data-playground-help]", function (button) {
      var open = opens && button === pressed;
      button.setAttribute("aria-expanded", String(open));
      var text = current.container.querySelector("#" + button.getAttribute("aria-controls"));
      if (text) text.hidden = !open;
      if (text && open) text.scrollIntoView({ block: "nearest" });   // on a phone the card shows only a part of itself
    });
  }

  // ----- Searching the parts -----

  // Shows the tiles that have every word typed (in any order, any case),
  // hides the groups left empty, and says when nothing is found. The names
  // come first: only when no name fits are the groups' titles looked at,
  // then the parts' descriptions (many of them speak of mirrors; a search
  // for "mirror" must not show a ruby rod: the owner, 2027-01-02).
  function filterParts(current) {
    var words = searchText.toLowerCase().split(/\s+/).filter(function (one) { return one; });
    var tiles = [];
    each(current.container, ".playground-parts__group", function (group) {
      var title = group.querySelector(".playground-parts__group-title");
      each(group, "[data-playground-part]", function (tile) {
        var name = tile.querySelector(".playground-part__name");
        tiles.push({
          tile: tile,
          texts: [
            name ? name.textContent : "",
            title ? title.textContent : "",
            tile.textContent + " " + (tile.getAttribute("data-id") || "")
          ].map(function (text) { return text.toLowerCase().replace(/\u00ad/g, ""); })   // a soft hyphen: where a long word may break
        });
      });
    });
    var found = [];
    for (var look = 1; look <= 3 && found.length === 0; look += 1) {
      found = tiles.filter(function (one) {
        var text = one.texts.slice(0, look).join(" ");
        return words.every(function (word) { return text.indexOf(word) !== -1; });
      }).map(function (one) { return one.tile; });
    }
    each(current.container, ".playground-parts__group", function (group) {
      var inGroup = 0;
      each(group, "[data-playground-part]", function (tile) {
        var match = found.indexOf(tile) !== -1;
        (closest(tile, ".playground-parts__item") || tile).hidden = !match;
        if (match) inGroup += 1;
      });
      group.hidden = inGroup === 0;
    });
    var none = current.container.querySelector("[data-playground-search-none]");
    if (none) none.hidden = found.length > 0;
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
    if (control.type === "text") return input.value.slice(0, NOTE_LENGTH);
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
      if (control.type === "text") part.page.words = "";      // the visitor's own words from now on
    } else {
      var change = {};
      change[key] = value;
      part.settings = Object.assign({}, part.settings, change);
      if (part.kind === "lens" || part.kind === "cylinderLens") {
        part.settings = fitLens(part.settings);
        if (key === "size" && part.settings.size !== value) {
          value = part.settings.size;
          input.value = String(toPosition(control, value));
        }
      }
      if (part.kind === "slit") {
        part.settings = fitSlits(part.settings);
        if (key === "width" && part.settings.width !== value) {
          value = part.settings.width;
          input.value = String(toPosition(control, value));
        }
        // The slits' width follows their distance in its own row: the rows
        // made again would end the drag.
        if (key === "separation") showWidth(current, part);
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
    if (key === "auto" || key === "on" || ((part.kind === "lens" || part.kind === "cylinderLens") && key === "focal")) {
      showControls(current);
      var again = current.container.querySelector("#" + input.id);
      if (again) again.focus({ preventScroll: true });
    }
    if (current.scene && !control.table) current.scene.updatePart(part.id, part.settings, part.page);
    if (!control.table) settingChanged(current);
    else if (done) placed(current);
    // Only a slider has steps on its way. A list or a tick is done at once:
    // its "change" event may never come, as its row may just have been made
    // again.
    if (!isNote(part.kind)) schedule(input.type === "range" && !done);
  }

  // The slit width on the card, after something else has changed it.
  function showWidth(current, part) {
    var input = current.container.querySelector("#playground-setting-width");
    if (!input) return;
    var control = controlOf(part, "width");
    var width = valueOf(part, control);
    input.value = String(toPosition(control, width));
    var text = valueText(current, control, width);
    input.setAttribute("aria-valuetext", text);
    closest(input, ".playground-control").querySelector(".playground-control__value").textContent = text;
  }

  // ----- Choosing -----

  function tileFor(container, part) {
    var found = null;
    each(container, "[data-playground-part]", function (tile) {
      if (tile.getAttribute("data-id") === tileIdOf(part)) found = tile;
    });
    return found;
  }

  // The green background of what is new (NEW).
  function markNew(container) {
    each(container, "[data-playground-part]", function (tile) {
      if (NEW.parts.indexOf(tile.getAttribute("data-id")) !== -1) tile.classList.add("playground-new");
    });
    each(container, "[data-playground-setup]", function (button) {
      if (NEW.setups.indexOf(button.getAttribute("data-id")) !== -1) button.classList.add("playground-new");
    });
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
    var part = chosen ? partById(chosen.id) : null;
    var tile = part ? tileFor(container, part) : null;
    if (!tile) chosen = null;
    if (!chosen || chosen.id !== aiming) aiming = null;
    // While a mirror is aimed its card makes room for the parts behind it.
    each(container, "[data-playground-inspect]", function (box) { box.hidden = !chosen || aiming !== null; });
    each(container, "[data-playground-aim-note]", function (note) { note.hidden = aiming === null; });
    each(container, "[data-playground-aim-row]", function (row) { row.hidden = !chosen || engine().aim.KINDS.indexOf(chosen.kind) === -1; });
    if (tile) {
      var name = tile.querySelector(".playground-part__name");
      var text = tile.querySelector("[data-playground-part-text]");
      each(container, "[data-playground-inspect-name]", function (el) { el.textContent = name ? name.textContent : ""; });
      each(container, "[data-playground-inspect-text]", function (el) { el.textContent = text ? text.textContent : ""; });
    }
    each(container, "[data-playground-inspect-place]", function (line) { line.textContent = ""; });
    showControls(current);
    showReadouts(current);
    if (current.scene) current.scene.select(chosen ? chosen.id : null, chosen ? chosen.piece : null);
  }

  // From the table: that very part, or its box (piece "box": the ring
  // goes round the box, the card is the part's). A second click lets go.
  function choosePart(current, id, piece) {
    var part = partById(id);
    var which = piece === "box" ? "box" : "part";
    hideBeam(current);
    var again = chosen && chosen.id === id && (chosen.piece || "part") === which;
    chosen = !part || again ? null : { kind: part.kind, id: id, piece: which };
    showChosen(current);
  }

  // From the keyboard: the next part on the table (by 1) or the one before
  // (by -1). A screen reader says the card's name and then which one it is.
  function stepTo(current, by) {
    if (!table.length || aiming !== null) return;
    var at = chosen ? table.indexOf(partById(chosen.id)) : -1;
    if (at === -1 && by < 0) at = 0;             // none chosen: Shift + Enter begins at the last
    at = (at + by + table.length) % table.length;
    chosen = null;                               // choosePart lets go of a part chosen already (the only one)
    choosePart(current, table[at].id);
    each(current.container, "[data-playground-inspect-place]", function (line) {
      line.textContent = word(current, "inspector.place").replace("{n}", at + 1).replace("{all}", table.length);
    });
  }

  // ----- "Aim at a part" -----

  function startAiming(current, id) {
    if (rulerOn) setRuler(current, false);    // it would take the clicks
    aiming = id;
    showChosen(current);
  }

  function stopAiming(current) {
    if (aiming === null) return;
    aiming = null;
    showChosen(current);
  }

  // The part clicked: the mirror turns, exactly, so that the light arriving
  // on it goes there (engine/aim.js). One step for Undo.
  function aimAt(current, targetId) {
    if (targetId === aiming || isNote(partById(targetId).kind)) return;
    var mirror = partById(aiming);
    var found = engine().aim.at(forTracer({ rods: rodsNow().forTrace, id: mirror.id, target: targetId }));
    aiming = null;
    if (found.angle !== null) {
      mirror.angle = found.angle;
      current.scene.movePart(mirror.id, { x: mirror.x, y: mirror.y, angle: mirror.angle });
      placed(current);
      schedule();
    }
    showChosen(current);
    var key = { aimed: "aimAimed", back: "aimBack", through: "aimThrough", noLight: "aimNoLight", misses: "aimMisses", behind: "aimBehind" }[found.says];
    if (found.stopsAt !== null) key = "aimStops";
    var named = partById(found.stopsAt !== null ? found.stopsAt : targetId);
    var text = word(current, "notes." + key).replace("{part}", nameOf(current, named));
    showMessage(current, found.several ? text + " " + word(current, "notes.aimSeveral") : text);
  }

  // A part's name, as on its tile.
  function nameOf(current, part) {
    var tile = tileFor(current.container, part);
    return tile ? tile.querySelector(".playground-part__name").textContent : "";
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
    if (!isNote(part.kind)) schedule(!done);
  }

  function showSetups(current) {
    each(current.container, "[data-playground-more]", function (button) {
      button.setAttribute("aria-expanded", String(moreSetups));
      each(button, "span", function (words, i) { words.hidden = (i === 1) !== moreSetups; });
    });
    if (!setupId) {
      each(current.container, "[data-playground-try]", function (line) { line.textContent = ""; });
    }
    each(current.container, "[data-playground-setup]", function (button) {
      var on = button.getAttribute("data-id") === setupId;
      button.setAttribute("aria-pressed", on ? "true" : "false");
      // The one on the table shows in the short list too.
      var item = closest(button, "li");
      if (item) item.hidden = !moreSetups && !on && MORE_SETUPS.indexOf(button.getAttribute("data-id")) !== -1;
      if (!on) return;
      var tryIt = button.querySelector("[data-playground-setup-try]");
      each(current.container, "[data-playground-try]", function (line) {
        line.textContent = tryIt ? tryIt.textContent : "";
      });
    });
  }

  function chooseSetup(current, id) {
    loadSetup(id);
    hideMessage(current);
    showSetups(current);
    showChallenges(current);
    showChosen(current);
    if (current.scene) {
      giveBoxes(current.module);
      current.scene.setTable(table);
      current.scene.select(chosen ? chosen.id : null, chosen ? chosen.piece : null);
      current.scene.frameTable();
    }
    placed(current, true);
    each(current.container, "[data-playground-board-note]", function (note) { showNote(note, false); });
    schedule();
    // What to try stands under the list, on a low screen below its column's
    // edge. Not on a phone: there the page would scroll.
    if (!smallBoard()) {
      each(current.container, "[data-playground-try]", function (line) { line.scrollIntoView({ block: "nearest" }); });
    }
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

  // How much of the board lies under the chosen part's card, the buttons and
  // the hint, from each side (px): a new table is shown in what is left.
  // adding: as it will be with a new part's card open.
  function coveredOf(current, host, adding) {
    var board = host.getBoundingClientRect();
    var covered = { left: 0, right: 0, top: 0, bottom: 0 };
    var card = current.container.querySelector("[data-playground-inspect]");
    var foot = current.container.querySelector(".playground-view__foot");
    var open = !card.hidden ? card.getBoundingClientRect() : null;
    if (smallBoard()) {                    // the card is a strip along the bottom
      if (adding) covered.bottom = PHONE_CARD * board.height;
      else covered.bottom = board.bottom - (open || foot.getBoundingClientRect()).top;
      return covered;
    }
    var tools = current.container.querySelector(".playground-tools");
    if (open) covered.left = open.right - board.left;
    covered.right = board.right - tools.getBoundingClientRect().left;
    covered.bottom = board.bottom - foot.getBoundingClientRect().top;
    return covered;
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
      current.module = module;
      current.scene = module.createScene({
        host: host,
        view: chosenView,
        reducedMotion: reducedMotion(),
        label: alt ? alt.textContent + ". " + word(current, "view.altKeys") : "",
        powerLabel: turnOn ? turnOn.textContent : "",
        shootLabel: shoot ? shoot.textContent : "",
        noteText: function (page) { return noteText(current, page); },
        covered: function (adding) { return coveredOf(current, host, adding); },
        area: engine().setups.LIGHT_BOUNDS,   // parts go anywhere on the table (the owner, 2026-12-31)
        onPick: function (id, touched) {
          if (build !== current || !id) return;
          if (aiming !== null) aimAt(current, id);
          else if (touched && touched.control === "power") pressPower(current, id);
          else if (touched && touched.control === "shoot") shootOne(current, id);
          else choosePart(current, id, touched && touched.piece);
        },
        onMove: function (id, places, done) {
          if (build === current) movedOnTable(current, id, places, done);
        },
        onLetGo: function () {
          if (build !== current) return;
          hideBeam(current);
          if (!chosen || aiming !== null) return;     // a click beside the target: try again
          chosen = null;
          showChosen(current);
        },
        onStep: function (by) {
          if (build === current) stepTo(current, by);
        },
        onRemove: function (id) {
          if (build === current) removePart(current, id);
        },
        polarization: showPolarization,
        dark: lightsOff,
        ruler: rulerOn,
        rulerText: rulerText,
        onBeam: function (light, point) {
          if (build === current) showBeam(current, light, point);
        }
      });
      status(current.container, "none");
      if (!pictures) {
        var tiles = [];
        each(current.container, "[data-playground-part]", function (tile) {
          var id = tile.getAttribute("data-id");
          tiles.push({ id: id, kind: kindOfTile(id), settings: SHAPES[id] ? { shape: SHAPES[id] } : null });
        });
        try {
          pictures = module.makePictures(tiles, PICTURE_SIZE);
        } catch (error) {
          if (global.console) global.console.error(error);   // the names stay
        }
      }
      showPictures(current.container);
      giveBoxes(module);
      current.scene.setTable(table);
      if (!kept) {
        kept = { setupId: setupId, table: JSON.stringify(table), number: tableNumber };   // the first table, boxes and all
        if (linkRestored) fromLink = kept;
      } else {
        keepNow();
      }
      openLink(current);
      showChosen(current);
      current.scene.frameTable();
      showTableButtons(current);
      schedule();
      showHint(current.container);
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
    document.removeEventListener("keydown", build.onKey);
    build.container.removeEventListener("pointerdown", build.onPress);
    build.container.removeEventListener("dragstart", build.onDragStart);
    if (carry) endCarry(false);
    stopPhotons();
    if (clicks) clicks.close();
    clicks = null;
    soundOn = false;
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
      if (closest(click.target, "[data-playground-more]")) {
        moreSetups = !moreSetups;
        showSetups(current);
        return;
      }
      var goal = closest(click.target, "[data-playground-challenge]");
      if (goal) {
        // The open one again closes it; its table stays.
        if (goal.getAttribute("data-id") === challenge) closeChallenge(current);
        else {
          startChallenge(current, goal.getAttribute("data-id"));
          goal.parentNode.scrollIntoView({ block: "nearest" });
        }
        return;
      }
      if (closest(click.target, "[data-playground-challenge-close]")) {
        closeChallenge(current);
        return;
      }
      if (closest(click.target, "[data-playground-challenge-again]")) {
        startChallenge(current, challenge);
        return;
      }
      var mark = closest(click.target, "[data-playground-mark]");
      if (mark) {
        stepToMark(current, mark);
        return;
      }
      var help = closest(click.target, "[data-playground-help]");
      if (help) {
        toggleHelp(current, help);
        return;
      }
      if (closest(click.target, "[data-playground-action=shoot]")) {
        if (chosen) shootOne(current, chosen.id);
        return;
      }
      if (closest(click.target, "[data-playground-action=clearPicture]")) {
        if (chosen) clearPicture(current, chosen.id);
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
      if (closest(click.target, "[data-playground-redo]")) {
        undo(current, true);
        return;
      }
      if (closest(click.target, "[data-playground-sound]")) {
        setSound(current, !soundOn);
        return;
      }
      if (closest(click.target, "[data-playground-aim]")) {
        if (chosen) startAiming(current, chosen.id);
        return;
      }
      if (closest(click.target, "[data-playground-aim-cancel]")) {
        stopAiming(current);
        return;
      }
      if (closest(click.target, "[data-playground-duplicate]")) {
        if (chosen) duplicatePart(current, chosen.id);
        return;
      }
      if (closest(click.target, "[data-playground-ruler]")) {
        stopAiming(current);
        setRuler(current, !rulerOn);
        return;
      }
      if (closest(click.target, "[data-playground-save]")) {
        savePicture(current);
        return;
      }
      if (closest(click.target, "[data-playground-link]")) {
        copyLink(current);
        return;
      }
      if (closest(click.target, "[data-playground-keys], [data-playground-keys-close]")) {
        var keysBox = current.container.querySelector("[data-playground-keys-box]");
        showKeys(current, !!keysBox && keysBox.hidden);
        return;
      }
      if (closest(click.target, "[data-playground-link-close]")) {
        showLink(current, null);
        return;
      }
      if (closest(click.target, "[data-playground-clear]")) {
        clearAll(current);
        return;
      }
      if (closest(click.target, "[data-playground-polarization]")) {
        showPolarization = !showPolarization;
        markSwitches(current.container);
        if (current.scene) current.scene.setPolarization(showPolarization);
        return;
      }
      if (closest(click.target, "[data-playground-dark]")) {
        lightsOff = !lightsOff;
        markSwitches(current.container);
        if (current.scene) current.scene.setDark(lightsOff);
        return;
      }
      if (!closest(click.target, "[data-playground-eye]")) return;
      chosenView = chosenView === "top" ? "angled" : "top";
      markButtons(current.container);
      showHint(current.container);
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
      if (!shown) return;
      if (key.key === "Escape") {
        hideBeam(current);
        showKeys(current, false);
        showLink(current, null);
        if (rulerOn) setRuler(current, false);
        stopAiming(current);
      }
      if (key.target && (key.target.type === "search" || key.target.type === "text" || key.target.type === "textarea")) return;   // its own undo
      if (!(key.ctrlKey || key.metaKey) || key.altKey) return;
      var letter = String(key.key).toLowerCase();
      if (letter === "z") {
        key.preventDefault();
        undo(current, key.shiftKey);
      } else if (letter === "y" && key.ctrlKey && !key.shiftKey) {
        key.preventDefault();
        undo(current, true);
      } else if (letter === "c" && !key.shiftKey && !String(global.getSelection ? global.getSelection() : "")) {
        // Marked words on the page are copied as words.
        if (copyPart()) key.preventDefault();
      } else if (letter === "v" && !key.shiftKey && copied) {
        key.preventDefault();
        if (!key.repeat) putCopy(current, copied);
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
    // On the document: a button that has just gone grey (Undo) has no focus
    // any more, and the keys would not reach the page.
    document.addEventListener("keydown", current.onKey);
    current.container.addEventListener("pointerdown", current.onPress);
    current.container.addEventListener("dragstart", current.onDragStart);
    build = current;
    markButtons(current.container);
    markSwitches(current.container);
    markNew(current.container);
    showChallenges(current);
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

  // A link to a table pasted where the playground is already open: only the
  // part after the # changes, so the browser does not load the page again.
  global.addEventListener("hashchange", function () {
    var text = linkInAddress();
    if (text === null) return;
    linkText = text;
    global.history.replaceState(global.history.state, "", global.location.pathname + global.location.search);
    if (build && build.scene) openLink(build);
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
