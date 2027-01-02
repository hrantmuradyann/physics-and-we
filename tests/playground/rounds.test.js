/* ============================================================================
   rounds.test.js — light going round and round between two partly reflecting
   mirrors (js/playground/engine/rounds.js), against a sum over every round
   made here: each round's beam followed by hand between the two planes, and
   the beams added as Gaussian waves by an integral of this file's own.

   What came in must come out: transmitted and reflected light together are
   the light that arrived, less only what runs off the mirrors' edges.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const bounds = O.setups.LIGHT_BOUNDS;
const LAM = 632.8e-9;
const K = 2 * Math.PI / LAM;
const FRONT = -0.2;                 // where the laser stands
const GAP = 0.02;
const PLATE = 5e-3;                 // the mirrors' thickness

const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: (angle || 0) * DEG, settings: settings || {} });
const run = (parts) => O.trace.run({ parts, bounds });
const on = (light, id) => light.hits.filter((hit) => hit.partId === id);

// A laser and two mirrors `gap` apart, the second turned by `tilt` degrees.
function pair({ refl, gap, tilt, more, source }) {
  return run([source || part("laser", "tunable", FRONT, 0, 0, { lam: LAM }), part("a", "partMirror", 0, 0, 0, { refl }),
    part("b", "partMirror", gap, 0, 180 + (tilt || 0), { refl })].concat(more || []));
}

// ----- This file's own waves -----

const mul = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
const over = (a, b) => {
  const size = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / size, im: (a.im * b.re - a.re * b.im) / size };
};

// A Gaussian beam where it crosses a plane: { size (its amplitude), y (its
// middle), turn (its angle), path, z and zR (how far behind its waist, its
// depth) }. Its field is N exp(i(k·path + gouy + k·turn·(y − y0)) − p((y − y0)² + up²)).
function wave(piece) {
  const square = piece.z * piece.z + piece.zR * piece.zR;
  const p = { re: K / 2 * piece.zR / square, im: -K / 2 * piece.z / square };
  return { N: piece.size * Math.sqrt(2 * p.re / Math.PI), p, y: piece.y, turn: piece.turn, phase: K * piece.path - Math.atan2(piece.z, piece.zR) };
}

// ∫∫ of one field times the other's conjugate, over the whole plane.
function overlap(a, b) {
  const A = { re: a.p.re + b.p.re, im: a.p.im - b.p.im };
  const B = { re: 2 * (a.p.re * a.y + b.p.re * b.y), im: 2 * (a.p.im * a.y - b.p.im * b.y) + K * (a.turn - b.turn) };
  const G = { re: -a.p.re * a.y ** 2 - b.p.re * b.y ** 2, im: -a.p.im * a.y ** 2 + b.p.im * b.y ** 2 - K * (a.turn * a.y - b.turn * b.y) + a.phase - b.phase };
  const E = over(mul(B, B), { re: 4 * A.re, im: 4 * A.im });
  const size = a.N * b.N * Math.exp(E.re + G.re);
  return mul({ re: size * Math.cos(E.im + G.im), im: size * Math.sin(E.im + G.im) }, over({ re: Math.PI, im: 0 }, A)).re;
}

function powerOf(pieces) {
  const waves = pieces.map(wave);
  let power = 0;
  waves.forEach((a, i) => {
    power += overlap(a, a);
    for (let j = 0; j < i; j++) power += 2 * overlap(a, waves[j]);
  });
  return power;
}

// Every round, followed by hand: what comes through and what comes back. The
// coatings are planes at x = 0 and, turned, through (gap, 0).
function everyRound({ refl, gap, tilt, zR, z }) {
  const normal = { x: -Math.cos((tilt || 0) * DEG), y: -Math.sin((tilt || 0) * DEG) };
  const through = [];
  const back = [{ size: -Math.sqrt(refl), y: 0, turn: 0, path: 0, zR, z }];
  let at = { x: 0, y: 0 };
  let dir = { x: 1, y: 0 };
  let path = 0;
  for (let size = 1; size > 1e-3; size *= refl) {
    const there = ((gap - at.x) * normal.x - at.y * normal.y) / (dir.x * normal.x + dir.y * normal.y);
    at = { x: at.x + there * dir.x, y: at.y + there * dir.y };
    path += there;
    if (Math.abs(at.y) > 12.7e-3) break;
    const onto = (gap - at.x) / dir.x;
    through.push({ size: size * (1 - refl), y: at.y + onto * dir.y, turn: Math.atan2(dir.y, dir.x), path: path + onto, zR, z: z + path });
    const head = dir.x * normal.x + dir.y * normal.y;
    dir = { x: dir.x - 2 * head * normal.x, y: dir.y - 2 * head * normal.y };
    const home = -at.x / dir.x;
    at = { x: 0, y: at.y + home * dir.y };
    path += home;
    if (Math.abs(at.y) > 12.7e-3) break;
    back.push({ size: size * (1 - refl) * Math.sqrt(refl), y: at.y, turn: Math.atan2(dir.y, -dir.x), path, zR, z: z + path });
    dir = { x: -dir.x, y: dir.y };
  }
  return { through: powerOf(through), back: powerOf(back) };
}

// The engine's beams beyond the mirrors, added by this file's integral.
function beyond(light, side) {
  const x = side > 0 ? GAP + 0.01 : -0.01;
  const out = light.segments.filter((one) => one.medium === "air" && (side > 0 ? one.dir.x > 0 && one.start.x > GAP + 4e-3 : one.dir.x < 0 && one.start.x < -4e-3));
  return powerOf(out.map((one) => {
    const onto = (x - one.start.x) / one.dir.x;
    const turned = one.jones[0][0];
    const phase = Math.atan2(turned.im, turned.re) + Math.atan2(one.factor.h.im, one.factor.h.re) + Math.atan2(one.factor.v.im, one.factor.v.re);
    const q = one.qStart.h;
    // The phase of the factors has the spreading up to here in it already.
    return { size: Math.hypot(turned.re, turned.im), y: one.start.y + onto * one.dir.y, turn: Math.atan2(one.dir.y, Math.abs(one.dir.x)),
      path: one.opl + onto + (phase + Math.atan2(q.re, -q.im)) / K, z: q.re + onto, zR: -q.im };
  }));
}

const zR = Math.PI * 0.5e-3 ** 2 / LAM;       // the laser's beam: 0.5 mm at its waist
// The gap that lets the most through, and gaps beside it: in halves of a wave.
const BEST = 0.8757;

test("two mirrors of 80 to 99 %: as much comes through and back as from a sum over every round, and together all that came in", () => {
  [[0.5, 0.997], [0.8, 0.991], [0.9, 0.971], [0.95, 0.916], [0.98, 0.766], [0.99, 0.610]].forEach(([refl, peak]) => {
    [0, 0.12 * (1 - refl), 0.5 * (1 - refl), 0.4].forEach((off) => {
      const gap = GAP + (BEST - off) * LAM / 2;
      const light = pair({ refl, gap });
      const mine = everyRound({ refl, gap, zR, z: -FRONT });
      const name = refl + ", " + off.toFixed(3) + " beside the peak";
      if (off === 0) assertClose(mine.through, peak, 0, name + ": the sum itself", 2e-3);
      assertClose(beyond(light, 1), mine.through, 0, name + ", through", 3e-3);
      assertClose(beyond(light, -1), mine.back, 0, name + ", back", 3e-3);
      assertClose(beyond(light, 1) + beyond(light, -1), 1, 0, name + ", together", 3e-3);
      assert.equal(light.flags.limited, false, name);
      assert.ok(light.segments.length < 260, name + ": " + light.segments.length + " segments");
    });
  });
});

test("a mirror turned by 0.02° or 0.1°: each round goes another way and the peak is gone, as in the sum", () => {
  [0.8, 0.95, 0.99].forEach((refl) => {
    [0.005, 0.02, 0.1].forEach((tilt) => {
      [0.2, BEST].forEach((half) => {
        const gap = GAP + half * LAM / 2;
        const light = pair({ refl, gap, tilt });
        const mine = everyRound({ refl, gap, tilt, zR, z: -FRONT });
        const name = refl + ", turned by " + tilt + "°";
        assertClose(beyond(light, 1), mine.through, 0, name + ", through", 2e-3);
        assertClose(beyond(light, -1), mine.back, 0, name + ", back", 2e-3);
        assert.ok(beyond(light, 1) + beyond(light, -1) < 1.001, name + ": no light from nowhere");
      });
    });
  });
});

test("the meter and the beams drawn say the same as the sum", () => {
  [0.9, 0.99].forEach((refl) => {
    [0, 0.3].forEach((off) => {
      const gap = GAP + (BEST - off) * LAM / 2;
      const light = pair({ refl, gap, more: [part("m", "meter", 0.1, 0)] });
      const all = light.segments[0].power;
      const mine = everyRound({ refl, gap, zR, z: -FRONT });
      assertClose(O.detect.meter({ hits: on(light, "m") }).power / all, mine.through, 0, refl + ", the meter", 3e-3);
      const ends = (kind) => O.detect.beams({ segments: light.segments }).filter((one) => light.segments[one.index].finish.kind === kind)
        .reduce((sum, one) => sum + one.power, 0) / all;
      assertClose(ends("detected"), mine.through, 0, refl + ", the beam through", 3e-3);
      assertClose(ends("into-laser"), mine.back, 0, refl + ", the beam back", 3e-3);
      // A laser's own light is counted the same way: here the laser called a ruby.
      const own = light.segments.map((one) => Object.assign({}, one, { sourceKind: "ruby" }));
      assertClose(O.trace.lightOut({ segments: own, id: "laser" }) / all, 1, 0, refl + ", light out", 3e-3);
    });
  });
});

test("light spreading from a focus: rings on the screen, as bright at each place as the sum over every round", () => {
  [0.8, 0.95].forEach((refl) => {
    const gap = GAP + 0.3 * LAM / 2;
    const screen = 0.06;
    const light = pair({ refl, gap, more: [part("lens", "lens", -0.1, 0, 0, { focal: 0.1 }), part("card", "screen", screen, 0, 0, { width: 0.1, height: 0.1 })] });
    const first = light.segments.find((one) => one.medium === "air" && Math.abs(one.start.x) < 1e-6 && one.dir.x > 0);
    const from = { z: first.qStart.h.re, zR: -first.qStart.h.im };
    const hits = on(light, "card");
    assert.ok(hits.length > 20, "many rounds: " + hits.length);
    const xs = Array.from({ length: 400 }, (_, i) => (i + 0.5) * 1e-5);
    const image = O.detect.image({ hits, grid: { xMin: 0, xMax: 4e-3, nx: 400, zMin: -5e-6, zMax: 5e-6, nz: 1 } });
    const arrives = first.power / (1 - refl);
    // From the first mirror's coating to the card; each plate shortens the
    // curved part of the way by its glass, L − L/n.
    const n = first.parent >= 0 ? light.segments[first.parent].n : 1;
    const way = screen - PLATE + PLATE / n;
    const mine = xs.map((x) => {
      let re = 0;
      let im = 0;
      for (let j = 0, size = 1 - refl; size > 1e-4; j++, size *= refl) {
        const one = wave({ size, y: 0, turn: 0, path: 2 * j * gap, zR: from.zR, z: from.z + way + 2 * j * gap });
        const field = one.N * Math.exp(-one.p.re * x * x);
        re += field * Math.cos(one.phase - one.p.im * x * x);
        im += field * Math.sin(one.phase - one.p.im * x * x);
      }
      return re * re + im * im;
    });
    const most = Math.max(...mine);
    const seen = image.layers[0].irradiance.map((one) => one / arrives);
    const turns = mine.filter((one, i) => i > 0 && i < 399 && one > mine[i - 1] && one > mine[i + 1]).length;
    assert.ok(turns >= 1, "a ring");
    seen.forEach((one, i) => assertClose(one / most, mine[i] / most, 0, refl + ", at " + (xs[i] * 1e3).toFixed(2) + " mm", 0.015));
  });
});

test("lamplight is not in step from round to round: powers add to (1 − R)/(1 + R), and none is made", () => {
  [0.5, 0.8, 0.95].forEach((refl) => {
    const size = 75e-3;
    const light = run([part("lamp", "lamp", FRONT, 0), part("a", "partMirror", 0, 0, 0, { refl, size }), part("b", "partMirror", GAP, 0, 180, { refl, size })]);
    const inAir = light.segments.filter((one) => one.medium === "air" && one.dir.x > 0 && one.sample < 10);
    const sum = (list) => list.reduce((all, one) => all + one.power, 0);
    const share = sum(inAir.filter((one) => one.start.x > GAP + 4e-3)) / sum(inAir.filter((one) => one.depth === 0));
    const all = (1 - refl) / (1 + refl);
    assert.ok(share < all * 1.002, refl + ": " + share);
    assert.ok(share > all * 0.94, refl + ", less only what runs off the edges: " + share);
  });
});

test("where rounds cannot be added up (a wave plate or a lens between) the light fades out: never more out than in", () => {
  const between = {
    quarterWave: [part("x", "quarterWave", GAP, 0, 0, { theta: 20 * DEG })],
    lens: [part("x", "lens", GAP, 0, 0, { focal: 0.1 })]
  };
  Object.keys(between).forEach((kind) => {
    [0.8, 0.95, 0.99].forEach((refl) => {
      [0, 0.25, 0.5, 0.75].forEach((half) => {
        const light = pair({ refl, gap: 2 * GAP + half * LAM / 2, more: between[kind] });
        const out = O.detect.beams({ segments: light.segments }).filter((one) => light.segments[one.index].finish.kind !== "optic")
          .reduce((sum, one) => sum + one.power * light.segments[one.index].finish.share, 0) / light.segments[0].power;
        assert.ok(out < 1.005, kind + ", " + refl + ": " + out);
      });
    });
  });
});

test("tables without two such mirrors are followed as before", () => {
  ["michelson", "prismSpectrum", "malus"].forEach((id) => {
    const light = run(O.setups.byId(id).parts);
    assert.ok(light.segments.every((one) => !one.rounds), id);
  });
});
