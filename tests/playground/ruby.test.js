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
