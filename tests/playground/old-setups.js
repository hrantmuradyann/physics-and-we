/* Tables that were ready setups until the owner took them off the page
   (2027-01-02). The tests still use them, to check the gas lamp, the sugar
   tube, the calcite, the photon camera and the entangled photons at work.
   Each as in js/playground/engine/setups.js. */
"use strict";

const DEG = Math.PI / 180;
const hole = (i) => (i + 0.5) * 0.025;
const AXIS = hole(0);

function part(id, kind, x, y, angle, settings) {
  const made = { id, kind, x, y, angle: angle || 0 };
  if (settings) made.settings = settings;
  return made;
}

const LIST = [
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
  }
];

function oldSetup(id) { return LIST.find((one) => one.id === id); }

module.exports = { oldSetup };
