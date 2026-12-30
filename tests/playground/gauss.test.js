/* gauss.js against docs/playground-physics.md §3 and §12's test values. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, deepFreeze, DEG } = require("./helpers.js");

const O = loadEngine();
const G = O.gauss;
const C = O.complex;

const HENE = Object.freeze({ w0: 0.405e-3, lam: 632.8e-9 });
const zR = Math.PI * HENE.w0 * HENE.w0 / HENE.lam;     // 0.814 m

function heneAt(distance) {
  return G.fromWaist(deepFreeze({ w0: HENE.w0, lam: HENE.lam, m2: 1, distance: distance }));
}

function radius(q, n) {
  return G.describe({ q: q, lam: HENE.lam, m2: 1, n: n || 1 });
}

// Light meets the elements in the order listed.
function through(q, elements) {
  let out = { q: q, factor: C.of(1) };
  for (const m of elements) {
    const step = G.propagate(out.q, m);
    out = { q: step.q, factor: C.mul(out.factor, step.factor) };
  }
  return out;
}

test("a beam from its waist: w(z) = w0·√(1 + (z/z_R)²), and describe reads its waist and place back", () => {
  for (const z of [0, 0.3, zR, 3]) {
    const seen = radius(heneAt(z));
    assertClose(seen.w, HENE.w0 * Math.sqrt(1 + (z / zR) ** 2), 1e-12, "w at " + z);
    assertClose(seen.w0, HENE.w0, 1e-12, "w0");
    assertClose(seen.zR, zR, 1e-12, "z_R");
    assertClose(seen.z, z, 1e-12, "z", 1e-15);
    // R_w = z + z_R²/z, so its curvature is z/(z² + z_R²): 0 at the waist, positive as it spreads.
    assertClose(seen.curvature, z / (z * z + zR * zR), 1e-12, "1/R_w", 1e-15);
  }
  // Inside glass the same beam's reduced q describes a waist n times longer.
  const inGlass = radius(heneAt(0), 1.5);
  assertClose(inGlass.zR, 1.5 * zR, 1e-12, "z_R in glass is n·πw0²/λ0");
  assertClose(inGlass.w0, HENE.w0, 1e-12);
  // M² makes it spread M² times faster.
  const lamp = G.describe({ q: G.fromWaist({ w0: 1e-3, lam: 550e-9, m2: 100, distance: 1 }), lam: 550e-9, m2: 100, n: 1 });
  const lampZR = Math.PI * 1e-6 / (100 * 550e-9);
  assertClose(lamp.w, 1e-3 * Math.sqrt(1 + (1 / lampZR) ** 2), 1e-12, "an M² = 100 beam");
});

test("the HeNe focused by a thin f = 100 mm lens at its waist: w = 49.36 µm at 98.51 mm (doc §12)", () => {
  const afterLens = G.propagate(heneAt(0), G.thinLens(10)).q;
  const seen = radius(afterLens);
  assertClose(-seen.z, 98.51e-3, 2e-4, "the new waist lies 98.51 mm after the lens");
  assertClose(seen.w0, 49.36e-6, 2e-4, "its radius");
  // Carried there with a free-space matrix, the beam is at its waist.
  const atFocus = radius(G.propagate(afterLens, G.space({ length: -seen.z, n: 1 })).q);
  assertClose(atFocus.w, 49.36e-6, 2e-4, "w at the focus");
  assertClose(atFocus.curvature, 0, 0, "flat wavefront at the focus", 1e-9);
});

test("a 50 + 200 mm telescope: the beam is 4 times wider and spreads 4 times less", () => {
  const telescope = [G.thinLens(1 / 0.05), G.space({ length: 0.25, n: 1 }), G.thinLens(1 / 0.2)];
  const seen = radius(through(heneAt(0), telescope).q);
  assertClose(seen.w0, 4 * HENE.w0, 1e-9, "waist ×4");
  assertClose(HENE.lam / (Math.PI * seen.w0), HENE.lam / (Math.PI * HENE.w0) / 4, 1e-9, "divergence ÷4");
});

test("the Gouy phase: −π/2 per axis through a focus, and the amplitude keeps the power", () => {
  const L = 50 * zR;
  const before = heneAt(-L);
  const whole = G.propagate(before, G.space({ length: 2 * L, n: 1 }));
  assertClose(C.arg(whole.factor), -Math.atan(L / zR), 1e-12, "phase from −L to +L");
  assert.ok(C.arg(whole.factor) < -88 * DEG, "nearly −π/2 (atan 50 = 88.9°)");
  // Power-normalised in one axis, the amplitude goes as 1/√w.
  assertClose(C.abs2(whole.factor), radius(before).w / radius(whole.q).w, 1e-12, "|factor|² = w before / w after");
  // Two halves give the same as the whole.
  const halves = through(before, [G.space({ length: L, n: 1 }), G.space({ length: L, n: 1 })]);
  assertClose(C.arg(halves.factor), C.arg(whole.factor), 1e-12, "the product of the steps' factors");
  // A lens changes no amplitude.
  const lens = G.propagate(before, G.thinLens(5)).factor;
  assertClose(lens.re, 1, 1e-12); assertClose(lens.im, 0, 0, "", 1e-12);
});

test("a thick plano-convex lens, R_s 51.5 mm, 3.6 mm of N-BK7: EFL 99.65 mm, BFL 97.28 mm", () => {
  const n = O.glass.index({ glass: "nbk7", lam: 587.6e-9 });
  const curved = G.surface({ n1: 1, n2: n, curvature: 1 / 51.5e-3, theta: 0, thetaOut: 0 }).v;
  const inside = G.space({ length: 3.6e-3, n: n });
  const flat = G.surface({ n1: n, n2: 1, curvature: 0, theta: 0, thetaOut: 0 }).v;
  const lens = G.multiply(flat, G.multiply(inside, curved));
  assertClose(-1 / lens[1][0], 99.65e-3, 3e-4, "EFL");
  assertClose(-lens[0][0] / lens[1][0], 97.28e-3, 3e-4, "BFL");
  assertClose(lens[0][0] * lens[1][1] - lens[0][1] * lens[1][0], 1, 1e-12, "reduced matrices have det 1");
});

test("surfaces: the lensmaker's power at normal incidence, Coddington's two axes at an angle", () => {
  const normal = G.surface({ n1: 1, n2: 1.5, curvature: 10, theta: 0, thetaOut: 0 });
  assert.equal(normal.h[1][0], -5);
  assert.equal(normal.v[1][0], -5);
  const theta = 40 * DEG;
  const thetaOut = Math.asin(Math.sin(theta) / 1.5);
  const tilted = G.surface({ n1: 1, n2: 1.5, curvature: 10, theta: theta, thetaOut: thetaOut });
  const p = (1.5 * Math.cos(thetaOut) - Math.cos(theta)) * 10;
  assertClose(tilted.v[1][0], -p, 1e-12, "sagittal");
  assertClose(tilted.h[1][0], -p / (Math.cos(theta) * Math.cos(thetaOut)), 1e-12, "tangential");
  assertClose(tilted.h[0][0], Math.cos(thetaOut) / Math.cos(theta), 1e-12, "the tangential stretch");
  const h = tilted.h;
  assertClose(h[0][0] * h[1][1] - h[0][1] * h[1][0], 1, 1e-12, "det 1");
  // A flat face only stretches h, the same as anamorphic.
  const flat = G.surface({ n1: 1, n2: 1.5, curvature: 0, theta: theta, thetaOut: thetaOut });
  const stretch = G.anamorphic({ theta: theta, thetaOut: thetaOut });
  assertClose(flat.h[0][0], stretch.h[0][0], 1e-12);
  assertClose(flat.h[1][1], stretch.h[1][1], 1e-12);
  assert.equal(stretch.v[0][0], 1);
  assert.equal(stretch.v[1][0], 0);
});

test("a curved mirror: f = R/2 head on, and at 45° the two axes focus apart", () => {
  const head = G.mirror({ curvature: 1 / 0.5, theta: 0 });
  assertClose(head.h[1][0], -4, 1e-12, "C = −2/R");
  assertClose(head.v[1][0], -4, 1e-12);
  assert.equal(head.h[0][0], 1, "A = +1 (no false mirror image)");
  const tilted = G.mirror({ curvature: 2, theta: 45 * DEG });
  assertClose(tilted.h[1][0], -2 * 2 / Math.SQRT1_2, 1e-12, "h: −2c/cos θ");
  assertClose(tilted.v[1][0], -2 * 2 * Math.SQRT1_2, 1e-12, "v: −2c·cos θ");
});

test("glass shortens the reduced length (B = d/n); bad inputs are refused, naming the function", () => {
  assertClose(G.space({ length: 0.03, n: 1.5 })[0][1], 0.02, 1e-12);
  assert.throws(() => G.space({ length: -1, n: 1 }), /OpticsEngine\.gauss\.space: length/);
  assert.throws(() => G.thinLens(NaN), /OpticsEngine\.gauss\.thinLens: power/);
  assert.throws(() => G.describe({ q: C.of(0.1, 0.2), lam: 633e-9, m2: 1, n: 1 }), /im < 0/);
  assert.throws(() => G.fromWaist({ w0: 1e-3, lam: 633e-9, m2: 0.5, distance: 0 }), /m2 must be/);
  assert.throws(() => G.surface({ n1: 1, n2: 1.5, curvature: 0, theta: 0 }), /thetaOut/);
});

test("a beam far smaller than a round hole: all of it inside, half of it on the edge", () => {
  // A 0.4 mm laser in a lens's 12.7 mm: the share must come out 1, not
  // the 0.74 that steps over the whole hole gave (they missed the beam).
  assertClose(G.shareInHole(12.7e-3, 0, 0.4e-3, 0.4e-3), 1, 1e-9);
  assertClose(G.shareInHole(12.7e-3, 5e-3, 0.4e-3, 0.4e-3), 1, 1e-9, "off centre, still inside");
  assertClose(G.shareInHole(12.7e-3, 12.7e-3, 0.4e-3, 0.4e-3), 0.5, 0.02, "on the edge, nearly straight there");
  // Comparable sizes keep the closed form 1 − e^(−2a²/w²) of a centred round beam.
  for (const w of [2e-3, 6e-3, 13e-3, 30e-3]) {
    assertClose(G.shareInHole(12.7e-3, 0, w, w), 1 - Math.exp(-2 * (12.7e-3 / w) ** 2), 1e-4, "w = " + w);
  }
});

test("a long round housing in a beam: a hole end on, a rectangle from the side", () => {
  const a = 22.2e-3;
  assertClose(G.shareOnTube(a, 0, 1, 5e-3, 40e-3, 30e-3), G.shareInHole(a, 5e-3, 40e-3, 30e-3), 1e-12, "end on");
  assertClose(G.shareOnTube(a, 0.15, 0, 0.02, 40e-3, 30e-3), G.shareInSlit(0.15, 0.02, 40e-3) * G.shareInSlit(a, 0, 30e-3), 1e-3, "from the side");
  assertClose(G.shareOnTube(a, 0.15, 0, 0, 0.4e-3, 0.4e-3), 1, 1e-6, "a thin laser: all of it");
});

test("a shadow in the beam: no light in it, the rest as it was; the same however far the beam spreads", () => {
  const w = 10e-3;
  const a = 12.7e-3;
  const shadow = [{ centre: 0, middle: 0, round: a / w, up: a / w }];
  assertClose(G.shareInHole(a, 0, w, w, shadow), 0, 1, "a hole right behind the part", 1e-6);
  assertClose(G.shareInHole(1, 0, w, w, shadow), Math.exp(-2 * (a / w) ** 2), 0.03, "all of it: what went past");
  assertClose(G.shareInHole(2 * a, 0, 2 * w, 2 * w, shadow), 0, 1, "twice as wide further on, and the shadow with it", 1e-6);
  assert.ok(G.shareInHole(a, 2 * a, w, w, shadow) > 0.9 * G.shareInHole(a, 2 * a, w, w), "beside the shadow: its light still there");
  assert.equal(G.inShadow(0, 0, w, w, shadow), true);
  assert.equal(G.inShadow(1.1 * a, 0, w, w, shadow), false);
});
