/* ============================================================================
   solid.test.js — light does not go through a part (the owner, 2027-01-02:
   "there should be solid foundation - if there is some part, light doesnt go
   through it ... this is fundamental law"): the tables from the owner's
   pictures, what two beams with shadows do together, and the drawing, which
   must show what the engine says: ovals, ends on the faces, dark shadows.

   Every part from every side: shade-checks.test.js.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const nodeModule = require("node:module");
const { pathToFileURL } = require("node:url");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const ROOT = path.join(__dirname, "..", "..");
const O = loadEngine();
const mm = 1e-3;
let light;

test.before(async () => {
  const here = (file) => pathToFileURL(path.join(ROOT, file)).href;
  const hooks = nodeModule.registerHooks({
    resolve: (name, context, next) => name === "three" ? { url: here("vendor/three/three.module.js"), shortCircuit: true } : next(name, context)
  });
  light = await import(here("js/playground/ui/light.js"));
  hooks.deregister();
  // The colours of light, as the page has them.
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/laser/ui/materials.js"), "utf8"), sandbox);
  globalThis.window = { OpticsEngine: O, LaserUI: sandbox.LaserUI };
});
test.after(() => { delete globalThis.window; });

const part = (id, kind, x, y, angle, settings) => ({ id: id, kind: kind, x: x, y: y, angle: (angle || 0) * DEG, settings: settings });
const BIG = { width: 0.3, height: 0.16 };
const run = (parts) => O.trace.run({ parts: parts, bounds: O.setups.LIGHT_BOUNDS });
const sum = (list, value) => list.reduce((all, one) => all + value(one), 0);

// The power on a card, its picture added up cell by cell.
function powerSeen(hits, cells) {
  const half = { x: BIG.width / 2, z: BIG.height / 2 };
  const grid = { xMin: -half.x, xMax: half.x, nx: cells, zMin: -half.z, zMax: half.z, nz: cells };
  const size = (2 * half.x / cells) * (2 * half.z / cells);
  return sum(O.detect.image({ hits: hits, grid: grid }).layers, (layer) => sum(Array.from(layer.irradiance), (one) => one * size));
}

// How bright a card is at one place.
function brightness(hits, x, z) {
  const near = 1e-9;
  const grid = { xMin: x - near, xMax: x + near, nx: 1, zMin: z - near, zMax: z + near, nz: 1 };
  return sum(O.detect.image({ hits: hits, grid: grid }).layers, (layer) => layer.irradiance[0]);
}
const on = (result, id) => result.hits.filter((hit) => hit.partId === id);

// ----- The owner's tables -----

test("the iris's opening changes only the light through it, never the light round its mount", () => {
  const behind = (diameter) => on(run([
    part("lamp", "lamp", 0, 0, 0, { on: true }), part("iris", "iris", 0.7, 0, 0, { diameter: diameter }), part("card", "screen", 1, 0, 0, BIG)
  ]), "card");
  const wide = behind(20 * mm);
  const narrow = behind(4 * mm);
  const reach = O.parts.build({ kind: "iris", settings: { diameter: 4 * mm } }).reach;
  for (const [x, z] of [[1.35 * reach, 0], [-1.5 * reach, 0], [0, 1.45 * reach], [reach, reach]]) {
    // Farther out on the card: the light spreads on the way from the iris.
    const out = 1.45;
    const before = brightness(wide, out * x, out * z);
    assert.ok(before > 0, "there is light beside it");
    assertClose(brightness(narrow, out * x, out * z), before, 0.01, x + ", " + z);
  }
  assert.ok(brightness(narrow, 0, 0) < brightness(wide, 0, 0) * 1.01, "no brighter behind the smaller hole");
});

// The owner's table, 2027-01-02: opened to 25 mm, the iris had no light round it.
// How bright a card 2.6 m from the lamp is right behind a part, as a share of
// what it would be without any part.
function behindOf(parts, where) {
  const lamp = { id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0, settings: { on: true } };
  const card = { id: "card", kind: "screen", x: 2.6, y: 0, angle: 0, settings: { width: 0.45, height: 0.16 } };
  const point = 2.6 / where.x * where.y;
  const brightness = (table) => {
    const result = O.trace.run({ parts: table, bounds: O.setups.LIGHT_BOUNDS });
    const hits = result.hits.filter((hit) => hit.partId === "card");
    const grid = { xMin: point - 1e-9, xMax: point + 1e-9, nx: 1, zMin: -1e-9, zMax: 1e-9, nz: 1 };
    return O.detect.image({ hits, grid }).layers.reduce((sum, layer) => sum + layer.irradiance[0], 0);
  };
  return brightness([lamp, ...parts, card]) / brightness([lamp, card]);
}

test("five meters side by side in one wide beam: dark behind each, the last as the first", () => {
  const meters = [0, 0.043, -0.043, 0.086, -0.086].map((y, i) => ({ id: "m" + i, kind: "meter", x: 2 + 0.05 * i, y, angle: 0, settings: {} }));
  meters.forEach((meter) => assert.ok(behindOf(meters, meter) < 0.01, meter.id));
});

test("a small ball leaves its shadow wherever it stands in a wide beam", () => {
  [0, 0.03, 0.06, -0.06].forEach((y) => {
    const ball = { id: "ball", kind: "ball", x: 2.55, y, angle: 0, settings: { diameter: 2e-3 } };
    assert.ok(behindOf([ball], ball) < 0.02, "at " + y * 1e3 + " mm");
  });
});

test("at every distance and every opening the page draws the light round the iris and the light through it, two beams", () => {
  for (let far = 0.3; far < 2.5; far += 0.3) {
    let round = null;
    for (const diameter of [1.4, 5, 10, 15, 20, 22.5, 24, 24.9, 25]) {
      const result = run([part("lamp", "lamp", 0, 0, 0, { on: true }), part("iris", "iris", far, 0, 0, { diameter: diameter * mm })]);
      const beams = O.detect.beams({ segments: result.segments }).filter((beam) => result.segments[beam.index].sample === 15);
      const past = beams.filter((beam) => result.segments[beam.index].shadows.length);
      const where = diameter + " mm, " + far.toFixed(1) + " m away";
      assert.equal(beams.length, 3, where + ": the lamp's light, through the iris, round it");
      assert.equal(past.length, 1, where);
      if (round === null) round = past[0].power;
      assertClose(past[0].power, round, 1e-9, where);
    }
  }
});

test("a laser on a mirror's edge ends there, from either side; a wide one leaves its middle dark", () => {
  for (const turn of [90, -90]) {
    const thin = run([part("laser", "hene", 0, 0, 0, { on: true }), part("mirror", "mirror", 0.5, 0, turn), part("card", "screen", 0.9, 0, 0, BIG)]);
    assert.ok(sum(on(thin, "card"), (hit) => hit.power) < 0.03 * thin.segments[0].power, "turned " + turn);
  }
  const wide = (mirrors) => on(run([part("lamp", "lamp", 0, 0, 0, { on: true })].concat(mirrors, part("card", "screen", 0.9, 0, 0, BIG))), "card");
  assert.ok(brightness(wide([part("mirror", "mirror", 0.5, 4 * mm, 90)]), 0, 0) < 0.02 * brightness(wide([]), 0, 0), "dark straight behind it");
});

test("white light and a wide laser behind a beam block, a Faraday rotator, a camera and a meter, turned every way: dark in the middle", () => {
  for (const kind of ["block", "faraday", "camera", "meter"]) {
    for (const turn of [0, 45, 70, 90, 135, 180, 250]) {
      if (kind === "faraday" && turn % 180 === 0) continue;          // straight through its glass
      for (const source of [[part("lamp", "lamp", 0, 0, 0, { on: true })],
        [part("laser", "hene", 0, 0, 0, { on: true }), part("lens", "lens", 0.1, 0, 0, { focal: 0.02, size: 15 * mm })]]) {
        // The middle of its body in the middle of the light.
        const body = O.parts.build({ kind: kind, settings: {} });
        const back = -(body.from + body.to) / 2;
        const table = source.concat(part("part", kind, 0.6 + back * Math.cos(turn * DEG), back * Math.sin(turn * DEG), turn), part("card", "screen", 0.9, 0, 0, BIG));
        const free = brightness(on(run(table.filter((one) => one.id !== "part")), "card"), 0, 3 * mm);
        const dark = brightness(on(run(table), "card"), 0, 3 * mm);
        assert.ok(dark < 0.02 * free, source[0].kind + " on " + kind + " turned " + turn + "°: " + dark / free);
      }
    }
  }
});

// A mirror's mount has a slot, 2 mm, between its two plates. A wide beam with
// its middle right in the slot went on as if there were no mirror at all.
test("the middle of a wide beam in the slot of a mirror's mount: the mount is still dark beside the slot", () => {
  const SLOT = -10 * mm;
  for (const aside of [0, 0.3, -0.3, 0.75]) {
    const result = run([part("lamp", "lamp", 0, 0, 0, { on: true }), part("mirror", "mirror", 0.6, -SLOT + aside * mm, 90)]);
    const own = result.segments.filter((one) => one.sample === 15);
    const past = own.filter((one) => one.finish.kind === "leaves");
    const share = sum(past, (one) => one.power) / own[0].power;
    assert.ok(share > 0.2 && share < 0.5, aside + " mm beside the slot: " + share + " of the light goes past");
  }
  const thin = run([part("laser", "hene", 0, 0, 0, { on: true }), part("mirror", "mirror", 0.2, -SLOT, 90)]);
  assert.ok(thin.segments.some((one) => one.finish.kind === "leaves" && one.power > 0.9 * thin.segments[0].power), "a thin laser goes through the slot");
});

// ----- Beams with shadows, together -----

test("a ball in one arm of a Michelson: the light of the two arms still meets, and adds up to the picture on the card", () => {
  const michelson = (travel, withBall) => run([
    part("laser", "hene", -0.5, 0, 0, { on: true }), part("spread", "lens", -0.3, 0, 0, { focal: -0.1 }), part("cube", "bsCube", 0, 0, 0),
    part("still", "mirror", 0, 0.1, -90), part("moving", "stageMirror", 0.1, 0, 180, { travel: travel }),
    part("card", "screen", 0, -0.2, -90, BIG)
  ].concat(withBall ? part("ball", "ball", 0.05, 0, 0, { diameter: 1 * mm }) : []));
  const powers = [0, 1, 2, 3].map((quarter) => {
    const result = michelson(quarter * 632.8e-9 / 8, true);
    const hits = on(result, "card");
    const beams = O.detect.beams({ segments: result.segments })
      .filter((beam) => beam.members.some((member) => result.segments[member].finish.partId === "card"));
    const told = sum(beams, (beam) => beam.power);
    // (Where they cancel, what is left is small: against all the light.)
    assertClose(told, powerSeen(hits, 500), 0.02, "step " + quarter + ": the beams' power and the picture's", 3e-5);
    return told;
  });
  assert.ok(Math.max(...powers) > 2 * Math.min(...powers), "the arms meet as waves: " + powers);
});

test("the light through a hole and the light round its mount are two beams", () => {
  const result = run([part("lamp", "lamp", 0, 0, 0, { on: true }), part("iris", "iris", 0.7, 0, 0, { diameter: 5 * mm }), part("card", "screen", 1, 0, 0, BIG)]);
  const beams = O.detect.beams({ segments: result.segments.filter((one) => one.sample === 15 && one.finish.partId === "card") });
  assert.equal(beams.length, 2);
});

// ----- The drawing -----

// The drawn tubes and spots: for each corner of the mesh its place in the
// scene (x, y up, z = −the table's y), its ring and its numbers.
function drawn(result, screens) {
  const shown = light.createLight();
  const pieces = shown.show(result.segments, {}, screens || {});
  const mesh = shown.group.children[0];
  const geometry = mesh.geometry;
  const read = (name) => geometry.getAttribute(name);
  const corners = [];
  for (let i = 0; i < read("position").count; i++) {
    const a = read("ring").getX(i);
    const b = read("ring").getY(i);
    const round = Math.hypot(a, b) || 1;
    const size = { h: read("ring").getZ(i), v: read("ring").getW(i) };
    corners.push({
      x: read("position").getX(i) + read("across").getX(i) * a / round * size.h,
      z: read("position").getY(i) + b / round * size.v,
      y: -(read("position").getZ(i) + read("across").getZ(i) * a / round * size.h),
      size: size, spot: read("ends").getW(i),
      tint: [0, 1, 2, 3].map((k) => read("tint").getComponent(i, k)),
      shadows: [0, 1, 2, 3, 4].map((k) => ({
        centre: read("shadow" + k).getX(i), dark: read("more" + Math.floor(k / 2)).getComponent(i, 2 * (k % 2) + 1)
      }))
    });
  }
  return { pieces: pieces, corners: corners, attributes: Object.keys(geometry.attributes).length };
}

test("the drawing's mesh has no more lists than a graphics card takes: 16", () => {
  const seen = drawn(run([part("laser", "hene", 0, 0, 0, { on: true })]));
  assert.ok(seen.attributes <= 16, seen.attributes + " lists");
});

test("a beam that is wider than it is high is drawn so, and it ends on the face it meets, at any slant", () => {
  for (const turn of [0, 30, 60, -45]) {
    const result = run([part("violet", "violet", 0, 0, 0, { on: true }), part("card", "screen", 0.6, 0, turn, BIG)]);
    const first = result.segments[0];
    const seen = drawn(result).corners;
    const end = light.radiiOf(first, first.length);
    assert.ok(Math.abs(end.h / end.v - 1) > 0.3, "the violet laser's beam is an oval");
    // The last ring of its tube.
    const ring = seen.filter((one) => !one.spot && Math.abs(one.size.h - end.h * light.edgeOf(first).h) < 1e-7);
    assert.ok(ring.length >= 8);
    const face = { x: Math.cos(turn * DEG), y: Math.sin(turn * DEG) };
    ring.forEach((one) => {
      const off = (one.x - first.end.x) * face.x + (one.y - first.end.y) * face.y;
      assert.ok(Math.abs(off) < 1e-6, "turned " + turn + "°: " + off + " m off the card");
    });
    const high = Math.max(...ring.map((one) => one.z)) - Math.min(...ring.map((one) => one.z));
    const wide = Math.max(...ring.map((one) => one.y)) - Math.min(...ring.map((one) => one.y));
    assertClose(high, 2 * end.v * light.edgeOf(first).v, 1e-3, "as high as the light");
    assertClose(wide, 2 * end.h * light.edgeOf(first).h, 0.03, "as wide");
  }
});

test("behind a part the drawn beam has its shadow in it, as dark as the engine's, and beside it the light is as strong as before", () => {
  const result = run([part("lamp", "lamp", 0, 0, 0, { on: true }), part("mirror", "mirror", 0.5, 0, 90)]);
  const seen = drawn(result);
  const before = seen.pieces.find((piece) => piece.segment.parent === -1);
  const past = seen.pieces.find((piece) => piece.segment.shadows.length);
  assert.ok(past, "light goes past the mirror");
  const r = light.radii(past.segment, 0);
  assertClose(light.drawnStrength(past, r), light.drawnStrength(before, r), 0.02, "as strong beside the mirror");
  const darkest = Math.max(...seen.corners.map((one) => one.shadows[0].dark));
  assertClose(darkest, 1, 0.02, "the shadow is black");
});

test("the light through the slot of a mirror's mount is drawn fainter the farther it spreads, a lamp's much sooner than a laser's", () => {
  const lamp = run([part("lamp", "lamp", 0, 0, 0, { on: true }), part("mirror", "mirror", 0.6, 0, 90, {})]);
  const laser = run([
    part("laser", "violet", -0.3, 0, 0, { on: true }), part("lens", "lens", -0.24, 0, 0, { focal: 0.02, size: 0.02 }),
    part("mirror", "mirror", 0.2, 0, 90, {})
  ]);
  // (As page.js gives them: the light that runs together is one beam.)
  const asDrawn = (result) => O.detect.beams({ segments: result.segments }).reverse().map((beam) =>
    Object.assign({}, result.segments[beam.index], { index: beam.index, power: beam.power, J: beam.J }));
  const slot = (result) => drawn({ segments: asDrawn(result) }).pieces.find((piece) => piece.gap && piece.gap.before === 0);
  assertClose(light.throughGap(slot(lamp), 0), 1, 1e-9, "in the slot");
  const far = light.throughGap(slot(lamp), 1);
  assert.ok(far > 0.05 && far < 0.3, "a lamp's, 1 m on: " + far);
  assert.ok(light.throughGap(slot(laser), 1) > 0.9, "a laser's");
  // Any other light is left alone.
  drawn(lamp).pieces.filter((piece) => !piece.gap).forEach((piece) => assert.equal(light.throughGap(piece, 1), 1));
});

test("white light through a prism is white where it comes out, its colours come apart on the way", () => {
  const result = run([part("lamp", "lamp", 0, 0, 0, { on: true }), part("prism", "prism", 0.3, 0, -36)]);
  // The light bent out of the prism, each colour a segment, violet first.
  const ways = {};
  result.segments.filter((one) => one.parent !== -1 && one.finish.kind === "leaves" && one.medium === "air")
    .forEach((one) => { const key = one.depth + ":" + one.parted.map((cut) => cut.split(":")[1]).join(); (ways[key] = ways[key] || {})[one.sample] = one; });
  const bent = Object.values(ways).filter((way) => way[0] && way[30] && Math.abs(Math.atan2(way[0].dir.y, way[0].dir.x) - Math.atan2(way[30].dir.y, way[30].dir.x)) > 0.5 * DEG);
  assert.ok(bent.length > 0, "the prism bends violet more than red");
  const seen = drawn(result).corners.filter((one) => !one.spot);
  const colourful = (one) => Math.max(...one.tint.slice(0, 3)) - Math.min(...one.tint.slice(0, 3));
  // The first and the last ring of the reddest tube.
  const red = bent[0][30];
  const edge = light.edgeOf(red);
  const ring = (point, z) => seen.filter((one) => Math.hypot(one.x - point.x, one.y - point.y) < 1.01 * Math.hypot(one.size.h, one.size.v) && Math.abs(one.size.h - light.radiiOf(red, z).h * edge.h) < 1e-7);
  const first = ring(red.start, 0);
  const last = ring(red.end, red.length);
  assert.ok(first.length && last.length);
  assert.ok(Math.min(...first.map(colourful)) < 0.15, "white close to the prism: " + first[0].tint);
  assert.ok(Math.max(...last.map(colourful)) > 0.3, "coloured far away: " + last[0].tint);
});
