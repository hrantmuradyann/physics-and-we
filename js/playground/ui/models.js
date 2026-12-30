// The optics playground's parts as 3D models (stage P2; docs/playground-plan.md).
//
// An ES module. Every part is made from simple shapes (cylinders, boxes,
// rings, extrusions) at roughly the size of the real lab hardware it is
// modelled on (docs/playground-physics.md §11), in metres:
//
//   const kit = createKit();             // the shared materials, made once
//   const group = buildPart("mirror", kit);
//   ...
//   disposeKit(kit);                     // with the scene
//   updatePart(group, "lens", { focal: -0.05, flip: true });   // a part's settings, seen (stage P6)
//   const supply = buildBox("hene", kit);  // a part's box on the table (stage P7: SATELLITES)
//   updatePart(supply, "hene", { on: false });                 // its button and lamp, dark
//
// Each group stands on the table: y = 0 is the table top, the optic's
// centre is at (0, BEAM_HEIGHT, 0) and its beam runs along +x. Every
// mesh of a part carries userData.partId, so a click can find its part.
// Colours: only from finishes.js.

import * as THREE from "three";
import { FINISHES } from "./finishes.js";

export const BEAM_HEIGHT = 0.1;

export const PART_IDS = Object.freeze([
  "hene", "green", "violet", "lamp", "photonSource",
  "mirror", "stageMirror", "bsPlate", "bsCube", "pbs",
  "polarizer", "halfWave", "quarterWave",
  "lens", "iris", "slit", "nd",
  "prism", "grating",
  "screen", "meter", "camera", "photonDetector", "block"
]);

const INCH = 0.0254;

// The viewing screen's white card, in the part's frame (m): across the
// beam ±halfWidth (the engine's screen face, parts.js), from bottom to top
// about the beam height, halfThickness either side of x = 0. The page
// draws the light's picture over exactly this (scene.js).
export const SCREEN_CARD = Object.freeze({ halfWidth: 0.03, bottom: -0.0325, top: 0.0425, halfThickness: 0.00075 });

// N-BK7 at 587.6 nm, as js/playground/engine/parts.js makes its lenses:
// R = |f|(n − 1).
const LENS_INDEX = 1.5168;

// ----- Materials -----

export function createKit() {
  const standard = function (colour, metalness, roughness) {
    return new THREE.MeshStandardMaterial({ color: colour, metalness: metalness, roughness: roughness });
  };
  const glass = function (colour, opacity) {
    return new THREE.MeshStandardMaterial({
      color: colour, metalness: 0, roughness: 0.08, transparent: true, opacity: opacity, depthWrite: false
    });
  };
  const lit = function (colour) {
    return new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 1.2, roughness: 0.4 });
  };
  const scale = makeScaleTexture();
  return {
    anodized: standard(FINISHES.anodized, 0.35, 0.55),     // black anodized aluminium
    anodizedEdge: standard(FINISHES.anodizedEdge, 0.4, 0.5),
    blackOxide: standard(FINISHES.blackOxide, 0.5, 0.45),  // cap screws, set screws
    rubber: standard(FINISHES.rubber, 0, 0.9),             // cables
    steel: standard(FINISHES.postSteel, 0.8, 0.35),        // posts
    silver: standard(FINISHES.silver, 0.85, 0.3),          // micrometers, bezels
    brass: standard(FINISHES.brass, 0.8, 0.35),            // adjuster tips
    laserBody: standard(FINISHES.laserBody, 0.1, 0.28),     // black gloss paint
    warningLabel: standard(FINISHES.warningLabel, 0, 0.55),
    label: standard(FINISHES.label, 0, 0.6),
    irisBlade: standard(FINISHES.irisBlade, 0.85, 0.24),
    lampBody: standard(FINISHES.lampBody, 0.25, 0.6),
    mirror: standard(FINISHES.mirrorCoat, 1, 0.08),
    halfMirror: glass(FINISHES.halfMirrorCoat, 0.7),
    glass: glass(FINISHES.glass, 0.35),
    polarizerGlass: glass(FINISHES.polarizerGlass, 0.75),
    ndGlass: glass(FINISHES.ndGlass, 0.85),
    quartz: glass(FINISHES.quartz, 0.3),
    cubeGlass: glass(FINISHES.glass, 0.4),
    pbsCoat: glass(FINISHES.pbsCoat, 0.5),
    grating: glass(FINISHES.grating, 0.55),
    foil: standard(FINISHES.foil, 0.6, 0.5),
    card: standard(FINISHES.card, 0, 0.85),
    display: standard(FINISHES.display, 0.2, 0.35),
    sensor: standard(FINISHES.sensor, 0.4, 0.3),
    aperture: standard(FINISHES.aperture, 0, 1),           // a dark opening
    scale: new THREE.MeshStandardMaterial({ map: scale, metalness: 0.3, roughness: 0.6 }),
    mark: standard(FINISHES.engraving, 0, 0.6),            // a rotation mount's index
    fibre: standard(FINISHES.fibre, 0, 0.7),               // the lamp's fibre, in its orange jacket
    singleMode: standard(FINISHES.singleMode, 0, 0.7),     // the photon source's fibre, yellow
    bulbOff: glass(FINISHES.bulbOff, 0.75),                // the photon detector's lamp, dark
    bulbOn: lit(FINISHES.bulbOn),                          // ... and lit: a click, or ordinary light on it
    bulbGlow: new THREE.MeshBasicMaterial({
      color: FINISHES.bulbOn, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending
    }),
    supply: standard(FINISHES.supply, 0.3, 0.55),          // a source's box
    button: standard(FINISHES.button, 0, 0.5),             // its push button's cap
    powerOff: standard(FINISHES.powerOff, 0.1, 0.4),
    powerOn: lit(FINISHES.powerOn),                        // the button's ring, lit while the light is on
    emissionOff: standard(FINISHES.emissionOff, 0.1, 0.4),
    emissionOn: lit(FINISHES.emissionOn),                  // the "light out" lamp beside it
    textures: [scale]
  };
}

export function disposeKit(kit) {
  Object.keys(kit).forEach(function (key) {
    if (kit[key] && kit[key].isMaterial) kit[key].dispose();
  });
  kit.textures.forEach(function (texture) { texture.dispose(); });
}

// The 360° scale of a rotation mount: white ticks every 2°, longer every 10°.
function makeScaleTexture() {
  const size = 256;
  const picture = document.createElement("canvas");
  picture.width = size;
  picture.height = size;
  const c = picture.getContext("2d");
  c.fillStyle = FINISHES.anodized;
  c.fillRect(0, 0, size, size);
  c.strokeStyle = FINISHES.engraving;
  c.lineWidth = 1.2;
  const middle = size / 2;
  for (let degree = 0; degree < 360; degree += 2) {
    const angle = degree * Math.PI / 180;
    const inner = degree % 10 === 0 ? 0.80 : 0.88;
    c.beginPath();
    c.moveTo(middle + Math.cos(angle) * middle * inner, middle + Math.sin(angle) * middle * inner);
    c.lineTo(middle + Math.cos(angle) * middle * 0.97, middle + Math.sin(angle) * middle * 0.97);
    c.stroke();
  }
  const texture = new THREE.CanvasTexture(picture);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ----- Shapes -----

function mesh(geometry, material) {
  return new THREE.Mesh(geometry, material);
}

// A cylinder whose axis runs along x (the beam), centred on (x, y, z).
function cylinderX(radius, length, material, x, y, z, segments) {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments || 40);
  geometry.rotateZ(Math.PI / 2);
  const m = mesh(geometry, material);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}

// A band round part of a cylinder along x (a label on a tube): its angle
// from +z (towards the viewer) round to +y (up), in rad.
function bandX(radius, length, from, span, material, x, y) {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 32, 1, true, from, span);
  geometry.rotateZ(Math.PI / 2);
  const m = mesh(geometry, material);
  m.position.set(x || 0, y || 0, 0);
  return m;
}

// An upright cylinder from y = bottom to y = bottom + height.
function cylinderY(radius, height, material, x, bottom, z, segments) {
  const m = mesh(new THREE.CylinderGeometry(radius, radius, height, segments || 32), material);
  m.position.set(x || 0, (bottom || 0) + height / 2, z || 0);
  return m;
}

// A cylinder along z (sideways to the beam).
function cylinderZ(radius, length, material, x, y, z, segments) {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments || 24);
  geometry.rotateX(Math.PI / 2);
  const m = mesh(geometry, material);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}

function box(sizeX, sizeY, sizeZ, material, x, y, z) {
  const m = mesh(new THREE.BoxGeometry(sizeX, sizeY, sizeZ), material);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}

// A flat ring (or a plate with a round hole) facing along x, centred on (x, y, 0).
function ringX(outer, inner, thickness, material, x, y, square) {
  const shape = new THREE.Shape();
  if (square) {
    shape.moveTo(-outer, -outer);
    shape.lineTo(outer, -outer);
    shape.lineTo(outer, outer);
    shape.lineTo(-outer, outer);
    shape.lineTo(-outer, -outer);
  } else {
    shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  }
  if (inner > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 40 });
  geometry.translate(0, 0, -thickness / 2);
  geometry.rotateY(Math.PI / 2);          // its face now looks along x
  const m = mesh(geometry, material);
  m.position.set(x || 0, y || 0, 0);
  return m;
}

// A knurled knob: a many-sided cylinder along x.
function knobX(radius, length, material, x, y, z) {
  return cylinderX(radius, length, material, x, y, z, 18);
}

// ----- The hardware every optic stands on -----

// A base with its slot and cap screw, a post holder with its thumbscrew,
// and a stainless post up to `top` (m above the table).
function postAssembly(kit, top, holder) {
  const group = new THREE.Group();
  const baseHeight = 0.0095;
  const holderHeight = holder || 0.05;      // shorter under a big lens's ring
  group.add(box(0.075, baseHeight, INCH, kit.anodized, 0, baseHeight / 2, 0));
  group.add(box(0.05, 0.002, 0.0066, kit.aperture, 0, baseHeight + 0.0005, 0));           // the slot
  group.add(cylinderY(0.0045, 0.0045, kit.blackOxide, 0.02, baseHeight, 0));            // its cap screw
  const holderTop = baseHeight + holderHeight;
  group.userData.post = true;               // a round optic's head grows above it (GROWS)
  group.userData.top = top;
  group.add(cylinderY(0.0095, holderHeight, kit.anodized, 0, baseHeight, 0));
  group.add(cylinderZ(0.002, 0.012, kit.blackOxide, 0, holderTop - 0.012, 0.0145));     // thumbscrew
  group.add(cylinderZ(0.0055, 0.006, kit.anodizedEdge, 0, holderTop - 0.012, 0.0225, 16));
  const foot = Math.max(baseHeight, holderTop - 0.03);      // the post's lower end, inside the holder
  group.add(cylinderY(0.00635, Math.max(0.001, top - foot), kit.steel, 0, foot, 0));
  return group;
}

// A kinematic mount holding a Ø1" optic, as real ones are (the engine's
// parts.js KINEMATIC is its outline): the front plate (x from −9 mm to 0)
// with the optic's face flush with its front at x = 0, where the light
// meets it; a 2 mm gap; the fixed back plate (x from −19 to −11 mm), solid,
// as a mirror lets no light through; the two adjusting screws through it,
// their knobs behind it, and the pivot ball in the gap. The post holds both
// plates (MOUNT_POST: under their middle).
const MOUNT_POST = -0.0095;

function kinematicMount(kit, opticMaterial, opticThickness, y) {
  const group = new THREE.Group();
  const half = 0.019;
  group.add(ringX(half, INCH / 2 + 0.0006, 0.009, kit.anodized, -0.0045, y, true));
  group.add(box(0.008, 2 * half, 2 * half, kit.anodizedEdge, -0.015, y, 0));
  group.add(cylinderX(INCH / 2, opticThickness, opticMaterial, 0.0002 - opticThickness / 2, y, 0));
  for (const [dy, dz] of [[0.013, -0.013], [-0.013, 0.013]]) {
    group.add(cylinderX(0.0016, 0.014, kit.brass, -0.016, y + dy, dz, 12));
    group.add(knobX(0.0055, 0.008, kit.anodized, -0.027, y + dy, dz));
  }
  const pivot = mesh(new THREE.SphereGeometry(0.0016, 16, 12), kit.blackOxide);
  pivot.position.set(-0.01, y - 0.013, -0.013);
  group.add(pivot);
  // The block under both plates, where the post holds them.
  group.add(box(0.019, 0.004, 0.014, kit.anodized, MOUNT_POST, y - half - 0.002, 0));
  return group;
}

// A plain lens mount: a ring round a Ø1" optic, its retaining ring, and a
// boss at the bottom for the post. Its opening is 11.5 mm in radius, as the
// engine's (parts.js ringMount).
function ringMount(kit, y) {
  const group = new THREE.Group();
  group.add(ringX(0.0165, 0.0115, 0.008, kit.anodized, 0, y));
  group.add(ringX(0.0135, 0.0115, 0.002, kit.anodizedEdge, 0.0035, y));
  group.add(box(0.008, 0.008, 0.012, kit.anodized, 0, y - 0.019, 0));
  return group;
}

// A rotation mount with its engraved 360° scale.
// Its inner part turns about the beam (handles.turning, rotation.x = the
// part's angle θ, from h towards v): the scale, the optic and a bright
// mark on the ring where the optic's axis is (at the top for θ = 90°).
function rotationMount(kit, y) {
  const group = new THREE.Group();
  group.add(ringX(0.027, 0.011, 0.012, kit.anodized, 0, y));
  const turning = new THREE.Group();
  turning.position.y = y;
  const face = mesh(new THREE.RingGeometry(INCH / 2, 0.027, 64), kit.scale);
  face.rotation.y = Math.PI / 2;
  face.position.set(0.0061, 0, 0);
  turning.add(face);
  turning.add(box(0.0008, 0.0012, 0.006, kit.mark, 0.0062, 0, -0.022));
  group.add(turning);
  group.userData.handles = { turning: turning };
  group.add(ringX(0.022, 0.011, 0.006, kit.anodizedEdge, 0.009, y));               // the turning ring
  group.add(cylinderZ(0.0018, 0.008, kit.blackOxide, 0.009, y + 0.025, 0, 12));    // its locking screw
  group.add(box(0.012, 0.01, 0.014, kit.anodized, 0, y - 0.03, 0));
  return group;
}

// ----- The parts -----

const GREEN_LENGTH = 0.0728;
const VIOLET_LENGTH = 0.04;

const BUILDERS = {
  hene: function (kit) {
    const group = new THREE.Group();
    const r = 0.0222;
    const length = 0.30;
    group.add(cylinderX(r, length, kit.laserBody, -length / 2, BEAM_HEIGHT, 0));       // the black tube
    group.add(bandX(r + 0.0002, 0.045, -0.2, 1.9, kit.warningLabel, -0.065, BEAM_HEIGHT)); // its warning label
    group.add(bandX(r + 0.0002, 0.025, -0.1, 1.5, kit.label, -0.255, BEAM_HEIGHT));     // and a small white one
    group.add(cylinderX(r + 0.0008, 0.012, kit.anodizedEdge, -0.006, BEAM_HEIGHT, 0));  // the front end
    group.add(cylinderX(0.006, 0.004, kit.aperture, -0.0017, BEAM_HEIGHT, 0));          // the exit hole
    for (let i = 0; i < 4; i += 1) {
      const angle = Math.PI / 4 + i * Math.PI / 2;                                     // four brass screws round it
      group.add(cylinderX(0.0016, 0.001, kit.brass, 0.0005, BEAM_HEIGHT + 0.015 * Math.sin(angle), 0.015 * Math.cos(angle), 12));
    }
    group.add(cylinderX(r + 0.0008, 0.015, kit.anodized, -length + 0.0075, BEAM_HEIGHT, 0));
    group.add(cylinderX(0.005, 0.015, kit.rubber, -length - 0.0075, BEAM_HEIGHT, 0, 16)); // the cable's strain relief
    for (const x of [-0.06, -0.24]) {
      // A V-clamp under the tube on its post.
      group.add(box(0.02, 0.012, 0.05, kit.anodized, x, BEAM_HEIGHT - r - 0.006, 0));
      group.add(box(0.02, 0.016, 0.008, kit.anodized, x, BEAM_HEIGHT - r + 0.008, 0.021));
      group.add(box(0.02, 0.016, 0.008, kit.anodized, x, BEAM_HEIGHT - r + 0.008, -0.021));
      const post = postAssembly(kit, BEAM_HEIGHT - r - 0.012);
      post.position.x = x;
      group.add(post);
    }
    return group;
  },

  green: function (kit) {
    return diodeModule(kit, GREEN_LENGTH);
  },

  violet: function (kit) {
    return diodeModule(kit, VIOLET_LENGTH);
  },

  photonSource: function (kit) {
    // A fibre collimator in a ring mount (stage P10): the photons come out
    // of a single-mode fibre (its yellow jacket) from the source's box on
    // the table (SATELLITES), its lens at the front, x = 0.
    const group = new THREE.Group();
    const mount = ringMount(kit, BEAM_HEIGHT);
    mount.position.x = -0.012;
    group.add(mount);
    group.add(cylinderX(INCH / 2 - 0.001, 0.012, kit.anodizedEdge, -0.012, BEAM_HEIGHT, 0));  // the adapter
    group.add(cylinderX(0.006, 0.03, kit.silver, -0.015, BEAM_HEIGHT, 0, 24));             // the collimator
    group.add(cylinderX(0.004, 0.001, kit.glass, 0.0005, BEAM_HEIGHT, 0, 24));             // its lens
    group.add(cylinderX(0.0035, 0.01, kit.anodizedEdge, -0.035, BEAM_HEIGHT, 0, 16));      // the fibre's connector
    group.add(cylinderX(0.0025, 0.008, kit.singleMode, -0.044, BEAM_HEIGHT, 0, 12));       // its boot
    const post = postAssembly(kit, BEAM_HEIGHT - 0.023);
    post.position.x = -0.012;
    group.add(post);
    return group;
  },

  lamp: function (kit) {
    const group = new THREE.Group();
    // The collimator tube on its post, the fibre's connector at its back
    // (the lamp's housing is its box on the table: SATELLITES).
    group.add(cylinderX(0.0153, 0.0976, kit.anodized, -0.0488, BEAM_HEIGHT, 0));
    group.add(cylinderX(0.0158, 0.01, kit.anodizedEdge, -0.005, BEAM_HEIGHT, 0));
    group.add(cylinderX(0.012, 0.002, kit.glass, 0.0005, BEAM_HEIGHT, 0));
    group.add(cylinderX(0.0045, 0.008, kit.silver, -0.1016, BEAM_HEIGHT, 0, 16));
    const post = postAssembly(kit, BEAM_HEIGHT - 0.0153);
    post.position.x = -0.05;
    group.add(post);
    return group;
  },

  mirror: function (kit) {
    const group = kinematicMount(kit, kit.mirror, 0.006, BEAM_HEIGHT);
    const post = postAssembly(kit, BEAM_HEIGHT - 0.023);
    post.position.x = MOUNT_POST;
    group.add(post);
    return group;
  },

  stageMirror: function (kit) {
    const group = new THREE.Group();
    // A translation stage on the table: base, carriage, micrometer at its side.
    // The carriage, the post and the mirror move with the micrometer
    // (handles.carriage, position.x = −travel: away from the light).
    const top = 0.026;
    const carriage = new THREE.Group();
    group.add(box(0.061, 0.013, 0.061, kit.anodized, 0, 0.0065, 0));
    carriage.add(box(0.061, 0.012, 0.055, kit.anodizedEdge, 0, 0.019, 0));
    group.add(cylinderX(0.005, 0.03, kit.silver, -0.046, 0.013, 0));
    group.add(cylinderX(0.008, 0.025, kit.silver, -0.074, 0.013, 0));
    group.add(knobX(0.0075, 0.012, kit.anodized, -0.093, 0.013, 0));
    for (const [x, z] of [[-0.02, -0.02], [0.02, 0.02], [-0.02, 0.02], [0.02, -0.02]]) {
      carriage.add(cylinderY(0.0025, 0.002, kit.blackOxide, x, top - 0.001, z));
    }
    // The mirror mount on a short post on the carriage.
    carriage.add(cylinderY(0.00635, BEAM_HEIGHT - 0.023 - top, kit.steel, MOUNT_POST, top, 0));
    carriage.add(kinematicMount(kit, kit.mirror, 0.006, BEAM_HEIGHT));
    group.add(carriage);
    group.userData.handles = { carriage: carriage };
    return group;
  },

  bsPlate: function (kit) {
    // The coated plate (its coating at x = 0, where the light meets it) in
    // a ring no deeper than the glass, open on both sides: light crosses it
    // at 45° without touching the metal (the engine's parts.js PLATE).
    const group = new THREE.Group();
    const middle = -0.0025;
    const y = BEAM_HEIGHT;
    group.add(ringX(0.0165, INCH / 2, 0.006, kit.anodized, middle, y));
    group.add(ringX(0.0145, INCH / 2, 0.0004, kit.anodizedEdge, 0.0006, y));   // holds the glass in
    group.add(cylinderX(INCH / 2, 0.005, kit.halfMirror, middle, y, 0));
    group.add(cylinderY(0.0016, 0.004, kit.brass, middle, y + 0.0155, 0));     // its locking screw, on top
    group.add(box(0.006, 0.008, 0.012, kit.anodized, middle, y - 0.019, 0));   // the boss on the post
    const post = postAssembly(kit, y - 0.023);
    post.position.x = middle;
    group.add(post);
    group.userData.sameDepth = true;                                           // a wider plate is no thicker
    return group;
  },

  bsCube: function (kit) {
    return cube(kit, kit.halfMirror);
  },

  pbs: function (kit) {
    return cube(kit, kit.pbsCoat);
  },

  polarizer: function (kit) {
    return rotationOptic(kit, kit.polarizerGlass);
  },

  halfWave: function (kit) {
    return rotationOptic(kit, kit.quartz);
  },

  quarterWave: function (kit) {
    return rotationOptic(kit, kit.quartz);
  },

  lens: function (kit) {
    const group = new THREE.Group();
    const settings = { focal: 0.1, size: INCH, flip: false };
    const assembly = lensAssembly(kit, settings);
    group.add(assembly);
    group.userData.handles = { lens: assembly, kit: kit };
    return group;
  },

  iris: function (kit) {
    const group = new THREE.Group();
    group.add(ringX(0.02185, 0.0125, 0.0066, kit.anodized, 0, BEAM_HEIGHT));
    const blades = irisBlades(kit, 0.008);
    blades.position.y = BEAM_HEIGHT;
    group.add(blades);
    group.userData.handles = { iris: blades };
    // The lever that opens and closes it.
    const lever = box(0.003, 0.012, 0.003, kit.anodizedEdge, 0.004, BEAM_HEIGHT + 0.026, 0);
    lever.rotation.x = 0.5;
    group.add(lever);
    group.add(cylinderX(0.002, 0.003, kit.anodizedEdge, 0.005, BEAM_HEIGHT + 0.031, -0.003, 12));
    group.add(box(0.006, 0.008, 0.012, kit.anodized, 0, BEAM_HEIGHT - 0.025, 0));
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.029));
    return group;
  },

  slit: function (kit) {
    const group = ringMount(kit, BEAM_HEIGHT);
    const foil = cylinderX(INCH / 2 - 0.001, 0.0005, kit.foil, 0.0005, BEAM_HEIGHT, 0);
    const line = box(0.0008, 0.006, 0.0006, kit.card, 0.0012, BEAM_HEIGHT, 0);          // the slit, seen as a light line
    const dot = cylinderX(0.0005, 0.0008, kit.card, 0.0012, BEAM_HEIGHT, 0, 16);       // or the pinhole
    dot.visible = false;
    // The opening itself is too fine to cut into the foil: the foil and the
    // line drawn on it let light through where the engine says so.
    [foil, line, dot].forEach(function (piece) {
      piece.userData.hasOpening = true;
      group.add(piece);
    });
    group.userData.handles = { slitLine: line, pinholeDot: dot };
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.023));
    return group;
  },

  nd: function (kit) {
    const group = ringMount(kit, BEAM_HEIGHT);
    group.add(cylinderX(INCH / 2 - 0.001, 0.002, kit.ndGlass, 0, BEAM_HEIGHT, 0));
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.023));
    return group;
  },

  prism: function (kit) {
    // An equilateral prism in a cage cube, on a small table on the cage's floor.
    const group = cageCube(kit);
    const side = 0.025;
    const shape = new THREE.Shape();
    const h = side * Math.sqrt(3) / 2;
    shape.moveTo(-side / 2, -h / 3);
    shape.lineTo(side / 2, -h / 3);
    shape.lineTo(0, 2 * h / 3);
    shape.lineTo(-side / 2, -h / 3);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: side, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);         // the triangle lies flat, the prism stands up
    const prism = mesh(geometry, kit.cubeGlass);
    prism.position.set(0, BEAM_HEIGHT - side / 2, 0);
    group.add(prism);
    const floor = BEAM_HEIGHT - CAGE_HALF + CAGE_WALL;
    group.add(cylinderY(0.013, BEAM_HEIGHT - side / 2 - floor, kit.anodizedEdge, 0, floor, 0, 40));
    return group;
  },

  grating: function (kit) {
    const group = new THREE.Group();
    // A square grating in a square frame, held by two clips on its front.
    group.add(ringX(0.0175, 0.0125, 0.011, kit.anodized, -0.0015, BEAM_HEIGHT, true));  // a frame: the light goes through
    group.add(box(0.003, 0.025, 0.025, kit.grating, 0, BEAM_HEIGHT, 0));
    group.add(box(0.002, 0.004, 0.034, kit.anodizedEdge, 0.005, BEAM_HEIGHT + 0.0148, 0));
    group.add(box(0.002, 0.004, 0.034, kit.anodizedEdge, 0.005, BEAM_HEIGHT - 0.0148, 0));
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.0175));
    return group;
  },

  screen: function (kit) {
    const group = new THREE.Group();
    // A white card held in a clamp on its post.
    group.add(box(2 * SCREEN_CARD.halfThickness, SCREEN_CARD.top - SCREEN_CARD.bottom, 2 * SCREEN_CARD.halfWidth, kit.card,
      0, BEAM_HEIGHT + (SCREEN_CARD.top + SCREEN_CARD.bottom) / 2, 0));
    group.add(box(0.008, 0.012, 0.03, kit.anodized, 0, BEAM_HEIGHT - 0.035, 0));
    group.add(cylinderZ(0.002, 0.012, kit.blackOxide, 0, BEAM_HEIGHT - 0.035, 0.021, 12));
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.041));
    return group;
  },

  meter: function (kit) {
    const group = new THREE.Group();
    // The sensor head on its post (its console is its box on the table:
    // SATELLITES), its face towards the light, which comes along +x.
    group.add(cylinderX(0.0165, 0.012, kit.anodized, 0.006, BEAM_HEIGHT, 0));
    group.add(cylinderX(0.0072, 0.001, kit.sensor, -0.0002, BEAM_HEIGHT, 0));
    group.add(cylinderX(0.003, 0.006, kit.rubber, 0.015, BEAM_HEIGHT, 0, 12));         // the cable's strain relief
    group.add(box(0.02, 0.012, 0.016, kit.anodized, 0.016, BEAM_HEIGHT - 0.018, 0));
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.024));
    return group;
  },

  camera: function (kit) {
    const group = new THREE.Group();
    // A small square camera, its lens thread towards the beam (which comes
    // along +x), a cable at the back.
    group.add(box(0.024, 0.0418, 0.0418, kit.anodized, 0.012, BEAM_HEIGHT, 0));
    group.add(ringX(0.0145, 0.0115, 0.006, kit.anodizedEdge, -0.003, BEAM_HEIGHT));   // an open tube
    group.add(cylinderX(0.0105, 0.001, kit.sensor, -0.0002, BEAM_HEIGHT, 0));          // the sensor's window at its bottom
    group.add(cylinderX(0.004, 0.02, kit.rubber, 0.034, BEAM_HEIGHT - 0.01, 0, 12));
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.0209));
    return group;
  },

  photonDetector: function (kit) {
    // A single-photon detector (stage P10): a small black housing on its
    // post, its Ø8 mm window towards the light (which comes along +x), and
    // a lamp on top that flashes at each click and stays lit while ordinary
    // light falls on it (handles.bulb; scene.js lights it).
    const group = new THREE.Group();
    const middle = 0.025;
    group.add(cylinderX(0.009, 0.01, kit.anodizedEdge, 0.005, BEAM_HEIGHT, 0));       // the snout
    group.add(cylinderX(0.004, 0.001, kit.sensor, -0.0003, BEAM_HEIGHT, 0));          // the window
    group.add(box(0.03, 0.034, 0.034, kit.anodized, middle, BEAM_HEIGHT, 0));
    group.add(cylinderX(0.003, 0.008, kit.rubber, 0.044, BEAM_HEIGHT - 0.008, 0, 12)); // its cable's strain relief
    const socketTop = BEAM_HEIGHT + 0.017 + 0.005;
    group.add(cylinderY(0.0045, 0.005, kit.silver, middle, BEAM_HEIGHT + 0.017, 0, 20));
    const bulb = mesh(new THREE.SphereGeometry(0.0095, 24, 16), kit.bulbOff);
    bulb.position.set(middle, socketTop + 0.0085, 0);
    group.add(bulb);
    const glow = mesh(new THREE.SphereGeometry(0.02, 24, 16), kit.bulbGlow);
    glow.position.copy(bulb.position);
    glow.visible = false;
    glow.renderOrder = 12;
    group.add(glow);
    group.userData.handles = { bulb: { mesh: bulb, glow: glow, on: kit.bulbOn, off: kit.bulbOff } };
    const post = postAssembly(kit, BEAM_HEIGHT - 0.017);
    post.position.x = middle;
    group.add(post);
    return group;
  },

  block: function (kit) {
    const group = new THREE.Group();
    // A black block with grooves across its face (towards the light), to trap it.
    group.add(box(0.012, 0.05, 0.04, kit.anodized, 0.006, BEAM_HEIGHT, 0));
    for (let i = 0; i < 7; i += 1) {
      group.add(box(0.002, 0.003, 0.04, kit.aperture, 0.0006, BEAM_HEIGHT - 0.018 + i * 0.006, 0));
    }
    group.add(postAssembly(kit, BEAM_HEIGHT - 0.025));
    return group;
  }
};

// A compact laser module in a Ø1" adapter, held in a ring mount: its light
// comes out of its front at x = 0, all of it is behind that (the engine's
// parts.js HOUSINGS).
const HOLDER_X = -0.012;

function diodeModule(kit, length) {
  const group = new THREE.Group();
  const mount = ringMount(kit, BEAM_HEIGHT);
  mount.position.x = HOLDER_X;
  group.add(mount);
  group.add(cylinderX(0.0055, length, kit.laserBody, -length / 2, BEAM_HEIGHT, 0));
  group.add(cylinderX(INCH / 2 - 0.001, 0.012, kit.anodizedEdge, HOLDER_X, BEAM_HEIGHT, 0));
  group.add(cylinderX(0.0025, 0.001, kit.aperture, -0.0003, BEAM_HEIGHT, 0));              // the output
  group.add(cylinderX(0.003, 0.008, kit.rubber, -length - 0.004, BEAM_HEIGHT, 0, 12));     // the cable's strain relief
  const post = postAssembly(kit, BEAM_HEIGHT - 0.023);
  post.position.x = HOLDER_X;
  group.add(post);
  return group;
}

// ----- The boxes on the table, each joined to its part by a cable -----
//
// A source's box with its on button (stage P7, the owner's wish: like the
// meter's console), and the meter's console. Each stands on the table
// (y = 0) in a frame of its own; all are lower
// than the beam (at most 6 cm), so the light passes over them.
//
// SATELLITES[kind]:
//   offset   its place beside its part, in the part's frame (x along the
//            beam, y to its left, angle turned from the part's): where a
//            new part or a setup puts it (place.js besidePart)
//   part     where the cable leaves the part: a point (three's frame of
//            the part's group, m) and the way it leaves
//   box      where it goes into the box, in the box's frame: a socket on its top
//   top      the box's height (m): the cable lies across it
//   length   the cable's length (m), radius its thickness, jacket its kit material
//   build    the box
//
// The button (and its ring and the lamp beside it) carries
// userData.control = "power": a click on it turns the light on or off.

function powerButton(kit, handles, x, top, z, radius) {
  const ring = cylinderY(radius + 0.002, 0.0012, kit.powerOff, x, top, z, 32);
  const cap = cylinderY(radius, 0.004, kit.button, x, top, z, 32);
  ring.userData.control = "power";
  cap.userData.control = "power";
  handles.lights.push({ mesh: ring, on: kit.powerOn, off: kit.powerOff });
  handles.cap = { mesh: cap, up: cap.position.y, down: cap.position.y - 0.0015 };
  return [ring, cap];
}

function emissionLamp(kit, handles, x, top, z) {
  const lamp = cylinderY(0.0035, 0.002, kit.emissionOff, x, top, z, 16);
  handles.lights.push({ mesh: lamp, on: kit.emissionOn, off: kit.emissionOff });
  return lamp;
}

// A cable's socket on a box's top (the cable leaves it upwards, then lies
// across the box or falls to the table: it never goes through the box).
const SOCKET_HEIGHT = 0.006;

function socket(kit, x, top, z) {
  return cylinderY(0.005, SOCKET_HEIGHT, kit.silver, x, top, z, 16);
}

// The HeNe's supply: a box with a key switch, the on button, the lamp.
function heneSupply(kit) {
  const group = new THREE.Group();
  const handles = { lights: [] };
  const top = 0.055;
  group.add(box(0.15, top - 0.003, 0.1, kit.supply, 0, (top - 0.003) / 2, 0));
  group.add(box(0.146, 0.003, 0.096, kit.anodizedEdge, 0, top - 0.0015, 0));
  powerButton(kit, handles, 0.035, top, 0.018, 0.011).forEach(function (piece) { group.add(piece); });
  group.add(emissionLamp(kit, handles, 0.035, top, -0.022));
  group.add(cylinderY(0.007, 0.003, kit.silver, -0.02, top, 0.018, 24));          // the key switch
  group.add(box(0.002, 0.012, 0.009, kit.silver, -0.02, top + 0.009, 0.018));     // its key
  for (let i = 0; i < 5; i += 1) group.add(box(0.07, 0.003, 0.001, kit.aperture, -0.02, 0.015 + i * 0.007, 0.0505)); // vents
  group.add(socket(kit, -0.058, top, -0.03));
  group.userData.handles = handles;
  return group;
}

// A laser module's small driver: the button and the lamp.
function diodeDriver(kit) {
  const group = new THREE.Group();
  const handles = { lights: [] };
  const top = 0.03;
  group.add(box(0.07, top, 0.05, kit.supply, 0, top / 2, 0));
  powerButton(kit, handles, 0.008, top, 0, 0.009).forEach(function (piece) { group.add(piece); });
  group.add(emissionLamp(kit, handles, -0.02, top, 0));
  group.add(socket(kit, 0.025, top, -0.016));
  group.userData.handles = handles;
  return group;
}

// The white lamp's housing: vents, the button, the fibre's port in front.
function lampHousing(kit) {
  const group = new THREE.Group();
  const handles = { lights: [] };
  const top = 0.06;
  group.add(box(0.13, top - 0.004, 0.08, kit.lampBody, 0, (top - 0.004) / 2, 0));
  group.add(box(0.13, 0.004, 0.08, kit.anodizedEdge, 0, top - 0.002, 0));
  for (let i = 0; i < 6; i += 1) group.add(box(0.004, 0.035, 0.081, kit.anodized, -0.05 + i * 0.014, 0.026, 0));
  powerButton(kit, handles, 0.012, top, 0.02, 0.01).forEach(function (piece) { group.add(piece); });
  group.add(emissionLamp(kit, handles, 0.012, top, -0.02));
  group.add(socket(kit, 0.048, top, 0));                                           // the fibre port
  group.userData.handles = handles;
  return group;
}

// The single-photon source's box (stage P10): the button, the lamp, the
// fibre's port.
function photonBox(kit) {
  const group = new THREE.Group();
  const handles = { lights: [] };
  const top = 0.04;
  group.add(box(0.11, top - 0.003, 0.075, kit.supply, 0, (top - 0.003) / 2, 0));
  group.add(box(0.106, 0.003, 0.071, kit.anodizedEdge, 0, top - 0.0015, 0));
  powerButton(kit, handles, 0.0, top, 0.014, 0.01).forEach(function (piece) { group.add(piece); });
  group.add(emissionLamp(kit, handles, -0.032, top, 0.014));
  group.add(socket(kit, 0.036, top, -0.02));
  group.userData.handles = handles;
  return group;
}

// The power meter's console: its display (handles.display, the reading
// drawn on it by scene.js), four keys under it, and the head's socket at
// the far end, beyond the display, so the cable never crosses the reading.
function meterConsole(kit) {
  const group = new THREE.Group();
  group.add(box(0.09, 0.03, 0.16, kit.anodizedEdge, 0, 0.015, 0));
  const display = box(0.07, 0.002, 0.06, kit.display, 0, 0.031, -0.025);
  group.add(display);
  for (let i = 0; i < 4; i += 1) group.add(box(0.012, 0.003, 0.012, kit.anodized, -0.027 + i * 0.018, 0.031, 0.035));
  group.add(socket(kit, -0.03, 0.03, -0.069));
  group.userData.handles = { display: display };
  return group;
}

const UP = [0, 1, 0];
const DRIVER_SOCKET = { at: [0.025, 0.03 + SOCKET_HEIGHT, -0.016], dir: UP };

export const SATELLITES = Object.freeze({
  hene: Object.freeze({
    offset: { x: -0.15, y: -0.15, angle: 0 },
    part: { at: [-0.315, BEAM_HEIGHT, 0], dir: [-1, 0, 0] },
    box: { at: [-0.058, 0.055 + SOCKET_HEIGHT, -0.03], dir: UP }, top: 0.055,
    length: 1.0, radius: 0.0035, jacket: "rubber", build: heneSupply
  }),
  green: Object.freeze({
    offset: { x: -0.09, y: -0.08, angle: 0 },
    part: { at: [-GREEN_LENGTH - 0.008, BEAM_HEIGHT, 0], dir: [-1, 0, 0] }, box: DRIVER_SOCKET, top: 0.03,
    length: 0.6, radius: 0.002, jacket: "rubber", build: diodeDriver
  }),
  violet: Object.freeze({
    offset: { x: -0.09, y: -0.08, angle: 0 },
    part: { at: [-VIOLET_LENGTH - 0.008, BEAM_HEIGHT, 0], dir: [-1, 0, 0] }, box: DRIVER_SOCKET, top: 0.03,
    length: 0.6, radius: 0.002, jacket: "rubber", build: diodeDriver
  }),
  lamp: Object.freeze({
    offset: { x: -0.2, y: -0.12, angle: 0 },
    part: { at: [-0.1056, BEAM_HEIGHT, 0], dir: [-1, 0, 0] },
    box: { at: [0.048, 0.06 + SOCKET_HEIGHT, 0], dir: UP }, top: 0.06,
    length: 1.0, radius: 0.0015, jacket: "fibre", build: lampHousing
  }),
  photonSource: Object.freeze({
    offset: { x: -0.09, y: -0.12, angle: 0 },
    part: { at: [-0.048, BEAM_HEIGHT, 0], dir: [-1, 0, 0] },
    box: { at: [0.036, 0.04 + SOCKET_HEIGHT, -0.02], dir: UP }, top: 0.04,
    length: 0.8, radius: 0.0015, jacket: "singleMode", build: photonBox
  }),
  meter: Object.freeze({
    offset: { x: 0.1, y: -0.13, angle: -0.5 },
    part: { at: [0.018, BEAM_HEIGHT, 0], dir: [1, 0, 0] },
    box: { at: [-0.03, 0.03 + SOCKET_HEIGHT, -0.069], dir: UP }, top: 0.03,
    length: 1.2, radius: 0.002, jacket: "rubber", build: meterConsole
  })
});

// A part's box, its meshes marked as the part's (userData.partId) and as
// its box (userData.piece = "box").
export function buildBox(id, kit) {
  const satellite = SATELLITES[id];
  if (!satellite) throw new Error("buildBox: " + id + " has no box");
  const group = satellite.build(kit);
  group.userData.partId = id;
  group.userData.piece = "box";
  group.traverse(function (object) {
    object.userData.partId = id;
  });
  return group;
}

// A cage cube on its post: a black box about 41 mm on a side with a big
// round window in each of its four sides (so the glass inside shows),
// solid top and bottom, and small threaded holes at the corners of each
// face. The optic inside is added by the part.
const CAGE_HALF = 0.0205;
const CAGE_WALL = 0.003;

const TOP_OPENING = 0.012;     // m: the radius of the cage cube's top window (the sides' 15.5 mm)

function cageCube(kit) {
  const group = new THREE.Group();
  const half = CAGE_HALF;
  const wall = CAGE_WALL;
  const opening = 0.0155;
  const middle = BEAM_HEIGHT;
  const sides = [
    { x: half - wall / 2, z: 0, turn: 0 },
    { x: -half + wall / 2, z: 0, turn: 0 },
    { x: 0, z: half - wall / 2, turn: Math.PI / 2 },
    { x: 0, z: -half + wall / 2, turn: Math.PI / 2 }
  ];
  sides.forEach(function (side) {
    const plate = ringX(half, opening, wall, kit.anodized, 0, 0, true);
    plate.rotation.y = side.turn;
    plate.position.set(side.x, middle, side.z);
    group.add(plate);
    // The four small tapped holes near the face's corners.
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (corner) {
      const hole = cylinderX(0.0013, 0.0008, kit.aperture, 0, 0, 0, 12);
      const along = corner[0] * (half - 0.0035);
      const up = corner[1] * (half - 0.0035);
      const outward = side.x !== 0 ? Math.sign(side.x) : Math.sign(side.z);
      hole.position.y = middle + up;
      if (side.turn === 0) {
        hole.position.x = side.x + outward * (wall / 2);
        hole.position.z = along;
      } else {
        hole.rotation.y = Math.PI / 2;
        hole.position.z = side.z + outward * (wall / 2);
        hole.position.x = along;
      }
      group.add(hole);
    });
  });
  // The top: a window too, a little smaller than the sides' (the owner's
  // wish, 2026-12-30), so the optic inside shows from above.
  const top = ringX(half, TOP_OPENING, wall, kit.anodized, 0, 0, true);
  top.rotation.z = Math.PI / 2;           // its face now looks up
  top.position.set(0, middle + half - wall / 2, 0);
  group.add(top);
  group.add(box(2 * half, wall, 2 * half, kit.anodized, 0, middle - half + wall / 2, 0));
  group.add(postAssembly(kit, middle - half));
  return group;
}

// A 1" beamsplitter cube in a cage cube, with its coated diagonal.
function cube(kit, coat) {
  const group = cageCube(kit);
  const middle = BEAM_HEIGHT;
  group.add(box(INCH, INCH, INCH, kit.cubeGlass, 0, middle, 0));
  const diagonal = mesh(new THREE.PlaneGeometry(INCH * Math.SQRT2, INCH), coat);
  diagonal.rotation.y = Math.PI / 4;
  diagonal.position.set(0, middle, 0);
  group.add(diagonal);
  return group;
}

// A polarizer or wave plate in a rotation mount on its post.
function rotationOptic(kit, material) {
  const group = rotationMount(kit, BEAM_HEIGHT);
  group.userData.handles.turning.add(cylinderX(0.011, 0.003, material, 0, 0, 0));    // at x = 0, where the light meets it
  group.add(postAssembly(kit, BEAM_HEIGHT - 0.035));
  return group;
}

// A plano-convex (focal > 0) or plano-concave lens of N-BK7, `size`
// wide, as parts.js makes it: its axis along x, its curved face towards
// +x (the mesh is turned to face the light), the glass centred on x = 0.
// Also, in the frame of the lens facing the light (curved face at −x),
// where the middle of its rim is (`rim`) and half the depth of the ring
// that holds it (`hold`, as parts.js's: it hides a thick rim).
function lensShape(focal, size) {
  const a = size / 2;                     // the engine's glass radius
  const glassRadius = a;
  const radius = Math.max(Math.abs(focal) * (LENS_INDEX - 1), a + 1e-4);
  const sag = function (r) { return radius - Math.sqrt(radius * radius - r * r); };
  const steps = 24;
  const convex = focal > 0;
  const middle = convex ? 0.0018 + sag(a) : 0.002;      // as thick in the middle as parts.js's lens
  const back = -middle / 2;
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const r = glassRadius * i / steps;
    const front = convex ? back + middle - sag(r) : back + middle + sag(r);
    points.push(new THREE.Vector2(r, front));
  }
  points.push(new THREE.Vector2(glassRadius, back));
  points.push(new THREE.Vector2(0, back));
  const geometry = new THREE.LatheGeometry(points, 64);
  geometry.rotateZ(-Math.PI / 2);         // the lathe's axis (y) along x
  return {
    geometry: geometry,
    rim: convex ? sag(a) / 2 : -sag(a) / 2,
    hold: Math.max(0.004, (convex ? 0.0018 : 0.002 + sag(a)) / 2 + 0.0005)
  };
}

// A lens on its post (its size the owner's wish, 2026-12-31): the glass,
// a ring LENS_RING wide round its rim (parts.js LENS.ring, so the engine's
// metal is where it is drawn), a thin retaining ring on its flat side
// (outside the opening, so no light is drawn through it), and a boss from the ring down to the post at x = 0; turned round, all of it
// the other way along x.
const LENS_RING = 0.0038;

function lensAssembly(kit, s) {
  const group = new THREE.Group();
  const y = BEAM_HEIGHT;
  const a = s.size / 2;
  const outer = a + LENS_RING;
  const side = s.flip ? -1 : 1;
  const shape = lensShape(s.focal, s.size);
  const lens = mesh(shape.geometry, kit.glass);
  lens.position.set(0, y, 0);
  lens.rotation.y = s.flip ? 0 : Math.PI;     // the curved face towards the light (−x), or turned round
  group.add(lens);
  const rimX = side * shape.rim;
  group.add(ringX(outer, a, 2 * shape.hold, kit.anodized, rimX, y));
  group.add(ringX(a + 0.0015, a, 0.001, kit.anodizedEdge, rimX + side * shape.hold, y));
  const left = Math.min(0, rimX) - 0.004;
  const right = Math.max(0, rimX) + 0.004;
  group.add(box(right - left, 0.008, 0.012, kit.anodized, (left + right) / 2, y - outer - 0.0025, 0));
  const top = y - outer - 0.0065;
  group.add(postAssembly(kit, top, Math.min(0.05, top - 0.0135)));
  group.userData.key = [s.focal, s.size, s.flip].join(" ");
  return group;
}

// The iris's blades: twelve thin steel strips, each with its inner edge
// tangent to the opening (together they leave a 12-sided hole) and tilted
// a little along its length, so each lies over the next as in a real iris
// and the edges show as lines curling round the hole. Beyond the housing's
// inner rim (12.5 mm) they are hidden in it; fully open, all of them are.
const IRIS = Object.freeze({
  blades: 12,
  rim: 0.0125,            // the housing's inner radius
  under: 0.0135,          // every blade's outer edge, 1 mm inside the housing
  half: 0.014,            // half a blade's length (its corners stay inside the housing)
  thickness: 0.0002,
  tilt: 11 * Math.PI / 180  // each blade faces a little another way, so each catches the light differently
});

function irisBlades(kit, diameter) {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(IRIS.thickness, 1, 2 * IRIS.half);
  for (let i = 0; i < IRIS.blades; i += 1) {
    const turn = new THREE.Group();
    turn.rotation.x = i * 2 * Math.PI / IRIS.blades;
    const blade = mesh(geometry, kit.irisBlade);
    blade.rotation.y = IRIS.tilt;
    blade.userData.spread = 0.003;        // the tilted blades lie this near the plane where the light stops (part-checks.js)
    turn.add(blade);
    group.add(turn);
  }
  openIris(group, diameter);
  return group;
}

// Each blade slides out so its inner edge is at the opening's radius and
// its outer edge stays at IRIS.under.
function openIris(group, diameter) {
  const radius = Math.min(diameter / 2, IRIS.rim);
  const width = IRIS.under - radius;
  group.children.forEach(function (turn) {
    const blade = turn.children[0];
    blade.scale.y = width;
    blade.position.y = radius + width / 2;
  });
  group.userData.diameter = diameter;
}

// Show a part's settings on its model: the stage's travel, a rotation
// mount's angle, the lens's shape, size and side, a round optic's size,
// the iris's opening, a slit or a pinhole. Settings the model does not
// show are ignored. True when the model's size changed, so the scene
// measures its footprint again.
export function updatePart(group, kind, settings) {
  const handles = group.userData.handles || {};
  const s = settings || {};
  if (handles.carriage) handles.carriage.position.x = -(s.travel || 0);
  if (handles.turning) handles.turning.rotation.x = s.theta || 0;
  let reshaped = false;
  if (handles.lens && typeof s.focal === "number") {
    // A new focal length, size or side: the lens and its mount made again
    // (its meshes keep the part's id, so a click still finds it).
    const wanted = {
      focal: s.focal,
      size: typeof s.size === "number" ? s.size : INCH,
      flip: !!s.flip
    };
    if (handles.lens.userData.key !== [wanted.focal, wanted.size, wanted.flip].join(" ")) {
      const fresh = lensAssembly(handles.kit, wanted);
      fresh.traverse(function (object) {
        if (group.userData.partId !== undefined) object.userData.partId = group.userData.partId;
      });
      group.remove(handles.lens);
      disposePart(handles.lens);
      group.add(fresh);
      handles.lens = fresh;
      reshaped = true;
    }
  }
  const grow = group.userData.grow;
  if (grow && typeof s.size === "number" && s.size !== grow.size) {
    // A round optic's size: its head (the optic and its mount) k times
    // its 1-inch size about the beam's height, so the light still meets
    // the optic's middle, and a new post up to the mount's bottom.
    // sameDepth: wider, but no thicker.
    const k = s.size / INCH;
    const depth = grow.sameDepth ? 1 : k;
    grow.head.scale.set(depth, k, k);
    grow.head.position.set(0, BEAM_HEIGHT * (1 - k), 0);
    const top = BEAM_HEIGHT - k * (BEAM_HEIGHT - grow.top);
    const post = postAssembly(grow.kit, top, Math.min(0.05, top - 0.0135));
    post.position.x = depth * grow.x;
    post.traverse(function (object) {
      if (group.userData.partId !== undefined) object.userData.partId = group.userData.partId;
    });
    group.remove(grow.post);
    disposePart(grow.post);
    group.add(post);
    grow.post = post;
    grow.size = s.size;
    // The slit and the pinhole keep their own size.
    if (handles.slitLine) {
      handles.slitLine.scale.setScalar(1 / k);
      handles.pinholeDot.scale.setScalar(1 / k);
    }
    reshaped = true;
  }
  if (handles.iris && typeof s.diameter === "number" && handles.iris.userData.diameter !== s.diameter) {
    openIris(handles.iris, s.diameter);
  }
  if (handles.slitLine) {
    handles.slitLine.visible = s.shape !== "pinhole";
    handles.pinholeDot.visible = s.shape === "pinhole";
  }
  if (handles.lights) {
    // A source's box: lit and its button pressed in while the light is on.
    const on = s.on !== false;
    handles.lights.forEach(function (light) { light.mesh.material = on ? light.on : light.off; });
    handles.cap.mesh.position.y = on ? handles.cap.down : handles.cap.up;
  }
  return reshaped;
}

// The photon detector's lamp (stage P10): lit (a click, or ordinary
// light on it) or dark. Parts without one are left alone.
export function lightBulb(group, lit) {
  const bulb = group.userData.handles && group.userData.handles.bulb;
  if (!bulb) return;
  bulb.mesh.material = lit ? bulb.on : bulb.off;
  bulb.glow.visible = lit;
}

// The round optics whose size can be set (the engine's parts.js SIZES,
// but the lens, which makes its own ring): their head, everything but the
// post, goes in a group of its own that updatePart scales.
const GROWS = ["mirror", "bsPlate", "polarizer", "halfWave", "quarterWave", "nd", "slit"];

function growable(group, kit) {
  const head = new THREE.Group();
  let post = null;
  group.children.slice().forEach(function (child) {
    if (child.userData.post) post = child;
    else head.add(child);
  });
  group.add(head);
  group.userData.grow = {
    head: head, post: post, top: post.userData.top, x: post.position.x, size: INCH, kit: kit,
    sameDepth: group.userData.sameDepth === true
  };
}

export function buildPart(id, kit) {
  const builder = BUILDERS[id];
  if (!builder) throw new Error("buildPart: no part called " + id);
  const group = builder(kit);
  if (GROWS.indexOf(id) !== -1) growable(group, kit);
  group.userData.partId = id;
  group.traverse(function (object) {
    object.userData.partId = id;
  });
  return group;
}

// Only the geometry is the part's own (the materials are the kit's).
export function disposePart(group) {
  group.traverse(function (object) {
    if (object.geometry) object.geometry.dispose();
  });
}
