/* ============================================================================
   shade-checks.js: IS IT DARK BEHIND A PART, WHATEVER THE LIGHT (the owner,
   2027-01-02: "if there is some part, light doesnt go through it ... try this
   for every single part, with different light angles ... this is fundamental
   law"). Used by part-checks.js.

   Light as wide as the part or wider comes at it from every side: a lamp's, a
   laser's spread by a lens, a violet laser diode's (wider than it is high),
   with the part in the middle of the light and beside it. Every place of the
   light behind the part is asked twice:
     the 3D model  does the ray that ends here cross the part's metal, its
                   post, its clamps? (every triangle of the model is thrown
                   onto the plane behind, along the light's own rays)
     the engine    is the light that went on past the part there, outside its
                   shadows? It is what the page draws and what screens show.
   The two must agree, but for EDGE along the edges: no light behind metal,
   and no shadow where nothing stands.
   ========================================================================== */
"use strict";

const EDGE = 2.5e-3;           // m, at the part: light this near the metal's edge may pass
const ROUNDED = 6e-3;          // m: and a shadow may be this much bigger (the engine's are rectangles and ovals round each piece)
const SMALL = 8e-3;            // the share of the light that may be behind metal: a post that gets under a thousandth is not
                               // counted, and a deep part is taken as it looks where the light's middle meets it
const A_LITTLE = 0.025;        // in shadow too much: a deep solid is taken as its near end, a lens from its side as a rectangle
const CELL = 1e-3;             // m, at the part: the places asked
const TURNS = 12;              // the directions, 30° apart, unless asked for others
const FAR = 0.5;               // m: the light starts this far from the part
const DEG = Math.PI / 180;

// The lights: what makes them, standing `FAR` from the part, along +x.
const LIGHTS = [
  { name: "a lamp", parts: [{ kind: "lamp", at: 0 }] },
  { name: "a laser spread by a lens", parts: [{ kind: "hene", at: -0.1 }, { kind: "lens", at: 0, settings: { focal: -0.02, size: 12e-3 } }] },
  { name: "a violet laser spread by a lens", parts: [{ kind: "violet", at: -0.1 }, { kind: "lens", at: 0, settings: { focal: -0.02, size: 12e-3 } }] }
];

// Every visible triangle of a model, its corners in the part's own frame,
// { u, w, z } (along it, across it, up from the beam; m): { solid, all },
// solid without the glass.
function trianglesOf(tools, group) {
  const THREE = tools.THREE;
  const solid = [];
  const all = [];
  group.updateMatrixWorld(true);
  group.traverse(function (mesh) {
    if (!mesh.isMesh) return;
    for (let o = mesh; o; o = o.parent) if (!o.visible) return;
    const position = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const corners = [];
    for (let i = 0; i < position.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      corners.push({ u: p.x, w: -p.z, z: p.y - tools.models.BEAM_HEIGHT });
    }
    const count = index ? index.count : position.count;
    const isSolid = !mesh.material.transparent && !mesh.userData.hasOpening;
    for (let i = 0; i < count; i += 3) {
      const triangle = [0, 1, 2].map(function (k) { return corners[index ? index.getX(i + k) : i + k]; });
      all.push(triangle);
      if (isSolid) solid.push(triangle);
    }
  });
  return { solid: solid, all: all };
}

// A map of places across the light: 1 where a triangle covers it.
function mapOf(triangles, toPlane, size) {
  const map = new Uint8Array(size.across * size.up);
  triangles.forEach(function (triangle) {
    const at = triangle.map(toPlane);
    const xs = at.map(function (p) { return p[0]; });
    const ys = at.map(function (p) { return p[1]; });
    const area = (at[1][0] - at[0][0]) * (at[2][1] - at[0][1]) - (at[2][0] - at[0][0]) * (at[1][1] - at[0][1]);
    if (Math.abs(area) < 1e-9) return;
    const edge = function (i, j, x, y) {
      return ((at[j][0] - at[i][0]) * (y - at[i][1]) - (at[j][1] - at[i][1]) * (x - at[i][0])) / area;
    };
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(size.up - 1, Math.ceil(Math.max(...ys))); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(size.across - 1, Math.ceil(Math.max(...xs))); x++) {
        if (edge(0, 1, x + 0.5, y + 0.5) >= 0 && edge(1, 2, x + 0.5, y + 0.5) >= 0 && edge(2, 0, x + 0.5, y + 0.5) >= 0) map[y * size.across + x] = 1;
      }
    }
  });
  return map;
}

// Are all places within `room` cells of this one the same as it?
function farFromEdge(map, size, x, y, room) {
  const value = map[y * size.across + x];
  for (let dy = -room; dy <= room; dy++) {
    for (let dx = -room; dx <= room; dx++) {
      const column = x + dx;
      const row = y + dy;
      if (column < 0 || row < 0 || column >= size.across || row >= size.up) continue;
      if (map[row * size.across + column] !== value) return false;
    }
  }
  return true;
}

// Is a place (m, across and up at the part) in the shadow of a part (gauss.js)?
function inShadow(shadow, x, y, w) {
  const up = (y / w.v - (shadow.rise || 0)) / shadow.up;
  return Math.abs(up) < 1 && Math.abs(x / w.h - shadow.centre) < shadow.middle + shadow.round * Math.sqrt(1 - up * up);
}

// One light at the part from one side: what is wrong behind it, [text].
function problemsFrom(O, kind, settings, triangles, light, turn, aside) {
  const G = O.gauss;
  const dir = { x: Math.cos(turn), y: Math.sin(turn) };
  const stand = function (part, i) {
    const back = part.at - FAR;
    return {
      id: "light" + i, kind: part.kind, angle: turn, settings: part.settings,
      x: back * dir.x + aside * dir.y, y: back * dir.y - aside * dir.x
    };
  };
  const result = O.trace.run({
    parts: light.parts.map(stand).concat({ id: "part", kind: kind, x: 0, y: 0, angle: 0, settings: settings }),
    bounds: O.setups.LIGHT_BOUNDS
  });
  const index = result.segments.findIndex(function (s) {
    return s.medium === "air" && s.finish.partId === "part" && s.dir.x * dir.x + s.dir.y * dir.y > 1 - 1e-9;
  });
  if (index === -1) return [];
  const arriving = result.segments[index];
  const radius = function (q, m2) { return G.describe({ q: q, lam: arriving.lam, m2: m2, n: 1 }).w; };
  const after = function (q, distance) { return { re: q.re + distance, im: q.im }; };
  // The light's radii at a distance from where it met the part.
  // Its square is a parabola: three places give it all.
  const squareOf = function (q, m2) {
    const at = [0, 0.1, -0.1].map(function (distance) { return radius(after(q, distance), m2) ** 2; });
    return function (distance) { return at[0] + (at[1] - at[2]) / 0.2 * distance + (at[1] + at[2] - 2 * at[0]) / 0.02 * distance * distance; };
  };
  const squares = { h: squareOf(arriving.qEnd.h, arriving.m2.h), v: squareOf(arriving.qEnd.v, arriving.m2.v) };
  const wide = function (distance) { return { h: Math.sqrt(squares.h(distance)), v: Math.sqrt(squares.v(distance)) }; };
  // What went on past the part: the same beam, unchanged.
  const past = result.segments.filter(function (s) {
    return s.parent === index && s.medium === "air" && s.dir.x * dir.x + s.dir.y * dir.y > 1 - 1e-9 &&
      Math.abs(s.qStart.h.im / arriving.qEnd.h.im - 1) < 1e-6 && Math.abs(s.qStart.v.im / arriving.qEnd.v.im - 1) < 1e-6;
  });

  // The places asked, across the light where it met the part: out to where
  // 1 % of its brightness is left.
  const w = wide(0);
  const size = { across: Math.ceil(3 * w.h / CELL), up: Math.ceil(3 * w.v / CELL) };
  // A ray keeps its place in the beam: as the beam widens, so does its
  // distance from the middle.
  const toPlane = function (corner) {
    const x = corner.u - arriving.end.x;
    const y = corner.w - arriving.end.y;
    const there = wide(x * dir.x + y * dir.y);
    const across = -x * dir.y + y * dir.x;
    return [(across * w.h / there.h) / CELL + size.across / 2, (corner.z * w.v / there.v) / CELL + size.up / 2];
  };
  const solid = mapOf(triangles.solid, toPlane, size);
  const any = mapOf(triangles.all, toPlane, size);
  const holes = O.parts.build({ kind: kind, settings: settings }).faces.filter(function (face) { return face.type === "aperture" && face.radius > 0; })
    .map(function (face) { return face.radius; });
  let lit = 0;
  let dark = 0;
  for (let j = 0; j < size.up; j++) {
    for (let i = 0; i < size.across; i++) {
      const x = (i + 0.5 - size.across / 2) * CELL;
      const y = (j + 0.5 - size.up / 2) * CELL;
      if ((x / w.h) ** 2 + (y / w.v) ** 2 > 2.3) continue;
      const isLit = past.some(function (s) { return !s.shadows.some(function (one) { return inShadow(one, x, y, w); }); });
      const place = j * size.across + i;
      // Of the beam's light, how much is here.
      // Through a hole the light goes on by itself (an iris has nothing there).
      if (holes.some(function (radius) { return Math.hypot((x - aside) / Math.max(0.05, Math.abs(Math.cos(turn))), y) < radius + EDGE; })) continue;
      const share = 2 / (Math.PI * w.h * w.v) * Math.exp(-2 * ((x / w.h) ** 2 + (y / w.v) ** 2)) * CELL * CELL;
      if (isLit && solid[place] && farFromEdge(solid, size, i, j, Math.ceil(EDGE / CELL))) lit += share;
      if (!isLit && !any[place] && farFromEdge(any, size, i, j, Math.ceil(ROUNDED / CELL))) dark += share;
    }
  }
  const where = light.name + " at " + Math.round(turn / DEG) + "°, " + (aside * 1e3).toFixed(0) + " mm aside: ";
  const found = [];
  if (lit > SMALL) found.push(where + (100 * lit).toFixed(1) + " % of the light goes on behind its metal");
  // Under a thousandth of the light goes past: it is left out, and it is dark there.
  if (past.length && dark > A_LITTLE) found.push(where + (100 * dark).toFixed(1) + " % of the light is in shadow with nothing in front of it");
  return found;
}

// group: the part's 3D model with these settings, standing at the middle.
// turns: from how many sides (TURNS).
function shadeProblems(tools, kind, settings, group, turns) {
  const O = tools.O;
  const triangles = trianglesOf(tools, group);
  const reach = O.parts.build({ kind: kind, settings: settings }).reach;
  const problems = [];
  LIGHTS.forEach(function (light) {
    for (let i = 0; i < (turns || TURNS); i++) {
      // Not exactly along a wall.
      const turn = i * 2 * Math.PI / (turns || TURNS) + 0.01;
      [0, 0.6 * reach, -1.3 * reach].forEach(function (aside) {
        problems.push(...problemsFrom(O, kind, settings, triangles, light, turn, aside));
      });
    }
  });
  return problems;
}

// Moved and turned in small steps, a part takes a little more or a little less
// of a wide light, never all of a sudden. (The checks above try some places;
// the faults the owner found stood in others: an iris opened to the last
// millimetre, a mirror with the light's middle right in the slot of its mount.)
const STEP = 1.25e-3;          // m, across the light
const TURN_STEP = 3 * DEG;
const SPARE = 0.04;            // of the light

function jumpProblems(O, kind, settings) {
  const problems = [];
  const built = O.parts.build({ kind: kind, settings: settings });
  const arm = Math.hypot(Math.max(Math.abs(built.from), Math.abs(built.to)), built.reach);
  // A source's own light is not what is asked.
  const off = "on" in Object(O.parts.DEFAULTS[kind]) ? { on: false } : {};
  const light = [
    { id: "laser", kind: "hene", x: -0.6, y: 0, angle: 0, settings: { on: true } },
    { id: "spread", kind: "lens", x: -0.5, y: 0, angle: 0, settings: { focal: -0.02, size: 12e-3 } }
  ];

  // The share of the light that goes on past the part, and the light's radius there.
  function pastPart(aside, angle) {
    const segments = O.trace.run({
      parts: light.concat({ id: "part", kind: kind, x: 0, y: aside, angle: angle, settings: Object.assign({}, settings, off) }),
      bounds: { xMin: -1, xMax: 1, yMin: -1, yMax: 1 }
    }).segments;
    const wide = segments.findIndex(function (one) { return one.start.x > -0.5 && one.medium === "air" && one.dir.x > 0.999 && one.source === "laser"; });
    if (segments[wide].finish.partId !== "part") return { share: 1, w: Infinity };
    let sum = 0;
    segments.forEach(function (one) {
      if (one.parent === wide && one.parted.some(function (cut) { return cut === wide + ":past" || cut.indexOf(wide + ":gap") === 0; })) sum += one.power;
    });
    return { share: sum / segments[wide].power, w: O.gauss.describe({ q: segments[wide].qEnd.h, lam: segments[wide].lam, m2: segments[wide].m2.h, n: 1 }).w };
  }

  function look(places, moved, where) {
    let before = null;
    places.forEach(function (place) {
      const now = pastPart(place.aside, place.angle);
      // One edge moved by dx changes the light by at most 0.8 dx/w of it.
      if (before && Math.abs(now.share - before.share) > SPARE + 1.6 * moved / Math.min(now.w, before.w)) {
        problems.push(JSON.stringify(settings) + " " + where(place) + ": " + (100 * before.share).toFixed(0) + " % of the light past it, then " + (100 * now.share).toFixed(0) + " %");
      }
      before = now;
    });
  }

  [0, 30, 45, 90, 180, 270].forEach(function (turn) {
    const places = [];
    for (let aside = -0.06; aside <= 0.06; aside += STEP) places.push({ aside: aside, angle: turn * DEG });
    look(places, STEP, function (place) { return "turned " + turn + "°, moved to " + (place.aside * 1e3).toFixed(1) + " mm"; });
  });
  [0, 9.5e-3].forEach(function (aside) {
    const places = [];
    for (let angle = 0; angle < 2 * Math.PI; angle += TURN_STEP) places.push({ aside: aside, angle: angle });
    look(places, TURN_STEP * arm, function (place) { return (aside * 1e3) + " mm aside, turned to " + Math.round(place.angle / DEG) + "°"; });
  });
  return problems;
}

module.exports = { shadeProblems: shadeProblems, jumpProblems: jumpProblems };
