/* ============================================================================
   click-sound.test.js — the photon detectors' click (js/playground/ui/
   click-sound.js) on a small WebAudio of its own.

   Run: node --test
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { ROOT } = require("../laser/helpers.js");

const load = () => import(pathToFileURL(path.join(ROOT, "js", "playground", "ui", "click-sound.js")).href);

class FakeAudio {
  constructor() {
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.state = "running";
    this.destination = {};
    this.started = [];
    FakeAudio.last = this;
  }
  createBuffer(channels, count) {
    const samples = new Float32Array(count);
    this.samples = samples;
    return { getChannelData: () => samples };
  }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createBufferSource() {
    const source = { playbackRate: { value: 1 }, connect() {}, stop() { source.stopped = true; } };
    source.start = (at) => { source.at = at; this.started.push(source); };
    return source;
  }
  resume() { this.state = "running"; }
  suspend() { this.state = "suspended"; }
  close() { this.state = "closed"; }
}

test("no WebAudio, no sound and no error", async () => {
  const { createClicks } = await load();
  assert.equal(createClicks(undefined), null);
});

test("a click is short, soft at both ends and within range", async () => {
  const { createClicks } = await load();
  createClicks(FakeAudio);
  const samples = FakeAudio.last.samples;
  assert.ok(samples.length <= 0.025 * 48000);
  assert.ok(Math.abs(samples[0]) < 0.01 && Math.abs(samples[samples.length - 1]) < 0.01);
  const loudest = Math.max(...samples.map(Math.abs));
  assert.ok(loudest > 0.5 && loudest <= 1);
});

test("at most 30 clicks a second, however many photons", async () => {
  const { createClicks } = await load();
  const clicks = createClicks(FakeAudio);
  const audio = FakeAudio.last;
  for (let i = 0; i < 1000; i += 1) {          // 1000 in one second, in ticks of 50 ms
    audio.currentTime = Math.floor(i / 50) * 0.05;
    clicks.click(0, 0.05);
  }
  assert.ok(audio.started.length <= 31 && audio.started.length >= 15, String(audio.started.length));
  audio.started.slice(1).forEach((one, i) => assert.ok(one.at - audio.started[i].at >= 1 / 30 - 1e-9));
});

test("two detectors have different pitches", async () => {
  const { createClicks } = await load();
  const clicks = createClicks(FakeAudio);
  const audio = FakeAudio.last;
  clicks.click(0);
  audio.currentTime = 1;
  clicks.click(1);
  assert.notEqual(audio.started[0].playbackRate.value, audio.started[1].playbackRate.value);
});

test("quiet rests the browser's sound, and after wake it clicks again", async () => {
  const { createClicks } = await load();
  const clicks = createClicks(FakeAudio);
  const audio = FakeAudio.last;
  clicks.quiet();
  assert.equal(audio.state, "suspended");
  clicks.click(0);
  assert.equal(audio.started.length, 0);
  clicks.wake();
  clicks.click(0);
  assert.equal(audio.started.length, 1);
  clicks.close();
  clicks.wake();                               // closed: nothing to wake
  assert.equal(audio.state, "closed");
});

test("quiet drops the clicks to come, and after close nothing sounds", async () => {
  const { createClicks } = await load();
  const clicks = createClicks(FakeAudio);
  const audio = FakeAudio.last;
  clicks.click(0, 0.05);
  clicks.quiet();
  assert.equal(audio.started[0].stopped, true);
  clicks.close();
  clicks.close();
  assert.equal(audio.state, "closed");
  clicks.click(0);
  assert.equal(audio.started.length, 1);
});
