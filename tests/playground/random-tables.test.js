/* Tables thrown together at random from every part there is (the same ones
   each time): nothing throws, no light comes from nowhere, and every answer
   is a number. New parts take part by themselves (part-checks.js settingsOf).
   More of them: node tests/playground/random-tables.test.js 500 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, DEG } = require("./helpers.js");
const { settingsOf } = require("./part-checks.js");

const O = loadEngine();
const BOUNDS = O.setups.LIGHT_BOUNDS;
const KINDS = Array.from(O.parts.KINDS);
const WITH_SWITCH = KINDS.filter((kind) => "on" in (O.parts.DEFAULTS[kind] || {}));
const ROUNDS_LIMIT = 1.05;
const TABLES = Number(process.argv[2]) || 60;

// Park and Miller's generator: the same numbers each time.
function randomFrom(seed) {
  let state = seed % 2147483647;
  const next = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  for (let i = 0; i < 5; i++) next();
  return next;
}

// Does one part stand inside another? On the page none can. Their outlines
// from above are rectangles: they are apart if a line along a side of one of
// them separates them.
function overlap(one, other) {
  const shapes = [one, other].map((part) => {
    const built = O.parts.build({ kind: part.kind, settings: part.settings });
    const c = Math.cos(part.angle);
    const s = Math.sin(part.angle);
    const corners = [];
    [built.from, built.to].forEach((u) => [-built.reach, built.reach].forEach((w) => {
      corners.push({ x: part.x + u * c - w * s, y: part.y + u * s + w * c });
    }));
    return { corners: corners, sides: [{ x: c, y: s }, { x: -s, y: c }] };
  });
  return shapes[0].sides.concat(shapes[1].sides).every((side) => {
    const [a, b] = shapes.map((shape) => shape.corners.map((corner) => corner.x * side.x + corner.y * side.y));
    return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a);
  });
}

// Half of the tables are parts in a row along one beam, half are scattered.
function tableOf(number) {
  const random = randomFrom(number * 7919);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const inRow = random() < 0.55;
  const parts = [];
  let x = -0.3;
  const count = 3 + Math.floor(random() * 10);
  for (let i = 0; i < count; i++) {
    const kind = i === 0 ? pick(WITH_SWITCH) : pick(KINDS);
    const settings = Object.assign({}, O.parts.DEFAULTS[kind], pick(settingsOf(O, kind)));
    if ("on" in settings) settings.on = random() < 0.85;
    if ("theta" in settings) settings.theta = Math.round(random() * 72) * 2.5 * DEG;
    if (kind === "gasLamp") settings.gas = pick(Object.keys(O.sources.GASES));
    const part = { id: kind + i, kind: kind, settings: settings };
    if (inRow) {
      x += 0.04 + 0.12 * random();
      part.x = x;
      part.y = random() < 0.6 ? 0 : (random() - 0.5) * 0.03;
      part.angle = i === 0 || random() < 0.5 ? 0 : pick([180, 45, 135, -45, 90, random() * 360]) * DEG;
    } else {
      part.x = (random() - 0.5) * 0.8;
      part.y = (random() - 0.5) * 0.6;
      part.angle = random() * 360 * DEG;
    }
    if (!parts.some((other) => overlap(part, other))) parts.push(part);
  }
  return parts;
}

function checkTable(parts, name) {
  const rods = O.rods.light({ parts: parts, bounds: BOUNDS });
  Object.keys(rods.rods).forEach((id) => {
    const rod = rods.rods[id];
    assert.ok(rod.made >= 0 && rod.made <= rod.light * 1.0001, name + ": " + id + " makes " + rod.made + " W of " + rod.light + " W");
  });
  const result = O.trace.run({ parts: parts, bounds: BOUNDS, rods: rods.forTrace });
  // What goes on from each piece of light is never more than that piece
  // (but for the light that a rod makes stronger on its way, and rounds
  // between two mirrors, which stand for one another: rounds.js).
  const after = result.segments.map(() => 0);
  let sent = 0;
  result.segments.forEach((segment) => {
    assert.ok(segment.power >= 0 && Number.isFinite(segment.power), name);
    if (segment.parent < 0) sent += segment.power;
    else if (!segment.rounds) after[segment.parent] += segment.power;
  });
  const rodGlass = Array.from(O.media.KINDS).map((kind) => O.media.get(kind).glass);
  result.segments.forEach((segment, i) => {
    if (segment.medium !== "air" && rodGlass.includes(segment.medium)) return;
    assert.ok(after[i] <= segment.power * 1.001 + 1e-15, name + ": " + after[i] / segment.power + " times the light goes on from " + segment.finish.partId);
  });
  const beams = O.detect.beams({ segments: result.segments });
  if (result.segments.some((segment) => segment.rounds) && !Object.keys(rods.rods).length && !result.flags.truncated) {
    const ends = beams.filter((beam) => result.segments[beam.index].finish.kind !== "optic")
      .reduce((sum, beam) => sum + beam.power * result.segments[beam.index].finish.share, 0);
    assert.ok(ends <= sent * ROUNDS_LIMIT, name + ": " + ends / sent + " times the light comes out of its rounds");
    if (process.env.SHOW) console.log(name, (ends / sent).toFixed(4), result.segments.length, result.flags.limited);
  }
  parts.forEach((part) => {
    const hits = result.hits.filter((hit) => hit.partId === part.id);
    if (!hits.length) return;
    if (part.kind === "meter") assert.ok(O.detect.meter({ hits }).power <= sent * 1.02, name + ": the meter");
    if (part.kind === "spectrometer") O.detect.spectrum({ hits });
    if (part.kind === "screen") {
      const image = O.detect.image({ hits, grid: { xMin: -0.03, xMax: 0.03, zMin: -0.0375, zMax: 0.0375, nx: 48, nz: 60 } });
      image.layers.forEach((layer) => layer.irradiance.forEach((value) => assert.ok(value >= 0 && Number.isFinite(value), name + ": the screen")));
      O.detect.meeting({ hits });
    }
    if (part.kind === "camera") O.detect.camera({ hits, grid: { xMin: -3e-3, xMax: 3e-3, zMin: -2e-3, zMax: 2e-3, nx: 30, nz: 20 }, exposure: 1e-3 });
    const chances = part.kind === "photonDetector" ? O.detect.counter({ hits }).chances
      : part.kind === "photonCamera" ? O.detect.photonCamera({ hits }).chances : [];
    chances.forEach((one) => assert.ok(one.chance >= 0 && one.chance <= 1.0001, name + ": a chance of " + one.chance));
  });
}

test("random tables with every part: nothing throws, and no light comes from nowhere", () => {
  for (let number = 1; number <= TABLES; number++) {
    const parts = tableOf(number);
    const name = "table " + number + " (" + parts.map((part) => part.kind).join(" ") + ")";
    try {
      checkTable(parts, name);
    } catch (error) {
      if (error.code === "ERR_ASSERTION") throw error;
      assert.fail(name + " throws: " + error.stack.split("\n").slice(0, 3).join(" "));
    }
  }
});

test("the last sliver of a beam, in another part's shadow, is not made stronger by a wide lens", () => {
  checkTable([
    { id: "lamp", kind: "lamp", x: -0.1908122264271659, y: 0, angle: 0, settings: { on: true } },
    { id: "cube", kind: "pbs", x: -0.1007908321734475, y: 0.004286567470657905, angle: 45 * DEG, settings: {} },
    { id: "lens", kind: "cylinderLens", x: 0.13541538303504483, y: 0, angle: 135 * DEG, settings: { focal: 0.1, curved: "across", size: 0.1 } }
  ], "the sliver");
});

test("light parted by a long part beside it still meets the glass right behind", () => {
  checkTable([
    { id: "lamp", kind: "lamp", x: 0.15312922580779026, y: 0, angle: 0, settings: { on: true } },
    { id: "cube", kind: "pbs", x: 0.2843049826958705, y: -0.009100637102546466, angle: 0, settings: {} },
    { id: "tube", kind: "heneTube", x: 0.38539849281562416, y: 0.05, angle: 344.3 * DEG, settings: { on: true, current: 0.005 } }
  ], "the tube beside the cube");
});

test("light through the gap beside a prism's glass stays a beam with a power", () => {
  checkTable([
    { id: "laser", kind: "pumpGreen", x: -0.20342325142744147, y: 0, angle: 0, settings: { on: true, power: 15 } },
    { id: "mirror", kind: "partMirror", x: -0.09119430355317623, y: 0, angle: Math.PI, settings: { refl: 0.8, size: 0.075 } },
    { id: "nd", kind: "nd", x: 0.1190883218958454, y: 0, angle: 0, settings: { od: 1, size: 0.0254 } },
    { id: "prism", kind: "rightPrism", x: 0.19130080080186054, y: 0.014970969781266044, angle: Math.PI, settings: {} },
    { id: "prism2", kind: "rightPrism", x: 0.3013273189595562, y: -0.00670047419690549, angle: 45 * DEG, settings: {} }
  ], "the gap");
});

test("a grating sends on no more light than it gets, in the infrared too", () => {
  for (let lam = 400e-9; lam < 1400e-9; lam += 20e-9) {
    let sum = 0;
    for (let order = -9; order <= 9; order++) sum += O.parts.gratingEfficiency(lam, order);
    assert.ok(sum < 0.8, lam + " m: " + sum);
  }
});
