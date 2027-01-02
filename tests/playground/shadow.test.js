// The light behind a part that stands in a wider beam (shadow.js, the small
// ball; docs/playground-physics.md §9, "Shadows"): Poisson's spot, the
// fringes at an edge, a lamp's blurred shadow. Compared with textbook
// formulas and with Huygens' waves added up one by one.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const E = loadEngine();
const mm = 1e-3;
const RED = 632.8e-9;

function part(id, kind, x, y, angle, settings) {
  return { id: id, kind: kind, x: x, y: y || 0, angle: (angle || 0) * DEG, settings: settings || {} };
}
function run(parts) {
  return E.trace.run({ parts: parts, bounds: E.setups.LIGHT_BOUNDS });
}
function on(result, id) { return result.hits.filter((hit) => hit.partId === id); }

// The HeNe spread by a 20 mm lens: behind it a cone from a point 20 mm on.
const FOCUS = 0.02;
function spread(more) {
  return run([part("laser", "hene", -0.1), part("lens", "lens", 0, 0, 0, { focal: FOCUS, size: 15 * mm })].concat(more));
}
const CARD = { width: 0.2, height: 0.16 };

// The beam where the ball is widest: its radius w, and the distance R to the
// point it comes from.
function beamAtBall(result, diameter) {
  const q = result.segments.find((one) => one.finish.partId === "ball").qEnd.h;
  const shape = E.gauss.describe({ q: { re: q.re + diameter / 2, im: q.im }, lam: RED, m2: 1, n: 1 });
  return { w: shape.w, R: 1 / shape.curvature };
}

// nx × nz cells of this size, the middle one at x, z.
function cells(x, z, nx, nz, size) {
  return { xMin: x - nx * size / 2, xMax: x + nx * size / 2, nx: nx, zMin: z - nz * size / 2, zMax: z + nz * size / 2, nz: nz };
}

// The brightness at one place on the card, without averaging over a cell.
function brightness(hits, x, z) {
  return E.detect.image({ hits: hits, grid: cells(x, z, 1, 1, 1e-9) }).layers[0].irradiance[0];
}

// The light beside a round ball in a Gaussian beam from a point, each little
// piece of the ball's disc sending a wave (Huygens): |E/E₀|² at (X, Z).
// w: the beam's 1/e² radius at the ball, R: how far its point is, c: how far
// the ball is beside the middle.
function huygens({ a, c, w, R, L, lam }, X, Z) {
  const k = 2 * Math.PI / lam;
  const rings = Math.ceil(6 * a * a / (lam * L) * (1 + L / R)) + 300;
  const spokes = 1200;
  let re = 0;
  let im = 0;
  for (let i = 0; i < rings; i++) {
    const r = (i + 0.5) * a / rings;
    for (let j = 0; j < spokes; j++) {
      const angle = 2 * Math.PI * (j + 0.5) / spokes;
      const x = c + r * Math.cos(angle);
      const z = r * Math.sin(angle);
      const phase = k * ((x * x + z * z) / (2 * R) + ((X - x) ** 2 + (Z - z) ** 2) / (2 * L));
      const size = Math.exp(-(x * x + z * z) / (w * w)) * r * (a / rings) * (2 * Math.PI / spokes);
      re += size * Math.cos(phase);
      im += size * Math.sin(phase);
    }
  }
  // Times 1/(iλL): the field of the ball's disc alone. The whole beam there:
  // 1/(1 + L/q), 1/q = 1/R + iλ/(πw²), and its phase and fading.
  const disc = { re: im / (lam * L), im: -re / (lam * L) };
  const p = { re: 1 + L / R, im: lam * L / (Math.PI * w * w) };
  const size = p.re * p.re + p.im * p.im;
  const inverseQ = { re: 1 / R, im: lam / (Math.PI * w * w) };
  const q2 = { re: (inverseQ.re * p.re + inverseQ.im * p.im) / size, im: (inverseQ.im * p.re - inverseQ.re * p.im) / size };
  const far = X * X + Z * Z;
  const fade = Math.exp(-0.5 * k * q2.im * far) / Math.sqrt(size);
  const phase = 0.5 * k * q2.re * far - Math.atan2(p.im, p.re);
  const whole = { re: fade * Math.cos(phase), im: fade * Math.sin(phase) };
  return ((whole.re - disc.re) ** 2 + (whole.im - disc.im) ** 2) / (fade * fade);
}

test("Poisson's spot: in the very middle behind a ball it is as bright as without the ball", () => {
  // Without the middle of a Gaussian beam, out to r = a, the light on the
  // axis is exp(−2a²/w²) of the whole beam's, whatever the distance (the
  // integral of exp(−αr²)·r from a on). In a very wide beam: all of it.
  for (const diameter of [1, 2, 3, 6]) {
    for (const far of [0.5, 1, 3]) {
      const ball = spread([part("ball", "ball", 0.3, 0, 0, { diameter: diameter * mm }), part("card", "screen", 0.3 + far, 0, 0, CARD)]);
      const free = spread([part("card", "screen", 0.3 + far, 0, 0, CARD)]);
      const w = beamAtBall(ball, diameter * mm).w;
      const ratio = brightness(on(ball, "card"), 0, 0) / brightness(on(free, "card"), 0, 0);
      assertClose(ratio, Math.exp(-2 * (diameter * mm / 2) ** 2 / (w * w)), 0.03, diameter + " mm, " + far + " m");
    }
  }
});

test("the spot is a small dot with rings: J₀², dark first at 0.383 λL/a", () => {
  // Plane waves: brightness J₀²(2πaρ/(λL)) near the middle. In a cone from
  // a point R before the ball the picture is (R + L)/R times as big.
  const L = 2;
  const R = 0.3 - FOCUS;
  const a = 0.5 * mm;
  const hits = on(spread([part("ball", "ball", 0.3, 0, 0, { diameter: 2 * a }), part("card", "screen", 0.3 + L, 0, 0, CARD)]), "card");
  const middle = brightness(hits, 0, 0);
  const dark = 2.4048 * RED * L / (2 * Math.PI * a);         // on the card, whatever R: only the angle counts
  assertClose(dark, 0.969 * mm, 0.01);
  assert.ok(brightness(hits, dark, 0) < 0.02 * middle, "dark at the first ring");
  assert.ok(brightness(hits, 0, dark) < 0.02 * middle, "above the middle too");
  assertClose(brightness(hits, dark / 2, 0) / middle, 0.4479, 0.06);   // J₀(1.2024)² = 0.4479
  // And the shadow itself is as big as the cone makes it.
  assertClose(a * (R + L) / R, 4.07 * mm, 0.01);
});

test("everywhere behind the ball: the same as Huygens' waves", () => {
  for (const one of [
    { diameter: 1, aside: 0, far: 2 }, { diameter: 3, aside: 0, far: 1 }, { diameter: 3, aside: 1.5, far: 1 },
    { diameter: 5, aside: -2, far: 0.5 }, { diameter: 8, aside: 0, far: 3 }
  ]) {
    const a = one.diameter * mm / 2;
    const ball = spread([part("ball", "ball", 0.3, one.aside * mm, 0, { diameter: 2 * a }), part("card", "screen", 0.3 + one.far, 0, 0, CARD)]);
    const free = on(spread([part("card", "screen", 0.3 + one.far, 0, 0, CARD)]), "card");
    const beam = beamAtBall(ball, 2 * a);
    const light = { a: a, c: one.aside * mm, w: beam.w, R: beam.R, L: one.far, lam: RED };
    const M = 1 + one.far / light.R;
    const hits = on(ball, "card");
    const along = hits[0].along.y;                          // the card's own left and right
    let worst = 0;
    for (const r of [-1.6, -1.1, -1, -0.8, -0.4, 0, 0.03, 0.3, 0.6, 0.95, 1.05, 1.3]) {
      const x = M * (light.c + r * a);
      const z = 0.2 * M * a;
      const expected = huygens(light, x, z);
      const found = brightness(hits, along * x, z) / brightness(free, along * x, z);
      // As a share of the field in the beam's middle: how weak the beam is here.
      const faint = Math.sqrt(brightness(free, along * x, z) / brightness(free, 0, 0));
      worst = Math.max(worst, faint * Math.abs(Math.sqrt(found) - Math.sqrt(expected)));
    }
    assert.ok(worst < 0.04, JSON.stringify(one) + ": off by " + worst.toFixed(3) + " of the field in the beam's middle");
  }
});

test("at an edge: a quarter of the light just at it, and 1.37 times as much beside it", () => {
  // A straight edge (Born & Wolf §8.7): 1/4 at the edge, the first bright
  // fringe 1.370 at 1.217 Fresnel widths √(λL′/2), L′ = L/M.
  const a = 5 * mm;
  const L = 0.1;
  const result = spread([part("ball", "ball", 0.3, 0, 0, { diameter: 2 * a }), part("card", "screen", 0.3 + L, 0, 0, CARD)]);
  const ball = on(result, "card");
  const M = 1 + L / beamAtBall(result, 2 * a).R;
  const free = on(spread([part("card", "screen", 0.3 + L, 0, 0, CARD)]), "card");
  const at = (r) => brightness(ball, M * r, 0) / brightness(free, M * r, 0);
  const width = Math.sqrt(RED * L / (2 * M));
  assertClose(at(a), 0.25, 0.06);
  assertClose(at(a + 1.217 * width), 1.37, 0.04);
  assert.ok(at(a - 4 * width) < 0.005, "and dark farther in");
});

test("no light is made or lost: what is on the card, and on the ball, is the beam's", () => {
  for (const one of [{ diameter: 2, far: 1.5 }, { diameter: 6, far: 0.4 }, { diameter: 3, far: 0.05 }]) {
    const result = spread([part("ball", "ball", 0.3, 1 * mm, 0, { diameter: one.diameter * mm }), part("card", "screen", 0.3 + one.far, 0, 0, { width: 0.4, height: 0.16 })]);
    const hits = on(result, "card");
    const wide = 3 * E.gauss.describe({ q: hits[0].qh, lam: RED, m2: 1, n: 1 }).w;
    const n = 400;
    const sum = E.detect.image({ hits: hits, grid: cells(0, 0, n, n, 2 * wide / n) }).layers[0].irradiance.reduce((all, one) => all + one, 0) * (2 * wide / n) ** 2;
    const sent = hits.reduce((all, hit) => all + hit.power, 0);
    assertClose(sum, sent, 0.02, JSON.stringify(one));
  }
});

test("close behind the ball its shadow is dark; a lens that makes its image shows it sharp, with no spot", () => {
  const near = spread([part("ball", "ball", 0.3, 0, 0, { diameter: 6 * mm }), part("card", "screen", 0.31, 0, 0, CARD)]);
  const free = on(spread([part("card", "screen", 0.31, 0, 0, CARD)]), "card");
  // What a 0.1 mm piece of the card in the middle shows.
  const piece = E.detect.image({ hits: on(near, "card"), grid: cells(0, 0, 3, 3, 0.1 * mm) }).layers[0].irradiance[4];
  assert.ok(piece < 0.05 * brightness(free, 0, 0), "dark in the middle: " + piece / brightness(free, 0, 0));
  // 1/0.1 = 1/0.15 + 1/0.3: the ball's image, twice as big.
  const image = spread([
    part("ball", "ball", 0.3, 0, 0, { diameter: 2 * mm }), part("big", "lens", 0.45, 0, 0, { focal: 0.1, size: 50 * mm }),
    part("card", "screen", 0.75, 0, 0, CARD)
  ]);
  const hits = on(image, "card");
  const thick = E.detect.image({ hits: hits, grid: cells(0, 0, 11, 1, 0.5 * mm) }).layers[0].irradiance;
  // From −2.5 to 2.5 mm: its edges at ±2 mm.
  assert.ok(Math.max(...thick.slice(2, 9)) < 0.1 * Math.min(thick[0], thick[10]), "dark across it: " + thick);
});

test("lamp light makes no spot: its shadow only gets blurred", () => {
  const lit = (far) => run([part("lamp", "lamp", -0.1), part("ball", "ball", 0, 0, 0, { diameter: 6 * mm }), part("card", "screen", far, 0, 0, CARD)]);
  const row = (result) => {
    const image = E.detect.image({ hits: on(result, "card"), grid: cells(0, 0, 41, 1, 0.5 * mm) });
    return image.xs.map((x, i) => image.layers.reduce((sum, layer) => sum + layer.irradiance[i], 0));
  };
  const close = row(lit(0.01));
  const far = row(lit(0.5));
  const most = (list) => Math.max(...list);
  assert.ok(close[20] < 0.01 * most(close), "dark close behind it");
  assert.ok(far[20] > 0.05 * most(far), "some light in the middle far behind it");
  // From the middle out it only gets brighter until the beam itself fades.
  for (let i = 20; far[i + 1] && far[i] < 0.95 * most(far); i++) assert.ok(far[i + 1] >= far[i] * 0.999, "no dot and no rings");
});

test("one ball in another's shadow takes no light twice", () => {
  const parts = (second) => spread([part("one", "ball", 0.3, 0, 0, { diameter: 4 * mm })].concat(
    second ? [part("two", "ball", 0.32, 0, 0, { diameter: second * mm })] : [], [part("card", "screen", 1.3, 0, 0, CARD)]));
  const total = (result) => on(result, "card").reduce((sum, hit) => sum + hit.power, 0);
  const alone = total(parts(0));
  assertClose(total(parts(2)), alone, 0.01, "a small one behind a big one changes nothing");
  assert.ok(total(parts(8)) < alone * 0.99, "a bigger one takes more");
  const middle = (result) => brightness(on(result, "card"), 0, 0);
  assertClose(middle(parts(2)), middle(parts(0)), 0.1, "and the spot stays");
});

test("a screen's close-up goes to the shadow of something small in wide light", () => {
  const within = { xMin: -30 * mm, xMax: 30 * mm, zMin: -37.5 * mm, zMax: 37.5 * mm };
  const view = (aside, diameter) => E.detect.closeUp({
    hits: on(spread([part("ball", "ball", 0.3, aside, 0, { diameter: diameter }), part("card", "screen", 1.3, 0, 0, { width: 60 * mm, height: 75 * mm })]), "card"),
    within: within
  });
  const M = 1 + 1 / 0.28;
  const small = view(0, 2 * mm);
  const wide = small.xMax - small.xMin;
  assert.ok(wide > 2.2 * M * mm && wide < 5 * M * mm, "round the shadow: " + wide);
  const beside = view(2 * mm, 2 * mm);
  assertClose(Math.abs(beside.xMin + beside.xMax) / 2, 2 * M * mm, 0.05, "where the shadow is");
  assert.ok(view(0, 10 * mm).xMax - view(0, 10 * mm).xMin > 50 * mm, "a big shadow: all of the light");
});

test("a meter in the spot reads more than one beside it in the shadow", () => {
  // 8 mm ball, 40 mm before a Ø9.5 mm meter: in its shadow, hardly any light.
  const power = (parts) => E.detect.meter({ hits: on(spread(parts), "meter") }).power;
  const free = power([part("meter", "meter", 0.5)]);
  const dark = power([part("ball", "ball", 0.48, 0, 0, { diameter: 10 * mm }), part("meter", "meter", 0.5)]);
  assert.ok(dark < 0.1 * free, dark + " of " + free);
});

test("a small shadow in a wide opening is counted exactly, and cuts nothing by itself", () => {
  for (const r of [0.05, 0.3, 0.8]) {
    const shadows = [{ centre: 0.2, middle: 0, round: r, up: r }];
    const alone = E.gauss.shareInHole(r, 0.2, 1, 1);
    for (const a of [2, 5, 20]) {
      assertClose(E.gauss.shareInHole(a, 0, 1, 1, shadows), E.gauss.shareInHole(a, 0, 1, 1) - alone, 0, "hole " + a + ", " + r, 5e-4);
      assertClose(E.gauss.shareInBox(a, a, 0, 1, 1, shadows), E.gauss.shareInBox(a, a, 0, 1, 1) - alone, 0, "box " + a + ", " + r, 5e-4);
    }
  }
  // Behind the ball the beam goes through a wide window: no light is lost at it.
  const result = spread([part("ball", "ball", 0.25, 0, 0, { diameter: 1 * mm }), part("window", "lens", 0.4, 0, 0, { focal: 1, size: 100 * mm })]);
  const met = result.segments.find((one) => one.finish.partId === "window");
  const inside = result.segments.find((one) => one.parent === result.segments.indexOf(met));
  assertClose(inside.power, met.power, 1e-9);
  const width = (q, n) => E.gauss.describe({ q: q, lam: RED, m2: 1, n: n }).w;
  assertClose(width(inside.qStart.h, inside.n), width(met.qEnd.h, 1), 1e-6, "and it is as wide as before");
});

test("the ball looks the same from every side, and is refused at a wrong size", () => {
  const share = (angle) => {
    const result = spread([part("ball", "ball", 0.3, 0, angle, { diameter: 4 * mm }), part("card", "screen", 1, 0, 0, CARD)]);
    return on(result, "card").reduce((sum, hit) => sum + hit.power, 0);
  };
  for (const angle of [30, 45, 90, 217]) assertClose(share(angle), share(0), 5e-3, angle + "°");
  assert.throws(() => E.parts.build({ kind: "ball", settings: { diameter: 0.5 * mm } }), /diameter/);
});
