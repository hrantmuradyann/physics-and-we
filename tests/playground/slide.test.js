/* The slide with the letter F (docs/playground-physics.md §16): its image
   behind a lens, its shadow without one, and laser light through it. What is
   expected is worked out here: by the lens formula, by following single rays
   and by Huygens' waves, not by the engine. Random numbers are seeded. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose } = require("./helpers.js");

const O = loadEngine();
const D = O.detect;
const MM = 1e-3;
const BOUNDS = Object.freeze({ xMin: -2, xMax: 3, yMin: -1, yMax: 1 });
// The F by hand, mm: [from, to] to the left (along the light), [from, to] up.
const F = [[[0.8, 2], [-3, 3]], [[-2, 0.8], [1.8, 3]], [[-1.2, 0.8], [-0.6, 0.6]]];
const AREA = (1.2 * 6 + 2.8 * 1.2 + 2 * 1.2) * MM * MM;

const part = (id, kind, x, settings, y, angle) => ({ id, kind, x, y: y || 0, angle: angle || 0, settings: settings || {} });
const lamp = () => part("lamp", "lamp", 0);
const slide = (x) => part("slide", "slide", x, { size: 50 * MM });
const lens = (id, x, focal) => part(id, "lens", x, { focal: focal, size: 50 * MM });
const card = (x, y, angle) => part("card", "screen", x, { width: 0.1, height: 0.1 }, y, angle);
const on = (parts) => O.trace.run({ parts: parts, bounds: BOUNDS }).hits.filter((hit) => hit.partId === "card");

function picture(hits, half, points) {
  const grid = { xMin: -half, xMax: half, nx: points, zMin: -half, zMax: half, nz: points };
  const light = new Array(points * points).fill(0);
  D.image({ hits: hits, grid: grid }).layers.forEach((layer) => layer.irradiance.forEach((value, i) => { light[i] += value; }));
  const step = 2 * half / points;
  const at = (i) => -half + (i + 0.5) * step;
  return { light, points, step, at, power: light.reduce((sum, value) => sum + value, 0) * step * step };
}

// How deep inside the F is this place (mm; negative: outside it)?
function depth(x, z) {
  const inBox = ([across, up]) => x > across[0] && x < across[1] && z > up[0] && z < up[1];
  if (!F.some(inBox)) {
    return -Math.min(...F.map(([across, up]) => Math.hypot(
      Math.max(across[0] - x, 0, x - across[1]), Math.max(up[0] - z, 0, z - up[1]))));
  }
  return Math.max(...F.filter(inBox).map(([across, up]) => Math.min(x - across[0], across[1] - x, z - up[0], up[1] - z)));
}

// Is the picture a sharp F, sizeX times as wide and sizeZ times as high
// (negative: turned over)? margin: how far from its edges to look, on the F.
function assertSharp(seen, sizeX, sizeZ, margin, note) {
  const inside = [];
  const outside = [];
  seen.light.forEach((value, n) => {
    const i = n % seen.points;
    const deep = depth(seen.at(i) / sizeX / MM, seen.at((n - i) / seen.points) / sizeZ / MM);
    if (deep > margin) inside.push(value);
    if (deep < -margin) outside.push(value);
  });
  const mean = inside.reduce((sum, value) => sum + value, 0) / inside.length;
  assert.ok(Math.min(...inside) > 0.5 * mean, note + ": all of the F is bright");
  assert.ok(outside.reduce((most, value) => Math.max(most, value), 0) < 0.05 * mean, note + ": round it, it is dark");
}

// The spread of a picture about its middle, both axes (m², variances).
function variances(seen) {
  const sums = { all: 0, x: 0, z: 0, xx: 0, zz: 0 };
  seen.light.forEach((value, n) => {
    const x = seen.at(n % seen.points);
    const z = seen.at(Math.floor(n / seen.points));
    sums.all += value; sums.x += value * x; sums.z += value * z; sums.xx += value * x * x; sums.zz += value * z * z;
  });
  return { x: sums.xx / sums.all - (sums.x / sums.all) ** 2, z: sums.zz / sums.all - (sums.z / sums.all) ** 2 };
}

function seeded(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

test("an image at 2f and 2f: as large as the F, upside down, left and right swapped", () => {
  // f = 150 mm, both distances 300 mm: 1/150 = 1/300 + 1/300, size −1.
  assertSharp(picture(on([lamp(), slide(0.1), lens("lens", 0.4, 0.15), card(0.7)]), 4 * MM, 100), -1, -1, 0.15, "−1");
});

test("an image twice as large at a = 1.5f, b = 3f", () => {
  assertSharp(picture(on([lamp(), slide(0.1), lens("lens", 0.25, 0.1), card(0.55)]), 8 * MM, 100), -2.0, -2.0, 0.15, "−2");
});

test("without a lens the F throws its shadow, the right way up", () => {
  assertSharp(picture(on([lamp(), slide(0.1), card(0.105)]), 4 * MM, 100), 1, 1, 0.3, "5 mm behind");
});

test("a mirror swaps left and right once more; an image of the image is upright", () => {
  // The mirror at 45° sends the light to +y, to a card facing it.
  const turned = [lamp(), slide(0.1), lens("lens", 0.4, 0.15), part("mirror", "mirror", 0.55, { size: 50 * MM }, 0, 135 * Math.PI / 180), card(0.55, 0.15, Math.PI / 2)];
  assertSharp(picture(on(turned), 4 * MM, 100), 1, -1, 0.15, "lens and mirror");
  // The slide at the first lens's focus, the card at the second's, parallel
  // light between them: one image, size −f₂/f₁.
  const relay = [lamp(), slide(0.1), lens("one", 0.25, 0.15), lens("two", 0.55, 0.15), card(0.7)];
  assertSharp(picture(on(relay), 4 * MM, 100), -1, -1, 0.15, "one image by two lenses");
  // 2f, 2f, 2f, 2f: an image, and an image of it, (−1)·(−1).
  const twice = [lamp(), slide(0.1), lens("one", 0.4, 0.15), lens("two", 1, 0.15), card(1.3)];
  // Each lens has a little different focus for each colour: softer edges.
  assertSharp(picture(on(twice), 4 * MM, 100), 1, 1, 0.35, "an image of the image");
});

test("out of focus the image blurs as the rays through the lens's opening say", () => {
  // Rays by hand: lamp light at the slide (from its hit's own numbers of the
  // source: radius w, angles within ±spread), thin lens, an iris at it.
  const radius = 3 * MM;
  const parts = (distance) => [lamp(), slide(0.1), part("iris", "iris", 0.385, { diameter: 2 * radius }), lens("lens", 0.4, 0.15), card(0.4 + distance)];
  for (const distance of [0.24, 0.36]) {
    const hits = on(parts(distance));
    const middle = hits.find((hit) => hit.sample === 15);
    const ap = middle.aperture;
    const turned = ap.qh.re ** 2 + ap.qh.im ** 2;
    const bend = ap.qh.re / turned;                          // the light's own slope: θ = bend·x
    const spread = ap.m2h * middle.lam / (Math.PI * ap.wh);
    const random = seeded(5);
    const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()) / 2;   // 1/e² radius 1
    const sums = { n: 0, x: 0, z: 0, xx: 0, zz: 0 };
    for (let i = 0; i < 4e6 && sums.n < 40000; i++) {
      const x = 4 * MM * (random() - 0.5);
      const z = 6 * MM * (random() - 0.5);
      if (depth(x / MM, z / MM) < 0 || random() > Math.exp(-2 * (x * x + z * z) / (ap.wh * ap.wh))) continue;
      const tx = bend * x + spread * normal();
      const tz = bend * z + spread * normal();
      if (Math.hypot(x + 0.285 * tx, z + 0.285 * tz) > radius) continue;
      const atLens = [x + 0.3 * tx, z + 0.3 * tz];
      const X = atLens[0] + distance * (tx - atLens[0] / 0.15);
      const Z = atLens[1] + distance * (tz - atLens[1] / 0.15);
      sums.n += 1; sums.x += X; sums.z += Z; sums.xx += X * X; sums.zz += Z * Z;
    }
    assert.ok(sums.n > 5000, "enough rays");
    const rays = { x: sums.xx / sums.n - (sums.x / sums.n) ** 2, z: sums.zz / sums.n - (sums.z / sums.n) ** 2 };
    const found = variances(picture(hits, 10 * MM, 100));
    assertClose(Math.sqrt(found.x), Math.sqrt(rays.x), 0.04, "width at " + distance);
    assertClose(Math.sqrt(found.z), Math.sqrt(rays.z), 0.04, "height at " + distance);
  }
});

test("a smaller opening at the lens keeps a badly focused image sharper", () => {
  const spreadWith = (diameter) => {
    const iris = part("iris", "iris", 0.385, { diameter: diameter });
    return variances(picture(on([lamp(), slide(0.1), iris, lens("lens", 0.4, 0.15), card(0.64)]), 12 * MM, 100)).x;
  };
  // The image itself, without blur, is 0.24/0.15 − 1 = 0.6 times the F.
  let n = 0;
  const sums = { x: 0, xx: 0 };
  for (let x = -2.5; x < 2.5; x += 0.05) for (let z = -3.5; z < 3.5; z += 0.05) {
    if (depth(x, z) > 0) { n += 1; sums.x += x; sums.xx += x * x; }
  }
  const sharp = 0.36 * (sums.xx / n - (sums.x / n) ** 2) * MM * MM;
  const wide = spreadWith(20 * MM) - sharp;
  const narrow = spreadWith(3 * MM) - sharp;
  assert.ok(narrow < 0.5 * wide, narrow + " against " + wide);
});

test("the picture holds the light the slide lets through, its area's share of a wide beam", () => {
  for (const at of [0.105, 0.2, 0.5]) {
    const hits = on([lamp(), slide(0.1), card(at)]);
    const arrived = hits.reduce((sum, hit) => sum + hit.power, 0);
    assertClose(picture(hits, 50 * MM, 400).power, arrived, 0.02, "at " + at);
  }
  // By hand: a Gaussian beam's brightness at its middle is 2P/(πw²).
  const hit = on([lamp(), slide(0.1), card(0.105)]).find((one) => one.sample === 15);
  const w = hit.aperture.wh;
  const byHand = F.reduce((sum, [across, up]) => {
    for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
      const x = (across[0] + (across[1] - across[0]) * (i + 0.5) / 40) * MM;
      const z = (up[0] + (up[1] - up[0]) * (j + 0.5) / 40) * MM;
      sum += Math.exp(-2 * (x * x + z * z) / (w * w)) * (across[1] - across[0]) * (up[1] - up[0]) * MM * MM / 1600;
    }
    return sum;
  }, 0) * 2 / (Math.PI * w * w);
  assertClose(hit.aperture.share, byHand, 1e-3);
  assert.ok(byHand < AREA * 2 / (Math.PI * w * w));
});

test("what falls on the screen is what came through the openings behind the slide", () => {
  const openings = {
    "an iris": [part("hole", "iris", 0.3, { diameter: 2 * MM })],
    "a slit": [part("hole", "slit", 0.3, { shape: "slit", width: 500e-6 })],
    "another slide": [part("hole", "slide", 0.3)],
    "two irises": [part("hole", "iris", 0.3, { diameter: 3 * MM }), part("next", "iris", 0.35, { diameter: 3 * MM })]
  };
  for (const [name, holes] of Object.entries(openings)) {
    const hits = on([lamp(), slide(0.1), lens("lens", 0.25, 0.1)].concat(holes, card(0.55)));
    const arrived = hits.reduce((sum, hit) => sum + hit.power, 0);
    assert.ok(arrived > 1e-7, name);
    assertClose(picture(hits, 15 * MM, 200).power, arrived, 0.03, name);
  }
});

// A laser beam made 10 times as wide, so that it fills the F.
const wideBeam = () => [part("laser", "hene", -0.7), part("one", "lens", -0.6, { focal: 0.05 }), lens("two", -0.05, 0.5)];

test("laser light: Huygens' waves from the three boxes, near, far and in a lens's focal plane", () => {
  const tables = {
    "20 mm behind": { after: [card(0.02)], half: 1 * MM, steps: 30000 },
    "half a metre behind": { after: [card(0.5)], half: 4 * MM, steps: 2000 },
    "in the focal plane": { after: [lens("lens", 0.1, 0.2), card(0.3)], half: 0.5 * MM, steps: 2000 }
  };
  for (const [name, { after, half, steps }] of Object.entries(tables)) {
    const hits = on(wideBeam().concat(slide(0), after));
    assert.equal(hits.length, 1);
    const hit = hits[0];
    const ap = hit.aperture;
    const [[A, B], [, last]] = hit.abcd.h;
    const k = 2 * Math.PI / hit.lam;
    const size = ap.qh.re ** 2 + ap.qh.im ** 2;
    const bend = ap.qh.re / size;
    const narrow = -ap.qh.im / size;                         // 1/q = bend + i·λ/(πw²)
    const w = Math.sqrt(hit.lam / (Math.PI * narrow));
    const stroke = ([from, to], X) => {
      let re = 0;
      let im = 0;
      const step = (to - from) * MM / steps;
      for (let i = 0; i < steps; i++) {
        const x = from * MM + (i + 0.5) * step;
        const phase = k / 2 * (bend * x * x + (A * x * x - 2 * x * X + last * X * X) / B);
        const height = Math.exp(-x * x / (w * w)) * step;
        re += height * Math.cos(phase);
        im += height * Math.sin(phase);
      }
      return [re, im];
    };
    const cell = 2e-6;
    let worst = 0;
    let brightest = 0;
    for (const [X, Z] of [[0.05, 0.02], [0.3, -0.2], [-0.4, 0.35], [0.9, -0.7], [0.1, 0.8], [-0.7, 0]].map((at) => at.map((one) => one * half))) {
      let re = 0;
      let im = 0;
      for (const [across, up] of F) {
        const a = stroke(across, X);
        const b = stroke(up, Z);
        re += a[0] * b[0] - a[1] * b[1];
        im += a[0] * b[1] + a[1] * b[0];
      }
      const power = hit.power / ap.share;
      const expected = power * 2 / (Math.PI * w * w) * (re * re + im * im) / (hit.lam * B) ** 2;
      const seen = D.image({ hits: hits, grid: { xMin: X - cell / 2, xMax: X + cell / 2, nx: 1, zMin: Z - cell / 2, zMax: Z + cell / 2, nz: 1 } }).layers[0].irradiance[0];
      worst = Math.max(worst, Math.abs(seen - expected));
      brightest = Math.max(brightest, expected);
    }
    assert.ok(worst < 0.01 * brightest, name + ": " + worst + " of " + brightest);
  }
});

test("laser light through a slit in the focal plane: Huygens' waves from the slide to the slit, and on", () => {
  // The slit takes the fine detail across away: the letter is smeared
  // sideways, as Abbe's theory of the image says, and keeps its height.
  const hits = on(wideBeam().concat(slide(0), lens("lens", 0.2, 0.1), part("slit", "slit", 0.3, { width: 100e-6 }), card(0.4)));
  const hit = hits[0];
  const ap = hit.aperture;
  const k = 2 * Math.PI / hit.lam;
  const size = ap.qh.re ** 2 + ap.qh.im ** 2;
  const bend = ap.qh.re / size;
  const w = Math.sqrt(hit.lam / (Math.PI * -ap.qh.im / size));
  const first = ap.edges[0].h;
  const whole = hit.abcd.h;
  const second = [
    [whole[0][0] * first[1][1] - whole[0][1] * first[1][0], whole[0][1] * first[0][0] - whole[0][0] * first[0][1]],
    [whole[1][0] * first[1][1] - whole[1][1] * first[1][0], whole[1][1] * first[0][0] - whole[1][0] * first[0][1]]
  ];
  // One step: the sum over `points` [{ x, re, im }] at X.
  const step = (points, [[A, B], [, last]], X) => points.reduce((sum, one) => {
    const phase = k / 2 * (A * one.x * one.x - 2 * one.x * X + last * X * X) / B;
    sum.re += one.re * Math.cos(phase) - one.im * Math.sin(phase);
    sum.im += one.re * Math.sin(phase) + one.im * Math.cos(phase);
    return sum;
  }, { x: X, re: 0, im: 0 });
  const wave = ([from, to], count) => Array.from({ length: count }, (_, i) => {
    const x = (from + (i + 0.5) * (to - from) / count) * MM;
    const height = Math.exp(-x * x / (w * w)) * (to - from) * MM / count;
    return { x: x, re: height * Math.cos(k * bend * x * x / 2), im: height * Math.sin(k * bend * x * x / 2) };
  });
  // The row through the middle: the upright and the middle arm, from 1.2 mm
  // to the right to 2 mm to the left, one stretch as high as each box is
  // there. Above and below it is the same light, so only across is compared.
  const atSlit = Array.from({ length: 60 }, (_, i) => step(wave([-1.2, 2], 2000), first, (i + 0.5) / 60 * 100e-6 - 50e-6));
  const expected = [];
  const found = [];
  const seen = D.image({ hits: hits, grid: { xMin: -3.5 * MM, xMax: 3.5 * MM, nx: 70, zMin: -1e-6, zMax: 1e-6, nz: 1 } });
  seen.layers[0].irradiance.forEach((value, i) => {
    const there = step(atSlit, second, seen.xs[i]);
    expected.push(there.re ** 2 + there.im ** 2);
    found.push(value);
  });
  const sum = (list) => list.reduce((total, value) => total + value, 0);
  const highest = Math.max(...expected) / sum(expected);
  expected.forEach((value, i) => {
    assertClose(found[i] / sum(found), value / sum(expected), 0, "at " + seen.xs[i], 0.03 * highest);
  });
});

test("laser light makes the same image as a lamp", () => {
  const seen = picture(on(wideBeam().concat(slide(0), lens("lens", 0.3, 0.15), card(0.6))), 4 * MM, 160);
  const middle = (x, z) => seen.light[Math.round((-z * MM + 4 * MM) / seen.step - 0.5) * seen.points + Math.round((-x * MM + 4 * MM) / seen.step - 0.5)];
  // Its middle is brighter than its ends, so only these places are looked at.
  assert.ok(middle(1.4, 0) > 20 * middle(-1.8, -1.5), "the upright against the dark corner");
  assert.ok(middle(-0.5, 0) > 20 * middle(-0.5, 1.2), "the middle arm against the gap above it");
  assert.ok(middle(1.4, -2) > 20 * middle(-1, -2), "the upright's foot against the place beside it");
});

test("single photons draw the F on the photon camera, upside down and swapped", () => {
  const source = part("source", "photonSource", -0.7);
  const parts = [source].concat(wideBeam().slice(1), slide(0), lens("lens", 0.3, 0.15), part("card", "photonCamera", 0.6));
  const seen = D.photonCamera({ hits: on(parts) });
  const random = seeded(7);
  let inside = 0;
  let clear = 0;
  for (let i = 0; i < 4000; i++) {
    const dot = D.landing({ places: seen.chances ? seen.chances[0].places : seen[0].places, random: [random(), random(), random()] });
    const deep = depth(-dot.x / MM, -dot.z / MM);
    if (deep > -0.1) inside += 1;
    if (depth(dot.x / MM, dot.z / MM) < -0.1) clear += 1;
  }
  assert.ok(inside > 0.97 * 4000, inside + " of 4000 dots on the F");
  assert.ok(clear > 0.2 * 4000, "an F the other way round would not fit");
});

test("between a laser's mirrors the slide is what it is: openings of its strokes' size, and metal", () => {
  const laser = (extra) => O.rods.light({
    parts: [part("back", "mirror", -0.2), part("tube", "heneTube", 0, { on: true }), part("out", "partMirror", 0.2, { refl: 0.98 }, 0, Math.PI)].concat(extra || []),
    bounds: BOUNDS
  }).rods.tube;
  const free = laser();
  assert.equal(free.says, "lases");
  const loss = (y) => laser([part("slide", "slide", 0.175, {}, y)]);
  // The upright is a slit of 1.2 mm, 6 mm high; its middle 1.4 mm to the left.
  const upright = loss(-1.4 * MM);
  assert.ok(upright.loss > free.loss && upright.loss < 0.2, "the upright cuts the beam's edges: " + upright.loss);
  assert.ok(loss(0).loss > upright.loss, "the middle arm is open 0.6 mm up and down, and cuts as much as a hole would");
  const metal = loss(1.8 * MM);
  assert.equal(metal.says, "open");
  assert.equal(metal.made, 0);
});
