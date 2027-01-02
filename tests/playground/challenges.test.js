/* ============================================================================
   challenges.test.js — the challenges' goals (js/playground/engine/challenges.js).

   Each goal looks at the light only, so each is tried with different answers
   that must count, with near misses, and with the ways round it that must not
   count. Whole tables are traced, as the page does.

   Run: node --test
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadEngine, DEG } = require("./helpers.js");
const { ROOT } = require("../laser/helpers.js");

const E = loadEngine();
const bounds = E.setups.LIGHT_BOUNDS;
const mm = 1e-3;
const hole = (i) => (i + 0.5) * 0.025;

// A part on the hole (i, j), its angle in degrees.
function part(id, kind, i, j, angle, settings) {
  return { id, kind, x: hole(i), y: hole(j), angle: (angle || 0) * DEG, settings: settings || {} };
}

// What the page knows after a trace (page.js recompute).
function look(parts) {
  const lit = E.rods.light({ parts, bounds, loops: E.lasers.loops({ parts, bounds }) });
  const result = E.trace.run({ parts, bounds, rods: lit.forTrace });
  return {
    segments: result.segments, hits: result.hits, rods: lit.rods,
    light: E.detect.beams({ segments: result.segments })
  };
}

function done(id, parts) {
  return E.challenges.done(Object.assign({ id }, look(parts)));
}

// The challenge's own table without some parts, and with more.
function table(id, more, without) {
  return E.challenges.byId(id).parts.filter((one) => !(without || []).includes(one.id)).concat(more || []);
}

function counts(id, name, parts) {
  assert.equal(done(id, parts), true, id + " should count: " + name);
}

function countsNot(id, name, parts) {
  assert.equal(done(id, parts), false, id + " should not count: " + name);
}

const telescope = (first, second, at) => [
  part("one", "lens", -8, 0, 0, { focal: first }),
  Object.assign(part("two", "lens", -4, 0, 0, { focal: second }), { x: hole(-8) + at })
];

test("the eight challenges have their words, in both languages, and none is done as it starts", () => {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "playground.json"), "utf8"));
  const words = data.challenges.items;
  assert.deepEqual(words.map((one) => one.id), Array.from(E.challenges.LIST, (one) => one.id));
  assert.equal(words.length, 8);
  words.forEach((one) => ["name", "goal", "hint"].forEach((key) => {
    assert.ok(one[key].hy && one[key].en, one.id + " " + key);
  }));
  E.challenges.LIST.forEach((challenge) => {
    countsNot(challenge.id, "its starting table", challenge.parts);
    countsNot(challenge.id, "an empty table", []);
  });
});

test("the starting tables are ones the page can put down", () => {
  E.challenges.LIST.forEach((challenge) => {
    const ids = challenge.parts.map((one) => one.id);
    assert.equal(new Set(ids).size, ids.length);
    challenge.parts.forEach((one) => {
      assert.ok(E.parts.KINDS.includes(one.kind));
      [one.x, one.y].forEach((place) => assert.ok(Math.abs((place / 0.025 - 0.5) % 1) < 1e-9, challenge.id + " off the holes"));
    });
  });
});

test("an unknown challenge is refused", () => {
  assert.throws(() => done("nothing", []), /there is no challenge/);
});

test("corner: mirrors or a splitter turn the light; turning the laser does not", () => {
  counts("corner", "a mirror", table("corner", [part("m", "mirror", 2, 0, 135)]));
  counts("corner", "a mirror turned 1° off", table("corner", [part("m", "mirror", 2, 0, 136), part("meter", "meter", 2, 3, 90)], ["meter"]));
  counts("corner", "a beam splitter", table("corner", [part("m", "bsCube", 2, 0, 0)]));
  counts("corner", "a right-angle prism", table("corner", [part("m", "rightPrism", 2, 0)]));
  counts("corner", "three mirrors, by another way", table("corner", [
    part("m", "mirror", 2, 0, 135), part("n", "mirror", 2, 6, -45), part("o", "mirror", 8, 6, 135), part("meter", "meter", 8, 12, 90)
  ], ["meter"]));
  countsNot("corner", "the meter moved into the straight beam", table("corner", [part("meter", "meter", 2, 0)], ["meter"]));
  countsNot("corner", "the laser turned to the meter", table("corner", [part("laser", "hene", 2, -6, 90)], ["laser"]));
  countsNot("corner", "a corner of 80°", table("corner", [
    part("m", "mirror", 2, 0, 130),
    { id: "meter", kind: "meter", x: hole(2) + 0.1 * Math.cos(80 * DEG), y: hole(0) + 0.1 * Math.sin(80 * DEG), angle: 80 * DEG, settings: {} }
  ], ["meter"]));
  countsNot("corner", "a screen instead of the meter", table("corner", [part("m", "mirror", 2, 0, 135), part("card", "screen", 2, 5, 90)]));
});

test("halves: any way to split one beam evenly; two lasers are not one beam", () => {
  counts("halves", "a 50:50 cube", table("halves", [part("m", "bsCube", 0, 0)]));
  counts("halves", "a partly reflecting mirror at 50 %", table("halves", [part("m", "partMirror", 0, 0, 135, { refl: 0.5 })]));
  counts("halves", "a half-wave plate and a polarizing cube", table("halves", [
    part("w", "halfWave", -6, 0, 0, { theta: 23.5 * DEG }), part("m", "pbs", 0, 0)
  ]));
  countsNot("halves", "a mirror that reflects 60 %", table("halves", [part("m", "partMirror", 0, 0, 135, { refl: 0.6 })]));
  countsNot("halves", "a polarizing cube alone", table("halves", [part("m", "pbs", 0, 0)]));
  countsNot("halves", "a laser for each meter", table("halves", [part("laser2", "hene", 0, 3, 90)]));
  countsNot("halves", "60 and 40 %, the rest made up by a second laser", table("halves", [
    part("m", "partMirror", 0, 0, 135, { refl: 0.6 }),
    part("laser2", "hene", 10, 6, -90), part("nd", "nd", 10, 4, -90, { od: 0.7 }), part("n", "partMirror", 9, 0, 45, { refl: 0.1 })
  ]));
});

// Where the prism sends this colour: the piece of light that leaves the
// setup's prism towards the screen.
function colourAfter(parts, id, lam) {
  const segments = look(parts).segments;
  return segments.filter((one) => one.medium === "air" && Math.abs(one.lam - lam) < 1e-9 && one.parent !== -1 &&
    segments[one.parent].finish.partId === id && one.finish.partId === "card").sort((a, b) => b.power - a.power)[0];
}

test("green: a green glass, or a prism with a slit in the spectrum; a green laser is not white light", () => {
  counts("green", "a green filter, wide enough", table("green", [part("f", "colourFilter", 0, 0, 0, { colour: "green", size: 50 * mm })]));
  // The ready setup's spectrum, and a slit where its green is.
  const spectrum = E.setups.byId("prismSpectrum").parts;
  countsNot("green", "the whole spectrum", spectrum);
  const ray = colourAfter(spectrum, "prism", 530e-9);
  const along = 0.9 * ray.length;
  const slit = {
    id: "green", kind: "slit", x: ray.start.x + along * ray.dir.x, y: ray.start.y + along * ray.dir.y,
    angle: Math.atan2(ray.dir.y, ray.dir.x), settings: { width: 500e-6, size: 75 * mm }
  };
  counts("green", "a prism and a slit in its spectrum", spectrum.concat(slit));
  countsNot("green", "a red filter", table("green", [part("f", "colourFilter", 0, 0, 0, { colour: "red", size: 50 * mm })]));
  countsNot("green", "white light round a small filter", table("green", [part("f", "colourFilter", 0, 0, 0, { colour: "green" })]));
  countsNot("green", "a green laser", table("green", [part("g", "green", -14, 0)], ["lamp"]));
  countsNot("green", "a green laser over the lamp's light", table("green", [
    part("g", "green", 4, 6, -90), part("m", "mirror", 4, 0, 135)
  ]));
});

test("crossed: the light must go through both, and they must stay crossed", () => {
  counts("crossed", "a third polarizer between them", table("crossed", [part("p", "polarizer", -1, 0, 0, { theta: 40 * DEG })]));
  counts("crossed", "a half-wave plate", table("crossed", [part("p", "halfWave", -1, 0, 0, { theta: 45 * DEG })]));
  counts("crossed", "a quarter-wave plate", table("crossed", [part("p", "quarterWave", -1, 0, 0, { theta: 45 * DEG })]));
  countsNot("crossed", "the meter between them", table("crossed", [part("meter", "meter", 0, 0)], ["meter"]));
  countsNot("crossed", "mirrors round the second", table("crossed", [
    part("a", "mirror", -1, 0, 135), part("m", "mirror", -1, 6, -45), part("c", "mirror", 8, 6, -135), part("d", "mirror", 8, 0, 45)
  ]));
  countsNot("crossed", "the second turned to the first", table("crossed", [part("second", "polarizer", 4, 0, 0, { theta: 90 * DEG })], ["second"]));
  countsNot("crossed", "the second turned by 30°", table("crossed", [part("second", "polarizer", 4, 0, 0, { theta: 30 * DEG })], ["second"]));
  countsNot("crossed", "the second taken away", table("crossed", [], ["second"]));
  countsNot("crossed", "another laser behind them", table("crossed", [part("laser2", "green", 8, 0)]));
  countsNot("crossed", "the third after both", table("crossed", [part("p", "polarizer", 7, 0, 0, { theta: 45 * DEG })]));
  countsNot("crossed", "a strong laser's leak", table("crossed", [part("laser", "pumpGreen", -14, 0, 0, { on: true, power: 18 })], ["laser"]));
});

test("circle: a quarter-wave plate at 45° to the light; ellipses and mixtures are not circles", () => {
  counts("circle", "a quarter-wave plate at 45°", table("circle", [part("q", "quarterWave", 0, 0, 0, { theta: 45 * DEG })]));
  counts("circle", "at 42°, a hand's width off", table("circle", [part("q", "quarterWave", 0, 0, 0, { theta: 42 * DEG })]));
  counts("circle", "the light turned first, the plate straight", table("circle", [
    part("w", "halfWave", -6, 0, 0, { theta: 22.5 * DEG }), part("q", "quarterWave", 0, 0, 0, { theta: 0 })
  ]));
  countsNot("circle", "a plate at 30°", table("circle", [part("q", "quarterWave", 0, 0, 0, { theta: 30 * DEG })]));
  countsNot("circle", "a half-wave plate", table("circle", [part("q", "halfWave", 0, 0, 0, { theta: 45 * DEG })]));
  countsNot("circle", "the lamp's unpolarized light", table("circle", [part("lamp", "lamp", -14, 0)], ["laser"]));
  countsNot("circle", "circular light with plain light over it", table("circle", [
    part("q", "quarterWave", 0, 0, 0, { theta: 45 * DEG }), part("laser2", "hene", 4, 6, -90), part("m", "bsCube", 4, 0, 90)
  ]));
  countsNot("circle", "circular light and some of the laser's own light beside it", table("circle", [
    part("a", "partMirror", -6, 0, 135, { refl: 0.3 }), part("b", "mirror", -6, 2, -45),
    part("q", "quarterWave", 0, 0, 0, { theta: 45 * DEG }), part("card", "screen", 10, 0, 0, { width: 0.2 })
  ], ["card"]));
});

test("wider: two lenses either way; a beam that only spreads, or runs far, is not parallel and wider", () => {
  counts("wider", "a spreading lens, then a gathering one", table("wider", telescope(-0.05, 0.15, 0.1)));
  counts("wider", "two gathering lenses", table("wider", telescope(0.05, 0.15, 0.2)));
  counts("wider", "one lens 2 mm out of place", table("wider", telescope(-0.05, 0.15, 0.102)));
  const across = [
    part("a", "cylinderLens", -8, 0, 0, { focal: -0.05, curved: "across" }), part("b", "cylinderLens", -4, 0, 0, { focal: 0.15, curved: "across" })
  ];
  counts("wider", "cylindrical lenses, across and then up", table("wider", across.concat([
    part("c", "cylinderLens", 0, 0, 0, { focal: -0.05, curved: "up" }), part("d", "cylinderLens", 4, 0, 0, { focal: 0.15, curved: "up" })
  ])));
  countsNot("wider", "wider across only", table("wider", across));
  countsNot("wider", "one spreading lens", table("wider", [part("one", "lens", -8, 0, 0, { focal: -0.5 })]));
  [-0.025, -0.05, -0.1, -0.2, -0.3, 0.05, 0.1, 0.2].forEach((focal) => {
    for (let i = -6; i <= 13; i += 1) {
      countsNot("wider", "one lens of " + focal + ", the card at " + i, table("wider", [
        part("one", "lens", -8, 0, 0, { focal }), part("card", "screen", i, 0)
      ], ["card"]));
    }
  });
  countsNot("wider", "twice as wide", table("wider", telescope(-0.05, 0.1, 0.05)));
  countsNot("wider", "five times", table("wider", telescope(-0.05, 0.25, 0.2)));
  countsNot("wider", "one lens 2 cm out of place", table("wider", telescope(-0.05, 0.15, 0.12)));
  countsNot("wider", "the light run 2.4 m", table("wider", [{ id: "card", kind: "screen", x: 2.05, y: hole(0), angle: 0, settings: {} }], ["card"]));
  countsNot("wider", "a wider laser", table("wider", [part("laser", "green", -14, 0)], ["laser"]));
});

test("stripes: an interferometer, two slits, two tilted beams; spots side by side are not stripes", () => {
  counts("stripes", "two slits", table("stripes", [
    part("s", "slit", -14, 0, 0, { shape: "double", width: 30e-6, separation: 150e-6 })
  ]));
  counts("stripes", "the Michelson", E.setups.byId("michelson").parts);
  counts("stripes", "a Michelson with a tilted mirror and no lens", [
    part("laser", "green", -8, 0), part("cube", "bsCube", 0, 0), part("arm1", "mirror", 6, 0, 180.02),
    part("arm2", "mirror", 0, 6, -90), part("card", "screen", 0, -10, -90)
  ]);
  countsNot("stripes", "a single slit", table("stripes", [part("s", "slit", -14, 0, 0, { shape: "slit", width: 100e-6 })]));
  countsNot("stripes", "three lasers side by side", table("stripes", [
    { id: "l2", kind: "green", x: hole(-10), y: hole(0) + 0.05, angle: -4 * DEG, settings: {} },
    { id: "l3", kind: "green", x: hole(-10), y: hole(0) - 0.05, angle: 4 * DEG, settings: {} }
  ]));
  countsNot("stripes", "one arm blocked", E.setups.byId("michelson").parts.concat(part("block", "block", 0, 3, 90)));
  countsNot("stripes", "three spots of one laser", table("stripes", [
    part("a", "partMirror", -6, 0, 135, { refl: 0.33 }), part("m", "mirror", -6, 2, -45),
    part("c", "partMirror", -2, 0, -135, { refl: 0.5 }), part("d", "mirror", -2, -2, 45),
    part("card", "screen", 17, 0, 0, { width: 0.3 })
  ], ["card"]));
});

test("laser: any rod or tube that lases; a ready laser, or the glow alone, is not one you built", () => {
  const tube = [part("m", "mirror", -8, 0), part("o", "partMirror", 8, 0, 180, { refl: 0.98 })];
  counts("laser", "two mirrors round the tube", table("laser", tube));
  const setup = E.setups.byId("lasers").parts.filter((one) => ["diode", "yagMirror", "yag", "yagOutput", "yagMeter"].includes(one.id));
  counts("laser", "Nd:YAG instead", setup.map((one) => (one.id === "diode" ? Object.assign({}, one, { settings: { on: true } }) : one)));
  counts("laser", "a ruby rod with a flashlamp", [
    part("m", "mirror", -8, 0), part("rod", "ruby", 0, 0), part("o", "partMirror", 8, 0, 180), part("meter", "meter", 14, 0),
    { id: "lamp", kind: "flashlamp", x: hole(0), y: hole(0) + E.pumping.LAMP.nearest, angle: 0, settings: { on: true } }
  ]);
  countsNot("laser", "no output mirror", table("laser", tube.slice(0, 1)));
  countsNot("laser", "an output mirror that lets too much out", table("laser", [tube[0], part("o", "partMirror", 8, 0, 180, { refl: 0.9 })]));
  countsNot("laser", "a mirror turned by 1°", table("laser", [part("m", "mirror", -8, 0, 1), tube[1]]));
  countsNot("laser", "a ready laser through the tube", table("laser", [part("l", "hene", -14, 0)]));
  countsNot("laser", "a ready laser on the meter, the built one dark", table("laser", tube.slice(0, 1).concat(part("l", "green", 12, 0))));
  countsNot("laser", "the tube switched off", table("laser", tube).map((one) => (one.id === "tube" ? Object.assign({}, one, { settings: { on: false } }) : one)));
});

test("every goal answers for every ready setup, and only the setups that do it count", () => {
  const does = { michelson: ["stripes"], doubleSlit: ["stripes"], poisson: ["stripes"] };
  E.setups.LIST.forEach((setup) => {
    const seen = look(setup.parts);
    const counted = Array.from(E.challenges.LIST, (one) => one.id).filter((id) => E.challenges.done(Object.assign({ id }, seen)));
    assert.deepEqual(counted, does[setup.id] || [], setup.id);
  });
});
