/* media.js and pumping.js: the laser media, and what pumps them
   (docs/playground-physics.md §14). */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, deepFreeze, plain } = require("./helpers.js");

const O = loadEngine();
const media = O.media;
const pumping = O.pumping;
const nm = 1e-9;
const mm = 1e-3;

// The gain that just holds between two mirrors, one pass: e^(2G)·r₁·r₂ = 1.
function held(r1, r2) { return -Math.log(r1 * r2) / 2; }

function rod(kind, given) {
  return pumping.rod(deepFreeze(Object.assign({ kind: kind, length: 75 * mm, lamp: 0, beams: [] }, given)));
}
function beam(lam, power, radius, back) {
  return { lam: lam, power: power, radius: radius, back: !!back };
}

// ----- media.js -----

test("three media, with the laser lab's own lines", () => {
  assert.deepEqual(plain(media.KINDS), ["ruby", "ndYag", "heneTube"]);
  assertClose(media.get("ruby").lam, 694.3 * nm, 1e-3);
  assertClose(media.get("ndYag").lam, 1064 * nm, 1e-3);
  assertClose(media.get("heneTube").lam, 632.8 * nm, 1e-3);
  assert.equal(media.get("ruby").levels, 3);
  assert.equal(media.get("ndYag").levels, 4);
  assert.throws(() => media.get("glass"), /OpticsEngine\.media\.get: kind must be one of/);
});

test("what they absorb: ruby green and violet, Nd:YAG 808 nm at 7 per cm, the gas nothing", () => {
  const at = (kind, lam) => media.absorption({ kind: kind, lam: lam * nm });
  assert.ok(at("ruby", 532) > 80 && at("ruby", 405) > 40);
  assert.ok(at("ruby", 632.8) < 5, "red goes through ruby");
  assertClose(at("ndYag", 808), 700, 1e-2);
  assert.ok(at("ndYag", 532) > 0 && at("ndYag", 1064) < 1e-3, "it does not absorb its own line");
  assert.equal(at("heneTube", 532), 0);
  assert.equal(at("heneTube", 632.8), 0);
  assert.throws(() => media.absorption({ kind: "ruby" }), /lam/);
});

// ----- The flashlamp -----

test("a lamp pumps best right beside the rod and parallel to it", () => {
  const share = (x, y, angle, length) => pumping.lampShare({
    lamp: { x: x, y: y, angle: angle }, rod: { x: 0, y: 0, angle: 0, length: length || 75 * mm }
  });
  assertClose(share(0, 25 * mm, 0), 0.12, 1e-9);
  assertClose(share(0, -25 * mm, Math.PI), 0.12, 1e-9, "the other side, turned round");
  assert.ok(share(0, 50 * mm, 0) < 0.5 * share(0, 25 * mm, 0));
  assert.ok(share(0, 100 * mm, 0) < 0.2 * share(0, 25 * mm, 0));
  assert.ok(share(0, 50 * mm, Math.PI / 4) < share(0, 50 * mm, 0), "turned");
  assert.ok(share(50 * mm, 25 * mm, 0) < 0.6 * share(0, 25 * mm, 0), "shifted along");
  assert.ok(share(0, 25 * mm, 0, 10 * mm) < 0.3 * share(0, 25 * mm, 0), "a short rod takes in less");
  assert.ok(share(100 * mm, 0, 0) < 1e-9, "end to end: nothing");
  assert.ok(share(0, 5 * mm, 0) <= 0.12, "never more than a full rod's share");
});

// ----- Ruby -----

test("ruby and the lamp: the laser lab's three-level numbers", () => {
  const lamp = 100e3 * 0.12;
  const pumped = rod("ruby", { lamp: lamp });
  assertClose(pumped.light, lamp, 1e-12);
  assertClose(pumped.spot, 1.5 * mm, 1e-12);
  assertClose(lamp * pumped.needs(held(0.99, 0.8)) / 0.12, 52560.9, 1e-4);
  assertClose(pumped.lasing(held(0.99, 0.8)), 1517, 1e-3);
  assertClose(pumped.lasing(held(0.99, 0.5)), 1129.6, 1e-3);
  assert.equal(pumped.lasing(held(0.99, 0.1)), 0, "it needs 110 kW");
});

test("an unpumped ruby absorbs its own light; laser light through it lifts its ions", () => {
  const dark = rod("ruby", {});
  assertClose(dark.gain, -3, 1e-2);          // e⁻³ of its own light gets through 7.5 cm
  assert.equal(dark.needs(0.1), Infinity);
  assert.equal(dark.lasing(0.1), 0);
  const taken = dark.lasing(dark.gain / 2);
  assert.ok(taken < 0, "the light it takes in");
  assert.ok(dark.lasing(dark.gain / 4) < taken, "more light bleaches it more");
});

test("ruby and the green laser: a thin beam and a short rod", () => {
  const needs = (w, length) => {
    const pumped = rod("ruby", { length: length, beams: [beam(532 * nm, 15, w)] });
    return 15 * pumped.needs(held(0.99, 0.98));
  };
  assert.ok(needs(0.1 * mm, 10 * mm) < 4, "0.1 mm wide: a few watts");
  assert.ok(needs(0.2 * mm, 10 * mm) > 2 * needs(0.1 * mm, 10 * mm), "wider: far more");
  assert.ok(needs(0.2 * mm, 10 * mm) < 15, "the green laser as it comes makes a 1 cm rod lase");
  assert.ok(needs(0.2 * mm, 75 * mm) > 2 * needs(0.2 * mm, 10 * mm), "the far end of a long rod stays unpumped and absorbs");
});

test("a beam from the back pumps as one from the front, and ions already up take in less", () => {
  const front = rod("ruby", { length: 10 * mm, beams: [beam(532 * nm, 10, 0.2 * mm)] });
  const back = rod("ruby", { length: 10 * mm, beams: [beam(532 * nm, 10, 0.2 * mm, true)] });
  assertClose(front.gain, back.gain, 1e-9);
  assert.ok(front.gain < rod("ruby", { length: 10 * mm, beams: [beam(532 * nm, 10, 0.2 * mm), beam(532 * nm, 10, 0.2 * mm, true)] }).gain);
});

// ----- Nd:YAG -----

test("Nd:YAG starts far more easily than ruby, with the lamp and with 808 nm", () => {
  const goal = held(0.99, 0.9);
  const lamp = 12e3;
  assert.ok(rod("ndYag", { lamp: lamp }).needs(goal) < 0.1 * rod("ruby", { lamp: lamp }).needs(goal));
  const pumped = rod("ndYag", { beams: [beam(808 * nm, 20, 0.5 * mm)] });
  assert.ok(20 * pumped.needs(goal) < 4);
  assertClose(pumped.spot, 0.5 * mm, 1e-9, "as thin as its pump");
  // Every photon taken in gives at most one photon of 1064 nm.
  const made = pumped.lasing(goal);
  assert.ok(made > 5 && made < 20 * 808 / 1064);
});

test("the wrong colour pumps nothing", () => {
  assert.ok(rod("ndYag", { beams: [beam(633 * nm, 20, 0.5 * mm)] }).gain < 1e-3);
  assert.ok(rod("ruby", { beams: [beam(808 * nm, 20, 0.2 * mm)] }).gain < -2.99);
});

test("four levels: the gain grows evenly with the pump, the light only past the threshold", () => {
  const goal = held(0.99, 0.9);
  const one = rod("ndYag", { beams: [beam(808 * nm, 10, 0.5 * mm)] });
  const two = rod("ndYag", { beams: [beam(808 * nm, 20, 0.5 * mm)] });
  assertClose(two.gain, 2 * one.gain, 1e-9);
  const start = 10 * one.needs(goal);
  assert.equal(rod("ndYag", { beams: [beam(808 * nm, 0.99 * start, 0.5 * mm)] }).lasing(goal), 0);
  assert.ok(rod("ndYag", { beams: [beam(808 * nm, 1.01 * start, 0.5 * mm)] }).lasing(goal) > 0);
});

// ----- The gas tube -----

test("the helium-neon tube: a few percent a pass, best at a few milliamperes", () => {
  const at = (current) => pumping.tube({ current: current });
  const best = at(5e-3);
  assertClose(best.gain, 0.0432, 1e-2);
  assert.ok(at(2e-3).gain < best.gain && at(10e-3).gain < best.gain);
  assert.equal(at(0).gain, 0);
  assert.equal(best.lasing(held(0.99, 0.9)), 0, "a 90 % mirror loses too much");
  const made = best.lasing(held(0.99, 0.98));
  assert.ok(made > 0.3e-3 && made < 5e-3, "milliwatts: " + made);
});

test("what cannot be is refused", () => {
  assert.throws(() => rod("heneTube", { length: 0.3 }), /use tube/);
  assert.throws(() => rod("ruby", { length: 0.2 }), /length/);
  assert.throws(() => rod("ruby", { lamp: -1 }), /lamp/);
  assert.throws(() => rod("ruby", { beams: [{ lam: 532 * nm, power: 1, radius: 0, back: false }] }), /radius/);
  assert.throws(() => pumping.tube({ current: 1 }), /current/);
  assert.throws(() => pumping.lampShare({ lamp: { x: 0, y: 0, angle: 0 }, rod: { x: 0, y: 0, angle: 0, length: 0 } }), /rod\.length/);
});
