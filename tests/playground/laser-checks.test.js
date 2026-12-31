/* ============================================================================
   laser-checks.test.js — every part in a wide beam and between a laser's
   mirrors, anywhere and turned any way, checked by laser-checks.js (the
   owner's wish, 2026-12-31: a laser wherever a real table would have one,
   and code that checks it for every new part). A new part is checked as soon
   as it is in the engine's KINDS.

   And the checker is checked: it must catch the mistakes it is for.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { checkInLight } = require("./part-checks.js");
const { laserProblems, besideProblems } = require("./laser-checks.js");
const { loadEngine } = require("./helpers.js");

test("every part, on tables thrown together at random: a wide beam does what its thin beams do; a laser exactly when the light comes back strong enough", () => {
  const O = loadEngine();
  for (const kind of O.parts.KINDS) {
    const problems = checkInLight(O, kind).flatMap((one) => one.problems.map((text) => one.id + ": " + text));
    assert.equal(problems.length, 0, kind + "\n  " + problems.slice(0, 5).join("\n  "));
  }
});

test("the tables do compare lasers: enough of them have a way back for all of the rod's light", () => {
  const O = loadEngine();
  for (const kind of ["bsCube", "partMirror", "nd", "polarizer", "halfWave", "grating"]) {
    assert.ok(laserProblems(O, kind, {}, 6).compared > 0, kind);
  }
});

// Mistakes made on purpose, one piece of code each.
const lasersWrong = (mistake, kind) => laserProblems(loadEngine(mistake), kind, {}).problems.length > 0;

test("the checker catches a laser engine that forgets the polarization", () => {
  const mistake = { file: "lasers.js", from: "C.mul(wave, link.jones[a][b])", to: "C.mul(wave, link.jones[a][a])" };
  for (const kind of ["halfWave", "quarterWave", "polarizer"]) assert.ok(lasersWrong(mistake, kind), kind);
});

test("the checker catches a laser engine that only knows \"good\" ways back: a splitter in between and it gives up", () => {
  const mistake = { file: "lasers.js", from: "strongest(way.jones) > FAINT;", to: "strongest(way.jones) > 0.5;" };
  for (const kind of ["bsCube", "bsPlate"]) assert.ok(lasersWrong(mistake, kind), kind);
});

test("the checker catches a wide beam that only does what its middle does", () => {
  const O = loadEngine({ file: "trace.js", from: "var narrow = 1.6 * w.h;", to: "var narrow = 0;" });
  assert.ok(besideProblems(O, "bsCube", {}).length > 0);
  assert.ok(besideProblems(O, "prism", {}).length > 0);
});
