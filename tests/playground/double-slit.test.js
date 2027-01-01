/* The double slit (docs/playground-physics.md §16) against the textbook:
   stripes λL/d apart under the light of one slit, whose zeros are λL/b apart;
   two slits four times as bright in the middle as one; less contrast when one
   gets more light; no light made or lost. The expected numbers are worked out
   here from those formulas, or by adding up Huygens' waves one by one. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const D = O.detect;
const BOUNDS = Object.freeze({ xMin: -4, xMax: 4, yMin: -2, yMax: 2 });
const HENE = 632.8e-9;
const GREEN = 532e-9;
const W_GREEN = 1.75e-3;                  // m: the green laser's 1/e² radius, wide and even over the slits

function run(parts) { return O.trace.run({ parts: parts, bounds: BOUNDS }); }
function on(result, id) { return result.hits.filter((hit) => hit.partId === id); }
function laser(kind, extra) { return Object.assign({ id: "laser", kind: kind, x: 0, y: 0, angle: 0 }, extra); }
function slits(settings, extra) {
  return Object.assign({ id: "slits", kind: "slit", x: 0.1, y: 0, angle: 0, settings: Object.assign({ shape: "double" }, settings) }, extra);
}
function card(distance, extra) { return Object.assign({ id: "card", kind: "screen", x: 0.1 + distance, y: 0, angle: 0 }, extra); }

// The irradiance along X at the beam's height, all colours together.
function rowAt(hits, from, to, nx) {
  const seen = D.image({ hits: hits, grid: { xMin: from, xMax: to, nx: nx, zMin: -1e-7, zMax: 1e-7, nz: 1 } });
  const values = seen.xs.map((x, i) => seen.layers.reduce((sum, layer) => sum + layer.irradiance[i], 0));
  return { xs: Array.from(seen.xs), values: values };
}
function near(row, x) {
  let best = 0;
  row.xs.forEach((one, i) => { if (Math.abs(one - x) < Math.abs(row.xs[best] - x)) best = i; });
  return best;
}
// The brightest place, and the darkest, within `half` of x.
function topNear(row, x, half) {
  let best = -1;
  row.xs.forEach((one, i) => { if (Math.abs(one - x) <= half && (best < 0 || row.values[i] > row.values[best])) best = i; });
  return { x: row.xs[best], value: row.values[best] };
}
function bottomNear(row, x, half) {
  let best = -1;
  row.xs.forEach((one, i) => { if (Math.abs(one - x) <= half && (best < 0 || row.values[i] < row.values[best])) best = i; });
  return { x: row.xs[best], value: row.values[best] };
}

test("the stripes are λL/d apart: 2.53 mm for a HeNe, slits 0.25 mm apart, a screen 1 m away", () => {
  const row = rowAt(on(run([laser("hene"), slits({ width: 40e-6, separation: 250e-6 }), card(1)]), "card"), -0.012, 0.012, 4001);
  const apart = HENE * 1 / 250e-6;
  assertClose(apart, 2.531e-3, 1e-3);
  for (const order of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) {
    // (The envelope pulls a bright stripe's top a little inwards.)
    assertClose(topNear(row, order * apart, 0.3 * apart).x, order * apart, 0, "bright stripe " + order, 0.05 * apart);
  }
  for (const order of [0.5, 1.5, 2.5]) {
    const dark = bottomNear(row, order * apart, 0.3 * apart);
    assertClose(dark.x, order * apart, 0.01, "dark between");
    assert.ok(dark.value < 1e-3 * row.values[near(row, 0)], "and dark");
  }
});

test("closer slits, wider stripes; half the distance, half as wide; green light, narrower than red", () => {
  const first = (kind, separation, distance, lam) => {
    const expected = lam * distance / separation;
    const row = rowAt(on(run([laser(kind), slits({ width: 20e-6, separation: separation }), card(distance)]), "card"), 0, 1.5 * expected, 1500);
    assertClose(topNear(row, expected, 0.4 * expected).x, expected, 0.02, kind + " " + separation);
  };
  first("hene", 100e-6, 1, HENE);
  first("hene", 500e-6, 1, HENE);
  first("hene", 250e-6, 0.5, HENE);
  first("green", 250e-6, 1, GREEN);
  first("violet", 250e-6, 1, 405e-9);
});

test("one slit's light is the envelope: dark at λL/b, and with d/b = 5 the fifth stripe is missing", () => {
  const b = 50e-6;
  const d = 250e-6;
  const row = rowAt(on(run([laser("green"), slits({ width: b, separation: d }), card(1)]), "card"), 0, 0.016, 4000);
  const apart = GREEN / d;
  const sinc2 = (x) => Math.pow(Math.sin(Math.PI * x) / (Math.PI * x), 2);
  const middle = row.values[0];
  for (const order of [1, 2, 3, 4, 6]) {
    assertClose(row.values[near(row, order * apart)] / middle, sinc2(order * b / d), 0.06, "stripe " + order + " under the envelope");
  }
  assert.ok(topNear(row, 5 * apart, 0.05 * apart).value < 0.003 * middle, "the fifth is missing");
  assertClose(5 * apart, GREEN / b, 1e-9, "the envelope's first zero, λL/b");
});

test("the middle is four times as bright as one of the two slits alone makes it", () => {
  const b = 40e-6;
  const d = 200e-6;
  const middle = (parts) => rowAt(on(run(parts), "card"), -1e-6, 1e-6, 1).values[0];
  const both = middle([laser("green"), slits({ width: b, separation: d }), card(2)]);
  const one = middle([laser("green"), slits({ shape: "slit", width: b }), card(2)]);
  // The laser is not quite even: at ±d/2 it is e^(−2(d/2)²/w²) as bright.
  assertClose(both / one, 4 * Math.exp(-2 * Math.pow(d / 2 / W_GREEN, 2)), 0.01);
  assert.ok(both / one > 3.9);
});

// Huygens: every place in the two slits sends a wave; the sum at x on the
// screen. u₀ is the HeNe's Gaussian (its waist at the laser), its middle
// `off` from the middle between the slits.
function huygens(b, d, off, distance, x) {
  const w0 = 0.405e-3;
  const zR = Math.PI * w0 * w0 / HENE;
  const z = 0.1;
  const w = w0 * Math.sqrt(1 + z * z / (zR * zR));
  const R = z * (1 + zR * zR / (z * z));
  const k = 2 * Math.PI / HENE;
  let re = 0;
  let im = 0;
  for (const middle of [-d / 2, d / 2]) {
    for (let i = 0; i < 400; i++) {
      const x1 = middle + b * ((i + 0.5) / 400 - 0.5);
      const from = x1 - off;
      const way = Math.hypot(distance, x - x1) - distance;
      const a = Math.exp(-from * from / (w * w));
      const phase = k * (from * from / (2 * R) + way);
      re += a * Math.cos(phase);
      im += a * Math.sin(phase);
    }
  }
  return re * re + im * im;
}

test("near and far, in the beam's middle and beside it: the same as Huygens' waves added up", () => {
  const cases = [
    { b: 40e-6, d: 250e-6, off: 0, distance: 1 },
    { b: 100e-6, d: 250e-6, off: 0.1e-3, distance: 0.08 },        // near: stripes not yet clear
    { b: 60e-6, d: 400e-6, off: 0.35e-3, distance: 0.6 },         // the laser's middle beside both slits
    { b: 100e-6, d: 1e-3, off: 0.2e-3, distance: 0.5 }
  ];
  for (const { b, d, off, distance } of cases) {
    const result = run([laser("hene"), slits({ width: b, separation: d }, { y: -off }), card(distance, { y: -off })]);
    const half = 0.8 * Math.max(d, HENE * distance / b);
    const row = rowAt(on(result, "card"), -half, half, 801);
    // The card's X runs along the table's +y.
    const wanted = row.xs.map((x) => huygens(b, d, off, distance, x));
    const sum = (list) => list.reduce((a, c) => a + c, 0);
    const scale = sum(row.values) / sum(wanted);
    const most = Math.max(...wanted) * scale;
    const worst = Math.max(...wanted.map((value, i) => Math.abs(value * scale - row.values[i])));
    assert.ok(worst < 0.03 * most, JSON.stringify({ b, d, off, distance }) + ": off by " + (100 * worst / most).toFixed(1) + " % of the brightest place");
  }
});

test("one slit lit more than the other: the contrast falls to 2√(I₁I₂)/(I₁ + I₂)", () => {
  const d = 500e-6;
  const w = 0.405e-3 * Math.hypot(1, 0.1 / (Math.PI * Math.pow(0.405e-3, 2) / HENE));
  const contrastAt = (off) => {
    const result = run([laser("hene"), slits({ width: 20e-6, separation: d }, { y: off }), card(2, { y: off })]);
    const apart = HENE * 2 / d;
    const row = rowAt(on(result, "card"), -0.8 * apart, 0.8 * apart, 1601);
    const bright = Math.max(...row.values);
    const dark = Math.min(...row.values);
    return (bright - dark) / (bright + dark);
  };
  for (const off of [0, 0.1e-3, 0.2e-3, 0.3e-3, 0.45e-3]) {
    const one = Math.exp(-2 * Math.pow((off - d / 2) / w, 2));
    const two = Math.exp(-2 * Math.pow((off + d / 2) / w, 2));
    assertClose(contrastAt(off), 2 * Math.sqrt(one * two) / (one + two), 0.03, off * 1e3 + " mm aside", 0.01);
  }
});

test("no light is made or lost: both slits' light goes on, and all of it is on the screen", () => {
  const b = 60e-6;
  const d = 300e-6;
  const result = run([laser("green"), slits({ width: b, separation: d }), card(0.3, { settings: { width: 0.2, height: 0.1 } })]);
  const [hit] = on(result, "card");
  // Both slits are nearly evenly lit: 2b·√(2/π)/w across, erf of the 3 mm up.
  const across = 2 * b * Math.sqrt(2 / Math.PI) / W_GREEN * Math.exp(-2 * Math.pow(d / 2 / W_GREEN, 2));
  assertClose(hit.power, 4.5e-3 * across * O.gauss.erf(Math.SQRT2 * 1.5e-3 / W_GREEN), 0.005);
  const seen = D.image({ hits: [hit], grid: { xMin: -0.05, xMax: 0.05, nx: 1600, zMin: -4e-3, zMax: 4e-3, nz: 60 } });
  const all = seen.layers[0].irradiance.reduce((sum, value) => sum + value, 0) * (0.1 / 1600) * (8e-3 / 60);
  assertClose(all, hit.power, 0.02);
});

test("turned by 60° the slits look half as far apart, and the stripes are twice as wide", () => {
  const row = rowAt(on(run([laser("green"), slits({ width: 40e-6, separation: 300e-6 }, { angle: 60 * DEG }), card(1)]), "card"), 1e-3, 6e-3, 2000);
  const apart = GREEN / (300e-6 * Math.cos(60 * DEG));
  assertClose(topNear(row, apart, 0.3 * apart).x, apart, 0.02);
});

test("stripes too fine for the picture fade into an even light, never a false pattern", () => {
  // λL/d = 0.16 mm at 0.25 m, under the card's 0.25 mm points: each point
  // shows the mean of the light on it.
  const hits = on(run([laser("green"), slits({ width: 20e-6, separation: 0.83e-3 }), card(0.25)]), "card");
  const row = rowAt(hits, -2e-3, 2e-3, 16);
  const fine = rowAt(hits, -2e-3, 2e-3, 16 * 200);
  const mean = row.values.map((value, i) => fine.values.slice(200 * i, 200 * (i + 1)).reduce((a, c) => a + c, 0) / 200);
  row.values.forEach((value, i) => assertClose(value, mean[i], 0.02, "point " + i));
});

test("white light from the lamp makes no stripes: it is in step with itself over 5 µm only", () => {
  const lamp = { id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0 };
  const hits = on(run([lamp, slits({ width: 80e-6, separation: 100e-6 }), card(0.5, { settings: { width: 0.2, height: 0.1 } })]), "card")
    .filter((hit) => hit.aperture);
  assert.ok(hits.length >= 25, "its light gets through");
  const apart = 550e-9 * 0.5 / 100e-6;
  const row = rowAt(hits, -2 * apart, 2 * apart, 800);
  for (let i = 1; i < 400; i++) assert.ok(row.values[i] >= row.values[i - 1] * (1 - 1e-9), "one soft light, brightest in the middle");
  // Right behind them: still two lines of light, no stripes between.
  const close = on(run([lamp, slits({ width: 250e-6, separation: 1e-3 }), card(4.5e-3)]), "card").filter((hit) => hit.aperture);
  const lines = rowAt(close, -1.5e-3, 1.5e-3, 301);
  assert.ok(lines.values[near(lines, 0.5e-3)] > 2 * lines.values[near(lines, 0)], "a line for each slit");
});

test("a lens behind the slits: stripes λf/d apart in its focus, and two sharp lines where it makes their image", () => {
  const red = (f) => f * (O.glass.index({ glass: "nbk7", lam: 587.6e-9 }) - 1) / (O.glass.index({ glass: "nbk7", lam: HENE }) - 1);
  const lens = { id: "lens", kind: "lens", x: 0.3, y: 0, angle: 0, settings: { focal: 0.2 } };
  const inFocus = on(run([laser("hene"), slits({ width: 40e-6, separation: 200e-6 }), lens, card(0.2 + red(0.2))]), "card");
  const apart = HENE * red(0.2) / 200e-6;
  const row = rowAt(inFocus, 0, 2 * apart, 1000);
  assertClose(topNear(row, apart, 0.3 * apart).x, apart, 0.04);

  // 2f to 2f: an image as big as the slits.
  const far = Object.assign({}, lens, { x: 0.1 + 2 * red(0.2) });
  const image = on(run([laser("hene"), slits({ width: 100e-6, separation: 500e-6 }), far, card(4 * red(0.2))]), "card");
  const lines = rowAt(image, -0.6e-3, 0.6e-3, 1201);
  const top = topNear(lines, 0.25e-3, 0.1e-3);
  assert.ok(top.value > 20 * lines.values[near(lines, 0)], "dark between the two lines");
});

test("the edge of a lens or an iris behind the slits cuts the stripes, and does not wipe them out", () => {
  const parts = [laser("hene"), slits({ width: 40e-6, separation: 250e-6 })];
  const iris = { id: "iris", kind: "iris", x: 0.6, y: 0, angle: 0, settings: { diameter: 8e-3 } };
  const open = rowAt(on(run(parts.concat(card(1))), "card"), -0.012, 0.012, 1200);
  const cut = rowAt(on(run(parts.concat(iris, card(1))), "card"), -0.012, 0.012, 1200);
  // Light from the slits through the iris's edge lands twice as far out.
  for (const x of [0, 2.53e-3, 5.06e-3, 7.3e-3]) assertClose(cut.values[near(cut, x)], open.values[near(open, x)], 0.02, x * 1e3 + " mm");
  assert.ok(cut.values[near(cut, 8.6e-3)] < 1e-9 * cut.values[near(cut, 0)], "dark outside the iris's shadow");
  // A wide open iris changes nothing.
  const wide = Object.assign({}, iris, { settings: { diameter: 25e-3 }, x: 0.15 });
  const same = rowAt(on(run(parts.concat(wide, card(1))), "card"), -0.012, 0.012, 1200);
  assertClose(same.values[near(same, 2.53e-3)], open.values[near(open, 2.53e-3)], 0.002);
});

test("the power meter and the photon detector read the true pattern: more on a bright stripe than on a dark one", () => {
  // λL/d = 12.7 mm: wider than the meter's Ø9.5 mm window.
  const reading = (kind, source, y) => {
    const hits = on(run([laser(source), slits({ width: 20e-6, separation: 100e-6 }), { id: "seen", kind: kind, x: 2.1, y: y, angle: 0 }]), "seen");
    return kind === "meter" ? D.meter({ hits: hits }).power : D.counter({ hits: hits }).chances[0].chance;
  };
  const stripe = HENE * 2 / 100e-6;
  // By hand: the light of sinc²(bx/λL)·cos²(πdx/λL) in a window of half width a.
  const inWindow = (a, lam, y) => {
    let sum = 0;
    let all = 0;
    for (let x = -1; x < 1; x += 2e-5) {
      const u = 20e-6 * x / (lam * 2);
      const light = (Math.abs(u) < 1e-9 ? 1 : Math.pow(Math.sin(Math.PI * u) / (Math.PI * u), 2)) * Math.pow(Math.cos(Math.PI * 100e-6 * x / (lam * 2)), 2);
      all += light;
      if (Math.abs(x - y) < a) sum += light;
    }
    return sum / all;
  };
  const bright = reading("meter", "hene", 0);
  const dark = reading("meter", "hene", stripe / 2);
  // (The window is round and the light about 2 mm high there.)
  assertClose(dark / bright, inWindow(4.6e-3, HENE, stripe / 2) / inWindow(4.6e-3, HENE, 0), 0.08);
  assert.ok(dark < 0.6 * bright);
  const source = O.sources.beamsOf("photonSource")[0].lam;
  const half = source * 2 / 100e-6 / 2;
  assert.ok(reading("photonDetector", "photonSource", half) < 0.6 * reading("photonDetector", "photonSource", 0), "single photons too");
  // Right behind the slits all of their light is in the window.
  const close = run([laser("hene"), slits({ width: 40e-6, separation: 250e-6 }), { id: "seen", kind: "meter", x: 0.15, y: 0, angle: 0 }]);
  // (but for the weak side stripes, 1/(6π²) = 1.7 % of it past the sixth zero)
  assertClose(D.meter({ hits: on(close, "seen") }).power / on(close, "seen")[0].power, 1 - 1 / (6 * Math.PI * Math.PI), 0.004);
});

test("the beam drawn on behind the slits: as wide as they are apart, spreading as one slit's light", () => {
  const result = run([laser("green"), slits({ width: 50e-6, separation: 800e-6 }), card(3)]);
  const after = result.segments[1];
  const radius = (q) => O.gauss.describe({ q: q.h, lam: GREEN, m2: after.m2.h, n: 1 }).w;
  // Twice the standard deviation of two lines ±0.4 mm from the middle: 0.8 mm.
  assertClose(radius(after.qStart), 0.8e-3, 0.01);
  // Far away: the Gaussian that fits one slit's light, w = λL/(π·0.505b), and the slits' own.
  assertClose(radius(after.qEnd), Math.hypot(0.8e-3, GREEN * 3 / (Math.PI * 0.505 * 50e-6)), 0.02);
});

test("two slits in one foil need metal between them", () => {
  const build = (settings) => O.parts.build({ kind: "slit", settings: settings });
  assert.throws(() => build({ shape: "double", width: 250e-6, separation: 250e-6 }), /width/);
  assert.throws(() => build({ shape: "double", separation: 2e-3 }), /separation/);
  const widest = O.parts.slitMaxWidth(250e-6);
  assert.ok(widest < 250e-6);
  assert.doesNotThrow(() => build({ shape: "double", width: widest, separation: 250e-6 }));
  // At every step of the page's slider.
  for (let i = 10; i <= 100; i++) {
    const separation = Number((i * 1e-5).toPrecision(3));
    assert.doesNotThrow(() => build({ shape: "double", width: O.parts.slitMaxWidth(separation), separation: separation }));
  }
  assert.doesNotThrow(() => build({ shape: "slit", width: 500e-6, separation: 100e-6 }), "one slit does not mind");
});

test("between a laser's mirrors: the metal between the slits stops light too, and very narrow slits end the laser", () => {
  // The wave there, a Gaussian 0.6 mm in radius: what is left is the light
  // in the two openings, by the error function.
  const wave = O.waves.create({ width: 0.0106, lam: 694.3e-9 });
  const way = wave.way();
  way.cut(-0.7e-3, 0.7e-3);
  way.block(-0.3e-3, 0.3e-3);
  const light = wave.gaussian(0, 0.6e-3, 0);
  way.follow(light);
  const inside = (half) => O.gauss.erf(Math.SQRT2 * half / 0.6e-3);
  assertClose(wave.power(light), inside(0.7e-3) - inside(0.3e-3), 0.01);

  const ruby = (settings) => O.rods.light({
    parts: [
      { id: "back", kind: "mirror", x: -0.2, y: 0, angle: 0 },
      { id: "rod", kind: "ruby", x: 0, y: 0, angle: 0 },
      { id: "lamp", kind: "flashlamp", x: 0, y: O.pumping.LAMP.nearest, angle: 0, settings: { on: true, power: 200e3 } },
      { id: "out", kind: "partMirror", x: 0.2, y: 0, angle: Math.PI },
      { id: "slits", kind: "slit", x: 0.12, y: 0, angle: 0, settings: Object.assign({ shape: "double", separation: 1e-3 }, settings) }
    ], bounds: BOUNDS
  }).rods.rod;
  const wide = ruby({ width: 0.5e-3 });
  const narrow = ruby({ width: 50e-6 });
  assert.equal(wide.says, "lases", "two wide slits leave enough light for a strong lamp");
  assert.equal(narrow.says, "loss");
  assert.ok(wide.loss < narrow.loss);
});
