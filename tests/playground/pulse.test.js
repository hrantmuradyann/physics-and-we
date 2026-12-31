/* js/playground/ui/pulse.js: a ruby rod's shot as the page shows it, slowed
   down: when the beam, the flash and the glow show, and when it is over. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const laser = require("../laser/helpers.js");
const { loadEngine, assertClose } = require("./helpers.js");

const ruby = loadEngine().ruby;
const CAVITY = { front: 0.8, back: 0.99, gap: 0.325 };
let P = null;
test.before(async () => {
  P = await import(pathToFileURL(path.join(laser.ROOT, "js", "playground", "ui", "pulse.js")).href);
});

test("a shot takes 5 seconds: the lamp first, then the beam once it lases, then only the rod's glow", () => {
  const pulse = ruby.shoot(Object.assign({ energy: 400 }, CAVITY));
  const show = P.makeShow(pulse, ruby, false);
  assertClose(ruby.DURATION * P.SLOWER, 5, 1e-9);
  const starts = pulse.starts * P.SLOWER;
  const before = P.momentOf(show, starts - 0.05);
  assert.equal(before.beam, 0, "no beam before it lases");
  assert.ok(before.flash > 0.9 && before.glow > 0.4, "the lamp near its peak, half of the ions up");
  const after = P.momentOf(show, starts + 0.1);
  assert.ok(after.beam > 0.5, "the beam: " + after.beam);
  assert.equal(P.momentOf(show, 4.9).beam, 0, "the pulse is over before the 2 ms are");
  const dark = P.momentOf(show, 5.1);
  assert.equal(dark.running, false);
  assert.ok(dark.glow > 0.4 && !dark.over);
  // The glow dies away with the ions' lifetime, 3 ms: 7.5 s on screen.
  assertClose(P.momentOf(show, 5 + 7.5).glow / P.momentOf(show, 5.0001).glow, Math.exp(-1), 1e-3);
  assert.equal(P.momentOf(show, 40).over, true);
});

test("the beam is steady to the eye: it shows the spikes' average, not each of them", () => {
  const show = P.makeShow(ruby.shoot(Object.assign({ energy: 400 }, CAVITY)), ruby, false);
  let most = 0;
  let last = null;
  // While it lases, well after its first spikes: a step of one frame.
  for (let seconds = 1.2; seconds < 2.5; seconds += 1 / 60) {
    const beam = P.momentOf(show, seconds).beam;
    if (last !== null) most = Math.max(most, Math.abs(beam - last));
    last = beam;
  }
  assert.ok(most < 0.06, "it changes by at most " + most + " from one frame to the next");
});

test("a flash too weak to lase shows the lamp and the glow, no beam; less motion: nothing flashes or fades", () => {
  const weak = P.makeShow(ruby.shoot(Object.assign({ energy: 100 }, CAVITY)), ruby, false);
  for (let seconds = 0; seconds < 6; seconds += 0.1) assert.equal(P.momentOf(weak, seconds).beam, 0);
  assert.ok(P.momentOf(weak, 0.75).flash > 0.99);
  const still = P.makeShow(ruby.shoot(Object.assign({ energy: 400 }, CAVITY)), ruby, true);
  const first = P.momentOf(still, 0.1);
  assert.deepEqual(P.momentOf(still, 2.9), first);
  assert.equal(first.flash, 0);
  assert.equal(first.beam, 1);
  assert.equal(P.momentOf(still, 3.1).over, true);
});

test("the caption's 2500 times slower is the module's", () => {
  const words = JSON.parse(fs.readFileSync(path.join(laser.ROOT, "data", "playground.json"), "utf8")).readouts.pulseChart;
  for (const lang of ["hy", "en"]) assert.ok(words[lang].includes(String(P.SLOWER)), lang);
});
