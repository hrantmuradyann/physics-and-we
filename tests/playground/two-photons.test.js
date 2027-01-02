/* Two photons of a pair that meet on a splitter (docs/playground-physics.md
   §16): Hong–Ou–Mandel, the Bell states, two-photon fringes. What is expected
   is worked out by hand, not by the engine. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const LAM = 632.8e-9;
const KEPT = 0.99 * 0.94;              // of each photon: one mirror, and the cube's two ways out
const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: (angle || 0) * DEG, settings: settings || {} });

function countersOf(parts) {
  const hits = O.trace.run({ parts: parts, bounds: O.setups.LIGHT_BOUNDS }).hits;
  const counters = {};
  parts.filter((one) => one.kind === "photonDetector").forEach((one) => {
    counters[one.id] = O.detect.counter({ hits: hits.filter((hit) => hit.partId === one.id) });
  });
  return counters;
}
const endsOf = (parts) => O.pairs.ends({ counters: countersOf(parts), source: "source" });
const bothOf = (parts) => endsOf(parts).both[0].chance;

// The ready setup, with the stage moved and λ/2 plates in the two arms (degrees).
function meeting(travel, plates) {
  const parts = O.setups.byId("meeting").parts.map((one) => Object.assign({}, one, one.id === "mirror1" ? { settings: { travel: travel } } : {}));
  const y = parts[0].y;
  (plates || []).forEach((theta, i) => {
    if (theta !== null) parts.push(part("plate" + i, "halfWave", i ? -0.12 : 0.12, y, 0, { theta: theta * DEG }));
  });
  return parts;
}

test("equal photons that meet leave by the same side; late by far more than 0.1 mm, half of the pairs split", () => {
  const met = endsOf(meeting(0));
  assert.ok(met.both[0].chance < 1e-6, "both click: " + met.both[0].chance);
  ["detector1", "detector2"].forEach((id) => assertClose(met.same[id], KEPT * KEPT / 2, 1e-3));
  assertClose(bothOf(meeting(1e-3)), KEPT * KEPT / 2, 1e-3);
});

test("the dip: ½(1 − g(2δ)), g a Gaussian of a 4 nm wide colour", () => {
  [5e-6, 11e-6, 22e-6].forEach((travel) => {
    const late = 2 * travel * Math.cos(22.5 * DEG) / 299792458;
    const width = 299792458 * 4e-9 / (LAM * LAM);
    const g = Math.exp(-Math.pow(Math.PI * width * 2 * late, 2) / (4 * Math.LN2));
    assertClose(bothOf(meeting(travel)), KEPT * KEPT * (1 - g) / 2, 0.01);
  });
});

test("the four Bell states: three leave together, the singlet always splits", () => {
  [[null, null], [0, null], [45, null]].forEach((plates) => assert.ok(bothOf(meeting(0, plates)) < 1e-6, String(plates)));
  assertClose(bothOf(meeting(0, [45, 0])), KEPT * KEPT, 1e-3);
});

test("after a second splitter the pair's fringes come twice in a wavelength, each photon's own once", () => {
  const y = 0.25;
  const side = 0.2 * Math.SQRT1_2;
  const table = (turn) => [
    part("source", "pairSource", 0, 0), part("m1", "mirror", 0.25, 0, 157.5), part("m2", "mirror", -0.25, 0, 22.5),
    part("c1", "bsCube", 0, y, 45),
    part("n1", "stageMirror", side, y + side, 180, { travel: turn * LAM / Math.SQRT2 }), part("n2", "mirror", -side, y + side, 0),
    part("c2", "bsCube", 0, y + 2 * side, 45),
    part("a", "photonDetector", 0.12, y + 2 * side + 0.12, 45), part("b", "photonDetector", -0.12, y + 2 * side + 0.12, 135)
  ];
  const most = Math.pow(0.99 * 0.99 * 0.94 * 0.94, 2);
  [0, 0.1, 0.25, 0.4, 0.5, 0.75].forEach((turn) => {
    const counters = countersOf(table(turn));
    const both = O.pairs.ends({ counters: counters, source: "source" }).both[0].chance;
    assertClose(both, most * Math.pow(Math.cos(2 * Math.PI * turn), 2), 0.01, "turn " + turn, 2e-3);
    const alone = counters.a.pairs.find((one) => one.photon === 0);
    assertClose(alone ? alone.answer[0] : 0, Math.sqrt(most) * Math.pow(Math.sin(Math.PI * turn), 2), 0.01, "one photon, turn " + turn, 2e-3);
  });
});

test("chances add up, and drawn pairs follow them", () => {
  let state = 7;
  const random = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
  [0, 11e-6, 1e-3].forEach((travel) => {
    const counters = countersOf(meeting(travel));
    const met = O.pairs.ends({ counters: counters, source: "source" });
    const all = met.both[0].chance + met.same.detector1 + met.same.detector2;
    assertClose(all, KEPT * KEPT, 1e-3);
    let both = 0;
    const many = 4000;
    for (let i = 0; i < many; i++) {
      const [one, other] = O.pairs.draw({ counters: counters, source: "source", random: Array.from({ length: 8 }, random) });
      if (one.target && other.target && one.target !== other.target) both += 1;
    }
    assert.ok(Math.abs(both / many - met.both[0].chance) < 0.03, travel + ": " + both / many + ", " + met.both[0].chance);
  });
});

// ----- A short and a long way for each (Franson) -----

// On each side of the source an interferometer with one arm longer by `longer`
// (m, there and back twice that): a cube, a mirror near it, a mirror far from
// it, and a detector. turn: how far the first far mirror is moved (wavelengths).
function shortAndLong(change) {
  const c = Object.assign({ longer: [0.1, 0.1], turn: 0, other: 0 }, change);
  const side = (name, sign, longer, turn) => [
    part("cube" + name, "bsCube", sign * 0.3, 0), part("near" + name, "mirror", sign * 0.3, sign * 0.1, -90 * sign),
    part("far" + name, "stageMirror", sign * (0.4 + longer), 0, sign > 0 ? 180 : 0, { travel: 0 }),
    part("seen" + name, "photonDetector", sign * 0.3, -sign * 0.2, -90 * sign)
  ].map((one) => one.id === "far" + name ? Object.assign(one, { x: one.x + sign * turn * LAM }) : one);
  return [part("source", "pairSource", 0, 0)].concat(side("A", 1, c.longer[0], c.turn), side("B", -1, c.longer[1], c.other));
}
const ARM = 0.94 * 0.94 * 0.99 / 4;            // of one photon, by one of its two ways: the cube twice and a mirror

test("a short and a long way for each photon: neither detector shows fringes, the two together do", () => {
  const alone = [];
  const both = [];
  for (let i = 0; i < 8; i++) {
    const counters = countersOf(shortAndLong({ turn: i / 16 }));
    alone.push(counters.seenA.pairs[0].answer[0]);
    both.push(O.pairs.ends({ counters: counters, source: "source" }).both[0].chance);
  }
  alone.forEach((chance) => assertClose(chance, 2 * ARM, 0.01, "one detector alone"));
  // |short-short + long-long|² + |short-long|² + |long-short|²: 4 + 2cos(the two phases' sum).
  both.forEach((chance, i) => assert.ok(chance > 1.9 * ARM * ARM && chance < 6.1 * ARM * ARM, i + ": " + chance / ARM / ARM));
  const mean = both.reduce((sum, one) => sum + one, 0) / 8;
  const swing = (Math.max(...both) - Math.min(...both)) / 2 / mean;
  assertClose(mean, 4 * ARM * ARM, 0.01);
  // Half at most; a little less, as the long way's beam is a little wider.
  assert.ok(swing > 0.44 && swing <= 0.5, "swing: " + swing);
});

test("it is the sum of the two phases that counts, whichever side is moved", () => {
  const at = (turn, other) => endsOf(shortAndLong({ turn: turn, other: other })).both[0].chance;
  assertClose(at(0.1, 0), at(0, 0.1), 1e-3);
  assertClose(at(0.1, 0.15), at(0.25, 0), 1e-3);
  assertClose(at(0.1, -0.1), at(0, 0), 1e-3);
  // Half a wave and a quarter of one further: one of the two changes it whatever it was.
  const changes = [0.25, 0.125].map((turn) => Math.abs(at(turn, 0) - at(0, 0)));
  assert.ok(Math.max(...changes) > ARM * ARM, "and it does change: " + changes);
});

test("the two differences must agree to a photon's length, 0.1 mm", () => {
  // By 1 mm: no two ways for the pair are alike any more.
  const at = (turn) => O.pairs.ends({ counters: countersOf(shortAndLong({ longer: [0.1, 0.101], turn: turn })), source: "source" });
  [0, 0.125, 0.25].forEach((turn) => {
    const found = at(turn);
    const chance = found ? found.both[0].chance : null;
    if (chance !== null) assertClose(chance, 4 * ARM * ARM, 0.01);
    const counters = countersOf(shortAndLong({ longer: [0.1, 0.101], turn: turn }));
    assertClose(O.pairs.together({ one: counters.seenA.pairs[0].answer, other: counters.seenB.pairs[0].answer }), 4 * ARM * ARM, 0.01);
  });
});

test("one side alone with a long way, or arms of equal length: as each photon does by itself", () => {
  const plain = shortAndLong().filter((one) => one.id !== "nearB");
  const counters = countersOf(plain);
  assert.equal(O.pairs.ends({ counters: counters, source: "source" }), null);
  const equal = countersOf(shortAndLong({ longer: [0, 0], turn: 0.1, other: 0.05 }));
  const alone = equal.seenA.pairs[0].answer[0] * equal.seenB.pairs[0].answer[0];
  assertClose(O.pairs.together({ one: equal.seenA.pairs[0].answer, other: equal.seenB.pairs[0].answer }), alone, 1e-3);
  const found = O.pairs.ends({ counters: equal, source: "source" });
  if (found) assertClose(found.both[0].chance, alone, 0.01);
});

test("pairs drawn with long and short ways follow those chances", () => {
  let state = 3;
  const random = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
  [0, 0.25].forEach((turn) => {
    const counters = countersOf(shortAndLong({ turn: turn }));
    const found = O.pairs.ends({ counters: counters, source: "source" });
    let both = 0;
    const many = 6000;
    for (let i = 0; i < many; i++) {
      const [one, other] = O.pairs.draw({ counters: counters, source: "source", random: Array.from({ length: 8 }, random) });
      // Each photon stays on its own side.
      assert.ok(one.target !== "seenB" && other.target !== "seenA");
      if (one.target && other.target) both += 1;
    }
    assert.ok(Math.abs(both / many - found.both[0].chance) < 0.02, turn + ": " + both / many + ", " + found.both[0].chance);
  });
});
