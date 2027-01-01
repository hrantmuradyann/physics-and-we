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
import { BEAM_HEIGHT, cylinderX, cylinderY, box, ringX, SOCKET_HEIGHT, socket } from "./shapes.js";

export const BUILDERS = {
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
    group.add(box(0.074, 2 * half - 0.014, 2 * half - 0.0024, kit.anodized, 0.106, y, 0));      // dark between the fins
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

export const GROWS = [];

// make: { standard(colour, metalness, roughness), glass(colour, opacity),
//         lit(colour), glowing(colour, opacity) }
export function materials(make) {
  return {
    coolBody: make.standard(FINISHES.coolBody, 0.1, 0.55)
  };
}
