/* ============================================================================
   setups.js — the ready setups: where each part stands on the table.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P6). Numbers only; the
   words (each setup's name and what to try) are in data/playground.json,
   under setups.items, with the same ids.

     OpticsEngine.setups.LIST       [{ id, chosen, parts: [{ id, kind, x, y, angle, settings }] }]
     OpticsEngine.setups.byId("michelson")
     OpticsEngine.setups.BOUNDS     the part of the table the parts stand on
     OpticsEngine.setups.LIGHT_BOUNDS  the whole table top (10 × 6 m, as
                                    scene.js draws it): the light runs on
                                    to its edge, far past the parts

   Positions in m on the table (x along it, to the right in the top view;
   y across it, away from the viewer), angles in rad (trace.js). Most posts
   stand on a hole of the 25 mm grid, `hole(i)` = (i + ½)·25 mm from the
   middle. `chosen` is the part whose card opens with the setup: the one to
   play with. The last setup, "showroom", is every part in rows with the
   sources off (stage P2's showroom).

   Tests: tests/playground/setups.test.js (every setup traced: the light
   reaches its detectors and shows what the setup is for)
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var PITCH = 0.025;
  var DEG = Math.PI / 180;
  var BOUNDS = { xMin: -0.75, xMax: 0.75, yMin: -0.55, yMax: 0.55 };
  var LIGHT_BOUNDS = { xMin: -5, xMax: 5, yMin: -3, yMax: 3 };

  function hole(i) {
    return (i + 0.5) * PITCH;
  }

  function part(id, kind, x, y, angle, settings) {
    var made = { id: id, kind: kind, x: x, y: y, angle: angle || 0 };
    if (settings) made.settings = settings;
    return made;
  }

  var AXIS = hole(0);           // the height across the table the beams run at

  var LIST = [
    {
      // The HeNe's light is vertical: the polarizer passes cos²(θ − 90°) of it.
      id: "malus",
      chosen: "polarizer",
      parts: [
        part("laser", "hene", hole(-14), AXIS),
        part("polarizer", "polarizer", hole(-2), AXIS, 0, { theta: 60 * DEG }),
        part("meter", "meter", hole(10), AXIS)
      ]
    },
    {
      // A λ/2 plate turns the polarization; the cube passes h, reflects v.
      id: "halfWavePbs",
      chosen: "halfWave",
      parts: [
        part("laser", "hene", hole(-14), AXIS),
        part("halfWave", "halfWave", hole(-6), AXIS, 0, { theta: 100 * DEG }),
        part("pbs", "pbs", hole(4), AXIS),
        part("meter", "meter", hole(14), AXIS),
        part("meterTurned", "meter", hole(4), hole(10), 90 * DEG)
      ]
    },
    {
      // Two lenses f₁ + f₂ apart: the beam leaves f₂/f₁ = 4 times wider.
      id: "expander",
      chosen: "lens2",
      parts: [
        part("laser", "hene", hole(-14), AXIS),
        part("lens1", "lens", hole(-10), AXIS, 0, { focal: 0.05 }),
        part("lens2", "lens", hole(0), AXIS, 0, { focal: 0.2 }),
        part("card", "screen", hole(16), AXIS)
      ]
    },
    {
      // A diverging lens before the cube: the two arms see the light come
      // from points 2·travel apart, so the screen shows rings.
      id: "michelson",
      chosen: "arm1",
      parts: [
        part("laser", "hene", hole(-14), AXIS),
        part("lens", "lens", hole(-8), AXIS, 0, { focal: -0.025 }),
        part("cube", "bsCube", hole(0), AXIS),
        part("arm1", "stageMirror", hole(6), AXIS, 180 * DEG, { travel: 5e-3 }),
        part("arm2", "mirror", hole(0), hole(6), -90 * DEG),
        part("card", "screen", hole(0), hole(-10), -90 * DEG)
      ]
    },
    {
      // The lens images the lit slit on the screen, 2f to 2f; the prism,
      // turned so every colour gets out, spreads the images into a spectrum.
      // The screen stands where the 550 nm image is sharp, moved 9 mm along
      // itself so the spectrum is in its middle.
      id: "prismSpectrum",
      chosen: "slit",
      parts: [
        part("lamp", "lamp", hole(-14), AXIS),
        part("slit", "slit", hole(-12), AXIS, 0, { width: 500e-6 }),
        part("lens", "lens", hole(-4), AXIS, 0, { focal: 0.1 }),
        part("prism", "prism", hole(-2), AXIS - 0.006, -36 * DEG),
        part("card", "screen", 0.0404, -0.1886, -67.34 * DEG)
      ]
    },
    {
      // 300 lines/mm: the green's first orders at ±9.18°, 24 mm aside.
      id: "gratingOrders",
      chosen: "card",
      parts: [
        part("laser", "green", hole(-8), AXIS),
        part("grating", "grating", hole(0), AXIS),
        part("card", "screen", hole(6), AXIS)
      ]
    },
    {
      // A 100 µm slit 1 m before the screen: dark fringes λL/b = 6.3 mm apart.
      id: "singleSlit",
      chosen: "slit",
      parts: [
        part("laser", "hene", hole(-21), AXIS),
        part("slit", "slit", hole(-19), AXIS, 0, { width: 100e-6 }),
        part("card", "screen", hole(21), AXIS)
      ]
    },
    {
      // A spatial filter: a pinhole at the 50 mm lens's focus passes the
      // middle of the beam; the 200 mm lens makes it parallel, 4 times wider.
      id: "pinholeFilter",
      chosen: "pinhole",
      parts: [
        part("laser", "hene", hole(-14), AXIS),
        part("lens1", "lens", hole(-10), AXIS, 0, { focal: 0.05 }),
        part("pinhole", "slit", hole(-8), AXIS, 0, { shape: "pinhole", diameter: 50e-6 }),
        part("lens2", "lens", hole(0), AXIS, 0, { focal: 0.2 }),
        part("card", "screen", hole(14), AXIS)
      ]
    },
    {
      // BB84 in its simplest form, a sender and a receiver (stage P10). The
      // photons leave the source horizontal; the first λ/2 plate turns each
      // to 2θ: 0° and 45° make it horizontal or vertical, 22.5° and 67.5°
      // diagonal one way or the other. The second plate, at 0° or 22.5°,
      // chooses what the cube measures: it passes horizontal light to one
      // detector and reflects vertical light to the other. Plates set
      // alike: the same detector clicks (but for the cube's 5 % of
      // horizontal light it reflects); set unlike: either, half and half.
      id: "bb84",
      chosen: "plate1",
      parts: [
        part("source", "photonSource", hole(-20), AXIS),
        part("plate1", "halfWave", hole(-15), AXIS),
        part("plate2", "halfWave", hole(5), AXIS),
        part("cube", "pbs", hole(11), AXIS),
        part("detector1", "photonDetector", hole(18), AXIS),
        part("detector2", "photonDetector", hole(11), hole(7), 90 * DEG)
      ]
    },
    showroom()
  ];

  // Every part in rows, as stage P2 showed them: a row per group, each
  // turned towards the angled view, the sources off.
  function showroom() {
    var rows = [
      ["hene", "green", "violet", "lamp", "photonSource"],
      ["mirror", "stageMirror", "bsPlate", "bsCube", "pbs"],
      ["polarizer", "halfWave", "quarterWave", "lens", "iris", "slit", "nd"],
      ["prism", "grating", "screen", "meter", "camera", "photonDetector", "block"]
    ];
    var depth = 0.2;
    var turn = -0.9;
    var onHole = function (distance) {
      return (Math.round(distance / PITCH - 0.5) + 0.5) * PITCH;
    };
    var parts = [];
    rows.forEach(function (row, r) {
      var y = -onHole((r - (rows.length - 1) / 2) * depth + 0.04);
      var gap = row.length > 5 ? 0.17 : 0.24;
      row.forEach(function (kind, i) {
        var x = onHole((i - (row.length - 1) / 2) * gap + (r === 0 ? 0.08 : 0));
        var isSource = O.sources.KINDS.indexOf(kind) !== -1;
        parts.push(part(kind, kind, x, y, turn, isSource ? { on: false } : null));
      });
    });
    return { id: "showroom", chosen: null, parts: parts };
  }

  function freezeAll(value) {
    if (value && typeof value === "object") {
      Object.keys(value).forEach(function (key) { freezeAll(value[key]); });
      Object.freeze(value);
    }
    return value;
  }

  freezeAll(LIST);
  freezeAll(BOUNDS);
  freezeAll(LIGHT_BOUNDS);

  function byId(id) {
    for (var i = 0; i < LIST.length; i++) {
      if (LIST[i].id === id) return LIST[i];
    }
    return null;
  }

  O.setups = Object.freeze({
    PITCH: PITCH,
    BOUNDS: BOUNDS,
    LIGHT_BOUNDS: LIGHT_BOUNDS,
    LIST: LIST,
    hole: hole,
    byId: byId
  });
})(this);
