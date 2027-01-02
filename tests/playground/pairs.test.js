/* Entangled pairs (docs/playground-physics.md §16): the pair source, the
   detectors' answers and pairs.js. What is expected is worked out here with
   the textbook's state vector, (−|hh⟩ + |vv⟩)/√2, or by hand, not by the
   engine. The random numbers are seeded, the same ones on every run. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");
const { oldSetup } = require("./old-setups.js");

const O = loadEngine();
const D = O.detect;
const A = O.pairs;
const TURN = Math.PI;
// What the kit's polarizer lets through at 632.8 nm: along its axis, across it.
const { tPass: T, tBlock: LEAK } = O.parts.polarizerAt(632.8e-9);

const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: angle || 0, settings: settings || {} });
const trace = (parts) => O.trace.run({ parts: parts, bounds: O.setups.LIGHT_BOUNDS });

// Every photon detector and photon camera on the table: { id: its answers }.
function countersOf(parts) {
  const result = trace(parts);
  const counters = {};
  parts.forEach((one) => {
    const hits = result.hits.filter((hit) => hit.partId === one.id);
    if (one.kind === "photonDetector") counters[one.id] = D.counter({ hits: hits });
    if (one.kind === "photonCamera") counters[one.id] = D.photonCamera({ hits: hits });
  });
  return counters;
}

const answer = (counter, photon) => counter.pairs.filter((one) => one.photon === photon && one.answer[0] > 1e-9)[0].answer;
const onlyAnswer = (counter) => counter.pairs.filter((one) => one.answer[0] > 1e-9)[0].answer;
const both = (one, other) => A.together({ one: one, other: other });

// The source with a polarizer and a detector on each side; more: what
// changes in the parts, by id.
function twoPolarizers(a, b, more) {
  return [
    part("source", "pairSource", 0, 0),
    part("p1", "polarizer", 0.15, 0, 0, { theta: a * DEG }), part("d1", "photonDetector", 0.3, 0),
    part("p2", "polarizer", -0.15, 0, 0, { theta: b * DEG }), part("d2", "photonDetector", -0.3, 0, TURN)
  ].map((one) => Object.assign(one, (more || {})[one.id]));
}

// The source with a λ/2 plate, a polarizing cube and two detectors on each
// side: both outputs of a measurement at twice the plate's angle.
function twoCubes(a, b) {
  return [
    part("source", "pairSource", 0, 0),
    part("w1", "halfWave", 0.1, 0, 0, { theta: a / 2 * DEG }), part("c1", "pbs", 0.2, 0),
    part("on1", "photonDetector", 0.35, 0), part("off1", "photonDetector", 0.2, 0.15, TURN / 2),
    part("w2", "halfWave", -0.1, 0, 0, { theta: b / 2 * DEG }), part("c2", "pbs", -0.2, 0),
    part("on2", "photonDetector", -0.35, 0, TURN), part("off2", "photonDetector", -0.2, -0.15, -TURN / 2)
  ];
}

function seeded(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
const eight = (random) => Array.from({ length: 8 }, random);

// ⟨ψ|E ⊗ F|ψ⟩ with 2 × 2 complex matrices, E = e0 + e1·σz + e2·σx + e3·σy.
function byStateVector(e, f) {
  const matrix = (n) => [[[n[0] + n[1], 0], [n[2], -n[3]]], [[n[2], n[3]], [n[0] - n[1], 0]]];
  const E = matrix(e);
  const F = matrix(f);
  const psi = [-Math.SQRT1_2, Math.SQRT1_2];      // of |hh⟩ and |vv⟩
  let sum = 0;
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) sum += psi[i] * psi[j] * (E[i][j][0] * F[i][j][0] - E[i][j][1] * F[i][j][1]);
  }
  return sum;
}

test("two photons at a time, one out of each end, unpolarized, as strong as the single photons' beam", () => {
  const first = trace([part("source", "pairSource", 0.1, 0.2, 30 * DEG)]).segments.filter((s) => s.parent === -1);
  assert.deepEqual([...first.map((s) => s.sample)], [0, 1]);
  first.forEach((s, i) => {
    const side = i === 0 ? 1 : -1;
    assertClose(s.dir.x, side * Math.cos(30 * DEG), 1e-12);
    assertClose(s.dir.y, side * Math.sin(30 * DEG), 1e-12);
    assertClose(Math.hypot(s.start.x - 0.1, s.start.y - 0.2), 0.035, 1e-4, "from its end, not from its middle");
    assertClose(s.power, O.sources.SOURCES.photonSource.power, 1e-12);
    const [all, level, slanted, round] = O.polar.stokes(s.J0);
    assertClose(all, s.power, 1e-12);
    for (const one of [level, slanted, round]) assertClose(one, 0, 0, 1e-12 * s.power);
  });
  assert.equal(trace([part("source", "pairSource", 0, 0, 0, { on: false })]).segments.length, 0);
});

test("fromStokes is stokes the other way", () => {
  const numbers = [1, 0.3, -0.5, 0.6];
  O.polar.stokes(O.polar.fromStokes(numbers)).forEach((value, i) => assertClose(value, numbers[i], 1e-12));
});

test("together is what the state vector gives, for any two answers", () => {
  const random = seeded(3);
  for (let i = 0; i < 50; i++) {
    const [e, f] = [0, 1].map(() => [1, 0, 0, 0].map((base) => base + random() - 0.5));
    assertClose(both(e, f), Math.max(0, byStateVector(e, f)), 1e-9, 1e-12);
  }
});

test("two polarizers: each side alone sees the same whatever the other does, both together ½cos² of the angle between", () => {
  const alone = (T + LEAK) / 2;
  for (const [a, b] of [[0, 0], [30, 30], [75, 75], [0, 90], [45, 135], [20, 50], [110, 65], [0, 22.5], [170, 10]]) {
    const counters = countersOf(twoPolarizers(a, b));
    const [one, two] = [answer(counters.d1, 0), answer(counters.d2, 1)];
    assertClose(one[0], alone, 1e-3, a + "°, " + b + "°: the first alone");
    assertClose(two[0], alone, 1e-3, a + "°, " + b + "°: the second alone");
    const between = (a - b) * DEG;
    const expected = ((T * T + LEAK * LEAK) * Math.cos(between) ** 2 + 2 * T * LEAK * Math.sin(between) ** 2) / 2;
    assertClose(both(one, two), expected, 2e-3, a + "°, " + b + "°", 1e-6);
  }
});

test("parallel axes on the table, however the source and the two sides are turned", () => {
  const [a, b] = [20, 55];
  const plain = T * T * Math.cos((a - b) * DEG) ** 2 / 2;
  const clicks = (parts) => {
    const counters = countersOf(parts);
    return both(onlyAnswer(counters.d1), onlyAnswer(counters.d2));
  };
  assertClose(clicks(twoPolarizers(a, b, { source: { angle: TURN } })), plain, 2e-3, "the source turned round: photon 0 goes the other way");
  // A polarizer turned round has its axis at −θ: the same table, seen from behind.
  assertClose(clicks(twoPolarizers(a, b, { p2: { angle: TURN } })), T * T * Math.cos((a + b) * DEG) ** 2 / 2, 2e-3);
  assertClose(clicks(twoPolarizers(a, 180 - b, { p2: { angle: TURN } })), plain, 2e-3);
  // The whole table turned by 40°.
  const turned = twoPolarizers(a, b).map((one) => Object.assign(one, {
    x: one.x * Math.cos(40 * DEG), y: one.x * Math.sin(40 * DEG), angle: one.angle + 40 * DEG
  }));
  assertClose(clicks(turned), plain, 2e-3);
});

test("no signal: whatever stands on one side, the other side's answer is the same, digit for digit", () => {
  const plain = answer(countersOf(twoPolarizers(20, 50)).d1, 0);
  const others = [
    twoPolarizers(20, 110), twoPolarizers(20, 0, { p2: { kind: "quarterWave" } }),
    twoPolarizers(20, 0).filter((one) => one.id !== "d2"), twoPolarizers(20, 0, { p2: { kind: "block", settings: {} } })
  ];
  for (const parts of others) assert.deepEqual([...answer(countersOf(parts).d1, 0)], [...plain]);
  // And what the drawn pairs show: the partner's state, averaged over every
  // end of the first photon, is unpolarized.
  const counters = countersOf(twoCubes(30, 70));
  const ends = ["on1", "off1"].map((id) => answer(counters[id], 0));
  ends.push([1, 0, 0, 0].map((value, k) => value - ends[0][k] - ends[1][k]));       // lost
  const sum = [0, 0, 0, 0];
  ends.forEach((end) => A.partnerOf(end).forEach((value, k) => { sum[k] += end[0] * value; }));
  sum.forEach((value, k) => assertClose(value, k === 0 ? 1 : 0, 1e-12, "s" + k, 1e-12));
});

test("every answer is a measurement that can be: none negative, all together at most 1", () => {
  const tables = [twoPolarizers(20, 50), twoCubes(30, 70), oldSetup("entangled").parts, O.setups.byId("eraser").parts];
  for (const parts of tables) {
    const sum = [[0, 0, 0, 0], [0, 0, 0, 0]];
    const counters = countersOf(parts);
    Object.keys(counters).forEach((id) => counters[id].pairs.forEach((one) => {
      const e = one.answer;
      assert.ok(e[0] - Math.hypot(e[1], e[2], e[3]) > -1e-9, id + ": " + e);
      e.forEach((value, k) => { sum[one.photon][k] += value; });
    }));
    sum.forEach((e) => assert.ok(e[0] + Math.hypot(e[1], e[2], e[3]) < 1 + 1e-9, "all: " + e));
  }
});

// E(a, b) of two measurements: the same answer less different ones, of the
// pairs caught on both sides.
function agreement(a, b, mix) {
  const counters = countersOf(twoCubes(a, b));
  const chance = (id1, id2) => {
    const e = answer(counters[id1], 0);
    const f = answer(counters[id2], 1);
    return mix ? e[0] * f[0] + e[1] * f[1] : both(e, f);
  };
  const same = chance("on1", "on2") + chance("off1", "off2");
  const different = chance("on1", "off2") + chance("off1", "on2");
  return (same - different) / (same + different);
}

test("CHSH: the pairs give 2√2 times the kit's contrast; pairs agreed on beforehand never more than 2", () => {
  const S = (mix, a, a2, b, b2) => agreement(a, b, mix) - agreement(a, b2, mix) + agreement(a2, b, mix) + agreement(a2, b2, mix);
  const real = S(false, 0, 45, 22.5, 67.5);
  const contrast = agreement(0, 0, false);
  assert.ok(contrast > 0.85 && contrast < 1, "the cubes' contrast: " + contrast);
  assert.ok(real > 2.4 && real <= 2 * Math.SQRT2, "S = " + real);
  assertClose(real / (2 * Math.SQRT2), contrast, 0.02);
  // Ideal measurements, in the two beams' own bases: the second looks the other way.
  const ideal = (a, b) => 4 * both([0.5, Math.cos(2 * a * DEG) / 2, Math.sin(2 * a * DEG) / 2, 0],
    [0.5, Math.cos(2 * b * DEG) / 2, -Math.sin(2 * b * DEG) / 2, 0]) - 1;
  assertClose(ideal(0, 22.5) - ideal(0, 67.5) + ideal(45, 22.5) + ideal(45, 67.5), 2 * Math.SQRT2, 1e-9);
  // Half |hh⟩ and half |vv⟩: E = cos 2a · cos 2b, at most 2 for any angles.
  let most = 0;
  for (let a = 0; a < 180; a += 15) {
    for (let a2 = 0; a2 < 180; a2 += 15) {
      for (let b = 0; b < 180; b += 15) {
        for (let b2 = 0; b2 < 180; b2 += 15) {
          const c = [a, a2, b, b2].map((angle) => Math.cos(2 * angle * DEG));
          most = Math.max(most, Math.abs(c[0] * c[2] - c[0] * c[3] + c[1] * c[2] + c[1] * c[3]));
        }
      }
    }
  }
  assertClose(most, 2, 1e-9);
  assert.ok(Math.abs(S(true, 0, 45, 22.5, 67.5)) < 2);
  assertClose(agreement(45, 45, true), 0, 0, "a mixture does not agree at 45°", 0.02);
  assert.ok(agreement(45, 45, false) > 0.85, "the pairs agree at 45° too");
});

test("drawn pairs: as often as the chances say, each photon at most once, and both orders alike", () => {
  const counters = countersOf(twoCubes(10, 40));
  const random = seeded(11);
  const COUNT = 40000;
  const found = {};
  for (let i = 0; i < COUNT; i++) {
    const ends = A.draw({ counters: counters, source: "source", random: eight(random) });
    assert.equal(ends.length, 2);
    const key = ends[0].target + "+" + ends[1].target;
    found[key] = (found[key] || 0) + 1;
  }
  for (const id1 of ["on1", "off1"]) {
    for (const id2 of ["on2", "off2"]) {
      const chance = both(answer(counters[id1], 0), answer(counters[id2], 1));
      assertClose(chance, both(answer(counters[id2], 1), answer(counters[id1], 0)), 1e-12, "either may be called the first");
      const spread = Math.sqrt(chance * (1 - chance) / COUNT);
      assert.ok(Math.abs((found[id1 + "+" + id2] || 0) / COUNT - chance) < 4 * spread, id1 + " and " + id2 + ": " + found[id1 + "+" + id2] + " for " + chance);
    }
  }
  assert.deepEqual([...A.draw({ counters: {}, source: "source", random: eight(random) }).map((end) => end.target)], [null, null], "no detector: lost");
  assert.throws(() => A.draw({ counters: {}, source: "source", random: [0.5] }), /random/);
});

test("mirrors bring both photons onto one detector: each clicks it by its own chance", () => {
  const counters = countersOf([
    part("source", "pairSource", 0, 0),
    part("m1", "mirror", 0.2, 0, 157.5 * DEG), part("m2", "mirror", -0.2, 0, 22.5 * DEG),
    part("d", "photonDetector", 0, 0.2, TURN / 2)
  ]);
  const photons = counters.d.pairs.filter((one) => one.answer[0] > 0.5).map((one) => one.photon).sort();
  assert.deepEqual([...photons], [0, 1]);
  const ends = A.draw({ counters: counters, source: "source", random: [0.1, 0, 0, 0, 0.1, 0, 0, 0] });
  assert.deepEqual([...ends.map((end) => end.target)], ["d", "d"]);
});

test("beside single photons: each lottery has its own sources", () => {
  const parts = twoPolarizers(0, 0).concat(part("single", "photonSource", 0.3, 0.3, -TURN / 2), part("m", "mirror", 0.3, 0.1, TURN / 2));
  const mixed = countersOf([part("source", "pairSource", 0, 0), part("cube", "bsCube", 0.15, 0),
    part("single", "photonSource", 0.15, -0.2, TURN / 2), part("d1", "photonDetector", 0.3, 0)]);
  assert.equal(mixed.d1.chances.length, 1);
  assert.equal(mixed.d1.chances[0].source, "single");
  assertClose(mixed.d1.chances[0].chance, 0.5, 0.07);
  assert.equal(mixed.d1.pairs[0].source, "source");
  assertClose(mixed.d1.pairs[0].answer[0], 0.5, 0.07);
  assert.equal(mixed.d1.lit, false, "no ordinary light");
  assertClose(answer(countersOf(parts).d1, 0)[0], (T + LEAK) / 2, 1e-3);
  // A detector under single photons alone has nothing for the pairs.
  assert.equal(countersOf([part("single", "photonSource", 0, 0), part("d", "photonDetector", 0.3, 0)]).d.pairs.length, 0);
});

// ----- The quantum eraser -----

// The camera's picture along x in `bins`, from the middle fifth of its
// height, for the partner's Stokes vector; null: of all photons.
function stripesOf(places, stokes, bins) {
  const sums = Array(bins).fill(0);
  for (let row = Math.floor(places.nz * 0.4); row < places.nz * 0.6; row++) {
    for (let column = 0; column < places.nx; column++) {
      const n = row * places.nx + column;
      const cell = places.sums.map((one) => one[n] - (n ? one[n - 1] : 0));
      sums[Math.floor(column / places.nx * bins)] += A.chance(cell, stokes || [1, 0, 0, 0]);
    }
  }
  return sums;
}

// How deep the stripes of some of the dots are against all of them: 1 for
// waves that cancel as fully as two beams there can, 0 for none. By hand:
// the mirror turned by 0.055° sends its beam back 0.11° (1.92 mrad) aside.
// The lens is 0.2 m on, 0.191 m with the cube's glass: 0.37 mm between the
// beams. Each is 0.54 mm wide there, 0.49 m from its 0.5 mm waist. The
// −30 mm lens, 0.25 m before the camera, makes that 0.54 · (1 + 0.25/0.03) +
// 0.04 = 5.07 mm, and the distance 0.367 · 9.33 + 0.48 = 3.91 mm. Two such
// spots are equally bright only half-way between their middles; x away from
// there their stripes are 1/cosh(2 · 3.91 mm · x/w²) deep.
function depthOf(some, all) {
  const [W, BESIDE] = [5.07e-3, 3.91e-3];
  let most = 0;
  let least = 0;
  some.forEach((value, i) => {
    if (i < all.length / 4 || i >= 3 * all.length / 4) return;
    const x = ((i + 0.5) / all.length - 0.5) * 13.3e-3;
    const full = 1 / Math.cosh(2 * BESIDE * (x - BESIDE / 2) / (W * W));
    const depth = (value / all[i] - 1) / full;
    most = Math.max(most, depth);
    least = Math.min(least, depth);
  });
  return (most - least) / 2;
}

test("the eraser: no stripes in all the dots; with the partner caught at 45° stripes, at 135° the opposite ones, at 0° none", () => {
  const setup = O.setups.byId("eraser");
  const seenWith = (theta) => countersOf(setup.parts.map((one) => (one.id === "polarizer" ? Object.assign({}, one, { settings: { theta: theta * DEG } }) : one)));
  const BINS = 64;
  const pictures = {};
  let first = null;
  for (const theta of [0, 45, 90, 135]) {
    const counters = seenWith(theta);
    const places = counters.camera.pairs.filter((one) => one.photon === 0)[0].places;
    const all = stripesOf(places, null, BINS);
    first = first || all;
    assert.deepEqual(all, first, "the partner's polarizer changes nothing in the picture of all dots");
    const partner = A.partnerOf(answer(counters.detector, 1));
    pictures[theta] = { with_: stripesOf(places, partner, BINS), all: all };
  }
  assert.ok(Math.abs(depthOf(pictures[45].with_, pictures[45].all) - 1) < 0.05, "45°: " + depthOf(pictures[45].with_, pictures[45].all));
  assert.ok(Math.abs(depthOf(pictures[135].with_, pictures[135].all) - 1) < 0.05);
  assert.ok(depthOf(pictures[0].with_, pictures[0].all) < 0.03, "0°: " + depthOf(pictures[0].with_, pictures[0].all));
  assert.ok(depthOf(pictures[90].with_, pictures[90].all) < 0.03);
  // Stripes and the opposite ones fill each other's gaps.
  pictures[45].with_.forEach((value, i) => assertClose(value + pictures[135].with_[i], 2 * pictures[45].all[i], 0.01));
  // All the dots rise once and fall once: one smooth spot.
  const smooth = pictures[45].all;
  const turns = smooth.slice(2).filter((value, i) => (value - smooth[i + 1]) * (smooth[i + 1] - smooth[i]) < 0).length;
  assert.equal(turns, 1, "no stripes in all the dots");
});

test("the eraser without its plate marks nothing: stripes in all the dots", () => {
  const parts = O.setups.byId("eraser").parts.map((one) => (one.id === "plate" ? Object.assign({}, one, { settings: { theta: 0 } }) : one));
  const places = countersOf(parts).camera.pairs.filter((one) => one.photon === 0)[0].places;
  const all = stripesOf(places, null, 64);
  const turns = all.slice(2).filter((value, i) => (value - all[i + 1]) * (all[i + 1] - all[i]) < 0).length;
  // With the axis level, h and v get half a wave between them: each alone
  // makes stripes, and the two sets are opposite, so here too none are left.
  assert.equal(turns, 1);
  const level = stripesOf(places, [1, 1, 0, 0], 64);
  assert.ok(Math.abs(depthOf(level, all) - 1) < 0.05, "the level ones alone do");
  const without = countersOf(parts.filter((one) => one.id !== "plate")).camera.pairs.filter((one) => one.photon === 0)[0].places;
  const bare = stripesOf(without, null, 64);
  assert.ok(Math.abs(depthOf(bare, all) - 1) < 0.05, "no plate at all: every photon helps to draw them");
});

test("drawn dots: those whose partner was caught follow the stripes, all of them the smooth spot", () => {
  const counters = countersOf(O.setups.byId("eraser").parts);
  const places = counters.camera.pairs.filter((one) => one.photon === 0)[0].places;
  const partner = A.partnerOf(answer(counters.detector, 1));
  const random = seeded(5);
  const BINS = 32;
  const width = places.xMax - places.xMin;
  const found = { all: Array(BINS).fill(0), together: Array(BINS).fill(0) };
  let count = { all: 0, together: 0 };
  for (let i = 0; i < 60000; i++) {
    const [one, other] = A.draw({ counters: counters, source: "source", random: eight(random) });
    if (one.target !== "camera") continue;
    const bin = Math.floor((one.x - places.xMin) / width * BINS);
    for (const which of other.target ? ["all", "together"] : ["all"]) {
      found[which][bin] += 1;
      count[which] += 1;
    }
  }
  const whole = (stokes) => {
    const sums = Array(BINS).fill(0);
    const last = places.sums[0].length;
    for (let n = 0; n < last; n++) sums[Math.floor((n % places.nx) / places.nx * BINS)] += A.chance(places.sums.map((one) => one[n] - (n ? one[n - 1] : 0)), stokes);
    const total = sums.reduce((a, b) => a + b, 0);
    return sums.map((value) => value / total);
  };
  const chi = (which, shares) => shares.reduce((sum, share, i) => sum + (found[which][i] - share * count[which]) ** 2 / (share * count[which]), 0);
  // 31 degrees of freedom: over 61 happens once in a thousand.
  assert.ok(chi("all", whole([1, 0, 0, 0])) < 61, "all: " + chi("all", whole([1, 0, 0, 0])));
  assert.ok(chi("together", whole(partner)) < 61, "together: " + chi("together", whole(partner)));
  assert.ok(chi("together", whole([1, 0, 0, 0])) > 500, "and the stripes are no chance");
  assertClose(count.together / count.all, (T + LEAK) / 2, 0.03, "the caught partners' share");
});

test("the setup: equal polarizers, both click for 31 % of the pairs", () => {
  const counters = countersOf(oldSetup("entangled").parts);
  assertClose(both(answer(counters.detector1, 0), answer(counters.detector2, 1)), T * T / 2, 2e-3);
});
