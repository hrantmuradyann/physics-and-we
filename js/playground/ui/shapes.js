// The shapes and the lab hardware every part's 3D model is made from.
//
// An ES module, no part of its own: simple shapes (cylinders, boxes, flat
// rings), the post every optic stands on, the mounts (kinematic, ring,
// rotation), the cage cube, and the button, the lamp and the cable's socket
// of the boxes on the table. Used by models.js and by the files with the
// newer parts (models-light.js, models-glass.js). In metres; the beam runs
// along +x at BEAM_HEIGHT above the table. Colours: only the kit's
// materials (models.js createKit).

import * as THREE from "three";

export const BEAM_HEIGHT = 0.1;
export const INCH = 0.0254;

// ----- Shapes -----

export function mesh(geometry, material) {
  return new THREE.Mesh(geometry, material);
}

// A cylinder whose axis runs along x (the beam), centred on (x, y, z).
export function cylinderX(radius, length, material, x, y, z, segments) {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments || 40);
  geometry.rotateZ(Math.PI / 2);
  const m = mesh(geometry, material);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}

// A band round part of a cylinder along x (a label on a tube): its angle
// from +z (towards the viewer) round to +y (up), in rad.
export function bandX(radius, length, from, span, material, x, y) {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 32, 1, true, from, span);
  geometry.rotateZ(Math.PI / 2);
  const m = mesh(geometry, material);
  m.position.set(x || 0, y || 0, 0);
  return m;
}

// An upright cylinder from y = bottom to y = bottom + height.
export function cylinderY(radius, height, material, x, bottom, z, segments) {
  const m = mesh(new THREE.CylinderGeometry(radius, radius, height, segments || 32), material);
  m.position.set(x || 0, (bottom || 0) + height / 2, z || 0);
  return m;
}

// A cylinder along z (sideways to the beam).
export function cylinderZ(radius, length, material, x, y, z, segments) {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, segments || 24);
  geometry.rotateX(Math.PI / 2);
  const m = mesh(geometry, material);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}

export function box(sizeX, sizeY, sizeZ, material, x, y, z) {
  const m = mesh(new THREE.BoxGeometry(sizeX, sizeY, sizeZ), material);
  m.position.set(x || 0, y || 0, z || 0);
  return m;
}

// A flat ring (or a plate with a round hole) facing along x, centred on (x, y, 0).
export function ringX(outer, inner, thickness, material, x, y, square) {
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

// A flat arrow lying level, pointing along +x, its middle at x = 0.
export function arrowX(length, width, thickness, material) {
  const tip = length / 2;
  const neck = tip - width * 0.8;         // where the head begins
  const shaft = width / 5;                // half the shaft's width
  const shape = new THREE.Shape();
  shape.moveTo(-tip, -shaft);
  shape.lineTo(neck, -shaft);
  shape.lineTo(neck, -width / 2);
  shape.lineTo(tip, 0);
  shape.lineTo(neck, width / 2);
  shape.lineTo(neck, shaft);
  shape.lineTo(-tip, shaft);
  shape.lineTo(-tip, -shaft);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);         // it lies flat, its top looking up
  return mesh(geometry, material);
}

// A knurled knob: a many-sided cylinder along x.
export function knobX(radius, length, material, x, y, z) {
  return cylinderX(radius, length, material, x, y, z, 18);
}

// ----- The hardware every optic stands on -----

// A base with its slot and cap screw, a post holder with its thumbscrew,
// and a stainless post up to `top` (m above the table).
export function postAssembly(kit, top, holder) {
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
// their knobs behind it, and the pivot ball in the gap. opticMaterial null:
// the mount alone, for an optic of another shape. The post holds both
// plates (MOUNT_POST: under their middle).
export const MOUNT_POST = -0.0095;

export function kinematicMount(kit, opticMaterial, opticThickness, y) {
  const group = new THREE.Group();
  const half = 0.019;
  group.add(ringX(half, INCH / 2 + 0.0006, 0.009, kit.anodized, -0.0045, y, true));
  group.add(box(0.008, 2 * half, 2 * half, kit.anodizedEdge, -0.015, y, 0));
  if (opticMaterial) group.add(cylinderX(INCH / 2, opticThickness, opticMaterial, 0.0002 - opticThickness / 2, y, 0));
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
export function ringMount(kit, y) {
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
export function rotationMount(kit, y) {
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

// A cage cube on its post: a black box about 41 mm on a side with a big
// round window in each of its four sides (so the glass inside shows),
// solid top and bottom, and small threaded holes at the corners of each
// face. The optic inside is added by the part.
export const CAGE_HALF = 0.0205;
export const CAGE_WALL = 0.003;

const TOP_OPENING = 0.012;     // m: the radius of the cage cube's top window (the sides' 15.5 mm)

export function cageCube(kit) {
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

// A polarizer or wave plate in a rotation mount on its post.
export function rotationOptic(kit, material) {
  const group = rotationMount(kit, BEAM_HEIGHT);
  group.userData.handles.turning.add(cylinderX(0.011, 0.003, material, 0, 0, 0));    // at x = 0, where the light meets it
  group.add(postAssembly(kit, BEAM_HEIGHT - 0.035));
  return group;
}

// ----- What the boxes on the table share (models.js SATELLITES) -----

export function powerButton(kit, handles, x, top, z, radius) {
  const ring = cylinderY(radius + 0.002, 0.0012, kit.powerOff, x, top, z, 32);
  const cap = cylinderY(radius, 0.004, kit.button, x, top, z, 32);
  ring.userData.control = "power";
  cap.userData.control = "power";
  handles.lights.push({ mesh: ring, on: kit.powerOn, off: kit.powerOff });
  handles.cap = { mesh: cap, up: cap.position.y, down: cap.position.y - 0.0015 };
  return [ring, cap];
}

export function emissionLamp(kit, handles, x, top, z) {
  const lamp = cylinderY(0.0035, 0.002, kit.emissionOff, x, top, z, 16);
  handles.lights.push({ mesh: lamp, on: kit.emissionOn, off: kit.emissionOff });
  return lamp;
}

// A cable's socket on a box's top (the cable leaves it upwards, then lies
// across the box or falls to the table: it never goes through the box).
export const SOCKET_HEIGHT = 0.006;

export function socket(kit, x, top, z) {
  return cylinderY(0.005, SOCKET_HEIGHT, kit.silver, x, top, z, 16);
}

// The HeNe's supply: a box with a key switch, the on button, the lamp.
