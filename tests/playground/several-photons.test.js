/* Single photons from several sources that meet (js/playground/engine/photons.js,
   docs/playground-physics.md §16). What is expected is worked out by hand. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: (angle || 0) * DEG, settings: settings || {} });

function countersOf(parts) {
  const hits = O.trace.run({ parts: parts, bounds: O.setups.LIGHT_BOUNDS }).hits;
  const counters = {};
  parts.filter((one) => one.kind === "photonDetector" || one.kind === "photonCamera").forEach((one) => {
    counters[one.id] = O.detect[one.kind === "photonCamera" ? "photonCamera" : "counter"]({ hits: hits.filter((hit) => hit.partId === one.id) });
  });
  return counters;
}
const sourcesOf = (parts) => parts.filter((one) => one.kind === "photonSource").map((one) => one.id);
const ask = (parts) => O.photons.together({ counters: countersOf(parts), sources: sourcesOf(parts) });
const bothOf = (found, a, b) => (found.both.find((one) => one.ids.includes(a) && one.ids.includes(b)) || { chance: 0 }).chance;

// Two sources whose beams cross in a half-and-half cube: one along +x, one
// along +y; a detector behind each way out.
function crossing(change) {
  const c = Object.assign({ from: 0.3, other: 0.3, plate: null, off: 0, splitter: "bsCube" }, change);
  const parts = [
    part("one", "photonSource", -c.from, 0), part("two", "photonSource", c.off, -c.other, 90),
    part("cube", c.splitter, 0, 0), part("right", "photonDetector", 0.3, 0), part("up", "photonDetector", 0, 0.3, 90)
  ];
  if (c.plate !== null) parts.push(part("plate", "halfWave", 0, -0.15, 90, { theta: c.plate * DEG }));
  return parts;
}
const KEPT = 0.94;             // of each photon: the cube's two ways out

test("two alike photons from two sources leave a half-and-half cube by the same side", () => {
  const found = ask(crossing());
  assert.equal(found.groups.length, 1);
  // One photon in 1001 leaves its source upright; a level and an upright one do not meet.
  assertClose(bothOf(found, "right", "up"), 2 * (1000 / 1001 ** 2) * KEPT * KEPT / 2, 0.02);
  // Together on one of the two, or only one of them is left: half of the rest each.
  const one = 2 * KEPT * (1 - KEPT);
  ["right", "up"].forEach((id) => assertClose(found.clicks[id], (KEPT * KEPT + one) / 2, 1e-3));
});

test("their ways may differ by any length on the table: each photon is hundreds of metres long", () => {
  // Another distance only makes the beams unlike in width: a little.
  assert.ok(bothOf(ask(crossing({ other: 0.5 })), "right", "up") < 0.01);
});

test("the more alike the photons are, the rarer both click: ½(1 − cos² of the angle between them)", () => {
  [0, 10, 22.5, 45].forEach((plate) => {
    const between = 2 * plate * DEG;
    const found = ask(crossing({ plate: plate }));
    assertClose(bothOf(found, "right", "up"), KEPT * KEPT * (1 - Math.cos(between) ** 2) / 2, 5e-3, plate + "°", 2e-3);
  });
});

test("beams that run side by side do not meet, though they end on the same detectors", () => {
  // 2.5 mm apart, each 0.5 mm wide: e^(−s²/w²) of the field is in common.
  const found = ask(crossing({ off: 2.5e-3 }));
  assertClose(bothOf(found, "right", "up"), KEPT * KEPT / 2, 5e-3);
});

test("a partly reflecting mirror: both click with (T − R)², once the two beams lie on one line behind it", () => {
  [0.1, 0.5, 0.9].forEach((refl) => {
    // The glass moves the light that goes through it aside, so the second
    // source is moved until both beams leave along one line, as in a lab.
    const table = (off) => ask([
      part("one", "photonSource", -0.3, 0), part("two", "photonSource", off, -0.3, 90), part("mirror", "partMirror", 0, 0, -45, { refl: refl }),
      part("right", "photonDetector", 0.3, 0), part("up", "photonDetector", 0, 0.3, 90)
    ]);
    let least = 1;
    for (let off = -2e-3; off <= 2e-3; off += 0.1e-3) least = Math.min(least, bothOf(table(off), "right", "up"));
    assertClose(least, (1 - 2 * refl) ** 2, 0.03, "R = " + refl, 0.02);
    assertClose(bothOf(table(1e-3), "right", "up"), (1 - refl) ** 2 + refl ** 2, 0.03, "R = " + refl + ", apart");
  });
});

// ----- Against the sum written out another way -----

// n photons, one in each way into a network whose matrix is U: the chance of
// one in each way out is |permanent of U|². A made-up network of splitters
// and phases, its counters as detect.js would give them.
function network(count, seed) {
  let state = seed;
  const random = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
  const U = [];
  for (let i = 0; i < count; i++) U.push(Array.from({ length: count }, (_, j) => ({ re: i === j ? 1 : 0, im: 0 })));
  const C = O.complex;
  for (let round = 0; round < 12; round++) {
    const a = Math.floor(random() * count);
    const b = (a + 1 + Math.floor(random() * (count - 1))) % count;
    const t = random() * 6.28;
    const turn = C.expi(random() * 6.28);
    for (let j = 0; j < count; j++) {
      const x = C.mul(U[a][j], turn);
      const y = U[b][j];
      U[a][j] = C.add(C.scale(x, Math.cos(t)), C.scale(y, -Math.sin(t)));
      U[b][j] = C.add(C.scale(x, Math.sin(t)), C.scale(y, Math.cos(t)));
    }
  }
  const ids = U.map((_, i) => "source" + i);
  const counters = {};
  U.forEach((row, d) => {
    const zero = [[C.of(0), C.of(0)], [C.of(0), C.of(0)]];
    counters["d" + d] = {
      chances: ids.map((id, a) => ({ source: id, chance: C.abs2(row[a]) })), pairs: [],
      several: {
        sources: ids, parts: ids.map(() => [1, 0]), answers: ids.map((_, a) => [C.abs2(row[a]), 0]),
        common: ids.map((_, a) => ids.map((__, b) => a === b ? null : [[C.mul(row[a], C.conj(row[b])), C.of(0)], zero[1]]))
      }
    };
  });
  return { U, counters, ids };
}

// The amplitude for photons from every way in to these ways out: the permanent.
function permanent(rows) {
  const C = O.complex;
  if (!rows.length) return C.of(1);
  return rows[0].reduce((sum, value, j) => C.add(sum, C.mul(value, permanent(rows.slice(1).map((row) => row.filter((_, k) => k !== j))))), C.of(0));
}

test("two, three and four photons through a made-up network: |permanent|², whatever the way out", () => {
  [2, 3, 4].forEach((count) => {
    const { U, counters, ids } = network(count, 11 + count);
    const found = O.photons.together({ counters: counters, sources: ids });
    assert.equal(found.groups.length, 1);
    let all = 0;
    found.groups[0].outcomes.forEach((one) => {
      all += one.chance;
      const ways = one.ends.map((id) => id === null ? -1 : Number(id.slice(1)));
      if (ways.includes(-1)) {
        assert.ok(one.chance < 1e-9, "nothing is lost");
        return;
      }
      const times = {};
      ways.forEach((d) => { times[d] = (times[d] || 0) + 1; });
      const same = Object.values(times).reduce((product, n) => product * [1, 1, 2, 6, 24][n], 1);
      assertClose(one.chance, O.complex.abs2(permanent(ways.map((d) => U[d]))) / same, 1e-9, JSON.stringify(one.ends), 1e-12);
    });
    assertClose(all, 1, 1e-9);
  });
});

test("every chance is one: three sources on two cubes in a row, with losses", () => {
  const parts = crossing().filter((one) => one.id !== "right").concat([
    part("three", "photonSource", 0.3, -0.3, 90), part("cube2", "bsCube", 0.3, 0),
    part("right", "photonDetector", 0.6, 0), part("up2", "photonDetector", 0.3, 0.3, 90)
  ]);
  const found = ask(parts);
  assert.equal(found.groups.length, 1, "all three meet, one by one");
  assertClose(found.groups[0].outcomes.reduce((sum, one) => sum + one.chance, 0), 1, 1e-3);
  // The third's light on the far detectors, and nobody's twice.
  Object.keys(found.clicks).forEach((id) => assert.ok(found.clicks[id] > 0 && found.clicks[id] < 1, id));
});

test("photons drawn one by one follow the chances; sources that do not meet end each by itself", () => {
  let state = 5;
  const random = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
  [0, 22.5].forEach((plate) => {
    const parts = crossing({ plate: plate });
    const counters = countersOf(parts);
    const found = O.photons.together({ counters: counters, sources: ["one", "two"] });
    let both = 0;
    const many = 4000;
    for (let i = 0; i < many; i++) {
      const ends = O.photons.draw({ group: found.groups[0], counters: counters, random: [random(), random()] });
      assert.equal(ends.length, 2);
      if (ends[0] && ends[1] && ends[0] !== ends[1]) both += 1;
    }
    assert.ok(Math.abs(both / many - bothOf(found, "right", "up")) < 0.03, plate + ": " + both / many);
  });
  const apart = ask(crossing({ plate: 45 }));
  assert.equal(apart.groups.length, 1, "one photon in a thousand leaves its source upright: they meet a little");
  const alone = O.photons.together({ counters: countersOf(crossing()), sources: ["one"] });
  assertClose(alone.clicks.right, KEPT / 2, 1e-3);
  assert.equal(alone.groups[0].outcomes.length, 3);
});

test("on a photon camera too: two photons on one splitter, a camera behind each way out", () => {
  const parts = crossing().map((one) => one.kind === "photonDetector" ? Object.assign({}, one, { kind: "photonCamera" }) : one);
  assert.ok(bothOf(ask(parts), "right", "up") < 2e-3);
});
