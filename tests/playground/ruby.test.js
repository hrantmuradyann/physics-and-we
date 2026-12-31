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

const CAVITY = { front: 0.99, back: 0.5, gap: 0.325 };
const flash = (energy, change) => deepFreeze(Object.assign({}, CAVITY, { energy }, change));

test("does it lase? No mirror, too much loss, too weak a flash, or yes", () => {
  assert.equal(ruby.judge(flash(400, { back: 0 })).says, "open");
  // 1/√(0.01·0.01) = 100 times in one pass: more than its 20.
  assert.equal(ruby.judge(flash(1000, { front: 0.01, back: 0.01 })).says, "loss");
  const weak = ruby.judge(flash(150));
  assert.equal(weak.says, "weak");
  assertClose(weak.threshold, 181, 0.01);
  assertClose(weak.loss, 1 - 0.99 * 0.5, 1e-12);
  assert.equal(ruby.judge(flash(400)).says, "lases");
  assert.ok(ruby.judge(flash(400, { back: 0.9 })).threshold < weak.threshold, "a better mirror, a lower threshold");
  assert.equal(ruby.judge(flash(400, { front: 0.5, back: 0.99 })).threshold, weak.threshold, "either way round");
});

test("the flash that judge says is enough is enough: 1 % under it nothing, 3 % over it a pulse", () => {
  const threshold = ruby.judge(flash(400)).threshold;
  const under = ruby.shoot(flash(0.99 * threshold));
  assert.equal(under.starts, null);
  assert.equal(under.energy, 0);
  const over = ruby.shoot(flash(1.03 * threshold));
  assert.ok(over.starts > 0 && over.energy > 0);
});

test("the pulse: it waits for the inversion, comes in spikes, and holds the gain at the loss", () => {
  const shot = ruby.shoot(flash(400));
  assertClose(shot.starts, 0.35e-3, 0.05);
  assertClose(shot.peak, 0.21e6, 0.05);
  assertClose(shot.energy, 5.5, 0.03);
  assert.equal(shot.times.length, shot.powers.length);
  assertClose(shot.times[shot.times.length - 1], ruby.DURATION, 1e-9);
  // One pass must grow the light by 1/√(0.99·0.5) = 1.42: 55.9 % of the ions up.
  const needed = (1 + Math.log(1 / Math.sqrt(0.99 * 0.5)) / 3) / 2;
  const at = shot.times.findIndex((t) => t > 0.8e-3);
  assertClose(shot.up[at], needed, 3e-3, "the ions up while it lases");
  // Never more light than the lamp's photons that lifted an ion could make.
  assert.ok(shot.energy < 400 * 0.12 * 0.7 * 550 / 694.3);
  let spikes = 0;
  for (let i = 1; i < shot.powers.length - 1; i++) {
    if (shot.powers[i] > 1e3 && shot.powers[i] > shot.powers[i - 1] && shot.powers[i] >= shot.powers[i + 1]) spikes += 1;
  }
  assert.ok(spikes > 30, spikes + " spikes");
});

test("without a mirror the flash still lifts the ions, and nothing lases", () => {
  const shot = ruby.shoot(flash(400, { back: 0 }));
  assert.equal(shot.starts, null);
  assert.equal(shot.peak, 0);
  assert.ok(Math.max(...shot.up) > 0.7, "more of them up than any laser leaves there");
});

test("impossible inputs are refused by name", () => {
  assert.throws(() => ruby.shoot(flash(5000)), /OpticsEngine\.ruby\.shoot: energy/);
  assert.throws(() => ruby.judge(flash(400, { back: 1.2 })), /OpticsEngine\.ruby\.judge: back/);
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

test("the cavity: each mirror sends back the share it reflects, and the light path is there and back", () => {
  const found = cavityOf([mirrorAt(), ROD, partMirror(0.5), CARD]);
  assert.equal(found.missing, null);
  assertClose(found.back.share, 0.99, 1e-3);
  assertClose(found.front.share, 0.5, 1e-3);
  // 20 cm from the rod's middle, less half its length: 16.25 cm on each side.
  assertClose(found.gap, 2 * 0.1625, 1e-4);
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
  const result = O.trace.run({ parts: table, bounds: BOUNDS, pulse: { id: "rod", front: each.front, back: each.back } });
  const onCard = result.hits.filter((hit) => hit.partId === "card");
  assert.equal(onCard.length, 1);
  assertClose(onCard[0].lam, 694.3e-9, 1e-9);
  assertClose(O.polar.stokes(O.polar.transform(onCard[0].jones, onCard[0].J0))[1], -onCard[0].power, 1e-6, "vertical");
  // Of 1 W made, all but the plain mirror's 1 % and the little the beams' spreading costs.
  assertClose(onCard[0].power, 0.955, 1e-3);
  assertClose(O.trace.lightOut({ segments: result.segments, id: "rod" }), onCard[0].power, 1e-9);
  assert.equal(result.segments.filter((s) => s.finish.kind === "into-rod").length, 2);
  assert.throws(() => O.trace.run({ parts: table, bounds: BOUNDS, pulse: { id: "card", front: 1, back: 1 } }), /must be a ruby rod/);
});
