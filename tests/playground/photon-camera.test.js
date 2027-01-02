/* The photon camera (docs/playground-physics.md §16): how likely each place
   is, and dots that fall by it. The random numbers are seeded, the same ones
   on every run. What is expected is worked out here from the textbook's
   formulas, not by the engine. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadEngine, assertClose, DEG } = require("./helpers.js");
const { oldSetup } = require("./old-setups.js");

const O = loadEngine();
const D = O.detect;
const SIZE = 13.3e-3;
const LAM = 632.8e-9;
const BOUNDS = Object.freeze({ xMin: -2, xMax: 2, yMin: -1, yMax: 1 });

const run = (parts) => O.trace.run({ parts: parts, bounds: BOUNDS });
const on = (result, id) => result.hits.filter((hit) => hit.partId === id);
const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: angle || 0, settings: settings || {} });
const source = () => part("source", "photonSource", 0, 0);
const seenBy = (parts, id) => D.photonCamera({ hits: on(run(parts), id || "camera") });

// Numbers from 0 up to 1, the same after each seed (the "mulberry32" recipe).
function seeded(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function dots(places, count, seed) {
  const random = seeded(seed);
  return Array.from({ length: count }, () => D.landing({ places: places, random: [random(), random(), random()] }));
}

// Pearson's χ² of the dots across the sensor against shares that add up to 1.
function chiSquare(found, shares) {
  const counted = shares.map(() => 0);
  found.forEach((dot) => { counted[Math.floor((dot.x / SIZE + 0.5) * shares.length)] += 1; });
  return shares.reduce((sum, share, i) => sum + (counted[i] - share * found.length) ** 2 / (share * found.length), 0);
}

// The setup photonSlit: two slits b wide and d apart, 0.1 m from the source,
// a −50 mm lens 25 mm behind them, the camera 500 mm behind the lens.
const SETUP = oldSetup("photonSlit");
const SLIT = 50e-6;
const APART = 250e-6;
const setupHits = () => on(O.trace.run({ parts: SETUP.parts, bounds: O.setups.BOUNDS }), "camera");

// Its lens, as a maker lists it: N-BK7 (n = 1.5151 at 632.8 nm), the front
// face hollow with a 25.84 mm radius, the back flat, 2 mm thick in the
// middle. By hand, from the slits to the camera: the height is A·y + B·θ.
const POWER = (1.5151 - 1) / 25.84e-3;
const BEHIND = 2e-3 / 1.5151 + 0.499;
const A = 1 + POWER * BEHIND;
const B = 0.024 * A + BEHIND;
const STRIPE = LAM * B / APART;

// Huygens: every strip of the two slits sends its own wave through the lens.
function waves(x) {
  const zR = Math.PI * 0.25e-6 / LAM;
  const w = 0.5e-3 * Math.sqrt(1 + (0.1 / zR) ** 2);
  const bend = 0.1 * (1 + (zR / 0.1) ** 2);
  let re = 0;
  let im = 0;
  for (const middle of [-APART / 2, APART / 2]) {
    for (let i = 0; i < 40; i++) {
      const u = middle + ((i + 0.5) / 40 - 0.5) * SLIT;
      const phase = Math.PI / LAM * (u * u / bend + (A * u * u - 2 * x * u) / B);
      const height = Math.exp(-u * u / (w * w));
      re += height * Math.cos(phase);
      im += height * Math.sin(phase);
    }
  }
  return re * re + im * im;
}

// Without the lens, `far` from the slits: the textbook's pattern of §16.
const oneSlit = (x, far) => { const u = Math.PI * SLIT * x / (LAM * far); return u === 0 ? 1 : (Math.sin(u) / u) ** 2; };
const textbook = (x, far) => oneSlit(x, far) * Math.cos(Math.PI * APART * x / (LAM * far)) ** 2;

// The light in each of `bins` upright strips of the sensor, as shares.
function sharesOf(light, bins) {
  const wide = SIZE / bins;
  const each = Array.from({ length: bins }, (_, i) => integral(light, -SIZE / 2 + i * wide, -SIZE / 2 + (i + 1) * wide, 100));
  const all = each.reduce((sum, value) => sum + value, 0);
  return each.map((value) => value / all);
}

function integral(f, from, to, steps) {
  const step = (to - from) / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) sum += f(from + (i + 0.5) * step) * step;
  return sum;
}

test("every photon of a narrow beam leaves a dot, round the beam's middle and as wide as the beam", () => {
  const seen = seenBy([source(), part("camera", "photonCamera", 0.3, 0)]);
  assert.equal(seen.chances.length, 1);
  assert.equal(seen.chances[0].source, "source");
  assertClose(seen.chances[0].chance, 1, 1e-3);
  assert.equal(seen.lit, false);
  // w = w₀√(1 + (z/z_R)²); the brightness is a bell of σ = w/2 each way.
  const w = 0.5e-3 * Math.sqrt(1 + (0.3 * LAM / (Math.PI * 0.25e-6)) ** 2);
  const found = dots(seen.chances[0].places, 20000, 1);
  for (const axis of ["x", "z"]) {
    const mean = found.reduce((sum, dot) => sum + dot[axis], 0) / found.length;
    const spread = Math.sqrt(found.reduce((sum, dot) => sum + (dot[axis] - mean) ** 2, 0) / found.length);
    assert.ok(Math.abs(mean) < 4 * w / 2 / Math.sqrt(found.length), axis + ": the middle is at " + mean);
    assertClose(spread, w / 2, 0.02, axis + ": its spread");
  }
});

test("the camera's edge: half a beam beside it gives half the dots", () => {
  const seen = seenBy([source(), part("camera", "photonCamera", 0.3, SIZE / 2)]);
  assertClose(seen.chances[0].chance, 0.5, 0.01);
  for (const dot of dots(seen.chances[0].places, 2000, 2)) assert.ok(Math.abs(dot.x) <= SIZE / 2 && Math.abs(dot.z) <= SIZE / 2);
});

test("the places are the light's own picture: the same as detect.image, cell by cell", () => {
  const hits = setupHits();
  const places = D.photonCamera({ hits: hits }).chances[0].places;
  const { xMin, xMax, nx, zMin, zMax, nz, sums } = places;
  const seen = D.image({ hits: hits, grid: { xMin, xMax, nx, zMin, zMax, nz } });
  assert.equal(seen.layers.length, 1, "one colour");
  const light = seen.layers[0].irradiance;
  const all = light.reduce((sum, value) => sum + value, 0);
  light.forEach((value, n) => {
    const share = (sums[n] - (n ? sums[n - 1] : 0)) / sums[sums.length - 1];
    assert.ok(Math.abs(share - value / all) < 1e-9, "cell " + n);
  });
});

// 40 strips, so 39 free numbers: χ² is above 72.1 by chance once in a thousand.
const LIMIT = 72.1;

test("the double slit's dots: chi-square against the textbook's stripes", () => {
  const far = 0.8;
  const seen = seenBy([source(), part("slits", "slit", 0.1, 0, 0, { shape: "double", width: SLIT, separation: APART }),
    part("camera", "photonCamera", 0.1 + far, 0)]);
  const found = dots(seen.chances[0].places, 5000, 3);
  const fit = chiSquare(found, sharesOf((x) => textbook(x, far), 40));
  assert.ok(fit < LIMIT, "χ² " + fit.toFixed(1));
  // The same test tells these stripes from none, and from slightly wider ones.
  assert.ok(chiSquare(found, sharesOf((x) => oneSlit(x, far), 40)) > 10 * LIMIT, "one slit's light does not fit");
  assert.ok(chiSquare(found, sharesOf((x) => textbook(x, 1.05 * far), 40)) > 3 * LIMIT, "stripes 5 % wider do not fit");
});

test("the setup's dots: chi-square against Huygens' waves through its lens", () => {
  const seen = D.photonCamera({ hits: setupHits() });
  const fit = chiSquare(dots(seen.chances[0].places, 5000, 4), sharesOf(waves, 40));
  assert.ok(fit < LIMIT, "χ² " + fit.toFixed(1));
});

test("the setup: 1.93 mm stripes, 12 % of the photons caught, dark stripes stay empty", () => {
  assertClose(STRIPE, 1.93e-3, 0.005);
  const seen = D.photonCamera({ hits: setupHits() });
  // Through the slits: the beam's brightness there. Then what the sensor gets
  // of the stripes across, and of the beam's height up and down.
  const zR = Math.PI * 0.25e-6 / LAM;
  const bell = (w) => (x) => Math.sqrt(2 / Math.PI) / w * Math.exp(-2 * x * x / (w * w));
  const atSlits = 0.5e-3 * Math.sqrt(1 + (0.1 / zR) ** 2);
  const through = 2 * integral(bell(atSlits), APART / 2 - SLIT / 2, APART / 2 + SLIT / 2, 100);
  const across = integral(waves, -SIZE / 2, SIZE / 2, 4000) / integral(waves, -0.3, 0.3, 60000);
  const up = 0.5e-3 * Math.sqrt(A * A + ((0.1 * A + B) / zR) ** 2);
  const upright = integral(bell(up), -SIZE / 2, SIZE / 2, 2000);
  assertClose(seen.chances[0].chance, through * across * upright, 0.01);

  const found = dots(seen.chances[0].places, 20000, 5);
  const near = (x) => found.filter((dot) => Math.abs(dot.x - x) < 0.05 * STRIPE).length;
  for (const side of [-1, 1]) {
    // Within a twentieth of a stripe of a dark one's middle: (π/20)²/3 = 0.8 % of a bright one's light.
    assert.ok(near(side * STRIPE / 2) < 0.03 * near(0), "dark: " + near(side * STRIPE / 2) + ", bright: " + near(0));
  }
});

test("a photon is caught once: λ/2 and a polarizing cube share the photons between the camera and the photon detector", () => {
  const sharing = (theta) => {
    const result = run([source(),
      part("plate", "halfWave", 0.1, 0, 0, { theta: theta * DEG }),
      part("cube", "pbs", 0.2, 0),
      part("camera", "photonCamera", 0.4, 0),
      part("up", "photonDetector", 0.2, 0.2, 90 * DEG),
      part("down", "photonDetector", 0.2, -0.2, -90 * DEG)]);
    const chance = (seen) => seen.chances.reduce((sum, one) => sum + one.chance, 0);
    const side = chance(D.counter({ hits: on(result, "up") })) + chance(D.counter({ hits: on(result, "down") }));
    return [chance(D.photonCamera({ hits: on(result, "camera") })), side];
  };
  for (const theta of [0, 10, 22.5, 30, 45]) {
    const [straight, side] = sharing(theta);
    assert.ok(straight + side <= 1 + 1e-9, theta + "°: " + (straight + side) + " in all");
    assert.ok(straight + side > 0.9, theta + "°: few are lost");
    // The plate at θ turns the polarization by 2θ.
    assert.ok(Math.abs(straight - Math.cos(2 * theta * DEG) ** 2) < 0.06, theta + "°: straight on " + straight.toFixed(3));
    assert.ok(Math.abs(side - Math.sin(2 * theta * DEG) ** 2) < 0.06, theta + "°: to the side " + side.toFixed(3));
  }
});

test("ordinary light blinds it; the single photons alone do not", () => {
  const blind = seenBy([part("laser", "hene", 0, 0), part("camera", "photonCamera", 0.3, 0)]);
  assert.equal(blind.chances.length, 0);
  assert.equal(blind.lit, true);
  assertClose(blind.light, 5e-3, 1e-3);
  const none = D.photonCamera({ hits: [] });
  assert.deepEqual([none.chances.length, none.light, none.lit], [0, 0, false]);
});

test("landing: inside the picture for every random number, refused for others", () => {
  const places = { xMin: -1, xMax: 1, nx: 2, zMin: 0, zMax: 2, nz: 2, sums: [0, 1, 1, 4] };
  const at = (...random) => D.landing({ places: places, random: random });
  // Cells 0 and 2 are dark: nothing lands there, not even at the very ends.
  assert.deepEqual(Object.values(at(0, 0, 0)), [0, 0]);
  assert.deepEqual(Object.values(at(0.24, 0.5, 0.5)), [0.5, 0.5]);
  assert.deepEqual(Object.values(at(0.25, 0.5, 0.5)), [0.5, 1.5]);
  assert.deepEqual(Object.values(at(1 - 1e-16, 0.5, 0.5)), [0.5, 1.5]);
  assert.throws(() => at(1.5, 0, 0), /landing/);
  assert.throws(() => at(0.5, NaN, 0), /landing/);
  assert.throws(() => D.landing({ places: places }), /landing/);
});

test("the picture: a dot for each photon, the right way up, never black again", async () => {
  const P = await import(path.join(__dirname, "..", "..", "js/playground/ui/photon-picture.js"));
  const picture = P.newPicture();
  const lightAt = (column, row) => picture.light[row * P.PIXELS + column];
  P.addDot(picture, 0.25, 0.875);                      // left, near the top
  assert.equal(picture.caught, 1);
  assert.equal(lightAt(P.PIXELS / 4, P.PIXELS / 8), 1);
  for (const [u, v] of [[0, 0], [1, 1], [0, 1], [1, 0]]) P.addDot(picture, u, v);     // the corners stay inside
  assert.equal(picture.caught, 5);
  assert.equal(lightAt(0, P.PIXELS - 1), 1);
  assert.equal(lightAt(P.PIXELS - 1, 0), 1);
  for (let i = 0; i < 9; i++) P.addDot(picture, 0.5, 0.5);
  assert.equal(picture.most, 9);
});
