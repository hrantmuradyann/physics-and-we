/* The detectors (stage P5) against docs/playground-physics.md §8–§10 and
   §12: coherence, interference, diffraction, the meter and the camera. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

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

test("coherence from each spectrum: the HeNe's three lines, the diodes' widths, the lamp's none", () => {
  const hene = (path) => {
    const gamma = D.coherence({ kind: "hene", delay: path / C });
    return Math.hypot(gamma.re, gamma.im);
  };
  assertClose(hene(0), 1, 1e-12);
  assertClose(hene(0.172), 0.5, 0.01, "½ at 17.2 cm");
  assert.ok(hene(0.345) < 1e-4, "0 at 34.5 cm");
  assertClose(hene(0.689), 1, 1e-3, "1 again at 68.9 cm: twice the cavity");
  assertClose(D.coherence({ kind: "green", delay: 1.25e-3 / C }).re, 0.5, 0.01, "green: ½ at 1.25 mm");
  assertClose(D.coherence({ kind: "violet", delay: 72e-6 / C }).re, 0.5, 0.02, "violet: ½ at 72 µm");
  assert.equal(D.coherence({ kind: "lamp", delay: 0 }).re, 0, "the lamp interferes with nothing");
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

test("a Michelson: one fringe per λ/2 of travel, full contrast at equal arms, ½ for the green at 1.25 mm", () => {
  const reading = (travel) => D.meter({ hits: on(michelson("hene", travel), "meter") }).power;
  assertClose(reading(316.4e-9), reading(0), 1e-3, "one fringe per λ/2");
  assert.ok(Math.abs(reading(158.2e-9) - reading(0)) > 1e-4, "half a fringe on, the meter reads another power");
  const even = visibility("hene", 0, 632.8e-9);
  assert.ok(even.visibility > 0.99, "full contrast: " + even.visibility);
  assertClose(even.most, 4 * 0.47 * 0.47 * 0.99 * 5e-3, 0.01, "bright: four times one arm");
  assertClose(visibility("green", 0.625e-3, 532e-9).visibility, 0.5, 0.03, "green: ½ at 1.25 mm path difference");
  const lamp = (travel) => D.meter({ hits: on(michelson("lamp", travel), "meter") }).power;
  assertClose(lamp(158.2e-9), lamp(0), 1e-5, "the lamp's light adds as irradiance: no fringes");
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

test("the meter: all of a small beam, part of the wide lamp; its range", () => {
  const hene = run([laser(), { id: "meter", kind: "meter", x: 0.3, y: 0, angle: 0 }]);
  const reading = D.meter({ hits: on(hene, "meter") });
  assertClose(reading.power, 5e-3, 1e-6);
  assert.equal(reading.overRange, false);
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
