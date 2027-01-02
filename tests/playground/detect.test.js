/* The detectors (stage P5) against docs/playground-physics.md §8–§10 and
   §12: coherence, interference, diffraction, the meter and the camera. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, plain, DEG } = require("./helpers.js");

const O = loadEngine();
const D = O.detect;
const C = 299792458;
const BOUNDS = Object.freeze({ xMin: -2, xMax: 2, yMin: -1, yMax: 1 });

function run(parts) {
  return O.trace.run({ parts: parts, bounds: BOUNDS });
}

function on(result, partId) {
  return result.hits.filter((hit) => hit.partId === partId);
}

function laser(kind, extra) {
  return Object.assign({ id: "laser", kind: kind || "hene", x: 0, y: 0, angle: 0 }, extra || {});
}

// The irradiance along X at the beam height (a one-row grid).
function rowAt(hits, from, to, nx) {
  const seen = D.image({ hits: hits, grid: { xMin: from, xMax: to, nx: nx, zMin: -1e-7, zMax: 1e-7, nz: 1 } });
  return { xs: seen.xs, values: seen.layers[0].irradiance };
}

function firstMinimumAfter(row, start) {
  for (let i = start + 1; i < row.values.length - 1; i++) {
    if (row.values[i] <= row.values[i - 1] && row.values[i] < row.values[i + 1]) return i;
  }
  return -1;
}

test("coherence: the ideal lasers are in step at any distance, the lamp for a micrometre", () => {
  const contrast = (kind, path) => {
    const gamma = D.coherence({ kind: kind, delay: path / C });
    return Math.hypot(gamma.re, gamma.im);
  };
  for (const kind of ["hene", "green", "violet", "photonSource"]) {
    for (const path of [0, 1e-3, 0.345, 10]) assert.equal(contrast(kind, path), 1, kind + ", paths " + path + " m apart");
  }
  // White light: in step with itself only over about a micrometre.
  assertClose(contrast("lamp", 0), 1, 1e-12);
  assertClose(contrast("lamp", 1e-6), 0.486, 0.02);
  assert.ok(contrast("lamp", 20e-6) < 0.05);
});

test("the image of a beam holds its power, on a straight and on a turned screen", () => {
  for (const degrees of [0, 45]) {
    const result = run([laser(), { id: "card", kind: "screen", x: 0.3, y: 0, angle: degrees * DEG }]);
    const n = 160;
    const half = 2.5e-3;
    const seen = D.image({ hits: on(result, "card"), grid: { xMin: -half, xMax: half, nx: n, zMin: -half, zMax: half, nz: n } });
    let total = 0;
    seen.layers[0].irradiance.forEach((value) => { total += value; });
    total *= (2 * half / n) ** 2;
    assertClose(total, on(result, "card")[0].power, 1e-3, "at " + degrees + "°");
  }
});

test("two beams crossing at 1° make fringes λ/(2 sin(α/2)) = 36.3 µm apart", () => {
  const result = run([laser(), { id: "card", kind: "screen", x: 0.3, y: 0, angle: 0 }]);
  const [hit] = on(result, "card");
  const turned = (angle) => Object.assign({}, hit, { dir: { x: Math.cos(angle), y: Math.sin(angle) } });
  const row = rowAt([turned(0.5 * DEG), turned(-0.5 * DEG)], -100e-6, 100e-6, 2001);
  const peaks = [];
  for (let i = 1; i < row.values.length - 1; i++) {
    if (row.values[i] > row.values[i - 1] && row.values[i] >= row.values[i + 1]) peaks.push(row.xs[i]);
  }
  const period = (peaks[peaks.length - 1] - peaks[0]) / (peaks.length - 1);
  // The beam's Gaussian envelope pulls the outer peaks in by ~0.1 µm.
  assertClose(period, 632.8e-9 / (2 * Math.sin(0.5 * DEG)), 0.01);
});

// The cube Michelson of trace.test.js with a meter at its output.
function michelson(kind, travel, extraArm) {
  return run([
    laser(kind),
    { id: "cube", kind: "bsCube", x: 0.2, y: 0, angle: 0 },
    { id: "arm1", kind: "stageMirror", x: 0.35 + (extraArm || 0), y: 0, angle: 180 * DEG, settings: { travel: travel } },
    { id: "arm2", kind: "mirror", x: 0.2, y: 0.15, angle: -90 * DEG },
    { id: "meter", kind: "meter", x: 0.2, y: -0.2, angle: -90 * DEG }   // its face towards the cube
  ]);
}

// The meter over one fringe (λ/2 of travel) around `travel`: its visibility.
function visibility(kind, travel, lam) {
  let most = -Infinity;
  let least = Infinity;
  for (let step = 0; step < 16; step++) {
    const power = D.meter({ hits: on(michelson(kind, travel + step * lam / 32), "meter") }).power;
    most = Math.max(most, power);
    least = Math.min(least, power);
  }
  return { visibility: (most - least) / (most + least), most: most, least: least };
}

test("a Michelson: one fringe per λ/2 of travel, full contrast at equal arms and far from them, white light", () => {
  const reading = (travel) => D.meter({ hits: on(michelson("hene", travel), "meter") }).power;
  assertClose(reading(316.4e-9), reading(0), 1e-3, "one fringe per λ/2");
  assert.ok(Math.abs(reading(158.2e-9) - reading(0)) > 1e-4, "half a fringe on, the meter reads another power");
  const even = visibility("hene", 0, 632.8e-9);
  assert.ok(even.visibility > 0.99, "full contrast: " + even.visibility);
  assertClose(even.most, 4 * 0.47 * 0.47 * 0.99 * 5e-3, 0.01, "bright: four times one arm");
  assert.ok(visibility("green", 10e-3, 532e-9).visibility > 0.99, "the green laser's 1 cm from equal arms too");
  // White light interferes too, if the arms are equal to a micrometre.
  const lamp = (travel) => D.meter({ hits: on(michelson("lamp", travel), "meter") }).power;
  assert.ok(lamp(137e-9) < 0.1 * lamp(0), "a quarter of a wave on: nearly dark");
  assertClose(lamp(100e-6), lamp(0) / 2, 0.02, "0.1 mm on: half the light, no fringes");
  assertClose(lamp(100.137e-6), lamp(100e-6), 0.01);
});

// ----- Interference with ordinary parts (the owner, 2026-12-31) -----

const HOLE = 0.025;
const HENE = 632.8e-9;

// A Michelson of plain mirrors on the table's holes: its laser, a lens or
// not, a cube, two mirrors 6 holes away and a screen.
function plainMichelson(change) {
  const c = Object.assign({ kind: "hene", lens: false, longer: 0, tilt: 0, plate: false }, change);
  const parts = [
    laser(c.kind),
    { id: "cube", kind: "bsCube", x: 0.2, y: 0, angle: 0 },
    { id: "arm1", kind: "mirror", x: 0.2 + 6 * HOLE + c.longer, y: 0, angle: 180 * DEG + c.tilt },
    { id: "arm2", kind: "mirror", x: 0.2, y: 6 * HOLE, angle: -90 * DEG },
    { id: "card", kind: "screen", x: 0.2, y: -10 * HOLE, angle: -90 * DEG }
  ];
  if (c.lens) parts.push({ id: "lens", kind: "lens", x: 0.05, y: 0, angle: 0, settings: { focal: -0.025 } });
  if (c.plate) parts.push({ id: "plate", kind: "quarterWave", x: 0.2, y: 3 * HOLE, angle: 90 * DEG, settings: { theta: 45 * DEG } });
  return run(parts);
}

function cardOf(result, nx, half) {
  const grid = { xMin: -half, xMax: half, nx: nx, zMin: -half, zMax: half, nz: nx };
  const picture = D.image({ hits: on(result, "card"), grid: grid });
  const values = Array.from(picture.layers[0].irradiance);
  return {
    picture: picture,
    power: values.reduce((sum, value) => sum + value, 0) * (2 * half / nx) ** 2,
    row: values.slice(nx * Math.floor(nx / 2), nx * (Math.floor(nx / 2) + 1)),
    peak: values.reduce((top, value) => Math.max(top, value), 0)
  };
}

function countPeaks(row) {
  const top = Math.max(...row);
  return row.filter((value, i) => i > 0 && value > row[i - 1] && value >= row[i + 1] && value > 0.02 * top).length;
}

test("a plate splitter loses half a wave between its sides, a cube does not: equal optical paths are dark or bright", () => {
  // Light reflects from the plate's coating once from the air, once from the glass.
  const plate = (longer) => run([
    laser("hene"),
    { id: "plate", kind: "bsPlate", x: 0.2, y: 0, angle: 135 * DEG },
    { id: "arm1", kind: "mirror", x: 0.2 + 6 * HOLE + longer, y: 0, angle: 180 * DEG },
    { id: "arm2", kind: "mirror", x: 0.2, y: 6 * HOLE, angle: -90 * DEG },
    { id: "card", kind: "screen", x: 0.2, y: -10 * HOLE, angle: -90 * DEG }
  ]);
  const cases = [["plate", plate, -1], ["cube", (longer) => plainMichelson({ longer: longer }), 1]];
  for (const [name, setup, sign] of cases) {
    for (const longer of [0, HENE / 8, HENE / 3]) {
      const hits = on(setup(longer), "card").sort((a, b) => b.power - a.power).slice(0, 2);
      const waves = (hits[0].opl - hits[1].opl) / HENE;
      assertClose(D.meeting({ hits: hits }).step, sign * Math.cos(2 * Math.PI * waves), 0, name + ", " + longer + " m longer", 0.01);
    }
  }
});

test("a laser does not get weaker by going far: its power on the way, and its rings at any path difference", () => {
  for (const kind of ["hene", "green", "violet"]) {
    const sent = O.sources.SOURCES[kind].power;
    for (const distance of [0.5, 4]) {
      const far = run([Object.assign(laser(kind), { x: -2 }), { id: "card", kind: "screen", x: -2 + distance, y: 0, angle: 180 * DEG }]);
      assertClose(on(far, "card")[0].power, sent, 1e-9, kind + " after " + distance + " m");
    }
    for (const holes of [1, 7, 20]) {
      const met = D.meeting({ hits: on(plainMichelson({ kind: kind, longer: holes * HOLE }), "card") });
      assertClose(met.contrast, 1, 1e-6, kind + ", one arm " + holes + " holes longer");
    }
  }
});

test("light that goes round the cube does not hide the rings from the card's words", () => {
  // Mirrors 1 m away: the spread beam is wider than the cube, and what
  // goes round it is the strongest light on the screen.
  const mirror = { size: 0.075 };
  const hits = on(run([
    laser("hene"),
    { id: "lens", kind: "lens", x: 0.05, y: 0, angle: 0, settings: { focal: -0.025 } },
    { id: "cube", kind: "bsCube", x: 0.175, y: 0, angle: 0 },
    { id: "arm1", kind: "mirror", x: 0.175 + 40 * HOLE + 0.005, y: 0, angle: 180 * DEG, settings: mirror },
    { id: "arm2", kind: "mirror", x: 0.175, y: 40 * HOLE, angle: -90 * DEG, settings: mirror },
    { id: "card", kind: "screen", x: 0.175, y: -8 * HOLE, angle: 90 * DEG }
  ]), "card");
  const strongest = hits.slice().sort((a, b) => b.power - a.power)[0];
  assert.ok(strongest.shadows.length > 0, "the strongest light went round the cube");
  const met = D.meeting({ hits: hits });
  assert.ok(met.contrast > 0.95, "the two beams through the cube interfere, contrast " + met.contrast);
  assertClose(met.path, 0.01, 1e-6, "their path difference");
});

test("plain mirrors, equal arms: all the light on the screen; λ/4 further, none, and no beam there", () => {
  const all = 4 * 0.47 * 0.47 * 0.99 * 5e-3;
  const ends = (result) => D.beams({ segments: result.segments })
    .filter((beam) => result.segments[beam.index].finish.partId === "card")
    .reduce((sum, beam) => sum + beam.power, 0);
  for (const [longer, share] of [[0, 1], [HENE / 8, 0.5], [HENE / 4, 0]]) {
    const result = plainMichelson({ longer: longer });
    assertClose(cardOf(result, 200, 3e-3).power, share * all, 0.01, "the picture's power", 1e-9);
    assertClose(ends(result), share * all, 0.01, "the beam's power", 1e-9);
  }
  const dark = cardOf(plainMichelson({ longer: HENE / 4 }), 200, 3e-3);
  assert.ok(dark.peak < 1e-6 * dark.picture.brightest, "dark, next to the light there would be without interference");
});

test("rings with plain mirrors and a lens, one hole apart; a coarse picture blurs them, never garbles them", () => {
  const result = plainMichelson({ lens: true, longer: HOLE });
  const fine = cardOf(result, 1200, 0.03);
  const rings = countPeaks(fine.row);
  assert.ok(rings > 15 && rings < 45, "rings: " + rings);
  assertClose(cardOf(result, 40, 0.03).power, fine.power, 0.02);
  // Far from the middle the rings are finer than a coarse picture's cells:
  // it shows their average, the plain sum of the two beams.
  const coarse = D.image({ hits: on(result, "card"), grid: { xMin: 0.014, xMax: 0.018, nx: 2, zMin: 0.014, zMax: 0.018, nz: 2 } });
  const alone = on(result, "card").map((hit) => D.image({ hits: [hit], grid: { xMin: 0.014, xMax: 0.018, nx: 2, zMin: 0.014, zMax: 0.018, nz: 2 } }).layers[0].irradiance[3]);
  assertClose(coarse.layers[0].irradiance[3], alone[0] + alone[1], 0.05);
});

test("a mirror turned by a hair: straight stripes λ/(2·tilt) apart", () => {
  const tilt = 1e-3;
  const row = cardOf(plainMichelson({ kind: "green", tilt: tilt }), 1201, 3e-3).row;
  const top = Math.max(...row);
  const peaks = [];
  row.forEach((value, i) => {
    if (i > 0 && value > 0.1 * top && value > row[i - 1] && value >= row[i + 1]) peaks.push(i);
  });
  assert.ok(peaks.length >= 5, peaks.length + " stripes");
  const apart = (peaks[peaks.length - 1] - peaks[0]) / (peaks.length - 1) * 6e-3 / 1201;
  assertClose(apart, 532e-9 / (2 * tilt), 0.03);
  assert.ok(countPeaks(cardOf(plainMichelson({ tilt: tilt }), 1201, 2e-3).row) >= 3, "the red laser's too");
});

test("polarizations at right angles do not interfere", () => {
  const crossed = plainMichelson({ plate: true, lens: true, longer: HOLE });
  assert.equal(countPeaks(cardOf(crossed, 1200, 0.03).row), 1, "one plain spot");
  const meet = D.meeting({ hits: on(crossed, "card") });
  assert.ok(meet.polarization < 0.01 && meet.contrast < 0.01);
});

test("a Mach–Zehnder: all the light out of one side; which way it went marked, half out of each", () => {
  const side = 8 * HOLE;
  const both = (extra) => {
    const result = run([
      laser(),
      { id: "cube1", kind: "bsCube", x: 0.2, y: 0, angle: 0 },
      { id: "mirror1", kind: "mirror", x: 0.2 + side, y: 0, angle: 135 * DEG },
      { id: "mirror2", kind: "mirror", x: 0.2, y: side, angle: -45 * DEG },
      { id: "cube2", kind: "bsCube", x: 0.2 + side, y: side, angle: 0 },
      { id: "a", kind: "meter", x: 0.2 + 2 * side, y: side, angle: 0 },
      { id: "b", kind: "meter", x: 0.2 + side, y: 2 * side, angle: 90 * DEG }
    ].concat(extra));
    return ["a", "b"].map((id) => D.meter({ hits: on(result, id) }).power);
  };
  const all = 4 * 0.47 * 0.47 * 0.99 * 5e-3;
  const [a, b] = both([]);
  assertClose(a, all, 0.01);
  assert.ok(b < 1e-9, "the other side: " + b);
  const marked = both([{ id: "half", kind: "halfWave", x: 0.3, y: 0, angle: 0, settings: { theta: 45 * DEG } }]);
  assertClose(marked[0], all / 2, 0.02);
  assertClose(marked[1], all / 2, 0.02);
});

test("two partly reflecting mirrors facing each other: a resonator, nearly all the light through or nearly none, none lost", () => {
  // The round trips' beams get wider one by one; all of them add as waves
  // (until 2026-12-31 those 1.5 times wider than the first did not, and up
  // to a quarter of the light was lost or made).
  const R = 0.8;
  const through = [];
  for (let i = 0; i < 40; i++) {
    const result = run([
      laser("hene", { x: -0.3 }),
      { id: "one", kind: "partMirror", x: 0, y: 0, angle: 0, settings: { refl: R } },
      { id: "two", kind: "partMirror", x: 0.05 + i * HENE / 80, y: 0, angle: 180 * DEG, settings: { refl: R } },
      { id: "meter", kind: "meter", x: 0.4, y: 0, angle: 0 }
    ]);
    let all = 0;
    let after = 0;
    for (const beam of D.beams({ segments: result.segments })) {
      const finish = result.segments[beam.index].finish;
      if (finish.kind === "optic") continue;
      all += beam.power / 5e-3;
      if (finish.partId === "meter") after += beam.power / 5e-3;
    }
    assertClose(all, 1, 0.01, "all the light comes out, step " + i);
    assertClose(D.meter({ hits: on(result, "meter") }).power / 5e-3, after, 0.01, "the meter reads the beam that is drawn");
    through.push(after);
  }
  assert.ok(Math.max(...through) > 0.9, "in step: " + Math.max(...through));
  assertClose(Math.min(...through), Math.pow((1 - R) / (1 + R), 2), 0.05, "out of step: ((1 − R)/(1 + R))²");
});

test("a meeting in numbers: the paths, the contrast, in step or not", () => {
  const equal = D.meeting({ hits: on(plainMichelson({}), "card") });
  assertClose(equal.step, 1, 1e-3);
  assertClose(equal.contrast, 1, 1e-3);
  assertClose(D.meeting({ hits: on(plainMichelson({ longer: HENE / 4 }), "card") }).step, -1, 1e-3);
  const longer = D.meeting({ hits: on(plainMichelson({ lens: true, longer: HOLE }), "card") });
  assertClose(longer.path, 2 * HOLE, 1e-6);
  assert.ok(longer.fringes > 5);
  assert.equal(D.meeting({ hits: on(run([laser(), { id: "card", kind: "screen", x: 0.3, y: 0, angle: 0 }]), "card") }), null, "one beam meets nothing");
});

test("a close-up: round the light, on the face; the whole face for wide light", () => {
  const within = { xMin: -0.03, xMax: 0.03, zMin: -0.03, zMax: 0.03 };
  const near = D.closeUp({ hits: on(plainMichelson({}), "card"), within: within });
  assertClose(near.xMax - near.xMin, 2e-3, 1e-9);
  assertClose((near.xMax + near.xMin) / 2, 0, 1, "", 1e-4);
  const lamp = run([{ id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0 }, { id: "card", kind: "screen", x: 0.3, y: 0, angle: 0 }]);
  assert.deepEqual(plain(D.closeUp({ hits: on(lamp, "card"), within: within })), within);
  // No light: the whole face (it was a window at NaN).
  assert.deepEqual(plain(D.closeUp({ hits: [], within: within })), within);
  // A wide, low card: a square piece of it, cut to the card's height.
  const low = { xMin: -0.25, xMax: 0.25, zMin: -0.02, zMax: 0.02 };
  const piece = D.closeUp({ hits: on(lamp, "card"), within: low });
  assertClose(piece.zMax - piece.zMin, 0.04, 1e-9);
  assert.ok(piece.xMax - piece.xMin >= 0.04 && piece.xMax - piece.xMin < 0.2, "not the whole half metre");
  // Light far from a wide card's middle is found there.
  const beside = run([Object.assign(laser(), { y: 0.2 }), { id: "card", kind: "screen", x: 0.3, y: 0, angle: 0, settings: { width: 0.5, height: 0.04 } }]);
  const there = D.closeUp({ hits: on(beside, "card"), within: low });
  assertClose((there.xMin + there.xMax) / 2, 0.2, 1e-6);
});

test("the prism's spectrum is one smooth band, not a row of the lamp's 31 samples", () => {
  const setup = O.setups.byId("prismSpectrum");
  const card = setup.parts.find((part) => part.kind === "screen");
  const result = O.trace.run({ parts: plain(setup.parts), bounds: O.setups.LIGHT_BOUNDS });
  const nx = 240;
  const picture = D.image({ hits: on(result, card.id), grid: { xMin: -0.03, xMax: 0.03, nx: nx, zMin: -2.5e-4, zMax: 2.5e-4, nz: 1 } });
  const row = [];
  for (let i = 0; i < nx; i++) row.push(picture.layers.reduce((sum, layer) => sum + layer.irradiance[i], 0));
  const top = Math.max(...row);
  const bright = row.map((value, i) => (value > 0.3 * top ? i : -1)).filter((i) => i >= 0);
  const between = row.slice(bright[0], bright[bright.length - 1] + 1);
  assert.ok(between.length > 20, "a band " + between.length + " points wide");
  assert.ok(Math.min(...between) > 0.25 * top, "with no dark gaps");
});

test("a 100 µm slit 1 m before the screen: the first zero at λL/b = 6.33 mm", () => {
  const result = run([
    laser(),
    { id: "slit", kind: "slit", x: 0.05, y: 0, angle: 0, settings: { width: 100e-6 } },
    { id: "card", kind: "screen", x: 1.05, y: 0, angle: 0 }
  ]);
  const row = rowAt(on(result, "card"), -0.012, 0.012, 2401);
  const middle = 1200;
  const zero = firstMinimumAfter(row, middle);
  assertClose(row.xs[zero], 632.8e-9 * 1.0 / 100e-6, 5e-3);
  assert.ok(row.values[zero] < 1e-3 * row.values[middle], "dark there");
});

test("a 50 µm pinhole: the first dark ring at 1.22λ/D = 15.4 mrad, and behind a lens at its focal plane", () => {
  const result = run([
    laser(),
    { id: "pin", kind: "slit", x: 0.05, y: 0, angle: 0, settings: { shape: "pinhole", diameter: 50e-6 } },
    { id: "card", kind: "screen", x: 1.05, y: 0, angle: 0 }
  ]);
  const row = rowAt(on(result, "card"), -0.03, 0.03, 1501);
  const ring = firstMinimumAfter(row, 750);
  assertClose(row.xs[ring], 1.22 * 632.8e-9 / 50e-6, 0.01);

  const f = 0.1 * (O.glass.index({ glass: "nbk7", lam: 587.6e-9 }) - 1) / (O.glass.index({ glass: "nbk7", lam: 632.8e-9 }) - 1);
  const focused = run([
    laser(),
    { id: "pin", kind: "slit", x: 0.05, y: 0, angle: 0, settings: { shape: "pinhole", diameter: 50e-6 } },
    { id: "lens", kind: "lens", x: 0.15, y: 0, angle: 0, settings: { focal: 0.1 } },
    { id: "card", kind: "screen", x: 0.15 + f, y: 0, angle: 0 }
  ]);
  const near = rowAt(on(focused, "card"), -3e-3, 3e-3, 601);
  const nearRing = firstMinimumAfter(near, 300);
  assertClose(near.xs[nearRing], 1.22 * 632.8e-9 * f / 50e-6, 0.03, "the far field at the focus: 1.22λf/D");
});

test("a 2 mm iris 5 cm before the screen casts its sharp shadow (too near for the integral)", () => {
  const result = run([
    laser("green"),
    { id: "iris", kind: "iris", x: 0.05, y: 0, angle: 0, settings: { diameter: 2e-3 } },
    { id: "card", kind: "screen", x: 0.1, y: 0, angle: 0 }
  ]);
  const row = rowAt(on(result, "card"), -2e-3, 2e-3, 401);
  const at = (x) => row.values[Math.round((x + 2e-3) / 4e-3 * 401 - 0.5)];
  assert.ok(at(0.9e-3) > 0.5 * at(0), "light inside the hole's shadow");
  assert.equal(at(1.1e-3), 0, "dark outside it");
});

test("the lamp behind wide openings: no opening makes the meter read more, and it reads what single rays give", () => {
  // The lamp's light ray by ray: places Ø24 mm and directions ±2° (1/e²),
  // each chosen by itself, and straight lines through every opening.
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const spread = (w) => w / 2 * Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());
  const rays = Array.from({ length: 4e4 }, () => [spread(12e-3), spread(12e-3), spread(2 * Math.PI / 180), spread(2 * Math.PI / 180)]);
  const through = (ray, x, radius) => Math.hypot(ray[0] + ray[2] * x, ray[1] + ray[3] * x) < radius;
  const byRays = (openings, x) => rays.filter((ray) => openings.every((one) => through(ray, one.x, one.radius)) && through(ray, x, 4.75e-3)).length / rays.length;
  const meterAt = (parts, x) => D.meter({ hits: on(run([laser("lamp")].concat(parts, { id: "meter", kind: "meter", x, y: 0, angle: 0 })), "meter") }).power / 4.3e-3;
  const iris = (x, diameter) => ({ id: "iris", kind: "iris", x, y: 0, angle: 0, settings: { diameter } });
  const filter = (id, x) => ({ id, kind: "nd", x, y: 0, angle: 0, settings: { od: 0.1 } });
  const bare = meterAt([], 0.45);
  assertClose(bare, byRays([], 0.45), 0.03, "the lamp alone");
  [25e-3, 5e-3].forEach((diameter) => {
    const read = meterAt([iris(0.15, diameter)], 0.45);
    assert.ok(read < bare, "an iris of " + diameter + " m: " + read + " against " + bare);
    assertClose(read, byRays([{ x: 0.15, radius: diameter / 2 }], 0.45), 0.2, "an iris of " + diameter + " m");
  });
  // Two weak grey filters, each Ø23 mm inside its mount.
  const both = meterAt([filter("nd1", 0.15), filter("nd2", 0.3)], 0.45);
  assertClose(both, 10 ** -0.2 * byRays([{ x: 0.15, radius: 11.5e-3 }, { x: 0.3, radius: 11.5e-3 }], 0.45), 0.2, "two filters");
});

test("the meter: all of a small beam, part of the wide lamp; its range", () => {
  const hene = run([laser(), { id: "meter", kind: "meter", x: 0.3, y: 0, angle: 0 }]);
  const reading = D.meter({ hits: on(hene, "meter") });
  assertClose(reading.power, 5e-3, 1e-6);
  assert.equal(reading.underRange, false);

  const lamp = run([laser("lamp"), { id: "meter", kind: "meter", x: 0.01, y: 0, angle: 0 }]);
  const seen = D.meter({ hits: on(lamp, "meter") }).power;
  const w = 12e-3;
  assertClose(seen, 4.3e-3 * (1 - Math.exp(-2 * 4.75e-3 ** 2 / w ** 2)), 0.02, "the Ø9.5 mm disc in the Ø24 mm beam");

  const dim = run([laser(),
    { id: "nd1", kind: "nd", x: 0.1, y: 0, angle: 0, settings: { od: 4 } },
    { id: "nd2", kind: "nd", x: 0.15, y: 0, angle: 0, settings: { od: 1.5 } },
    { id: "meter", kind: "meter", x: 0.3, y: 0, angle: 0 }]);
  const faint = D.meter({ hits: on(dim, "meter") });
  assertClose(faint.power, 5e-3 * 10 ** -5.5, 0.01, "OD 5.5: 16 nW (light under 10⁻⁶ of its source is not followed)");
  assert.equal(faint.underRange, true, "under 50 nW");

  // No upper limit: 300 W reads 300 W.
  const strong = on(hene, "meter").map((hit) => Object.assign({}, hit, { power: hit.power * 6e4 }));
  const big = D.meter({ hits: strong });
  assertClose(big.power, 300, 1e-6);
  assert.equal(big.underRange, false);
});

test("the photon detector: a click for every photon of a single-photon source in its window; a laser keeps its lamp lit", () => {
  const photons = run([laser("photonSource"), { id: "counter", kind: "photonDetector", x: 0.3, y: 0, angle: 0 }]);
  const seen = D.counter({ hits: on(photons, "counter") });
  assert.equal(seen.chances.length, 1);
  assert.equal(seen.chances[0].source, "laser");
  assertClose(seen.chances[0].chance, 1, 1e-6, "the whole 1 mm beam lands in the Ø8 mm window");
  assert.equal(seen.lit, false, "single photons do not keep the lamp lit");
  const source = O.sources.SOURCES.photonSource;
  assertClose(source.power, source.rate * 6.62607015e-34 * C / source.lam, 1e-12, "two photons' energy a second");
  assert.equal(D.meter({ hits: on(run([laser("photonSource"), { id: "meter", kind: "meter", x: 0.3, y: 0, angle: 0 }]), "meter") }).underRange, true,
    "far too little light for the meter");

  const half = run([laser("photonSource"),
    { id: "cube", kind: "bsCube", x: 0.2, y: 0, angle: 0 },
    { id: "counter", kind: "photonDetector", x: 0.4, y: 0, angle: 0 }]);
  assertClose(D.counter({ hits: on(half, "counter") }).chances[0].chance, 0.47, 0.01, "a 50:50 cube: half the photons, its 47 %");

  const bright = D.counter({ hits: on(run([laser(), { id: "counter", kind: "photonDetector", x: 0.3, y: 0, angle: 0 }]), "counter") });
  assert.equal(bright.chances.length, 0);
  assertClose(bright.light, 5e-3, 1e-6);
  assert.equal(bright.lit, true, "ordinary light keeps the lamp lit");
  assert.equal(D.counter({ hits: [] }).lit, false);
  assert.throws(() => D.counter({ hits: [{}] }), /not a hit/);
});

test("the camera: 1.8×10⁷ e⁻ on the bare HeNe's centre pixel in 40 µs; it needs OD 3.3", () => {
  const grid = { xMin: -1.725e-6, xMax: 1.725e-6, nx: 1, zMin: -1.725e-6, zMax: 1.725e-6, nz: 1 };
  const shot = (od) => {
    // Near the laser's waist, as the doc's number is.
    const parts = [laser(), { id: "camera", kind: "camera", x: 0.02, y: 0, angle: 0 }];
    if (od) parts.splice(1, 0, { id: "nd", kind: "nd", x: 0.01, y: 0, angle: 0, settings: { od: od } });
    return D.camera({ hits: on(run(parts), "camera"), grid: grid, exposure: 40e-6 });
  };
  const bare = shot(0);
  assertClose(bare.peak, 1.8e7, 0.03);
  assert.equal(bare.counts[0], 1023, "saturated");
  assert.equal(bare.saturated, 1);
  assert.equal(shot(3).saturated, 1, "OD 3 is not enough");
  const filtered = shot(3.3);
  assert.equal(filtered.saturated, 0, "OD 3.3 is");
  assert.ok(filtered.counts[0] > 700 && filtered.counts[0] < 1023);
  assertClose(D.quantumEfficiency(550e-9), 0.695, 1e-12);
});

test("bad inputs are refused", () => {
  const result = run([laser(), { id: "a", kind: "screen", x: 0.3, y: 0, angle: 0 }]);
  const hits = on(result, "a");
  const grid = { xMin: -1e-3, xMax: 1e-3, nx: 10, zMin: -1e-3, zMax: 1e-3, nz: 10 };
  assert.throws(() => D.image({ hits: hits.concat([Object.assign({}, hits[0], { partId: "b" })]), grid }), /one part/);
  assert.throws(() => D.image({ hits, grid: Object.assign({}, grid, { nx: 0 }) }), /nx must be/);
  assert.throws(() => D.image({ hits: [{}], grid }), /not a hit/);
  assert.throws(() => D.camera({ hits, grid, exposure: 30 }), /exposure/);
  assert.throws(() => D.coherence({ kind: "sun", delay: 0 }), /kind must be one of/);
});

// ----- Number 4: the gas lamp's coherence and the spectrometer (doc §17) -----

test("a gas's line stays in step for millimetres, not for ever; two lines or more beat", () => {
  const contrast = (kind, path) => {
    const gamma = D.coherence({ kind: kind, delay: path / C });
    return Math.hypot(gamma.re, gamma.im);
  };
  assertClose(contrast("gasLamp", 0), 1, 1e-12);
  const fringes = (difference) => {
    const values = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((part) => {
      const result = run([
        laser("gasLamp", { settings: { gas: "sodium" } }),
        { id: "iris", kind: "iris", x: 0.02, y: 0, angle: 0, settings: { diameter: 2e-3 } },
        { id: "cube", kind: "bsCube", x: 0.1, y: 0, angle: 0 },
        { id: "arm1", kind: "stageMirror", x: 0.2, y: 0, angle: 180 * DEG, settings: { travel: 0 } },
        { id: "arm2", kind: "mirror", x: 0.1, y: 0.1 + difference / 2 + part * 589.2e-9 / 2, angle: -90 * DEG },
        { id: "meter", kind: "meter", x: 0.1, y: -0.05, angle: -90 * DEG }
      ]);
      return D.meter({ hits: on(result, "meter") }).power;
    });
    return (Math.max(...values) - Math.min(...values)) / (Math.max(...values) + Math.min(...values));
  };
  // Sodium's two yellow lines, 2 : 1, 0.59 nm apart: in step at equal arms,
  // and where one is half a wave behind, λ²/2Δλ = 0.294 mm of path, only
  // (2 − 1)/(2 + 1) of the contrast is left; at twice that it is back.
  const equal = fringes(0);
  assert.ok(equal > 0.9, "equal arms: " + equal);
  const beat = 589.0e-9 * 589.59e-9 / 0.59e-9;
  assertClose(beat, 0.589e-3, 0.002);
  assertClose(fringes(beat / 2) / equal, 1 / 3, 0.1, "half a beat");
  assert.ok(fringes(beat) > 0.9 * equal, "a whole beat");
  assert.ok(fringes(60e-3) < 0.1 * equal, "6 cm apart: no fringes");
});

function spectrumOf(parts) {
  const result = run(parts.concat({ id: "spec", kind: "spectrometer", x: 0.4, y: 0, angle: 0 }));
  return { result: result, seen: D.spectrum({ hits: on(result, "spec") }) };
}

// The curve's value at a wavelength, and its width at half its height there.
function curveAt(seen, lam) {
  return seen.curve[Math.round((lam - seen.from) / seen.step)];
}

test("the spectrometer: a laser is a thin peak at its wavelength, 1.5 nm wide; nothing without light", () => {
  const { seen } = spectrumOf([laser()]);
  assert.deepEqual(plain(seen.lines.map((line) => Math.round(line.lam * 1e10) / 10)), [632.8]);
  assertClose(seen.power, 5e-3, 1e-3);
  assertClose(Math.max(...seen.curve), 1, 1e-12, "the strongest fills the picture");
  const wide = seen.curve.filter((value) => value >= 0.5).length * seen.step;
  assert.ok(wide > 1.2e-9 && wide < 1.9e-9, "1.5 nm at half height: " + wide);
  assert.ok(curveAt(seen, 626e-9) < 1e-6, "nothing beside it");
  assert.equal(seen.infrared, false);
  assertClose(seen.from + (seen.curve.length - 1) * seen.step, 720e-9, 1e-9);

  const none = spectrumOf([laser("hene", { settings: { on: false } })]).seen;
  assert.equal(none.dark, true);
  assert.deepEqual(plain(none.lines), []);
  assert.ok(none.curve.every((value) => value === 0));
  assert.equal(spectrumOf([laser("photonSource")]).seen.dark, true, "two photons a second are no light to it");
});

test("the spectrometer: two lasers together, their peaks in the ratio of their powers; the curve holds the power", () => {
  // The red laser straight through a cube (47 %), the green one turned into the same way (47 %) behind OD 0.3.
  const { result, seen } = spectrumOf([
    laser(),
    { id: "green", kind: "green", x: 0.1, y: -0.2, angle: 90 * DEG },
    { id: "nd", kind: "nd", x: 0.1, y: -0.1, angle: 0.5 * Math.PI, settings: { od: 0.3 } },
    { id: "cube", kind: "bsCube", x: 0.1, y: 0, angle: 0 }
  ]);
  const red = 5e-3 * 0.47;
  const green = 4.5e-3 * 0.47 * 10 ** -0.3;
  const arriving = on(result, "spec").reduce((sum, hit) => sum + hit.power, 0);
  assertClose(arriving, red + green, 1e-3);
  assert.equal(seen.lines.length, 2);
  const [short, long] = seen.lines;
  assertClose(short.lam, 532e-9, 1e-9);
  assertClose(short.power / long.power, green / red, 2e-3);
  assertClose(curveAt(seen, 532e-9) / curveAt(seen, 632.8e-9), green / red, 0.02, "the heights");
  // The area under each peak is its share of the power.
  const area = (from, to) => seen.curve.reduce((sum, value, i) => {
    const lam = seen.from + i * seen.step;
    return lam > from && lam < to ? sum + value : sum;
  }, 0);
  assertClose(area(520e-9, 545e-9) / area(620e-9, 645e-9), green / red, 2e-3, "the areas");
});

test("the spectrometer: white light is one smooth curve rising to the red, a gas separate lines, infrared a longer axis", () => {
  const white = spectrumOf([laser("lamp")]).seen;
  assert.deepEqual(plain(white.lines), [], "no lines in white light");
  // Planck at 2796 K between two colours, from λ⁻⁵/(e^(hc/λkT) − 1).
  const planck = (lam) => lam ** -5 / (Math.exp(1.438777e-2 / (lam * 2796)) - 1);
  for (const nm of [450, 500, 555, 600, 650]) {
    assertClose(curveAt(white, nm * 1e-9) / curveAt(white, 620e-9), planck(nm * 1e-9) / planck(620e-9), 0.02, nm + " nm");
  }
  for (let i = 1; i < white.curve.length; i++) {
    assert.ok(Math.abs(white.curve[i] - white.curve[i - 1]) < 0.03, "smooth");
  }

  const names = (gas) => plain(spectrumOf([laser("gasLamp", { settings: { gas: gas } })]).seen.lines.map((line) => Math.round(line.lam * 1e9)));
  assert.deepEqual(names("hydrogen"), [410, 434, 486, 656]);
  assert.deepEqual(names("sodium"), [589], "closer than it can tell apart");
  assert.deepEqual(names("mercury"), [405, 436, 546, 577, 579]);
  const hydrogen = spectrumOf([laser("gasLamp")]).seen;
  for (const nm of [420, 460, 520, 589, 632.8, 680]) assert.ok(curveAt(hydrogen, nm * 1e-9) < 1e-6, "dark between the lines, at " + nm);

  const pump = spectrumOf([laser("pumpDiode", { settings: { power: 1 } })]).seen;
  assert.equal(pump.infrared, true);
  assert.equal(Math.round(pump.lines[0].lam * 1e9), 808);
  assertClose(pump.from + (pump.curve.length - 1) * pump.step, 1100e-9, 1e-9);
});

test("the spectrometer: its own 10 mm lens decides how much comes in", () => {
  // The white lamp's beam, w ≈ 12 mm wide where the head stands right in front.
  const near = run([laser("lamp"), { id: "spec", kind: "spectrometer", x: 0.01, y: 0, angle: 0 }]);
  const seen = D.spectrum({ hits: on(near, "spec") });
  assertClose(seen.power, 4.3e-3 * (1 - Math.exp(-2 * (5 / 12) ** 2)), 0.02);
  // Sharp lines on a screen are not smeared over the gaps, as white light's samples are.
  const spread = (kind) => {
    const result = run([
      laser(kind),
      { id: "slit", kind: "slit", x: 0.05, y: 0, angle: 0, settings: { width: 300e-6, size: 50e-3 } },
      { id: "lens", kind: "lens", x: 0.25, y: 0, angle: 0, settings: { focal: 0.1 } },
      { id: "grating", kind: "grating", x: 0.27, y: 0, angle: 0 },
      { id: "card", kind: "screen", x: 0.45, y: 0, angle: 0, settings: { width: 0.2 } }
    ]);
    const image = D.image({ hits: on(result, "card"), grid: { xMin: 0.018, xMax: 0.045, nx: 540, zMin: -1e-4, zMax: 1e-4, nz: 1 } });
    const total = image.xs.map((x, i) => image.layers.reduce((sum, layer) => sum + layer.irradiance[i], 0));
    const most = Math.max(...total);
    return total.filter((value) => value < 1e-3 * most).length / total.length;
  };
  assert.ok(spread("gasLamp") > 0.5, "mostly dark between hydrogen's lines: " + spread("gasLamp"));
});

test("light focused finer than the picture's points keeps its power there, wherever it falls between them", () => {
  [0, 0.05e-3, 0.1e-3, 0.125e-3, 0.2e-3].forEach((aside) => {
    const hits = O.trace.run({
      parts: [
        { id: "laser", kind: "hene", x: 0, y: aside, angle: 0, settings: {} },
        { id: "lens", kind: "lens", x: 0.3, y: aside, angle: 0, settings: { focal: 0.1 } },
        { id: "screen", kind: "screen", x: 0.4, y: 0, angle: 0, settings: {} }
      ],
      bounds: BOUNDS
    }).hits.filter((hit) => hit.partId === "screen");
    const grid = { xMin: -5e-3, xMax: 5e-3, zMin: -5e-3, zMax: 5e-3, nx: 40, nz: 40 };
    const picture = O.detect.image({ hits: hits, grid: grid }).layers[0].irradiance.reduce((sum, value) => sum + value, 0) * Math.pow(0.25e-3, 2);
    assertClose(picture, hits[0].power, 0.05, aside * 1e3 + " mm aside");
  });
});
