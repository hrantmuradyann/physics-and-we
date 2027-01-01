// More of the playground's parts as 3D models: glass, colours and polarization.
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
import {
  BEAM_HEIGHT, INCH, cylinderX, cylinderY, box, postAssembly, ringMount, mesh, kinematicMount, MOUNT_POST, powerButton, emissionLamp, SOCKET_HEIGHT, socket
} from "./shapes.js";

const LAMP_TUBE = -0.076;      // m: where the gas lamp's discharge tube stands
const UP = [0, 1, 0];

export const BUILDERS = {
  gasLamp: function (kit) {
    // An upright glass tube of gas with a metal cap at each end, as in
    // schools' spectrum tubes: wide at the ends, thin in the middle, where it
    // glows brightest. Its middle stands in a block, behind a collimating
    // lens like the white lamp's (the engine's parts.js HOUSINGS).
    const group = new THREE.Group();
    const y = BEAM_HEIGHT;
    group.add(cylinderX(0.0153, 0.06, kit.anodized, -0.03, y, 0));
    group.add(cylinderX(0.0158, 0.01, kit.anodizedEdge, -0.005, y, 0));
    group.add(cylinderX(0.012, 0.002, kit.glass, 0.0005, y, 0));                        // the lens
    group.add(box(0.032, 0.036, 0.032, kit.anodizedEdge, LAMP_TUBE, y, 0));             // the block
    group.add(cylinderX(0.0045, 0.008, kit.rubber, -0.096, y, 0, 16));                  // its cable's strain relief
    // The gas's light: bright pieces, each in a paler, wider halo.
    const bright = [cylinderY(0.0016, 0.1, kit.hydrogenGlow, LAMP_TUBE, y - 0.05, 0, 20)]; // the thin middle
    const pale = [];
    for (const side of [-1, 1]) {
      const end = y + side * 0.06;                                                      // the middle of a wide end
      group.add(cylinderY(0.003, 0.03, kit.glass, LAMP_TUBE, y + side * 0.033 - 0.015, 0, 20));
      group.add(cylinderY(0.008, 0.026, kit.glass, LAMP_TUBE, end - 0.013, 0, 28));
      group.add(cylinderY(0.0045, 0.006, kit.silver, LAMP_TUBE, end + side * 0.016 - 0.003, 0, 20));
      bright.push(cylinderY(0.0068, 0.024, kit.hydrogenGlow, LAMP_TUBE, end - 0.012, 0, 28));
      pale.push(cylinderY(0.0062, 0.03, kit.hydrogenHalo, LAMP_TUBE, y + side * 0.033 - 0.015, 0, 20));
      pale.push(cylinderY(0.0125, 0.034, kit.hydrogenHalo, LAMP_TUBE, end - 0.017, 0, 28));
    }
    const glow = new THREE.Group();
    bright.concat(pale).forEach(function (piece) { glow.add(piece); });
    group.add(glow);
    const post = postAssembly(kit, y - 0.0153);
    post.position.x = -0.022;
    group.add(post);
    group.userData.handles = {
      glows: [glow],
      // The gas's own colour.
      show: function (s) {
        if (kit[s.gas + "Glow"]) {
          bright.forEach(function (piece) { piece.material = kit[s.gas + "Glow"]; });
          pale.forEach(function (piece) { piece.material = kit[s.gas + "Halo"]; });
        }
        return false;
      }
    };
    return group;
  },

  colourFilter: function (kit) {
    // A disc of coloured glass in a ring mount, like the ND filter.
    const group = ringMount(kit, BEAM_HEIGHT);
    const disc = cylinderX(INCH / 2 - 0.001, 0.002, kit.redFilter, 0, BEAM_HEIGHT, 0);
    group.add(disc);
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.023));
    group.userData.handles = {
      show: function (s) {
        if (kit[s.colour + "Filter"]) disc.material = kit[s.colour + "Filter"];
        return false;
      }
    };
    return group;
  },

  curvedMirror: function (kit) {
    // The mirror's mount round a mirror with a curved face. The whole head
    // grows with `size` (GROWS), so the curve is made k times tighter in it.
    const group = kinematicMount(kit, null, 0, BEAM_HEIGHT);
    const mirror = mesh(curvedFace(0.2), kit.mirror);
    mirror.position.y = BEAM_HEIGHT;
    group.add(mirror);
    const post = postAssembly(kit, BEAM_HEIGHT - 0.023);
    post.position.x = MOUNT_POST;
    group.add(post);
    group.userData.handles = {
      show: function (s) {
        mirror.geometry.dispose();
        mirror.geometry = curvedFace(2 * s.focal * INCH / (s.size || INCH));
        return false;
      }
    };
    return group;
  },

  glassBlock: function (kit) {
    // A polished block, 40 × 80 mm and 50 mm high, on a round table.
    const group = glassTable(kit, 0.047, BEAM_HEIGHT - 0.025);
    group.add(box(0.04, 0.05, 0.08, kit.thickGlass, 0, BEAM_HEIGHT, 0));
    return group;
  },

  rightPrism: function (kit) {
    // 25 mm legs, 25 mm high, on a round table; a clamp on a square bar
    // outside its right angle holds it down from above.
    const half = 0.0125;
    const group = glassTable(kit, 0.032, BEAM_HEIGHT - half);
    const corners = new THREE.Shape([new THREE.Vector2(-half, -half), new THREE.Vector2(half, half), new THREE.Vector2(-half, half)]);
    const geometry = new THREE.ExtrudeGeometry(corners, { depth: 2 * half, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);             // the triangle lies flat, the prism stands up
    const prism = mesh(geometry, kit.thickGlass);
    prism.position.y = BEAM_HEIGHT - half;
    group.add(prism);
    const top = BEAM_HEIGHT + half;
    group.add(box(0.005, 0.05, 0.005, kit.steel, -0.018, BEAM_HEIGHT + 0.0125, -0.018));
    const arm = box(0.024, 0.005, 0.007, kit.anodized, -0.0115, top + 0.016, -0.0115);
    arm.rotation.y = -Math.PI / 4;              // from the bar to the prism's middle
    group.add(arm);
    group.add(cylinderY(0.0018, 0.019, kit.steel, -0.005, top + 0.002, -0.005, 16));
    group.add(cylinderY(0.0035, 0.002, kit.rubber, -0.005, top, -0.005, 20));          // its soft foot
    group.add(cylinderY(0.0045, 0.005, kit.anodizedEdge, -0.005, top + 0.021, -0.005, 20));
    return group;
  },

  spectrometer: function (kit) {
    // Only its small input stands in the beam: a lens that puts the light in
    // a fibre, which takes it to the spectrometer's box on the table (BOXES).
    const group = new THREE.Group();
    const y = BEAM_HEIGHT;
    group.add(cylinderX(0.011, 0.025, kit.anodized, 0.0125, y, 0));
    group.add(cylinderX(0.0113, 0.004, kit.silver, 0.019, y, 0, 24));                   // a knurled ring
    group.add(cylinderX(0.005, 0.001, kit.sensor, -0.0002, y, 0));                      // the lens
    group.add(cylinderX(0.0035, 0.009, kit.silver, 0.0295, y, 0, 16));                  // the fibre's connector
    group.add(cylinderX(0.0025, 0.007, kit.fibre, 0.0375, y, 0, 12));                   // and its boot
    group.add(box(0.014, 0.008, 0.012, kit.anodized, 0.0125, y - 0.0145, 0));
    const post = postAssembly(kit, y - 0.0185);
    post.position.x = 0.0125;
    group.add(post);
    return group;
  }
};

// A curved mirror's glass, 1 inch wide, for a radius of its curve in m
// (below 0 it bulges): its face in the middle at x = 0, its flat back 6 mm
// behind.
function curvedFace(radius) {
  const points = [];
  for (let i = 0; i <= 24; i += 1) {
    const r = INCH / 2 * i / 24;
    points.push(new THREE.Vector2(r, Math.sign(radius) * (Math.abs(radius) - Math.sqrt(radius * radius - r * r))));
  }
  points.push(new THREE.Vector2(INCH / 2, -0.006), new THREE.Vector2(0, -0.006));
  const geometry = new THREE.LatheGeometry(points, 64);
  geometry.rotateZ(-Math.PI / 2);               // the lathe's axis (y) along x
  return geometry;
}

// A small round table on a post for glass that stands free, its top at `top`.
function glassTable(kit, radius, top) {
  const group = new THREE.Group();
  group.add(cylinderY(radius, 0.006, kit.anodized, 0, top - 0.006, 0, 64));
  group.add(cylinderY(0.012, 0.005, kit.anodizedEdge, 0, top - 0.011, 0, 32));
  group.add(postAssembly(kit, top - 0.011, Math.min(0.05, top - 0.0245)));
  return group;
}

// The gas lamp's high-voltage supply: vents, the on button, a warning label.
function gasSupply(kit) {
  const group = new THREE.Group();
  const handles = { lights: [] };
  const top = 0.045;
  group.add(box(0.12, top - 0.003, 0.085, kit.supply, 0, (top - 0.003) / 2, 0));
  group.add(box(0.116, 0.003, 0.081, kit.anodizedEdge, 0, top - 0.0015, 0));
  group.add(box(0.036, 0.001, 0.016, kit.warningLabel, -0.03, top + 0.0005, 0.024));
  for (let i = 0; i < 4; i += 1) group.add(box(0.08, 0.003, 0.001, kit.aperture, 0, 0.013 + i * 0.007, 0.043));
  powerButton(kit, handles, 0.026, top, 0.014, 0.011).forEach(function (piece) { group.add(piece); });
  group.add(emissionLamp(kit, handles, 0.026, top, -0.02));
  group.add(socket(kit, -0.042, top, -0.024));
  group.userData.handles = handles;
  return group;
}

// The spectrometer: a flat box, its display on top (handles.display, drawn
// by page.js with spectrum.js), the fibre's port beyond it, so the fibre
// never crosses the picture.
function spectrometerBox(kit) {
  const group = new THREE.Group();
  group.add(box(0.21, 0.024, 0.16, kit.anodizedEdge, 0, 0.012, 0));
  const display = box(0.196, 0.001, 0.12, kit.display, 0, 0.0245, 0.012);
  group.add(display);
  group.add(socket(kit, -0.075, 0.024, -0.066));
  group.userData.handles = { display: display };
  return group;
}

export const BOXES = {
  gasLamp: Object.freeze({
    offset: { x: -0.17, y: -0.12, angle: 0 },
    part: { at: [-0.1, BEAM_HEIGHT, 0], dir: [-1, 0, 0] },
    box: { at: [-0.042, 0.045 + SOCKET_HEIGHT, -0.024], dir: UP }, top: 0.045,
    length: 0.8, radius: 0.0025, jacket: "rubber", build: gasSupply
  }),
  spectrometer: Object.freeze({
    offset: { x: 0.06, y: -0.16, angle: 0 },
    part: { at: [0.041, BEAM_HEIGHT, 0], dir: [1, 0, 0] },
    box: { at: [-0.075, 0.024 + SOCKET_HEIGHT, -0.066], dir: UP }, top: 0.025,
    length: 1.0, radius: 0.0015, jacket: "fibre", build: spectrometerBox
  })
};

export const GROWS = ["colourFilter", "curvedMirror"];

// make: { standard(colour, metalness, roughness), glass(colour, opacity),
//         lit(colour), glowing(colour, opacity) }
export function materials(make) {
  // The glows cover what is behind them, as the helium-neon tube's does:
  // added to the bright table they would turn white.
  const glow = function (colour, opacity) {
    return new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: opacity, depthWrite: false });
  };
  const made = { thickGlass: make.glass(FINISHES.thickGlass, 0.5) };     // the block's and the right-angle prism's
  Object.keys(FINISHES.gases).forEach(function (gas) {
    made[gas + "Glow"] = glow(FINISHES.gases[gas], 0.85);             // hydrogenGlow, heliumGlow, …
    made[gas + "Halo"] = glow(FINISHES.gases[gas], 0.3);
  });
  Object.keys(FINISHES.filters).forEach(function (colour) {
    made[colour + "Filter"] = make.glass(FINISHES.filters[colour], 0.8);  // redFilter, …
  });
  return made;
}
