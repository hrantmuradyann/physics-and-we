/* ============================================================================
   lasers.test.js — js/playground/engine/lasers.js and waves.js: do the rods
   on a table make a laser, whatever the table is? Ruby rods here, each with
   a flashlamp's light in it; the other media and pumps: rods.test.js.

   The owner's wish (2026-12-31): "the fundamental has to be right, then it
   doesn't matter how I construct things". So most tables here are made at
   random (the same ones each time), and each is one whose answer is known
   from a simpler one: a folded cavity is a straight one of the same length;
   a table moved and turned as a whole is the same table. The parts one by
   one: laser-checks.js. The numbers: docs/playground-physics.md §14, §15.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");
const { randomFrom, gainFound } = require("./laser-checks.js");

const O = loadEngine();
const bounds = O.setups.LIGHT_BOUNDS;
const RUBY = O.media.get("ruby");
const LAM = RUBY.lam;
const HALF_ROD = RUBY.length.usual / 2;
const SHARE = O.pumping.LAMP.share;

const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: (angle || 0) * DEG, settings: settings || {} });
const rod = (x, y, angle, id) => part(id || "ruby", "ruby", x || 0, y || 0, angle);
// lamps: { a rod's id: the power of the lamp right beside it, W }; none: dark.
const pumpedBy = (power) => Object.assign(O.pumping.rod({ kind: "ruby", length: 2 * HALF_ROD, lamp: SHARE * power, beams: [] }), {
  most: power > 0 ? O.pumping.LAMP.max / power : 1
});
function lightOf(parts, lamps) {
  const given = lamps || { ruby: 100e3 };
  const pumped = {};
  parts.filter((one) => one.kind === "ruby").forEach((one) => { pumped[one.id] = pumpedBy(given[one.id] || 0); });
  const found = O.lasers.light({ loops: O.lasers.loops({ parts, bounds }), pumped });
  // The weakest lamp each rod lases with, W.
  Object.keys(found.rods).forEach((id) => { found.rods[id].threshold = found.rods[id].needs === null ? null : found.rods[id].needs * given[id]; });
  return found;
}
const rubyOf = (parts, lamps) => lightOf(parts, lamps).rods.ruby;
// The usual cavity: a mirror, the rod, a partly reflecting mirror (80 %).
const plain = (tilt, middle) => [part("end", "mirror", -0.2, 0, tilt || 0), rod(), ...(middle || []), part("out", "partMirror", 0.2, 0, 180)];

// ----- Tables with a known answer -----

test("the plain cavity: 99 % and 80 %, its threshold and power as the balance by hand says", () => {
  const ruby = rubyOf(plain());
  assert.equal(ruby.says, "lases");
  // One pass must make up for half a round: g² · 0.99 · 0.8 = 1, and a
  // little more for the light that leaks past the rod's edge.
  const gain = gainFound(O, plain()).gain;
  const byHand = 1 / Math.sqrt(0.99 * 0.8);
  assert.ok(gain > byHand && gain < 1.02 * byHand, gain + " against " + byHand);
  // The light made is what the lamp gives over the ions it must hold up.
  const table = O.trace.run({ parts: plain(), bounds, rods: lightOf(plain()).forTrace });
  const straight = table.segments.filter((s) => s.finish.kind === "leaves" && s.sourceKind === "ruby");
  const leaving = straight.reduce((sum, s) => sum + s.power, 0);
  assert.ok(leaving > 0.8 * ruby.made && leaving <= 1.02 * ruby.made, leaving.toFixed(0) + " W of the " + ruby.made.toFixed(0) + " W made leave");
});

test("no mirror, one mirror, a dark lamp, a weak lamp: no laser, and why", () => {
  assert.equal(rubyOf([rod()]).says, "open");
  assert.equal(rubyOf([rod()]).bare, true);
  assert.equal(rubyOf([rod(), part("out", "partMirror", 0.2, 0, 180)]).says, "open");
  assert.notEqual(rubyOf(plain(), {}).says, "lases");
  assert.equal(rubyOf(plain(), {}).glow, 0);
  const weak = rubyOf(plain(), { ruby: 40e3 });
  assert.equal(weak.says, "weak");
  assert.ok(weak.glow > 0 && weak.made === 0 && weak.front === null);
  // Just under and just over its threshold.
  assert.equal(rubyOf(plain(), { ruby: 0.99 * weak.threshold }).says, "weak");
  assert.equal(rubyOf(plain(), { ruby: 1.01 * weak.threshold }).says, "lases");
});

test("the light lost in a round between curved mirrors is what the two mirrors let out, 1 − R₁R₂", () => {
  // Nothing else takes light from a beam far thinner than the rod. Ruby's
  // level and upright light are then lost nearly alike; once their mean was
  // given, 2.70 % for 1.99 %.
  const curved = (x, angle) => part(x < 0 ? "end" : "out", "curvedMirror", x, 0, angle, { focal: 0.5 });
  const flat = (refl) => part("out", "partMirror", 0.25, 0, 180, { refl });
  assertClose(rubyOf([curved(-0.25, 0), rod(), curved(0.25, 180)]).loss, 1 - 0.99 * 0.99, 1e-3);
  [0.99, 0.9, 0.5].forEach((refl) => {
    assertClose(rubyOf([curved(-0.25, 0), rod(), flat(refl)]).loss, 1 - 0.99 * refl, 1e-3, "R = " + refl);
  });
});

// ----- Any arrangement -----

// A path of straight pieces from (x, y) along `angle` (degrees), a mirror at
// each corner; the corners' turns at random. Clear of itself by 5 cm.
function randomPath(random, x, y, angle, lengths) {
  const points = [{ x, y }];
  const angles = [angle];
  lengths.forEach((length, i) => {
    const last = points[i];
    points.push({ x: last.x + length * Math.cos(angles[i] * DEG), y: last.y + length * Math.sin(angles[i] * DEG) });
    angles.push(angles[i] + (random() < 0.5 ? 1 : -1) * random.between(50, 130));
  });
  return { points, angles };
}

const awayFrom = (p, a, b) => {
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
};

function clear(points) {
  for (let i = 0; i < points.length; i++) {
    for (let j = 0; j + 1 < points.length; j++) {
      if (i !== j && i !== j + 1 && awayFrom(points[i], points[j], points[j + 1]) < 0.05) return false;
    }
  }
  return true;
}

// Half way between where the light comes from and where it goes.
const facing = (from, to) => {
  const x = -Math.cos(from * DEG) + Math.cos(to * DEG);
  const y = -Math.sin(from * DEG) + Math.sin(to * DEG);
  return Math.atan2(y, x) / DEG;
};

function foldedTable(random, folds, tilt) {
  for (;;) {
    const lengths = Array.from({ length: folds + 1 }, () => random.between(0.12, 0.35));
    const path = randomPath(random, HALF_ROD, 0, 0, lengths);
    const all = [{ x: -0.2, y: 0 }].concat(path.points);
    if (!clear(all)) continue;
    const parts = [part("end", "mirror", -0.2, 0, tilt), rod()];
    for (let i = 1; i <= folds; i++) parts.push(part("fold" + i, "mirror", path.points[i].x, path.points[i].y, facing(path.angles[i - 1], path.angles[i])));
    const last = path.points[folds + 1];
    parts.push(part("out", "partMirror", last.x, last.y, path.angles[folds] + 180));
    return { parts, length: lengths.reduce((sum, one) => sum + one, 0) };
  }
}

test("a folded cavity, any number of mirrors at any angles, is a straight one of the same length", () => {
  const random = randomFrom(11);
  for (let i = 0; i < 10; i++) {
    const folds = 1 + i % 3;
    const tilt = i % 2 ? 0 : random.between(0.01, 0.06);
    const folded = foldedTable(random, folds, tilt);
    const straight = [part("end", "mirror", -0.2, 0, tilt), rod(), part("out", "partMirror", HALF_ROD + folded.length, 0, 180)];
    // Each folding mirror takes its 1 % twice a round, once a pass.
    const expected = gainFound(O, straight).gain / Math.pow(0.99, folds);
    assertClose(gainFound(O, folded.parts).gain, expected, 0.03, folds + " folds, turned " + tilt.toFixed(3) + "°");
  }
});

test("a ring of any shape: one pass a round", () => {
  const random = randomFrom(5);
  for (let i = 0; i < 6; i++) {
    // Corners on a circle, the rod on the side between the last and the first.
    const corners = 3 + i % 3;
    const points = Array.from({ length: corners }, (_, k) => {
      const at = 2 * Math.PI * (k + random.between(-0.15, 0.15)) / corners;
      return { x: 0.3 * Math.cos(at), y: 0.3 * Math.sin(at) };
    });
    const way = points.map((p, k) => {
      const next = points[(k + 1) % corners];
      return Math.atan2(next.y - p.y, next.x - p.x) / DEG;
    });
    const parts = points.map((p, k) => part("m" + k, k === 1 ? "partMirror" : "mirror", p.x, p.y, facing(way[(k + corners - 1) % corners], way[k])));
    const last = points[corners - 1];
    parts.push(rod((last.x + points[0].x) / 2, (last.y + points[0].y) / 2, way[corners - 1]));
    const found = gainFound(O, parts);
    const least = 1 / (0.8 * Math.pow(0.99, corners - 1));
    assert.ok(found.gain > least * 0.999 && found.gain < least * 1.12, corners + " corners: " + found.gain + " against " + least);
    assert.equal(found.says, "lases");
  }
});

test("the same table anywhere on the board, turned any way: the same laser", () => {
  const random = randomFrom(3);
  const tables = [
    plain(0.03), foldedTable(random, 2, 0.02).parts,
    plain(0, [part("lens", "lens", 0.1, 0, 0, { focal: 0.2 })]),
    plain(0, [part("plate", "bsPlate", 0.1, 0, 45)])
  ];
  for (const parts of tables) {
    const before = rubyOf(parts, { ruby: 200e3 });
    const by = random.between(0, 360);
    const dx = random.between(-1, 1);
    const dy = random.between(-1, 1);
    const cos = Math.cos(by * DEG);
    const sin = Math.sin(by * DEG);
    const after = rubyOf(parts.map((p) => Object.assign({}, p, {
      x: dx + cos * p.x - sin * p.y, y: dy + sin * p.x + cos * p.y, angle: p.angle + by * DEG
    })), { ruby: 200e3 });
    assert.equal(after.says, before.says);
    assertClose(after.threshold, before.threshold, 0.01, "threshold");
    assertClose(after.made, before.made, 0.02, "light made");
  }
});

test("a mirror turned little by little: more and more lamp needed, no jumps, then no laser", () => {
  let before = null;
  let last = null;
  for (let tilt = 0; tilt <= 0.4001; tilt += 0.02) {
    const gain = gainFound(O, plain(tilt)).gain;
    if (before !== null && gain < Infinity) {
      assert.ok(gain > before * 0.98, "at " + tilt.toFixed(2) + "° " + gain + " after " + before);
      assert.ok(gain < before * 1.4, "no jump at " + tilt.toFixed(2) + "°: " + gain + " after " + before);
    }
    if (before === Infinity) assert.equal(gain, Infinity, "once dark, dark");
    before = gain;
    last = gain;
  }
  assert.equal(last, Infinity, "0.4° is too much for any lamp here");
  // Turned the other way: the same.
  assertClose(gainFound(O, plain(-0.05)).gain, gainFound(O, plain(0.05)).gain, 0.02);
});

test("the rod need not stand in the middle, nor straight, nor the mirrors be centred", () => {
  const straight = rubyOf(plain()).threshold;
  const mirrors = [part("end", "mirror", -0.2, 0.004, 0), part("out", "partMirror", 0.2, -0.005, 180)];
  assertClose(rubyOf([rod()].concat(mirrors)).threshold, straight, 0.03, "mirrors aside");
  assertClose(rubyOf([rod(0.05, 0.003)].concat(mirrors)).threshold, straight, 0.03, "the rod aside");
  // A turned rod bends the light in and out again like a thick plate.
  assertClose(rubyOf([rod(0, 0, 2)].concat(mirrors)).threshold, straight, 0.1, "the rod turned 2°");
  assert.equal(rubyOf([rod(0, 0, 20)].concat(mirrors), { ruby: 200e3 }).says, "open", "turned 20° no light runs along it to both mirrors");
});

// ----- Against a wave followed another way -----

// Light between two flat mirrors as a wave across, step by step, with its own
// plain Fourier sums and a picture four times as wide as the engine's.
function waveBetween({ tilt, focal }) {
  const N = 2048;
  const WIDTH = 0.04;
  const half = RUBY.radius * Math.sqrt(Math.PI) / 2;
  const inside = 2 * HALF_ROD / O.glass.index({ glass: "ruby", lam: LAM });
  const x = Array.from({ length: N }, (_, i) => (i - N / 2) * WIDTH / N);
  let re = x.map((v) => (Math.abs(v) < half ? Math.exp(-((v - (focal ? 0 : 3e-4)) ** 2) / (focal ? 1e-7 : 1.5e-6)) : 0));
  let im = x.map(() => 0);
  const fourier = (a, b, sign) => {
    const n = a.length;
    if (n === 1) return [a, b];
    const even = fourier(a.filter((_, i) => i % 2 === 0), b.filter((_, i) => i % 2 === 0), sign);
    const odd = fourier(a.filter((_, i) => i % 2), b.filter((_, i) => i % 2), sign);
    const outA = new Array(n);
    const outB = new Array(n);
    for (let k = 0; k < n / 2; k++) {
      const c = Math.cos(2 * Math.PI * k / n);
      const s = sign * Math.sin(2 * Math.PI * k / n);
      const r = odd[0][k] * c - odd[1][k] * s;
      const m = odd[0][k] * s + odd[1][k] * c;
      outA[k] = even[0][k] + r; outB[k] = even[1][k] + m;
      outA[k + n / 2] = even[0][k] - r; outB[k + n / 2] = even[1][k] - m;
    }
    return [outA, outB];
  };
  const turn = (phases) => {
    for (let i = 0; i < N; i++) {
      const c = Math.cos(phases[i]);
      const s = Math.sin(phases[i]);
      [re[i], im[i]] = [re[i] * c - im[i] * s, re[i] * s + im[i] * c];
    }
  };
  const air = (length) => {
    [re, im] = fourier(re, im, -1);
    turn(x.map((_, i) => -Math.PI * LAM * length * ((i < N / 2 ? i : i - N) / WIDTH) ** 2));
    [re, im] = fourier(re, im, 1);
    re = re.map((v) => v / N);
    im = im.map((v) => v / N);
  };
  const cut = () => x.forEach((v, i) => { if (Math.abs(v) > half) re[i] = im[i] = 0; });
  const throughRod = () => { cut(); air(inside); cut(); };
  const power = () => re.reduce((sum, v, i) => sum + v * v + im[i] * im[i], 0);
  const lens = focal ? x.map((v) => -Math.PI * v * v / (LAM * focal)) : null;
  const mirror = x.map((v) => 2 * Math.PI / LAM * 2 * tilt * v);
  const far = 0.2 - HALF_ROD;
  let logs = 0;
  const ROUNDS = 60;
  for (let round = 0; round < ROUNDS; round++) {
    const size = Math.sqrt(power());
    re = re.map((v) => v / size);
    im = im.map((v) => v / size);
    air(far); turn(mirror); air(far); throughRod();
    if (lens) { air(0.1 - HALF_ROD); turn(lens); air(0.2); turn(lens); air(0.1 - HALF_ROD); } else air(2 * far);
    throughRod();
    if (round >= ROUNDS - 20) logs += Math.log(power()) / 20;
  }
  return Math.exp(logs);                       // the share left after one round
}

test("the loss of a turned mirror and of a lens, against the same light followed by another program", () => {
  // The wave up is not turned: its share is the straight cavity's.
  const up = waveBetween({ tilt: 0 });
  for (const tilt of [0, 0.01, 0.03, 0.05]) {
    const kept = waveBetween({ tilt: tilt * DEG }) * up * 0.99 * 0.8;
    assertClose(gainFound(O, plain(tilt)).gain, 1 / Math.sqrt(kept), 0.05, "turned " + tilt + "°");
  }
  // A lens 10 cm from the rod acts on both axes: some hold the light
  // together, some throw much of it past the rod's edge.
  for (const focal of [1, 0.5, 0.2, 0.15]) {
    const kept = waveBetween({ tilt: 0, focal }) ** 2 * 0.99 * 0.8;
    assertClose(gainFound(O, plain(0, [part("lens", "lens", 0.1, 0, 0, { focal })])).gain, 1 / Math.sqrt(kept), 0.05, "a lens of " + focal + " m");
  }
});

// ----- Several rods, and what is between the mirrors -----

test("two rods between the same mirrors help each other; an unlit one only takes", () => {
  const two = [part("end", "mirror", -0.2, 0, 0), rod(), rod(0.12, 0, 0, "ruby2"), part("out", "partMirror", 0.3, 0, 180)];
  const alone = rubyOf(plain()).threshold;
  // Ruby lets its own light through only once half its ions are up: a rod's
  // lamp must reach that, and what it gives above it is what helps.
  const clear = 50e3 * pumpedBy(50e3).needs(0);
  const lamp = clear + 0.6 * (alone - clear);
  assert.ok(lamp < 0.99 * alone);
  assert.equal(rubyOf(plain(), { ruby: lamp }).says, "weak", "too weak for a rod alone");
  assert.equal(rubyOf(two, { ruby: lamp, ruby2: lamp }).says, "lases", "the two together");
  assert.equal(rubyOf(two, { ruby: 200e3 }).says, "loss", "the second rod unlit: it absorbs the first light, however strong the other");
});

test("a rod outside the mirrors makes the laser's light stronger, and lases itself with its own mirrors only", () => {
  const parts = plain().concat(rod(0.35, 0, 0, "ruby2"));
  const lit = lightOf(parts, { ruby: 100e3, ruby2: 150e3 }).rods;
  assert.equal(lit.ruby.says, "lases");
  assert.equal(lit.ruby2.says, "amplifies");
  assert.ok(lit.ruby2.made > 0);
  assert.ok(lit.ruby2.front.power > lit.ruby.front.power * 0.2, "stronger than what came in");
  assert.equal(lightOf(parts, { ruby: 0, ruby2: 150e3 }).rods.ruby2.made, 0, "nothing to amplify");
});

test("lenses between the mirrors: a laser where the light stays together, none where it runs apart", () => {
  const lens = (focal) => rubyOf(plain(0, [part("lens", "lens", 0.1, 0, 0, { focal })]), { ruby: 100e3 });
  assert.equal(lens(0.5).says, "lases");
  assert.equal(lens(0.2).says, "lases");
  assert.notEqual(lens(0.03).says, "lases", "a strong lens throws the light out of the rod");
});

test("a polarizer between the mirrors: upright light grows; level light, which ruby hardly makes stronger, does not", () => {
  const polarizer = (theta) => rubyOf(plain(0, [part("pol", "polarizer", 0.1, 0, 0, { theta: theta * DEG })]), { ruby: 200e3 });
  assert.equal(polarizer(90).says, "lases");
  assert.notEqual(polarizer(0).says, "lases");
  const ray = polarizer(90).front.J;
  assert.ok(ray[1][1].re > 0.99 * (ray[0][0].re + ray[1][1].re), "its light is upright");
});

// The wave's picture (waves.js) is as if bent round: light that walks out of
// it on one side comes in on the other. Several short pieces of a way can do
// that together (found by laser-checks.js with 12 tables a part; it takes
// this table to the last digit).
test("light that walks far aside on its way round does not come back from the picture's other edge", () => {
  const at = (O2, aside) => gainFound(O2, [
    part("end", "mirror", -0.2218088055960834, 0, 0), rod(), part("plate", "partMirror", 0.1743386626057327, -0.003970927385892719 + aside, 286.62823752500117, { refl: 0.99 }),
    part("back", "mirror", 0.4081723723586433, 0.15364931934238196, -146.7408676887183)
  ]).gain;
  const smooth = (O2) => Math.abs(at(O2, 0) / at(O2, 0.5e-3) - 1) < 0.1;
  assert.ok(smooth(O), "half a millimetre changes little");
  // Until 2027-01-02 this failed without waves.js `aim`. Now the mirrors'
  // own metal stops such light too (trace.js besideNoted), with or without it.
});

test("a splitter with two mirrors as one end: arms of different lengths, and the laser picks a colour that comes back; of one length, no colour does", () => {
  const michelson = (second) => rubyOf([
    part("end", "mirror", -0.2, 0, 0), rod(), part("cube", "bsCube", 0.15, 0, 0),
    part("arm1", "mirror", 0.3, 0, 180), part("arm2", "mirror", 0.15, second, 270)
  ], { ruby: 200e3 });
  assert.equal(michelson(0.18).says, "lases");
  // Equal arms: all of the light goes out of the cube's fourth side.
  assert.notEqual(michelson(0.15).says, "lases");
});

// The owner's table with a second reflecting mirror after the output mirror:
// light runs to and fro between those two for longer than trace.js follows
// it, and that broken-off sum once gave back more light than it got (10¹¹⁷ W).
test("two mirrors as one end give back what two mirrors do, and never more light than they get", () => {
  const table = (first, second) => [
    part("end", "mirror", -0.1, 0, 0), rod(), part("out", "partMirror", 0.1, 0, 180, { refl: first }), part("last", "partMirror", 0.2, 0, 180, { refl: second })
  ];
  const lossOf = (engine, first, second) => {
    const parts = table(first, second);
    return engine.lasers.light({ loops: engine.lasers.loops({ parts, bounds }), pumped: { ruby: pumpedBy(100e3) } }).rods.ruby;
  };
  for (const [first, second] of [[0.5, 0.5], [0.7, 0.7], [0.8, 0.99], [0.9, 0.9], [0.3, 0.99], [0.99, 0.99]]) {
    const found = lossOf(O, first, second);
    // Two mirrors at the distance that suits the light best: r = (r₁ + r₂)/(1 + r₁r₂).
    const both = (Math.sqrt(first) + Math.sqrt(second)) / (1 + Math.sqrt(first * second));
    const byHand = 1 - 0.99 * both * both;
    assert.equal(found.says, "lases");
    assert.ok(Math.abs(found.loss - byHand) < 0.01, first + " and " + second + ": loses " + found.loss + ", by hand " + byHand);
    assert.ok(found.made < 100e3 * SHARE, found.made + " W made");
  }
  const without = loadEngine({ file: "lasers.js", from: "return kept > MOST_KEPT ? MOST_KEPT / kept : 1;", to: "return 1;" });
  assert.ok(lossOf(without, 0.8, 0.99).made > 1e6, "and this test sees the mistake");
});

test("a one-way mirror is no end mirror: it turns the light and takes it in the next time", () => {
  const ruby = rubyOf([part("end", "oneWayMirror", -0.2, 0, 0), rod(), part("out", "partMirror", 0.2, 0, 180, { refl: 0.99 })], { ruby: 200e3 });
  assert.equal(ruby.says, "loss");
  assert.ok(ruby.loss > 1 - 1e-9, "all of the light is lost: " + ruby.loss);
});

// ----- What it costs -----

test("a table is worked out fast enough to turn a mirror by hand", () => {
  const start = performance.now();
  for (let i = 0; i < 5; i++) lightOf(plain(0.01 * i));
  assert.ok((performance.now() - start) / 5 < 600, "under 0.6 s each in this sandbox (about 5 times slower than a browser)");
});

// ----- Curved mirrors and cylindrical lenses (2027-01-02) -----

const between = (half, focal) => [
  part("end", "curvedMirror", -half, 0, 0, { focal }), rod(), part("out", "curvedMirror", half, 0, 180, { focal })
];
const N_RUBY = 1.7634;            // handbook, at 694.3 nm

test("two concave mirrors, R = 40 cm: closer than 2R they hold a narrow beam, w0² = λ/2π·√(L(2R − L)); farther apart they lose the light", () => {
  const radius = 0.4;
  const inside = 2 * HALF_ROD / N_RUBY;
  for (const half of [0.15, 0.25, 0.35]) {
    const long = 2 * half - 2 * HALF_ROD + inside;
    const w0 = Math.sqrt(LAM / (2 * Math.PI) * Math.sqrt(long * (2 * radius - long)));
    const atEnd = w0 * Math.sqrt(1 + (inside / 2 * LAM / (Math.PI * w0 * w0)) ** 2);
    const found = rubyOf(between(half, 0.2));
    assert.equal(found.says, "lases");
    // The widest beam that the light settles to may be a little wider than
    // the narrowest one the mirrors hold (rings of it fit in the rod too).
    assert.ok(found.front.wh > 0.9 * atEnd, half + ": " + found.front.wh + " against " + atEnd);
    const gain = gainFound(O, between(half, 0.2)).gain;
    assert.ok(gain > 1 / 0.99 - 1e-4 && gain < 1.02, half + ": only the mirrors' 1 % is lost, " + gain);
  }
  // 90 cm apart: each pass the light is |g| + √(g² − 1) = 1.77 times wider,
  // both ways, and keeps 1/3.1 of itself by rays; its waves lose less.
  const gain = gainFound(O, between(0.45, 0.2)).gain;
  assert.ok(gain > 1.5 && gain < 3.3, "unstable: " + gain);
  // Two that bulge never hold it.
  assert.ok(gainFound(O, between(0.25, -0.1)).gain > 3);
});

test("a cylindrical lens between the mirrors: curved sideways or up and down, the same loss, the beam's two widths exchanged", () => {
  const cavity = (curved) => plain(0, [part("lens", "cylinderLens", 0.1, 0, 0, { focal: 0.5, curved })]);
  const across = rubyOf(cavity("across"));
  const up = rubyOf(cavity("up"));
  assert.equal(across.says, "lases");
  assertClose(up.threshold, across.threshold, 0.02);
  assertClose(up.front.wv, across.front.wh, 0.05);
  assertClose(up.front.wh, across.front.wv, 0.05);
  assert.ok(across.front.wh < 0.5 * across.front.wv, "held together one way only: " + across.front.wh + " " + across.front.wv);
});

test("a block of bare glass in the laser's light: the faint ways round inside it do not hide the straight one", () => {
  // 101° from straight on, one of the tables where they once did.
  const parts = [part("end", "mirror", -0.2, 0), rod(), part("glass", "glassBlock", 0.18, 0.001, 259.5), part("out", "mirror", 0.42, -0.004, 180)];
  const found = gainFound(O, parts);
  assert.ok(found.gain < 1.3, found.says + " " + found.gain);
});
