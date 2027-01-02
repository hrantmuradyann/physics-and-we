/* The calcite crystal (calcite.js, trace.js; docs/playground-physics.md §17).
   What is expected is worked out here from the two indices alone: by Snell's
   law for the wave vectors, and by Fermat's principle for the rays. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");
const { oldSetup } = require("./old-setups.js");

// Within a share of what is expected, or within `off` itself.
const close = (got, expected, share, off) => assertClose(got, expected, share, "value", off || 0);

const O = loadEngine();
const K = O.calcite;
const MM = 1e-3;
const nm = 1e-9;
const DEEP = 28 * MM;
const BOUNDS = O.setups.LIGHT_BOUNDS;

// Ghosh, Opt. Commun. 163, 95 (1999).
function byGhosh(lam, a, b1, c1, b2) {
  const l2 = (lam * 1e6) ** 2;
  return Math.sqrt(a + b1 * l2 / (l2 - c1) + b2 * l2 / (l2 - 120));
}
const nO = (lam) => byGhosh(lam, 1.73358749, 0.96464345, 1.94325203e-2, 1.82831454);
const nE = (lam) => byGhosh(lam, 1.35859695, 0.82427830, 1.06689543e-2, 0.14429128);
const CUT = 44.6 * DEG;

// The light comes along +x at the angle `a` (p = sin a), the face's normal is
// x, the axis at −44.6°. The wave vector inside, with its part py along the
// face and pz upright: kx from (k·c)²/n_o² + (k² − (k·c)²)/n_e² = 1.
function waveIn(lam, py, pz) {
  const c = Math.cos(CUT);
  const s = -Math.sin(CUT);
  const o = 1 / nO(lam) ** 2;
  const e = 1 / nE(lam) ** 2;
  const A = o * c * c + e * s * s;
  const B = 2 * py * c * s * (o - e);
  const Q = py * py * (o * s * s + e * c * c) + pz * pz * e - 1;
  return (-B + Math.sqrt(B * B - 4 * A * Q)) / (2 * A);
}
// Rays go where the phase kx·L + py·y stands still: y = −L ∂kx/∂py.
const STEP = 1e-5;
const sideways = (lam, py) => -(waveIn(lam, py + STEP, 0) - waveIn(lam, py - STEP, 0)) / (2 * STEP);

const axis = { x: Math.cos(CUT), y: -Math.sin(CUT) };
const normal = { x: -1, y: 0 };
const into = (lam, a) => K.enter({ lam, dir: { x: Math.cos(a), y: Math.sin(a) }, normal, axis });

test("calcite's indices at 589 nm: 1.658 and 1.486 (handbooks)", () => {
  close(O.glass.index({ glass: "calciteO", lam: 589.3 * nm }), 1.6584, 3e-4);
  close(O.glass.index({ glass: "calciteE", lam: 589.3 * nm }), 1.4864, 3e-4);
});

test("straight in, the second beam walks off by 6.2°: 3.1 mm after 28 mm", () => {
  const ray = into(590 * nm, 0);
  const walk = Math.atan2(ray.dir.y, ray.dir.x);
  // tan(angle of the ray to the axis) = (n_o/n_e)² tan(44.6°).
  close(walk, Math.atan((nO(590 * nm) / nE(590 * nm)) ** 2 * Math.tan(CUT)) - CUT, 1e-9);
  close(walk / DEG, 6.2, 0.01);
  close(DEEP * Math.tan(walk), 3.06 * MM, 5e-3);
});

test("at any angle: the ray, its phase, its spreading on both axes and its pulse, against the wave vectors", () => {
  for (const lam of [450 * nm, 632.8 * nm, 1064 * nm]) {
    for (const a of [0, 10, -10, 35, -60]) {
      const p = Math.sin(a * DEG);
      const ray = into(lam, a * DEG);
      const shift = sideways(lam, p);
      close(ray.dir.y / ray.dir.x, shift, 1e-6, 1e-8);
      const length = Math.hypot(1, shift);                        // for 1 m from face to face
      const given = K.along({ lam, dir: ray.dir, axis });
      close(given.n * length, waveIn(lam, p, 0) + p * shift, 1e-9);
      // Turned a little, the ray comes out farther aside: dy/dp, seen across
      // the ray, and in the units of the beam outside.
      const spread = (sideways(lam, p + 1e-3) - sideways(lam, p - 1e-3)) / 2e-3;
      const narrower = Math.cos(ray.thetaOut);
      close(length / given.h, spread * narrower * narrower, 1e-4);
      const up = -(waveIn(lam, p, 1e-3) - waveIn(lam, p, 0)) / (1e-3 * 1e-3 / 2);
      close(length / given.v, up, 1e-4);
      // The pulse: d(ω·phase)/dω between the same two places.
      const phase = (one) => K.along({ lam: one, dir: ray.dir, axis }).n;
      const d = 1e-10;
      close(given.ng, given.n - lam * (phase(lam + d) - phase(lam - d)) / (2 * d), 1e-5);
      const out = K.leave({ lam, dir: ray.dir, normal, axis });
      close(Math.atan2(out.dir.y, out.dir.x), a * DEG, 1e-9, 1e-9);
    }
  }
  const same = K.enter({ lam: 589e-9, dir: { x: 1, y: 0 }, normal: { x: 1, y: 0 }, axis });
  close(same.dir.y, into(589e-9, 0).dir.y, 1e-12, 1e-12);       // whichever way the normal is given
});

// ----- On the table -----

const part = (id, kind, x, angle, settings, y) => ({ id, kind, x, y: y || 0, angle: (angle || 0) * DEG, settings: settings || {} });
const run = (parts) => O.trace.run({ parts, bounds: BOUNDS });
const on = (result, id) => result.hits.filter((hit) => hit.partId === id);
const polarization = (hit) => O.polar.transform(hit.jones, hit.J0);
const LASER = [part("laser", "hene", -0.5, 0, { on: true }), part("first", "polarizer", -0.2, 0, { theta: 45 * DEG })];
const card = (x) => part("card", "screen", x, 0, { width: 0.1 });
const byHeight = (hits) => hits.filter((hit) => hit.power > 1e-5).sort((a, b) => a.point.y - b.point.y);
const WALK = DEEP * Math.tan(Math.atan((nO(632.8 * nm) / nE(632.8 * nm)) ** 2 * Math.tan(CUT)) - CUT);

test("one beam becomes two, side by side: upright straight on, level beside it, left or right", () => {
  for (const side of ["left", "right"]) {
    for (const turn of [0, 180]) {                       // turned round it does the same
      const hits = byHeight(on(run(LASER.concat(part("crystal", "calcite", 0, turn, { side }), card(0.3))), "card"));
      assert.equal(hits.length, 2);
      if (side === "right") hits.reverse();
      const [straight, beside] = hits;
      close(straight.point.y, 0, 1e-9, 1e-9);
      close(beside.point.y, side === "left" ? WALK : -WALK, 1e-6);
      close(polarization(straight)[1][1].re / straight.power, 1, 1e-9);
      close(polarization(beside)[0][0].re / beside.power, 1, 1e-9);
      close(straight.power, beside.power, 0.05);
      close(beside.dir.y, 0, 1e-12, 1e-12);
    }
  }
});

test("upright light alone gives one beam; turned on the table, both still leave the way they came", () => {
  const upright = on(run([LASER[0], part("crystal", "calcite", 0, 0, {}), card(0.3)]), "card").filter((hit) => hit.power > 1e-4);
  assert.equal(upright.length, 1);
  for (const turn of [12, -12]) {
    const hits = byHeight(on(run(LASER.concat(part("crystal", "calcite", 0, turn, {}), card(0.3))), "card"));
    assert.equal(hits.length, 2);
    for (const hit of hits) close(hit.dir.y, 0, 1e-12, 1e-12);
    // Where the level one comes out, by the wave vectors. The normal points
    // along `turn`, so the light comes in at −turn.
    const p = Math.sin(-turn * DEG);
    const along = (shift) => DEEP * Math.cos(turn * DEG) * (shift + Math.tan(turn * DEG));
    const n = nO(632.8 * nm);
    const places = [along(p / Math.sqrt(n * n - p * p)), along(sideways(632.8 * nm, p))].sort((a, b) => a - b);
    hits.forEach((hit, i) => close(hit.point.y, places[i], 1e-5, 1e-9));
  }
});

test("a mirror sends both back the way they came, and they leave as one beam", () => {
  const result = run(LASER.concat(part("crystal", "calcite", 0), part("end", "mirror", 0.2, 180, { size: 0.05 })));
  const back = result.segments.filter((s) => s.medium === "air" && s.dir.x < -0.5 && s.start.x < 0 && s.finish.partId === "first" && s.power > 1e-4);
  assert.equal(back.length, 2);
  for (const one of back) close(one.end.y, 0, 1e-9, 1e-9);
});

const two = (side) => [part("one", "calcite", 0), part("two", "calcite", 0.05, 0, { side })];

test("a second crystal the same way: twice as far; the other way: one beam again, its waves in step or not", () => {
  const far = byHeight(on(run(LASER.concat(two("left"), card(0.3))), "card"));
  close(far[1].point.y - far[0].point.y, 2 * WALK, 1e-6);
  const together = byHeight(on(run(LASER.concat(two("right"), card(0.3))), "card"));
  assert.equal(together.length, 2);
  close(together[1].point.y, together[0].point.y, 1e-9, 1e-9);
  // Level light had n(44.6°), the upright n_o, over both crystals.
  const lam = 632.8 * nm;
  const behind = 2 * DEEP * (nO(lam) - waveIn(lam, 0, 0));
  close(behind, 5.1 * MM, 0.02);
  const upright = together.find((hit) => polarization(hit)[1][1].re > 0.5 * hit.power);
  const level = together.find((hit) => hit !== upright);
  close(upright.opl - level.opl, behind, 1e-6);
  // So a polarizer behind them, at 45° and at 135°, lets through cos² and
  // sin² of half that path.
  const through = (theta) => O.detect.meter({
    hits: on(run(LASER.concat(two("right"), part("last", "polarizer", 0.15, 0, { theta: theta * DEG }), part("meter", "meter", 0.3))), "meter")
  }).power;
  const share = through(45) / (through(45) + through(135));
  close(share, Math.cos(Math.PI * behind / lam) ** 2, 0, 0.02);
});

test("with the lamp they come together too, but 5 mm behind each other its light does not interfere", () => {
  const through = (theta) => O.detect.meter({
    hits: on(run([part("lamp", "lamp", -0.5, 0, { on: true }), part("hole", "iris", -0.3, 0, { diameter: 3 * MM }), part("first", "polarizer", -0.2, 0, { theta: 45 * DEG })]
      .concat(two("right"), part("last", "polarizer", 0.15, 0, { theta: theta * DEG }), part("meter", "meter", 0.3))), "meter")
  }).power;
  close(through(45) / through(135), 1, 0.02);
});

test("the setup: two Fs on the screen, and the polarizer leaves one or the other", () => {
  const setup = oldSetup("calcite");
  const seen = (theta) => {
    const parts = setup.parts.map((one) => one.id === "polarizer" ? Object.assign({}, one, { settings: Object.assign({}, one.settings, { theta: theta * DEG }) }) : one);
    const hits = on(run(parts), "card");
    const half = 15 * MM;
    const n = 60;
    const light = new Array(n * n).fill(0);
    O.detect.image({ hits, grid: { xMin: -half, xMax: half, nx: n, zMin: -half, zMax: half, nz: n } }).layers
      .forEach((layer) => layer.irradiance.forEach((value, i) => { light[i] += value; }));
    let sum = 0;
    let across = 0;
    let up = 0;
    light.forEach((value, i) => {
      sum += value;
      across += value * (-half + (i % n + 0.5) * 2 * half / n);
      up += value * (-half + (Math.floor(i / n) + 0.5) * 2 * half / n);
    });
    return { light, sum, x: across / sum, z: up / sum };
  };
  const level = seen(0);
  const upright = seen(90);
  const both = seen(45);
  // The lens makes the image twice as large, so the two stand 2 × 3.06 mm apart.
  close(Math.abs(level.x - upright.x), 2 * 3.06 * MM, 0.06);
  close(level.z, upright.z, 0, 0.1 * MM);
  close(level.sum, upright.sum, 0.03);
  // At 45° half of each, added up.
  const most = Math.max(...both.light);
  both.light.forEach((value, i) => close(value, (level.light[i] + upright.light[i]) / 2, 0, 0.02 * most));
});

test("light.js: the lamp's colours, moved aside by a little more or less, are drawn as one white beam", async () => {
  const nodeModule = require("node:module");
  const path = require("node:path");
  const { pathToFileURL } = require("node:url");
  const here = (file) => pathToFileURL(path.join(__dirname, "../..", file)).href;
  const hooks = nodeModule.registerHooks({          // "three" is a name in the page's import map
    resolve: (name, context, next) => name === "three" ? { url: here("vendor/three/three.module.js"), shortCircuit: true } : next(name, context)
  });
  const drawing = await import(here("js/playground/ui/light.js"));
  hooks.deregister();
  globalThis.window = { OpticsEngine: O };
  try {
    const onCard = (parts) => drawing.piecesOf(run(parts).segments, {}).filter((piece) => piece.segment.finish.partId === "card" && piece.share > 1e-5);
    const pieces = onCard(oldSetup("calcite").parts);
    assert.equal(pieces.length, 2, "one white beam for each F");
    for (const piece of pieces) assert.equal(piece.members.length, 31);
    // Its weak ghosts, from light reflected inside the prism, are below 3 × 10⁻⁵.
    const spectrum = onCard(O.setups.byId("prismSpectrum").parts).filter((piece) => piece.share > 3e-5);
    assert.equal(spectrum.length, 31, "a prism's colours stay apart");
  } finally {
    delete globalThis.window;
  }
});

test("bad inputs are refused", () => {
  assert.throws(() => K.along({ lam: -1, dir: normal, axis }), /calcite\.along/);
  assert.throws(() => K.enter({ lam: 5e-7, dir: normal, normal, axis, index: 1.5 }), /calcite\.enter/);
  assert.throws(() => O.parts.build({ kind: "calcite", settings: { side: "up" } }), /side/);
  assert.equal(K.leave({ lam: 589 * nm, dir: { x: Math.SQRT1_2, y: Math.SQRT1_2 }, normal: { x: 1, y: 0 }, axis }), null, "it cannot get out so steeply");
  assert.ok(Object.isFrozen(K));
});
