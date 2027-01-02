// More of the playground's parts as 3D models: waves and single photons.
//
// An ES module, read by models.js, which builds these parts like its own:
//   BUILDERS   part id → function (kit) → a THREE.Group (models.js says how
//              it stands: y = 0 the table, the optic at BEAM_HEIGHT, x = 0)
//   BOXES      part id → its box on the table, like models.js's SATELLITES
//   GROWS      the ids of the round parts whose whole head grows with `size`
//   materials  the materials only these parts need, added to the kit;
//              their colours come from finishes.js
//
// A part that shows a setting puts a function in its group's
// userData.handles.show: it gets the settings, and returns true when the
// part's size changed.

import * as THREE from "three";
import { FINISHES } from "./finishes.js";
import { BEAM_HEIGHT, INCH, cylinderX, cylinderY, box, ringX, ringMount, postAssembly, SOCKET_HEIGHT, socket } from "./shapes.js";

// The slide's letter (m), the engine's LETTER (parts.js): each box's middle
// across (the engine's left, +, is −z here) and up, its width and height.
const LETTER = [
  { z: -0.0014, y: 0, wide: 0.0012, high: 0.006 },
  { z: 0.0006, y: 0.0024, wide: 0.0028, high: 0.0012 },
  { z: 0.0002, y: 0, wide: 0.002, high: 0.0012 }
];

export const BUILDERS = {
  slide: function (kit) {
    // A black plate in a plain ring, a letter F cut out of it. The letter is
    // drawn in white right through the plate, as the slits are, so it can
    // be read from both sides (from behind it is turned round).
    const group = ringMount(kit, BEAM_HEIGHT);
    const plate = cylinderX(INCH / 2 - 0.001, 0.0005, kit.aperture, 0.0005, BEAM_HEIGHT, 0);
    plate.userData.hasOpening = true;
    plate.userData.opening = false;
    group.add(plate);
    const letter = new THREE.Group();
    letter.position.set(0.0005, BEAM_HEIGHT, 0);
    LETTER.forEach(function (one) {
      const piece = box(0.0014, one.high, one.wide, kit.card, 0, one.y, one.z);
      piece.userData.hasOpening = true;
      piece.userData.opening = true;
      letter.add(piece);
    });
    group.add(letter);
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.023));
    group.userData.fromFront = true;        // on its tile
    group.userData.handles = {
      // A bigger plate has the same letter: it does not grow with the head.
      show: function (settings) {
        const k = (settings.size || INCH) / INCH;
        letter.scale.set(1, 1 / k, 1 / k);
        return false;
      }
    };
    return group;
  },

  pairSource: function (kit) {
    // A tube with a window at each end and a glass middle, where the crystal
    // is seen: it shines violet while the source is on (handles.glows). Its
    // ultraviolet light comes in a fibre from the box (models.js SATELLITES).
    const group = new THREE.Group();
    const y = BEAM_HEIGHT;
    for (const side of [-1, 1]) {
      group.add(cylinderX(0.0135, 0.023, kit.anodized, side * 0.022, y, 0));
      group.add(cylinderX(0.014, 0.004, kit.silver, side * 0.0325, y, 0));
      group.add(cylinderX(0.014, 0.003, kit.anodizedEdge, side * 0.012, y, 0));
      group.add(cylinderX(0.006, 0.001, kit.glass, side * 0.0347, y, 0, 24));          // a window
    }
    group.add(cylinderX(0.0128, 0.022, kit.glass, 0, y, 0));
    group.add(box(0.012, 0.009, 0.009, kit.quartz, 0, y, 0));                          // the crystal
    const glow = new THREE.Group();
    glow.add(cylinderX(0.0018, 0.02, kit.pairGlow, 0, y, 0, 16));
    glow.add(cylinderX(0.0055, 0.016, kit.pairHalo, 0, y, 0, 24));
    group.add(glow);
    group.add(cylinderY(0.004, 0.012, kit.singleMode, 0.022, y - 0.025, 0, 16));       // the fibre's end
    const post = postAssembly(kit, y - 0.0138);
    group.add(post);
    group.userData.handles = { glows: [glow] };
    return group;
  },

  photonCamera: function (kit) {
    // A camera for single photons, as big as real ones are: its sensor is
    // cooled far below freezing, so a pale housing of 10 × 10 × 15 cm holds
    // the cooler, with fins on its sides and a fan at its back. The square
    // sensor stands at x = 0 behind a short tube, towards the light (which
    // comes along +x); a solid pillar carries it all.
    const group = new THREE.Group();
    const y = BEAM_HEIGHT;
    const half = 0.05;
    const length = 0.15;
    group.add(box(0.012, 2 * half, 2 * half, kit.anodized, 0.006, y, 0));                       // the front plate
    group.add(box(0.056, 2 * half - 0.006, 2 * half, kit.coolBody, 0.04, y, 0));
    group.add(box(length - 0.068, 2 * half - 0.006, 2 * half - 0.006, kit.coolBody, 0.109, y, 0));
    group.add(box(0.074, 2 * half - 0.0164, 2 * half - 0.0024, kit.anodized, 0.106, y, 0));      // dark between the fins
    group.add(box(0.006, 2 * half - 0.006, 2 * half, kit.coolBody, length - 0.003, y, 0));
    for (let i = 0; i < 9; i += 1) {
      group.add(box(0.004, 2 * half - 0.014, 2 * half, kit.coolBody, 0.072 + i * 0.008, y, 0));
    }
    group.add(ringX(0.034, 0.008, 0.002, kit.aperture, length, y));                              // the fan
    group.add(ringX(0.02, 0.014, 0.012, kit.silver, -0.006, y));                                // the tube
    group.add(cylinderX(0.014, 0.0006, kit.aperture, -0.0001, y, 0));                           // dark inside it
    group.add(box(0.0008, 0.0133, 0.0133, kit.sensor, -0.0006, y, 0));                          // the sensor
    group.add(cylinderX(0.006, 0.018, kit.rubber, length + 0.009, y, 0, 20));                   // its cable's strain relief
    group.add(box(0.1, 0.01, 0.07, kit.anodized, 0.075, 0.005, 0));
    group.add(cylinderY(0.019, y - half - 0.01, kit.steel, 0.075, 0.01, 0));
    return group;
  }
};

// The photon camera's monitor, lying on the table like the ordinary
// camera's, but square like its sensor: 16 × 16 cm of picture.
function squareMonitor(kit) {
  const group = new THREE.Group();
  group.add(box(0.18, 0.012, 0.2, kit.anodizedEdge, 0, 0.006, 0));
  const display = box(0.16, 0.001, 0.16, kit.display, 0, 0.0125, 0.01);
  group.add(display);
  group.add(socket(kit, 0.06, 0.012, -0.086));
  group.userData.handles = { display: display };
  return group;
}

export const BOXES = {
  photonCamera: Object.freeze({
    offset: { x: 0.08, y: -0.19, angle: 0 },
    part: { at: [0.168, BEAM_HEIGHT, 0], dir: [1, 0, 0] },
    box: { at: [0.06, 0.012 + SOCKET_HEIGHT, -0.086], dir: [0, 1, 0] }, top: 0.013,
    length: 0.7, radius: 0.003, jacket: "rubber", build: squareMonitor
  })
};

export const GROWS = ["slide"];

// make: { standard(colour, metalness, roughness), glass(colour, opacity),
//         lit(colour), glowing(colour, opacity) }
export function materials(make) {
  const glow = function (opacity) {
    return new THREE.MeshBasicMaterial({ color: FINISHES.pairGlow, transparent: true, opacity: opacity, depthWrite: false });
  };
  return {
    coolBody: make.standard(FINISHES.coolBody, 0.1, 0.55),
    pairGlow: glow(0.95),
    pairHalo: glow(0.35)
  };
}
