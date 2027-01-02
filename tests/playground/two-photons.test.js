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
