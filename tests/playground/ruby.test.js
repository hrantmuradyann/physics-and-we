/* The ruby rod (docs/playground-physics.md §14): its colour, its gain, and
   the laser it makes with the table's mirrors. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, plain, assertClose, deepFreeze } = require("./helpers.js");

const O = loadEngine();
const ruby = O.ruby;
const nm = 1e-9;
const through = (lam) => Math.exp(-ruby.absorption({ lam: lam * nm }) * ruby.ROD.length);

test("its colour: green and violet stop in it, red goes through, its own line hardly", () => {
  // Cutler et al.: 116.7 per metre at 553 nm, 66.5 at 420 nm.
  assertClose(ruby.absorption({ lam: 553 * nm }), 116.7, 1e-3);
  assertClose(ruby.absorption({ lam: 420 * nm }), 66.5, 1e-3);
  assert.ok(through(532) < 2e-3, "green: " + through(532));
  assert.ok(through(405) < 0.04, "violet: " + through(405));
  assert.ok(through(632.8) > 0.7, "the HeNe's red: " + through(632.8));
  assert.ok(through(680) > 0.95, "deep red: " + through(680));
  // σ·N_t·l = 2.5e-24 × 1.6e25 × 0.075 = 3: e^-3 of its own line gets through, unpumped.
  assertClose(through(694.3), Math.exp(-3), 1e-3);
});

test("its gain: with no ion up it absorbs, with half of them up it is clear, with all up it amplifies 20 times", () => {
  assertClose(ruby.pass({ up: 0 }), Math.exp(-3), 1e-9);
  assertClose(ruby.pass({ up: 0.5 }), 1, 1e-12);
  assertClose(ruby.pass({ up: 1 }), Math.exp(3), 1e-9);
});

test("what leaves each end: the light that does not come back is all the light made, and one pass grows it by 1/√(front·back)", () => {
  assert.deepEqual(plain(ruby.ends({ front: 0.5, back: 0.5 })), { front: 1, back: 1 });
  for (const [front, back] of [[0.99, 0.5], [0.2, 0.9], [0.8, 0.8]]) {
    const out = ruby.ends({ front, back });
    assertClose(out.front * (1 - front) + out.back * (1 - back), 1, 1e-12);
    const gain = 1 / Math.sqrt(front * back);
    assertClose(out.front * front * gain, out.back, 1e-12, "in at the front, through the rod, out of the back");
    assertClose(out.back * back * gain, out.front, 1e-12, "and the other way");
  }
  assert.deepEqual(plain(ruby.ends({ front: 0.99, back: 0 })), { front: 0, back: 0 });
});

const kW = 1e3;
const lampOf = (power, change) => deepFreeze(Object.assign({ front: 0.99, back: 0.5, power }, change));

test("does it lase? No mirror, too much loss, too weak a lamp, or yes", () => {
  assert.equal(ruby.judge(lampOf(100 * kW, { back: 0 })).says, "open");
  // 1/√(0.01·0.01) = 100 times in one pass: more than its 20.
  assert.equal(ruby.judge(lampOf(200 * kW, { front: 0.01, back: 0.01 })).says, "loss");
  const weak = ruby.judge(lampOf(50 * kW));
  assert.equal(weak.says, "weak");
  assert.equal(weak.made, 0);
  assertClose(weak.threshold, 61.5 * kW, 0.01);
  assertClose(weak.loss, 1 - 0.99 * 0.5, 1e-12);
  assert.equal(ruby.judge(lampOf(1.001 * weak.threshold)).says, "lases");
  assert.equal(ruby.judge(lampOf(0.999 * weak.threshold)).says, "weak");
  assert.ok(ruby.judge(lampOf(100 * kW, { back: 0.9 })).threshold < weak.threshold, "a better mirror, a weaker lamp");
  assertClose(ruby.judge(lampOf(100 * kW, { front: 0.5, back: 0.99 })).threshold, weak.threshold, 1e-12, "either way round");
});

test("while it lases, one pass makes up for the loss, and its power grows evenly with the lamp's", () => {
  const at = (power) => ruby.judge(lampOf(power));
  const { threshold, up } = at(100 * kW);
  assertClose(ruby.pass({ up: up }), 1 / Math.sqrt(0.99 * 0.5), 1e-9, "the gain is held at the loss");
  assert.ok(at(1.0001 * threshold).made < 1, "nothing at the threshold");
  assertClose(at(threshold + 100 * kW).made, 2 * at(threshold + 50 * kW).made, 1e-9);
  // Each laser photon needs one green photon that lifted an ion: never more
  // light than 12 % (absorbed) × 70 % (lifted) × 550/694.3 of the lamp's.
  assert.ok(at(200 * kW).made > 0 && at(200 * kW).made < 200 * kW * 0.12 * 0.7 * 550 / 694.3);
});

test("a steady lamp's numbers are the laser lab's own rate equations standing still", () => {
  const loadLab = require("../laser/helpers.js").loadEngine;
  const lab = loadLab();
  const medium = lab.media.get("ruby");
  // The gain one pass needs, in the lab's units: n_t = σ·N_t·l over the loss.
  const n_t = medium.sigma * medium.N_t * ruby.ROD.length / Math.log(1 / Math.sqrt(0.99 * 0.5));
  const wThreshold = (n_t + 1) / (n_t - 1);
  const threshold = ruby.judge(lampOf(100 * kW)).threshold;
  for (const times of [0.5, 1.5, 3]) {
    const steady = lab.rates.threeLevel.steadyState({ w: times * wThreshold, n_t: n_t, beta: 0 });
    const found = ruby.judge(lampOf(times * threshold));
    assertClose(2 * found.up - 1, steady.y / n_t, 1e-9, times + " times the threshold: the ions up", 1e-12);
    // Each photon made takes two off the inversion: made = hν·V·N_c·y·p/(2τ).
    const volume = Math.PI * ruby.ROD.radius ** 2 * ruby.ROD.length;
    const made = lab.constants.h * lab.constants.c / medium.lam * volume * (medium.N_t / n_t) * steady.y * steady.p / (2 * medium.tau);
    assertClose(found.made, made, 1e-6, times + " times the threshold: the light", 1e-6);
  }
});

test("without a mirror the lamp still lifts the ions, and nothing lases", () => {
  const found = ruby.judge(lampOf(100 * kW, { back: 0 }));
  assert.equal(found.made, 0);
  assert.equal(found.threshold, null);
  assert.ok(found.up > ruby.judge(lampOf(100 * kW)).up, "more of them up than its laser would leave there");
});

test("impossible inputs are refused by name", () => {
  assert.throws(() => ruby.judge(lampOf(500 * kW)), /OpticsEngine\.ruby\.judge: power/);
  assert.throws(() => ruby.judge(lampOf(100 * kW, { back: 1.2 })), /OpticsEngine\.ruby\.judge: back/);
  assert.throws(() => ruby.ends({ front: 0.5 }), /OpticsEngine\.ruby\.ends/);
  assert.throws(() => ruby.pass({ up: 2 }), /OpticsEngine\.ruby\.pass: up/);
});

// ----- On the table: the rod in the tracer -----

const DEG = Math.PI / 180;
const BOUNDS = O.setups.LIGHT_BOUNDS;
const ROD = { id: "rod", kind: "ruby", x: 0, y: 0, angle: 0 };
const mirrorAt = (turn) => ({ id: "mirror", kind: "mirror", x: -0.2, y: 0, angle: turn || 0 });
const partMirror = (refl) => ({ id: "out", kind: "partMirror", x: 0.2, y: 0, angle: Math.PI, settings: { refl } });
const CARD = { id: "card", kind: "screen", x: 0.6, y: 0, angle: 0 };
const cavityOf = (parts) => O.trace.cavity({ parts, bounds: BOUNDS, id: "rod" });

test("light through the rod on the table: the HeNe passes, green stops, white light comes out red", () => {
  const share = (kind) => {
    const result = O.trace.run({ parts: [{ id: "light", kind, x: -0.3, y: 0, angle: 0 }, ROD, CARD], bounds: BOUNDS });
    const sent = result.segments.filter((s) => s.parent === -1).reduce((sum, s) => sum + s.power, 0);
    return { all: result.hits.reduce((sum, h) => sum + h.power, 0) / sent, hits: result.hits };
  };
  assertClose(share("hene").all, through(632.8), 1e-4);
  assertClose(share("green").all, through(532), 5e-3);
  // The lamp's light that went through the rod (3 mm in radius), not past it.
  const inside = share("lamp").hits.filter((hit) => hit.aperture && hit.aperture.partId === "rod");
  assertClose(inside[0].aperture.radius, 3e-3, 1e-9, "a wide beam is cut to the rod");
  const power = (from, to) => inside.filter((h) => h.lam >= from * nm && h.lam < to * nm).reduce((sum, h) => sum + h.power, 0);
  assert.ok(power(610, 701) > 20 * power(500, 600), "red over green and yellow");
});

test("the cavity: each mirror sends back the share it reflects", () => {
  const found = cavityOf([mirrorAt(), ROD, partMirror(0.5), CARD]);
  assert.equal(found.missing, null);
  assertClose(found.back.share, 0.99, 1e-3);
  assertClose(found.front.share, 0.5, 1e-3);
  // The splitter's back turned to the rod changes nothing but 5 mm of glass on the way.
  const turned = Object.assign(partMirror(0.5), { angle: 0 });
  assertClose(cavityOf([mirrorAt(), ROD, turned]).front.share, 0.5, 1e-3);
});

test("a mirror turned by δ returns e^(−(2πwδ/λ)²): a third at 0.0042°, nothing at half a degree", () => {
  const delta = 0.0042 * DEG;
  const expected = 0.99 * Math.exp(-Math.pow(2 * Math.PI * 1.5e-3 * delta / 694.3e-9, 2));
  assertClose(cavityOf([mirrorAt(delta), ROD, partMirror(0.5)]).back.share, expected, 1e-2);
  const far = cavityOf([mirrorAt(0.5 * DEG), ROD, partMirror(0.5)]);
  assert.equal(far.back.share, 0);
  assert.equal(far.missing, "turned");
});

test("what is missing: a mirror, or one that faces away; a polarizer across the light blocks it", () => {
  assert.equal(cavityOf([ROD, partMirror(0.5), CARD]).missing, "mirror");
  assert.equal(cavityOf([mirrorAt(), ROD, CARD]).missing, "mirror", "a screen sends nothing back");
  assert.equal(cavityOf([mirrorAt(Math.PI), ROD, partMirror(0.5)]).missing, "turned", "its back to the rod");
  const polarizer = (theta) => ({ id: "pol", kind: "polarizer", x: 0.1, y: 0, angle: 0, settings: { theta } });
  assert.equal(cavityOf([mirrorAt(), ROD, polarizer(0), partMirror(0.5)]).missing, "turned");
  const along = cavityOf([mirrorAt(), ROD, polarizer(90 * DEG), partMirror(0.5)]);
  const passes = O.parts.polarizerAt(694.3e-9).tPass;
  assertClose(along.front.share, 0.5 * passes * passes, 2e-3, "along it: twice through the polarizer");
});

test("the laser's light: out through the partly reflecting mirror, the circulating light back into the rod, vertical", () => {
  const table = [mirrorAt(), ROD, partMirror(0.8), CARD];
  const found = cavityOf(table);
  const each = ruby.ends({ front: found.front.share, back: found.back.share });
  const result = O.trace.run({ parts: table, bounds: BOUNDS, rods: [{ id: "rod", front: each.front, back: each.back, glow: 0 }] });
  const onCard = result.hits.filter((hit) => hit.partId === "card");
  assert.equal(onCard.length, 1);
  assertClose(onCard[0].lam, 694.3e-9, 1e-9);
  assertClose(O.polar.stokes(O.polar.transform(onCard[0].jones, onCard[0].J0))[1], -onCard[0].power, 1e-6, "vertical");
  // Of 1 W made, all but the plain mirror's 1 % and the little the beams' spreading costs.
  assertClose(onCard[0].power, 0.955, 1e-3);
  assertClose(O.trace.lightOut({ segments: result.segments, id: "rod" }), onCard[0].power, 1e-9);
  assert.equal(result.segments.filter((s) => s.finish.kind === "into-rod").length, 2);
  assert.throws(() => O.trace.run({ parts: table, bounds: BOUNDS, rods: [{ id: "card", front: 1, back: 1, glow: 0 }] }), /must be a ruby rod/);
});

test("the glow: the rod's red light without a laser, more from a stronger lamp, a small share of all it gives out", () => {
  const glow = (power) => ruby.judge(lampOf(power, { back: 0 })).glow;
  assert.ok(glow(20 * kW) > 0 && glow(20 * kW) < glow(100 * kW) && glow(100 * kW) < glow(200 * kW));
  // Half of the ions up: the rod neither absorbs nor amplifies its line, so
  // an end's beam holds the red light made inside its cone (2 mrad outside,
  // n times less inside) and its width (half the rod's radius).
  const half = 0.5;
  const power = kW * 48.6;
  const judged = ruby.judge(lampOf(power, { back: 0 }));
  assertClose(judged.up, half, 0.01);
  const ions = 1.6e25 * Math.PI * 0.003 * 0.003 * 0.075;
  const red = ions * judged.up / 3e-3 * 6.62607015e-34 * 299792458 / 694.3e-9;
  assertClose(judged.glow, red * Math.pow(0.002 / 1.763, 2) / 4 * Math.pow(1.5 / 3, 2), 0.03);
  // A laser holds the share of the ions up at its threshold's, and the glow with it.
  assertClose(ruby.judge(lampOf(200 * kW)).glow, ruby.judge(lampOf(100 * kW)).glow, 1e-12);
});

test("the glow on the table: out of both ends, nearly straight and as wide as the laser's beam, whether the mirrors make a laser or not", () => {
  const lit = (parts, front, back) => O.trace.run({ parts, bounds: BOUNDS, rods: [{ id: "rod", front, back, glow: 1 }] });
  const alone = lit([ROD], 0, 0);
  assert.equal(alone.segments.length, 2);
  assert.deepEqual(plain(alone.segments.map((s) => Math.round(s.dir.x))).sort(), [-1, 1]);
  alone.segments.forEach((segment) => {
    const far = O.gauss.describe({ q: segment.qEnd.h, lam: segment.lam, m2: segment.m2.h, n: 1 });
    assertClose(far.w, Math.hypot(ruby.ROD.spot, segment.length * 0.002), 0.01);
  });
  // A mirror turned a little: no laser, but the light through the partial mirror is on the card.
  const turned = lit([mirrorAt(3 * DEG), ROD, partMirror(0.8), CARD], 0, 0);
  const onCard = turned.hits.filter((hit) => hit.partId === "card");
  assert.ok(onCard.length > 0 && onCard.every((hit) => hit.power > 0));
  // The laser's power counts the laser light alone.
  const table = [mirrorAt(), ROD, partMirror(0.8), CARD];
  const laser = O.trace.run({ parts: table, bounds: BOUNDS, rods: [{ id: "rod", front: 5, back: 2, glow: 0 }] });
  const out = O.trace.lightOut({ segments: laser.segments, id: "rod" });
  assertClose(O.trace.lightOut({ segments: lit(table, 5, 2).segments, id: "rod" }), out, 1e-12);
  assert.throws(() => O.trace.run({ parts: [ROD], bounds: BOUNDS, rods: [{ id: "rod", front: 0, back: 0, glow: -1 }] }), /glow/);
});
