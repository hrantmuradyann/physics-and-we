// click-sound.js — the sound of a photon: a short soft click, like a Geiger
// counter's, made with WebAudio (no sound files).
//
//   createClicks(AudioContextClass) → { click(which, spread), quiet(), wake(), close() }
//     click(which, spread)  a click. which: 0, 1, 2, ... the detector, each
//                           with its own pitch. spread (s, 0 by default):
//                           somewhere within so long, at random. Photons
//                           counted together in one tick of the page's clock
//                           would else tick like that clock.
//     quiet()               the clicks still to come are dropped and the browser's
//                           sound rests (the visitor is on another page)
//     wake()                it is ready again
//     close()               frees the browser's sound
//   null when the browser has no WebAudio.
//
// Browsers let a page make sound only after a press, so page.js calls
// createClicks when the visitor presses "Photon sound". Clicks never come
// closer together than GAP; the ones between are left out.
//
// Tests: tests/playground/click-sound.test.js

const GAP = 1 / 30;             // s: at most 30 clicks a second
const LENGTH = 0.02;            // s
const PITCH = 1500;             // Hz, the first detector's
const PITCHES = [1, 1.35, 0.75, 1.7];
const LOUDNESS = 0.2;           // of the loudest there is

// A tone that dies away within a few milliseconds: a dull wooden tick.
function makeClick(context) {
  const count = Math.round(LENGTH * context.sampleRate);
  const buffer = context.createBuffer(1, count, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < count; i += 1) {
    const t = i / context.sampleRate;
    const starts = Math.min(1, t / 0.0005);          // half a millisecond up, or it would crackle
    samples[i] = starts * Math.exp(-t / 0.003) * Math.sin(2 * Math.PI * PITCH * t);
  }
  return buffer;
}

export function createClicks(AudioContextClass) {
  if (!AudioContextClass) return null;
  let context = new AudioContextClass();
  const sound = makeClick(context);
  const volume = context.createGain();
  volume.gain.value = LOUDNESS;
  volume.connect(context.destination);
  if (context.state === "suspended") context.resume();
  let last = -Infinity;         // when the latest click sounds, on the context's clock
  let coming = [];

  function click(which, spread) {
    if (!context || context.state !== "running") return;
    const at = context.currentTime + (spread || 0) * Math.random();
    if (at < last + GAP) return;
    last = at;
    const source = context.createBufferSource();
    source.buffer = sound;
    source.playbackRate.value = PITCHES[which % PITCHES.length];
    source.connect(volume);
    source.onended = () => { coming = coming.filter((one) => one !== source); };
    coming.push(source);
    source.start(at);
  }

  function quiet() {
    coming.forEach((source) => source.stop());
    coming = [];
    if (context) context.suspend();
  }

  function wake() {
    if (context) context.resume();
  }

  function close() {
    if (!context) return;
    quiet();
    context.close();
    context = null;
  }

  return { click: click, quiet: quiet, wake: wake, close: close };
}
