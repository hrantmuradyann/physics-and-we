/* The doubling crystal: 1064 nm in, 532 nm out (doubling.js, trace.js, rods.js;
   docs/playground-physics.md §17). The expected numbers come from papers and
   from formulas worked out here, never from the code. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, deepFreeze, DEG } = require("./helpers.js");

const O = loadEngine();
const D = O.doubling;
const G = O.gauss;
const BOUNDS = O.setups.LIGHT_BOUNDS;
const nm = 1e-9;
const LAM = 1064 * nm;
const LENGTH = 10e-3;
const C0 = 299792458;
const EPS0 = 8.8541878128e-12;

// KTP's index for light along z: Kato and Takaoka, Appl. Opt. 41, 5040 (2002).
function indexZ(lam) {
  const l2 = (lam * 1e6) ** 2;
  return Math.sqrt(4.59423 + 0.06206 / (l2 - 0.04763) + 110.80672 / (l2 - 86.12171));
}

// The beam where it enters the crystal, its focus (radius waist) in the
// crystal's middle, or `off` metres of air farther on.
function entering(waist, off, n) {
  const start = G.fromWaist({ w0: waist, lam: LAM, m2: 1, distance: 0 });
  const q = { re: start.re - LENGTH / 2 / (n || indexZ(LAM)) - (off || 0), im: start.im };
  return { qh: q, qv: q };
}

function share(waist, change, off) {
  return D.share(Object.assign({ lam: LAM, power: 1, length: LENGTH, angle: 0, m2h: 1, m2v: 1 }, entering(waist, off), change));
}

// Every place of the crystal adds its bit: a plain sum, on the axis.
// Boyd and Kleinman's formula with the field (1/(1 + iτ)) e^(iστ). off: the
// focus this far past the crystal's middle, m of glass.
function bySum(waist, lam, angle, off) {
  const n1 = indexZ(lam);
  const n2 = indexZ(lam / 2);
  const period = LAM / (2 * (indexZ(LAM / 2) - indexZ(LAM)));
  const slip = 4 * Math.PI / lam * (n2 - n1) - 2 * Math.PI / period * Math.cos(angle || 0);
  const b = Math.PI * waist * waist * n1 / lam;          // the focus's half depth in the crystal
  let re = 0;
  let im = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const z = ((i + 0.5) / N - 0.5) * LENGTH;
    const from = z - (off || 0);
    const turn = -Math.atan(from / b) - slip * z;
    const size = 1 / Math.hypot(1, from / b) * LENGTH / N;
    re += size * Math.cos(turn);
    im += size * Math.sin(turn);
  }
  const d = 2 / Math.PI * 14.9e-12;
  return 8 * Math.PI * d * d * (re * re + im * im) / (n1 * n1 * n2 * EPS0 * C0 * lam * lam * waist * waist);
}

// A 1064 nm beam for the tracer: a rod's light, sent by hand.
function infrared(given) {
  const one = Object.assign({ power: 10, w: 0.5e-3, J: null, x: 0, angle: 0 }, given);
  const half = one.power / 2;
  return [{
    id: "yag", gain: 0, spot: 1, glow: 0, back: null,
    front: {
      power: one.power, lam: LAM, x: one.x, angle: one.angle, wh: one.w, wv: one.w, bendH: 0, bendV: 0,
      J: one.J || [[{ re: half, im: 0 }, { re: 0, im: 0 }], [{ re: 0, im: 0 }, { re: half, im: 0 }]]
    }
  }];
}
const polarized = (power, theta) => {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [[{ re: power * c * c, im: 0 }, { re: power * c * s, im: 0 }], [{ re: power * c * s, im: 0 }, { re: power * s * s, im: 0 }]];
};
const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y: y || 0, angle: (angle || 0) * DEG, settings: settings || {} });
const ROD = part("yag", "ndYag", -0.1, 0, 0, { length: 0.03 });
const run = (parts, light) => O.trace.run({ parts: [ROD].concat(parts), bounds: BOUNDS, rods: infrared(light) });
const on = (result, id, lam) => result.hits.filter((hit) => hit.partId === id && Math.abs(hit.lam - lam) < nm);
const power = (hits) => hits.reduce((sum, hit) => sum + hit.power, 0);

test("the crystal's half periods: 9.01 µm in the paper, and the two colours in step at 1064 nm", () => {
  assertClose(D.CRYSTAL.period, 9.01e-6, 2e-3);
  assertClose(D.mismatch({ lam: LAM, angle: 0 }), 0, 1e-6, "Δk", 1e-6);
});

test("how much: 1.28 %/W measured with a 21 µm focus (Arie et al. 1997), at its best temperature", () => {
  // They set the temperature for the most green; here the wavelength stands for it.
  let best = 0;
  for (let lam = 1063.8; lam < 1064.5; lam += 0.01) best = Math.max(best, share(21e-6, { lam: lam * nm, power: 1e-3 }) / 1e-3);
  assertClose(best, 0.0128, 0.08);
});

test("how much: the sum over the crystal, for a tight focus, a wide beam, another colour and a tilt", () => {
  for (const [waist, lam, angle] of [[21e-6, 1064, 0], [62e-6, 1064, 0], [1e-3, 1064, 0], [62e-6, 1064.05, 0], [200e-6, 1064, 1 * DEG]]) {
    const given = { lam: lam * nm, angle: angle, power: 1e-3 };
    const start = G.fromWaist({ w0: waist, lam: lam * nm, m2: 1, distance: 0 });
    const q = { re: start.re - LENGTH / 2 / indexZ(lam * nm), im: start.im };
    assertClose(share(waist, Object.assign(given, { qh: q, qv: q })) / 1e-3, bySum(waist, lam * nm, angle), 3e-3, "share", 1e-9);
  }
});

test("a wide beam: 2ω²d²L²I/(n²n ε₀c³), averaged over the Gaussian, and the focus where it should be", () => {
  const w = 1e-3;
  const d = 2 / Math.PI * 14.9e-12;
  const omega = 2 * Math.PI * C0 / LAM;
  // P₂ = ∫ K I² dA = K P²/(πw²) for a Gaussian.
  const K = 2 * omega * omega * d * d * LENGTH * LENGTH / (indexZ(LAM) ** 2 * indexZ(LAM / 2) * EPS0 * C0 ** 3);
  assertClose(share(w, { power: 1e-3 }) / 1e-3, K / (Math.PI * w * w), 2e-3);
  const middle = share(62e-6, {});
  for (const off of [-0.01, 0.01, 0.025, -0.025]) assert.ok(share(62e-6, {}, off) < middle, "focus " + off);
  // 25 mm off, the beam is 1 + (z/z_R)² times larger in area: z_R = πw²/λ.
  const zR = Math.PI * 62e-6 ** 2 / LAM;
  assertClose(share(62e-6, {}, 0.025) / middle, 1 / (1 + (0.025 / zR) ** 2), 0.1);
});

test("twice the light, four times the green; strong light turns green almost whole, never more", () => {
  const green = (p) => p * share(62e-6, { power: p });
  assertClose(green(0.2) / green(0.1), 4, 1e-3);
  const weak = share(62e-6, { power: 1e-3 }) / 1e-3;
  for (const p of [10, 100, 1000, 1e5]) assertClose(share(62e-6, { power: p }), Math.tanh(Math.sqrt(weak * p)) ** 2, 1e-3);
  assert.ok(share(62e-6, { power: 1e6 }) <= 1);
});

test("only 1064 nm, and only nearly straight on: half as much at 1.62° inside the crystal", () => {
  for (const lam of [400, 532, 632.8, 694.3, 808]) assert.ok(share(1e-3, { lam: lam * nm }) < 1e-12, lam + " nm");
  // sinc²(ΔkL/2) = 1/2 at ΔkL/2 = 1.3916, and Δk = (2π/Λ)(1 − cos θ).
  const half = Math.acos(1 - 2 * 1.3916 / LENGTH * D.CRYSTAL.period / (2 * Math.PI));
  assertClose(half / DEG, 1.62, 5e-3);
  assertClose(share(1e-3, { angle: half, power: 1e-3 }) / share(1e-3, { power: 1e-3 }), 0.5, 5e-3);
});

test("on the table: the green's width, place, polarization, and the power the infrared loses", () => {
  for (const theta of [90, 0, 30]) {
    const parts = [part("crystal", "doubler", 0, 0, 0, { theta: theta * DEG }), part("card", "screen", 0.3)];
    const result = run(parts, { J: polarized(10, theta * DEG), w: 0.3e-3 });
    const made = result.crystals.crystal;
    const green = on(result, "card", LAM / 2);
    const red = on(result, "card", LAM);
    assert.equal(green.length, 1);
    assert.ok(made.made > 1e-3);
    assertClose(green[0].power, made.made, 0.02);                   // but for the glass's faces
    assertClose(made.along, 10, 0.02);
    // Half the area: w/√2 of the infrared's.
    const wide = (hit) => G.describe({ q: hit.qh, lam: hit.lam, m2: hit.m2.h, n: 1 }).w;
    assertClose(wide(green[0]), wide(red[0]) / Math.SQRT2, 1e-3);
    const J = O.polar.transform(green[0].jones, green[0].J0);
    assertClose(J[1][1].re / green[0].power, Math.sin(theta * DEG) ** 2, 1e-6, "J", 1e-9);
    assertClose(J[0][1].re / green[0].power, Math.sin(theta * DEG) * Math.cos(theta * DEG), 1e-6, "J", 1e-9);
    // Without the crystal's axis along the light, everything but the green is the same.
    const none = run([part("crystal", "doubler", 0, 0, 0, { theta: (theta + 90) * DEG }), part("card", "screen", 0.3)], { J: polarized(10, theta * DEG), w: 0.3e-3 });
    assert.ok(none.crystals.crystal.made < 1e-9);
    assertClose(power(on(none, "card", LAM)) - power(red), made.made, 0.02);
  }
});

test("only the part polarized along the axis: cos⁴, and a quarter of it for unpolarized light", () => {
  const made = (J) => run([part("crystal", "doubler", 0)], { J: J, power: 1 }).crystals.crystal.made;
  const full = made(polarized(1, 90 * DEG));
  assertClose(made(polarized(1, 60 * DEG)) / full, Math.cos(30 * DEG) ** 4, 1e-3);
  assertClose(made(polarized(1, 45 * DEG)) / full, 0.25, 1e-3);
  assertClose(made(null) / full, 0.25, 1e-3);
});

test("light that comes back makes green again, from either side alike; the crystal turned over is the same", () => {
  const light = { w: 0.3e-3 };
  const one = run([part("crystal", "doubler", 0), part("end", "block", 0.05)], light).crystals.crystal;
  const both = run([part("crystal", "doubler", 0), part("end", "mirror", 0.05, 0, 180)], light).crystals.crystal;
  // Back after 10 cm more, 0.99 of it, as wide as the beam is by then.
  const zR = Math.PI * 0.3e-3 ** 2 / LAM;
  const again = 0.99 ** 2 * (1 + (0.085 / zR) ** 2) / (1 + (0.185 / zR) ** 2);
  assertClose(both.made / one.made, 1 + again, 0.02);
  const over = run([part("crystal", "doubler", 0, 0, 180), part("end", "block", 0.05)], light).crystals.crystal;
  assertClose(over.made, one.made, 1e-6);
});

test("turned on the table: half the green at 2.96° (1.62° inside), and the axis seen from the other side", () => {
  const made = (angle) => run([part("crystal", "doubler", 0, 0, angle), part("end", "block", 0.2)], { w: 0.25e-3, power: 1 }).crystals.crystal.made;
  assertClose(made(2.96) / made(0), 0.5, 0.03);
  assert.ok(made(20) < 1e-3 * made(0));
});

test("the infrared and the green apart: a dichroic mirror, a green filter, the spectrometer", () => {
  const apart = run([
    part("crystal", "doubler", 0), part("apart", "dichroic", 0.1, 0, 135, { line: 1064e-9 }),
    part("side", "screen", 0.1, 0.2, 90), part("card", "screen", 0.3)
  ], { w: 0.2e-3 });
  assert.ok(power(on(apart, "card", LAM / 2)) > 0.9 * apart.crystals.crystal.made);
  assert.ok(power(on(apart, "card", LAM)) < 0.02 * 10);
  assert.ok(power(on(apart, "side", LAM)) > 9);
  const filtered = run([part("crystal", "doubler", 0), part("glass", "colourFilter", 0.1, 0, 0, { colour: "green" }), part("card", "screen", 0.3)], { w: 0.2e-3 });
  assert.ok(power(on(filtered, "card", LAM / 2)) > 0.5 * filtered.crystals.crystal.made);
  assert.ok(power(on(filtered, "card", LAM)) < 1e-3 * 10);
  const both = run([part("crystal", "doubler", 0), part("spec", "spectrometer", 0.2)], { w: 0.2e-3 });
  const lines = Array.from(O.detect.spectrum({ hits: both.hits.filter((hit) => hit.partId === "spec") }).lines, (line) => Math.round((line.lam || line) * 1e9));
  assert.ok(lines.includes(532) && lines.includes(1064), lines.join(" "));
});

test("the setup: infrared on the block, tens of milliwatts of green on the screen; off the focus far less", () => {
  const setup = O.setups.byId("green");
  const made = (change) => {
    const parts = setup.parts.map((one) => Object.assign({}, one, one.id === "crystal" ? change : {}));
    const rods = O.rods.light({ parts: parts, bounds: BOUNDS });
    assert.equal(rods.rods.yag.says, "lases");
    return O.trace.run({ parts: parts, bounds: BOUNDS, rods: rods.forTrace });
  };
  const result = made({});
  const P = result.crystals.crystal.made;
  // By hand: 5.5 W upright; a 100 mm lens for 588 nm is 102 mm at 1064 nm, and
  // its curved face stands 3 mm farther on, so the focus, λf/(πw) = 66 µm for
  // w = 0.52 mm, lies 5 mm of air past the crystal's middle.
  assertClose(P, 5.5 * 5.5 * bySum(66e-6, LAM, 0, 5e-3 * indexZ(LAM)), 0.06);
  assert.ok(power(on(result, "card", LAM / 2)) > 0.9 * P);
  assert.ok(power(on(result, "block", LAM)) > 10);
  const crystal = setup.parts.find((one) => one.id === "crystal");
  assert.ok(made({ x: crystal.x + 0.025 }).crystals.crystal.made < 0.5 * P);
  assert.ok(made({ angle: 5 * DEG }).crystals.crystal.made < 0.1 * P);
});

// ----- Between the laser's mirrors -----

function laser(middle, refl) {
  const parts = [
    part("diode", "pumpDiode", -0.2625, 0, 0, { on: true }), part("m1", "dichroic", -0.0875, 0, 0, { line: 1064e-9 }),
    part("yag", "ndYag", 0.0125, 0, 0, { length: 0.03 })
  ].concat(middle, part("out", "partMirror", 0.35, 0, 180, { refl: refl || 0.99 }));
  const found = O.rods.light({ parts: parts, bounds: BOUNDS });
  const result = O.trace.run({ parts: parts, bounds: BOUNDS, rods: found.forTrace });
  return { rod: found.rods.yag, crystal: result.crystals.crystal, result: result };
}

test("between the mirrors: with a polarizer there far more green than outside, and the laser pays for it", () => {
  const cube = part("cube", "pbs", 0.1);                       // passes level light
  const inside = laser([cube, part("crystal", "doubler", 0.2, 0, 0, { theta: 0 })]);
  const across = laser([cube, part("crystal", "doubler", 0.2, 0, 0, { theta: 90 * DEG })]);
  const outside = laser([cube]);
  const light = outside.result.segments.find((s) => s.sourceKind === "ndYag" && s.parent === -1);
  assert.ok(light, "it lases");
  assert.equal(inside.rod.says, "lases");
  assert.ok(across.crystal.made < 1e-6);
  const after = O.trace.run({
    parts: [part("crystal", "doubler", 0.5, 0, 0, { theta: 0 }), part("end", "block", 0.7)].concat([ROD]), bounds: BOUNDS,
    rods: infrared({ power: outside.rod.made, J: polarized(outside.rod.made, 0), w: 0.52e-3 })
  }).crystals.crystal;
  assert.ok(inside.crystal.made > 10 * after.made, inside.crystal.made + " W inside, " + after.made + " W outside");
  // The laser settles where the crystal takes what the trace says it takes:
  // the light between the mirrors is weaker than with the crystal turned.
  assert.ok(inside.rod.front.power < across.rod.front.power);
  assert.ok(inside.rod.made <= across.rod.made * 1.001);
});

test("between the mirrors: a laser free to choose takes the polarization that makes no green", () => {
  const free = laser([part("crystal", "doubler", 0.2, 0, 0, { theta: 30 * DEG })]);
  assert.equal(free.rod.says, "lases");
  assert.ok(free.crystal.made < 1e-6);
  const J = free.rod.front.J;
  assertClose(J[0][0].re / free.rod.front.power, Math.sin(30 * DEG) ** 2, 1e-3);      // across the axis: at 120°
  assert.ok(J[0][1].re < 0);
});

// light.js in Node, with two plain colours; done() takes its window away.
async function lightModule() {
  const nodeModule = require("node:module");
  const path = require("node:path");
  const { pathToFileURL } = require("node:url");
  const here = (file) => pathToFileURL(path.join(__dirname, "../..", file)).href;
  const hooks = nodeModule.registerHooks({          // "three" is a name in the page's import map
    resolve: (name, context, next) => name === "three" ? { url: here("vendor/three/three.module.js"), shortCircuit: true } : next(name, context)
  });
  const drawing = await import(here("js/playground/ui/light.js"));
  hooks.deregister();
  const beam = (lam) => lam > 700 * nm ? { color: "#ff00ff", band: "infrared" } : { color: "#00ff00", band: "visible" };
  globalThis.window = { OpticsEngine: O, LaserUI: { materials: { beam: beam, PUMP_INFRARED: "#ff88ff" } } };
  return { drawing, done: () => { delete globalThis.window; } };
}

test("light.js: where the two run together the green is drawn over the infrared, in its own colour", async () => {
  const { drawing, done } = await lightModule();
  try {
    const result = run([part("crystal", "doubler", 0), part("end", "block", 0.2)], { w: 0.2e-3 });
    const pieces = drawing.piecesOf(result.segments, {});
    const out = pieces.filter((piece) => piece.segment.finish.partId === "end");
    assert.deepEqual(out.map((piece) => Math.round(piece.segment.lam / nm)), [1064, 532], "the green last, on top");
    assert.equal(out[1].colour[0], 0, "no pink in the green");
    assert.equal(out[0].colour[1], 0, "no green in the pink");
  } finally {
    done();
  }
});

test("bad inputs are refused, good ones left alone", () => {
  const good = Object.assign({ lam: LAM, power: 1, length: LENGTH, angle: 0, m2h: 1, m2v: 1 }, entering(62e-6));
  D.share(deepFreeze(good));
  assert.throws(() => D.share(Object.assign({}, good, { power: -1 })), /doubling\.share/);
  assert.throws(() => D.share(Object.assign({}, good, { lam: NaN })), /doubling\.share/);
  assert.throws(() => D.mismatch({ lam: LAM }), /doubling\.mismatch/);
  assert.ok(Object.isFrozen(D) && Object.isFrozen(D.CRYSTAL));
});

test("the infrared laser: 1064 nm, set from 0.1 to 2 W, and focused into the crystal twice the light makes four times the green", () => {
  const part = (id, kind, x, settings) => ({ id, kind, x, y: 0, angle: 0, settings: settings || {} });
  const laser = (power) => part("laser", "infrared", 0, { on: true, power });
  const read = (parts) => O.detect.meter({ hits: O.trace.run({ parts, bounds: BOUNDS }).hits.filter((hit) => hit.partId === "meter") }).power;
  for (const power of [0.1, 1, 2]) assertClose(read([laser(power), part("meter", "meter", 0.3)]), power, 1e-3, power + " W");
  const [beam] = O.sources.beamsOf("infrared", { power: 2 });
  assertClose(beam.lam, LAM, 1e-12);
  const [S0, S1] = O.polar.stokes(beam.J);
  assert.ok(S1 / S0 < -0.99, "polarized vertically");
  for (const wrong of [0, 0.05, 2.5]) assert.throws(() => O.parts.build({ kind: "infrared", settings: { on: true, power: wrong } }), /power/);

  const green = (power) => O.trace.run({
    parts: [laser(power), part("lens", "lens", 0.1, { focal: 0.1 }), part("crystal", "doubler", 0.2)], bounds: BOUNDS
  }).crystals.crystal.made;
  assertClose(green(2) / green(1), 4, 0.03, "the square law");
  // About 1 % of 1 W, as measured with 10 mm of PPKTP (1–2 % per W and cm at the best focus).
  assert.ok(green(1) > 2e-3 && green(1) < 20e-3, "green from 1 W: " + green(1));
});

// The owner's table (2027-01-02): the Nd:YAG of "Four lasers", the crystal
// in front of it with no lens.
function ownTable(last) {
  const four = O.setups.byId("lasers").parts.filter((one) => /^(diode|yag)/.test(one.id) && one.id !== "yagMeter");
  const parts = four.map((one) => Object.assign({}, one, { settings: Object.assign({}, one.settings, one.id === "diode" ? { on: true } : {}) }));
  const y = four[0].y;
  parts.push({ id: "crystal", kind: "doubler", x: 0.2125, y, angle: 0, settings: {} }, { id: "last", kind: last, x: 0.3625, y, angle: 0, settings: {} });
  const rods = O.rods.light({ parts, bounds: BOUNDS }).forTrace;
  return O.trace.run({ parts, bounds: BOUNDS, rods });
}

test("the spectrometer shows weak green beside strong infrared, in powers of ten", () => {
  const spectrum = (result, id) => O.detect.spectrum({ hits: result.hits.filter((hit) => hit.partId === id) });
  const found = spectrum(ownTable("spectrometer"), "last");
  assert.deepEqual(Array.from(found.lines, (line) => Math.round(line.lam / nm)), [532, 1064]);
  assert.ok(found.lines[0].height < 1e-3, "far too low to see on an even scale");
  assert.equal(found.decades, O.detect.SPECTROMETER.decades);
  // One laser, two alike, or one gas with weak lines: an even scale, as before.
  const lit = (sources) => spectrum(O.trace.run({
    parts: sources.concat([{ id: "s", kind: "spectrometer", x: 0.3, y: 0, angle: 0, settings: {} }]), bounds: BOUNDS
  }), "s");
  const at = (kind, settings) => ({ id: kind, kind, x: 0, y: 0, angle: 0, settings });
  assert.equal(lit([at("hene", { on: true })]).decades, null);
  for (const gas of ["hydrogen", "helium", "neon", "sodium", "mercury"]) assert.equal(lit([at("gasLamp", { on: true, gas })]).decades, null, gas);
});

test("light.js: green that runs with infrared is drawn green, the pink under it faded", async () => {
  const { drawing, done } = await lightModule();
  try {
    const pieces = drawing.piecesOf(ownTable("screen").segments, {}).filter((piece) => piece.segment.finish.partId === "last");
    const green = pieces.find((piece) => piece.segment.sourceKind === "doubler");
    const pink = pieces.find((piece) => piece.segment.lam > 1000 * nm);
    const r = drawing.radii(green.segment, green.segment.length / 2);
    assert.ok(drawing.drawnStrength(green, r) > 0.7, "green: " + drawing.drawnStrength(green, r));
    assert.ok(drawing.drawnStrength(pink, r) < 0.3, "pink: " + drawing.drawnStrength(pink, r));
  } finally {
    done();
  }
});

test("light.js: all the white lamp's colours together are white, each alone keeps its own", async () => {
  const { drawing, done } = await lightModule();
  const fs = require("node:fs");
  const vm = require("node:vm");
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../../js/laser/ui/materials.js"), "utf8"), sandbox);
  globalThis.window.LaserUI = sandbox.LaserUI;
  try {
    const result = O.trace.run({ parts: [
      { id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0, settings: { on: true } },
      { id: "end", kind: "block", x: 0.2, y: 0, angle: 0, settings: {} }
    ], bounds: BOUNDS });
    const [beam] = drawing.piecesOf(result.segments, {});
    assert.ok(Math.min(...beam.colour) / Math.max(...beam.colour) > 0.95, "white: " + beam.colour);
    const red = result.segments.filter((one) => Math.abs(one.lam - 650 * nm) < 1 * nm);
    const alone = drawing.piecesOf(red, {})[0].colour;
    assert.ok(alone[1] < 0.05 * alone[0] && alone[2] < 0.05 * alone[0], "red stays red");
  } finally {
    done();
  }
});
