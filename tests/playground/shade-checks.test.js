/* ============================================================================
   shade-checks.test.js — behind every part it is dark, and nowhere else, in a
   lamp's light and in two wide lasers', from every side, checked by
   shade-checks.js (the owner, 2027-01-02: "if there is some part, light doesnt
   go through it ... try this for every single part, with different light
   angles"). A new part is checked as soon as it is in the engine's KINDS.
   Every setting of every part: node tests/playground/part-checks.js

   And the checker is checked: it must catch the mistakes it is for.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const checks = require("./part-checks.js");
const { jumpProblems } = require("./shade-checks.js");
const { loadEngine } = require("./helpers.js");

let tools = null;
test.before(async () => { tools = await checks.load(); });

const problemsOf = (given, kind, options) => checks.checkShade(given, kind, Object.assign({ settings: [{}], turns: 5 }, options))[0].problems;
const withMistake = (mistake) => Object.assign({}, tools, { O: loadEngine(mistake) });

test("every part, from five sides, in three kinds of wide light: dark behind its metal, its clamps and its post, and nowhere else", () => {
  for (const kind of tools.O.parts.KINDS) {
    const problems = problemsOf(tools, kind);
    assert.equal(problems.length, 0, kind + "\n  " + problems.slice(0, 5).join("\n  "));
  }
});

// The bare glass takes long; a few of its places are in shade-checks' others.
test("moved and turned in small steps, no part lets light past it all of a sudden", () => {
  const slow = ["prism", "rightPrism", "glassBlock"];
  for (const kind of tools.O.parts.KINDS.filter((one) => !slow.includes(one))) {
    const problems = jumpProblems(tools.O, kind, {});
    assert.equal(problems.length, 0, kind + "\n  " + problems.slice(0, 5).join("\n  "));
  }
});

test("the checker catches a mirror that stops casting its shadow when the light's middle is in the slot of its mount", () => {
  const O = loadEngine({ file: "trace.js", from: "return [1, 0.8, 0.6, 0.4, 0.2, -0.2, -0.4, -0.6, -0.8, -1].map", to: "return [1, -1].map" });
  assert.ok(jumpProblems(O, "mirror", {}).length > 0);
});

test("the biggest of the parts that come in sizes too", () => {
  for (const [kind, size] of [["mirror", 0.075], ["bsPlate", 0.075], ["polarizer", 0.05], ["nd", 0.075]]) {
    const problems = problemsOf(tools, kind, { settings: [{ size }], turns: 4 });
    assert.equal(problems.length, 0, kind + "\n  " + problems.slice(0, 5).join("\n  "));
  }
});

test("the checker catches what the owner saw: light that goes on behind a part as if it were not there", () => {
  // The beam past a part without the part's shadow in it.
  const noShadow = withMistake({ file: "trace.js", from: "return { shadows: shadows, lit: lit };", to: "return { shadows: arrived.shadows, lit: arrived.lit };" });
  for (const kind of ["mirror", "block", "faraday", "camera"]) assert.ok(problemsOf(noShadow, kind).length > 0, kind);
});

test("the checker catches a part without its post, a square mount taken as round, and a shadow without a part", () => {
  const noPosts = withMistake({ file: "outlines.js", from: "rest = rest.concat(post(deep * u, up));", to: "" });
  assert.ok(problemsOf(noPosts, "block").some((text) => /behind its metal/.test(text)));
  const round = withMistake({ file: "parts.js", from: 'var SQUARE = ["mirror", ', to: "var SQUARE = [" });
  assert.ok(problemsOf(round, "mirror", { settings: [{ size: 0.075 }] }).some((text) => /behind its metal/.test(text)));
  // The engine's 1-inch lens, and a model of another part, smaller than it.
  const smaller = problemsOf(tools, "lens", { build: (kind, kit) => tools.models.buildPart("violet", kit) });
  assert.ok(smaller.some((text) => /nothing in front of it/.test(text)));
});
