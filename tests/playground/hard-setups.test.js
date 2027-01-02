/* Hard setups from textbooks and laboratories, built from the kit's parts and
   compared with their known results (the owner's wish, 2027-01-02). They are
   no ready setups: they are here to see that difficult tables work. Two
   photons that meet: two-photons.test.js. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const bounds = O.setups.LIGHT_BOUNDS;
const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: (angle || 0) * DEG, settings: settings || {} });
const run = (parts) => O.trace.run({ parts: parts, bounds: bounds });
const on = (result, id) => result.hits.filter((hit) => hit.partId === id);
const powerOn = (result, id) => O.detect.meter({ hits: on(result, id) }).power;

test("Elitzur and Vaidman's bomb: a detector in one arm is found without a click in it, for a quarter of the photons", () => {
  const table = (more) => [
    part("source", "photonSource", 0, 0), part("c1", "bsCube", 0.2, 0), part("m1", "mirror", 0.4, 0, 135),
    part("m2", "mirror", 0.2, 0.2, -45), part("c2", "bsCube", 0.4, 0.2),
    part("bright", "photonDetector", 0.55, 0.2), part("dark", "photonDetector", 0.4, 0.35, 90)
  ].concat(more);
  const chance = (result, id) => O.detect.counter({ hits: on(result, id) }).chances.reduce((sum, one) => sum + one.chance, 0);
  const empty = run(table([]));
  assertClose(chance(empty, "bright"), 4 * 0.47 * 0.47 * 0.99, 0.01);
  assert.ok(chance(empty, "dark") < 1e-9);
  const bomb = run(table([part("bomb", "photonDetector", 0.3, 0)]));
  assertClose(chance(bomb, "bomb"), 0.47, 0.01);
  assertClose(chance(bomb, "dark"), 0.47 * 0.47 * 0.99, 0.01);
});

test("a Sagnac ring: all the light goes back to the laser, whether its two ways lie on each other or beside", () => {
  [0, 0.002].forEach((aside) => {
    const result = run([
      part("laser", "hene", -0.1, aside), part("cube", "bsCube", 0.2, 0), part("m1", "mirror", 0.4, 0, 135),
      part("m2", "mirror", 0.4, 0.2, -135), part("m3", "mirror", 0.2, 0.2, -45), part("dark", "meter", 0.2, -0.2, -90)
    ]);
    assert.ok(powerOn(result, "dark") < 1e-9, aside + ": " + powerOn(result, "dark"));
    assert.ok(result.flags.intoLaser);
  });
});

test("polarizing cubes as an interferometer: the two ways join to one polarization, dark behind one polarizer and bright behind its opposite", () => {
  const behind = (theta) => powerOn(run([
    part("laser", "hene", -0.1, 0), part("plate", "halfWave", 0.075, 0, 0, { theta: 22.5 * DEG }), part("c1", "pbs", 0.2, 0),
    part("m1", "mirror", 0.4, 0, 135), part("m2", "mirror", 0.2, 0.2, -45), part("c2", "pbs", 0.4, 0.2),
    part("polarizer", "polarizer", 0.4, 0.35, 90, { theta: theta * DEG }), part("meter", "meter", 0.4, 0.5, 90)
  ]), "meter");
  assert.ok(behind(45) < 0.01 * behind(135), behind(45) + ", " + behind(135));
});

test("a Czerny–Turner spectrometer: mercury's lines where f·cos α·(θ − θ₀) puts them, 577 and 579 nm apart", () => {
  const turned = 12 * DEG;
  const f = 0.25;
  const focus = f * Math.cos(turned);             // across, a turned mirror focuses nearer
  const first = Math.asin(546.07e-9 * 3e5);
  const d1 = Math.PI - 2 * turned;
  const d2 = d1 + first;
  const d3 = d2 + Math.PI + 2 * turned;
  const grating = { x: f + 0.15 * Math.cos(d1), y: 0.15 * Math.sin(d1) };
  const second = { x: grating.x + 0.2 * Math.cos(d2), y: grating.y + 0.2 * Math.sin(d2) };
  const result = run([
    part("lamp", "gasLamp", f - focus - 0.06, 0, 0, { gas: "mercury" }),
    part("slit", "slit", f - focus, 0, 0, { width: 50e-6, size: 0.05 }),
    part("mirror1", "curvedMirror", f, 0, (Math.PI + d1) / 2 / DEG, { focal: f, size: 0.05 }),
    part("grating", "grating", grating.x, grating.y, d1 / DEG),
    part("mirror2", "curvedMirror", second.x, second.y, (d2 + Math.PI + d3) / 2 / DEG, { focal: f, size: 0.05 }),
    part("card", "screen", second.x + focus * Math.cos(d3), second.y + focus * Math.sin(d3), d3 / DEG, { width: 0.1 })
  ]);
  const line = (nm) => on(result, "card").filter((hit) => Math.abs(hit.lam - nm * 1e-9) < 1e-12)
    .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))[0];
  const middle = line(546.07).offset;
  [435.83, 576.96, 579.07].forEach((nm) => {
    const expected = -focus * Math.tan(Math.asin(nm * 1e-9 * 3e5) - first);
    assertClose(line(nm).offset - middle, expected, 0.01, nm + " nm");
  });
  const width = O.gauss.describe({ q: line(576.96).qh, lam: 576.96e-9, m2: line(576.96).m2.h, n: 1 }).w;
  assert.ok(Math.abs(line(576.96).offset - line(579.07).offset) > 4 * width, "the yellow two are apart");
});

test("a bow-tie ring laser with a doubling crystal in its focus: a laser where the ring is stable, and green", () => {
  const out = (from, by, to) => {
    const unit = (p) => { const l = Math.hypot(p.x - by.x, p.y - by.y); return { x: (p.x - by.x) / l, y: (p.y - by.y) / l }; };
    const a = unit(from);
    const b = unit(to);
    return Math.atan2(a.y + b.y, a.x + b.x) / DEG;
  };
  const ring = (apart) => {
    const left = { x: -0.2, y: 0 };
    const right = { x: 0.2, y: 0 };
    const c1 = { x: -apart / 2, y: -0.14 };
    const c2 = { x: apart / 2, y: -0.14 };
    const parts = [
      part("pump", "pumpDiode", -0.45, 0, 0, { power: 12 }), part("in", "dichroic", left.x, left.y, out(right, left, c2)),
      part("rod", "ndYag", 0, 0), part("polarizer", "polarizer", 0.08, 0, 0, { theta: 90 * DEG }),
      part("flat", "mirror", right.x, right.y, out(left, right, c1)),
      part("c1", "curvedMirror", c1.x, c1.y, out(right, c1, c2), { focal: 0.05 }),
      part("c2", "curvedMirror", c2.x, c2.y, out(c1, c2, left), { focal: 0.05 }),
      part("crystal", "doubler", 0, -0.14)
    ];
    const rods = O.rods.light({ parts: parts, bounds: bounds, loops: O.lasers.loops({ parts: parts, bounds: bounds }) });
    return { says: rods.rods.rod.says, green: O.trace.run({ parts: parts, bounds: bounds, rods: rods.forTrace }).crystals.crystal.made };
  };
  // Half the trace of the round's matrix, 1 − (s + L)/f + sL/2f², is between
  // −1 and 1 for curved mirrors 11 cm apart and not for 13 cm.
  const good = ring(0.11);
  assert.equal(good.says, "lases");
  assert.ok(good.green > 0.05, "green: " + good.green);
  assert.equal(ring(0.13).says, "loss");
});

test("a spatial filter: a pinhole at a lens's focus lets 1 − e^(−2a²/w²) of the laser through", () => {
  const through = (x) => powerOn(run([
    part("laser", "hene", -0.1, 0), part("l1", "lens", 0.05, 0, 0, { focal: 0.05 }),
    part("hole", "slit", x, 0, 0, { shape: "pinhole", diameter: 50e-6 }), part("l2", "lens", 0.2, 0, 0, { focal: 0.1 }), part("meter", "meter", 0.5, 0)
  ]), "meter") / 5e-3;
  let best = 0;
  for (let i = -15; i <= 15; i++) best = Math.max(best, through(0.1 + i * 2e-4));
  const at = on(run([part("laser", "hene", -0.1, 0), part("card", "screen", 0.05, 0)]), "card")[0];
  const focus = 632.8e-9 * 0.05 / (Math.PI * O.gauss.describe({ q: at.qh, lam: at.lam, m2: 1, n: 1 }).w);
  assertClose(best, 1 - Math.exp(-2 * Math.pow(25e-6 / focus, 2)), 0.015);
});
