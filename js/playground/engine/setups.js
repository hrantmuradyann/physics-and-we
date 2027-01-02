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
   play with (none: the whole table in sight, no card over it). Four of
   them are the owner's choice (2026-12-31): Malus's law, the Michelson,
   the prism's spectrum and BB84; the four lasers side by side came the
   same day, also the owner's wish (a ruby laser alone before). The others
   came on 2027-01-02.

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

  // ----- The four lasers, each along the line y -----

  // A ruby rod between a mirror and one that lets 20 % through, a flashlamp
  // beside it. The lamp's default, 100 kW, is well above the 53 kW it needs.
  function rubyByLamp(y) {
    return [
      part("mirror", "mirror", hole(-8), y),
      part("ruby", "ruby", hole(0), y),
      part("lamp", "flashlamp", hole(0), y + O.pumping.LAMP.nearest, 0, { on: false }),
      part("output", "partMirror", hole(8), y, 180 * DEG),
      part("card", "screen", hole(14), y)
    ];
  }

  // A ruby rod pumped along its length: the lens gathers the green light in
  // it, through a dichroic mirror that keeps the red in. The other kind of
  // dichroic mirror stands after the output: it sends the green left over
  // back, and only red reaches the screen.
  function rubyByLaser(y) {
    return [
      part("green", "pumpGreen", hole(-14), y, 0, { on: false }),
      part("greenLens", "lens", hole(-8), y, 0, { focal: 0.2 }),
      part("greenMirror", "dichroic", hole(-4), y, 0, { line: 694.3e-9 }),
      part("greenRuby", "ruby", hole(0), y, 0, { length: 0.04 }),
      part("greenOutput", "partMirror", hole(4), y, 180 * DEG),
      part("greenApart", "dichroic", hole(8), y, 180 * DEG, { line: 694.3e-9, passes: "laser" }),
      part("greenCard", "screen", hole(14), y)
    ];
  }

  // The gas makes light only a few percent stronger on each way, so its
  // mirrors reflect 99 and 98 %.
  function heliumNeon(y) {
    return [
      part("gasMirror", "mirror", hole(-8), y),
      part("gas", "heneTube", hole(0), y, 0, { on: false }),
      part("gasOutput", "partMirror", hole(8), y, 180 * DEG, { refl: 0.98 }),
      part("gasCard", "screen", hole(14), y)
    ];
  }

  // Its light and its pump's are infrared: a meter shows it, a screen would not.
  function neodymium(y) {
    return [
      part("diode", "pumpDiode", hole(-11), y, 0, { on: false }),
      part("yagMirror", "dichroic", hole(-4), y, 0, { line: 1064e-9 }),
      part("yag", "ndYag", hole(0), y, 0, { length: 0.03 }),
      part("yagOutput", "partMirror", hole(4), y, 180 * DEG, { refl: 0.9 }),
      part("yagMeter", "meter", hole(14), y)
    ];
  }

  // An Nd:YAG laser whose infrared light a lens brings to a focus in a
  // doubling crystal (doc §17). The dichroic mirror behind it sends the
  // infrared aside into the block and lets the green through.
  function greenLaser() {
    return [
      part("diode", "pumpDiode", hole(-15), AXIS, 0, { on: true }),
      part("yagMirror", "dichroic", hole(-8), AXIS, 0, { line: 1064e-9 }),
      part("yag", "ndYag", hole(-4), AXIS, 0, { length: 0.03 }),
      part("yagOutput", "partMirror", hole(0), AXIS, 180 * DEG, { refl: 0.9 }),
      part("lens", "lens", hole(4), AXIS, 0, { focal: 0.1 }),
      part("crystal", "doubler", hole(8), AXIS),
      part("apart", "dichroic", hole(12), AXIS, 135 * DEG, { line: 1064e-9 }),
      part("block", "block", hole(12), hole(5), 90 * DEG),
      part("card", "screen", hole(18), AXIS)
    ];
  }

  // Sticky notes that say what stands where: flat on the table, so light
  // never meets them, and no parts for the tracer. The page puts them there
  // (page.js) with the words of the same id in data/playground.json's
  // setups.notes; size and colour are ui/note.js's.
  function note(id, x, y, angle, size, colour) {
    return { id: id, x: x, y: y, angle: angle * DEG, size: size, colour: colour };
  }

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
      // A diverging lens before the cube: the two arms see the light come
      // from points 2·travel apart, so the screen shows rings.
      // The lens stands 2 cm in front of the laser: half of an
      // interferometer's light comes back through it, and there it still
      // falls on the laser's front. 15 cm away it had opened to 5 cm, and
      // most of it went on past the laser, over the table.
      id: "michelson",
      chosen: "arm1",
      parts: [
        part("laser", "hene", hole(-8) - 0.02, AXIS),
        part("lens", "lens", hole(-8), AXIS, 0, { focal: -0.025 }),
        part("cube", "bsCube", hole(0), AXIS),
        part("arm1", "stageMirror", hole(6), AXIS, 180 * DEG, { travel: 5e-3 }),
        part("arm2", "mirror", hole(0), hole(6), -90 * DEG),
        part("card", "screen", hole(0), hole(-10), -90 * DEG)
      ]
    },
    {
      // Young's double slit: two slits 0.03 mm wide and 0.15 mm apart, as on
      // a school's slit plate, and the screen 0.9 m behind them. The stripes
      // are λL/d = 3.2 mm apart, and every fifth is missing (d = 5b). The
      // green laser's beam, 3.5 mm wide, lights both slits evenly. The light
      // comes towards the viewer, so the screen shows its face.
      id: "doubleSlit",
      chosen: "slits",
      parts: [
        part("laser", "green", hole(5), hole(19), -90 * DEG),
        part("slits", "slit", hole(5), hole(17), -90 * DEG, { shape: "double", width: 30e-6, separation: 150e-6 }),
        part("card", "screen", hole(5), hole(-19), -90 * DEG)
      ]
    },
    {
      // The lens images the lit slit on the screen, 2f to 2f; the prism,
      // turned so every colour gets out, spreads the images into a spectrum.
      // The screen stands where the 550 nm image is sharp, moved 9 mm along
      // itself so the spectrum is in its middle. The slit is in a 2-inch
      // mount: the lamp's beam is about 14 mm wide there, and some of it
      // went round a 1-inch one and washed over the spectrum.
      id: "prismSpectrum",
      chosen: "slit",
      parts: [
        part("lamp", "lamp", hole(-14), AXIS),
        part("slit", "slit", hole(-12), AXIS, 0, { width: 500e-6, size: 50.8e-3 }),
        part("lens", "lens", hole(-4), AXIS, 0, { focal: 0.1 }),
        part("prism", "prism", hole(-2), AXIS - 0.006, -36 * DEG),
        part("card", "screen", 0.0404, -0.1886, -67.34 * DEG)
      ]
    },
    {
      // A spectroscope (doc §17): the first lens, one focal length behind
      // the lit slit, makes its light parallel, the prism sends each colour
      // its own way, and the second lens makes an image of the slit in each
      // colour: a gas's few colours are a few separate lines. The prism and
      // not the grating: it spreads them about twice as far (8.5° against
      // 4.3° from 410 to 656 nm) and puts nearly all the light in one
      // spectrum. The light meets its face at 70°, so its faint inner
      // reflections miss the screen. The second lens and the screen stand
      // on the way of the spectrum's middle, half a metre apart, so the lines
      // lie 64 mm wide on a card 10 cm wide.
      id: "gases",
      chosen: "lamp",
      parts: [
        part("lamp", "gasLamp", hole(-6), hole(5)),
        part("slit", "slit", hole(-4), hole(5), 0, { width: 500e-6, size: 50.8e-3 }),
        part("lens", "lens", hole(0), hole(5), 0, { focal: 0.1 }),
        part("prism", "prism", hole(2), hole(5) - 0.007, -40 * DEG),
        part("lens2", "lens", 0.09, 0.0737, -70.3 * DEG, { focal: 0.5, flip: true }),
        part("card", "screen", 0.2585, -0.397, -70.3 * DEG, { width: 0.1 })
      ]
    },
    {
      // Sugar turns light (doc §17): white light between two polarizers.
      // The sugar turns violet three times as far as red (156° and 46°), so
      // the second polarizer lets some colours through and stops others. At
      // 120° it stops red and orange: what is left is sky blue.
      id: "sugar",
      chosen: "analyser",
      parts: [
        part("lamp", "lamp", hole(-10), AXIS),
        part("polarizer", "polarizer", hole(-7), AXIS, 0, { theta: 90 * DEG }),
        part("tube", "sugarTube", hole(0), AXIS),
        part("analyser", "polarizer", hole(7), AXIS, 0, { theta: 120 * DEG }),
        part("card", "screen", hole(12), AXIS)
      ]
    },
    {
      // Brewster's angle: a red beam on a glass block turned to 56.5°, where
      // N-BK7 reflects no light polarized level (56.6° at this colour). The
      // laser's light is upright: about 15 % of it comes back from each face,
      // to the side card. The plate at 45° makes it level, and both
      // reflections go out. The polarizer first takes out the 1/500 of the
      // laser's light that is polarized the other way: a card shows even that.
      id: "brewster",
      chosen: "plate",
      parts: [
        part("laser", "hene", hole(-16), AXIS),
        part("polarizer", "polarizer", hole(-9), AXIS, 0, { theta: 90 * DEG }),
        part("plate", "halfWave", hole(-6), AXIS),
        part("block", "glassBlock", hole(0), AXIS, 56.5 * DEG),
        part("side", "screen", hole(0) + 0.07, AXIS - 0.19, -67 * DEG, { width: 0.1 }),
        part("card", "screen", hole(10), AXIS),
        part("stop", "block", -0.0177, 0.1703, 113 * DEG)      // what goes round inside the glass and out at its end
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
    {
      // A lens makes an image: lamp light through the letter F, and a 100 mm
      // lens 150 mm behind it. On the screen, 300 mm behind the lens, the F
      // is twice as large, upside down and left to right, and sharp only
      // there: 1/f = 1/a + 1/b. The plate is wide, to stop the lamp's light
      // round it.
      id: "lensImage",
      chosen: "card",
      parts: [
        part("lamp", "lamp", hole(-9), AXIS),
        part("slide", "slide", hole(-6), AXIS, 0, { size: 0.05 }),
        part("lens", "lens", hole(0), AXIS, 0, { focal: 0.1 }),
        part("card", "screen", hole(12), AXIS)
      ]
    },
    {
      // Calcite shows every thing twice: the image of `lensImage` with the
      // crystal behind the slide. The polarizer at 0° or 90° leaves one F.
      id: "calcite",
      chosen: "polarizer",
      parts: [
        part("lamp", "lamp", hole(-9), AXIS),
        part("slide", "slide", hole(-6), AXIS, 0, { size: 0.05 }),
        part("crystal", "calcite", hole(-4), AXIS),
        part("lens", "lens", hole(0), AXIS, 0, { focal: 0.1, size: 0.05 }),
        part("polarizer", "polarizer", hole(4), AXIS, 0, { theta: 45 * DEG, size: 0.05 }),
        part("card", "screen", hole(12), AXIS)
      ]
    },
    {
      // Young's double slit with one photon at a time: each leaves one dot
      // on the camera, and the dots draw the stripes. The lens right behind
      // the slits spreads the light up and down over the 13.3 mm sensor;
      // the stripes are λB/d = 1.93 mm apart (B = 764 mm, §16 of
      // docs/playground-physics.md). Of 300 photons a second about 35 leave
      // a dot.
      id: "photonSlit",
      chosen: "camera",
      parts: [
        part("source", "photonSource", hole(-12), AXIS),
        part("slits", "slit", hole(-8), AXIS, 0, { shape: "double", width: 50e-6, separation: 250e-6 }),
        part("lens", "lens", hole(-7), AXIS, 0, { focal: -0.05 }),
        part("camera", "photonCamera", hole(13), AXIS)
      ],
      // Settings that are the page's own, not the engine's, by part id.
      pages: { source: { rate: 300 } }
    },
    {
      // Entangled photons: one pair at a time, a polarizer and a photon
      // detector on each side. Both polarizers stand the same way, so equal
      // angles on their cards are parallel axes (doc §16): both click with
      // the chance ½cos² of the angle between them, times 0.79² for what the
      // polarizers themselves take.
      id: "entangled",
      chosen: "source",
      parts: [
        part("source", "pairSource", hole(4), AXIS),
        part("polarizer1", "polarizer", hole(10), AXIS, 0, { theta: 0 }),
        part("detector1", "photonDetector", hole(16), AXIS),
        part("polarizer2", "polarizer", hole(-2), AXIS, 0, { theta: 0 }),
        part("detector2", "photonDetector", hole(-8), AXIS, 180 * DEG)
      ],
      pages: { source: { rate: 20 } }
    },
    {
      // The quantum eraser. To the right, one photon of each pair goes
      // through a Michelson interferometer with equal arms onto the photon
      // camera; one mirror is turned by 0.055° and a lens spreads the light,
      // which makes stripes about 3.2 mm apart. The λ/4 plate, passed twice, turns the polarization of that
      // arm's light over (h to v), so the way taken could be read from it: no
      // stripes, whatever is done to the partner. A polarizer at 45° before
      // the partner's detector makes that impossible to read for the pairs it
      // lets through: their dots alone draw stripes.
      id: "eraser",
      chosen: "camera",
      parts: [
        part("source", "pairSource", hole(2), AXIS),
        part("cube", "bsCube", hole(9), AXIS),
        part("plate", "quarterWave", hole(12), AXIS, 0, { theta: 45 * DEG }),
        part("mirror1", "mirror", hole(15), AXIS, 180 * DEG),
        part("mirror2", "mirror", hole(9), hole(6), -89.945 * DEG),
        part("lens", "lens", hole(9), hole(-2), -90 * DEG, { focal: -0.03 }),
        part("camera", "photonCamera", hole(9), hole(-12), -90 * DEG),
        part("polarizer", "polarizer", hole(-4), AXIS, 0, { theta: 45 * DEG }),
        part("detector", "photonDetector", hole(-9), AXIS, 180 * DEG)
      ],
      pages: { source: { rate: 300 } }
    },
    {
      // Four lasers built from their parts, side by side, from the back of
      // the table to its front. All are dark until their pumps are turned on.
      id: "lasers",
      parts: [].concat(rubyByLamp(hole(17)), rubyByLaser(hole(7)), heliumNeon(hole(-3)), neodymium(hole(-13))),
      notes: [
        note("rubyByLamp", 0.49, hole(17), 3, "large", "yellow"),
        note("rubyByLaser", 0.49, hole(7), -2, "large", "pink"),
        note("heliumNeon", 0.49, hole(-3), 2, "large", "blue"),
        note("neodymium", 0.24, -0.41, -3, "large", "green")
      ]
    },
    {
      // Infrared becomes green: about 70 mW of 11 W. A hole nearer or
      // farther the crystal is out of the focus, and far less is made.
      id: "green",
      chosen: "crystal",
      parts: greenLaser()
    }
  ];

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
