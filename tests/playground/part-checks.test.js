/* ============================================================================
   part-checks.test.js — every part on the playground's table, checked by
   part-checks.js: its physics, its 3D model, and that light goes through it
   where it should and nowhere else (the owner's wish, 2026-12-31). A new
   part is checked as soon as it is in the engine's KINDS.

   And the checker is checked: it must catch the mistakes it is for.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const checks = require("./part-checks.js");
const { loadEngine } = require("./helpers.js");

let tools = null;
test.before(async () => { tools = await checks.load(); });

const problemsOf = (results) => results.flatMap((one) => one.problems.map((text) => one.id + ": " + text));

test("every part passes every check: listed, stands, metal, nothing, works, energy, waves", () => {
  for (const kind of tools.O.parts.KINDS) {
    const problems = problemsOf(checks.check(tools, kind));
    assert.equal(problems.length, 0, kind + "\n  " + problems.slice(0, 5).join("\n  "));
  }
});

// Mistakes that were really made, made again on purpose.
const failed = (results) => results.filter((one) => one.problems.length).map((one) => one.id);

test("the checker catches a mount light is drawn through: the plate splitter in a mirror's mount", () => {
  // The owner found it (2026-12-31): "light goes through it".
  const found = failed(checks.check(tools, "bsPlate", (kind, kit) => tools.models.buildPart("mirror", kit)));
  assert.ok(found.includes("metal"), "found: " + found);
});

test("the checker catches a laser whose light starts inside its own body, and a part drawn in the wrong place", () => {
  const moved = (by) => (kind, kit) => {
    const group = tools.models.buildPart(kind, kit);
    const outer = new tools.THREE.Group();
    group.position.x = by;
    outer.add(group);
    return outer;
  };
  assert.ok(failed(checks.check(tools, "green", moved(0.06))).includes("metal"), "a laser module 6 cm too far forward");
  assert.ok(failed(checks.check(tools, "screen", moved(0.02))).includes("nothing"), "a screen drawn 2 cm behind where light stops");
});

test("the checker catches a slit whose opening shows on one side only", () => {
  // The owner found it (2026-12-31): "its only on one side, on other its solid metal".
  const oneSided = (kind, kit) => {
    const group = tools.models.buildPart(kind, kit);
    const line = group.userData.handles.slitLine;
    line.position.x += 0.0008;             // on the foil's back only, as it was
    return group;
  };
  assert.ok(failed(checks.check(tools, "slit", oneSided)).includes("works"));
});

test("the checker catches a part it does not know: no model, no words", () => {
  assert.equal(failed(checks.check(tools, "newPart")).join(), "listed");
});

test("the checker catches a face that makes light, and one that breaks the waves", () => {
  const withMistake = (mistake) => Object.assign({}, tools, { O: loadEngine(mistake) });
  // The grating did this until 2026-12-31: its flat face reflected some of
  // the light and still let all of it through.
  const grating = withMistake({ file: "trace.js", from: 'if (face.type === "bare") through', to: 'if (face.type === "no") through' });
  assert.ok(failed(checks.check(grating, "grating")).includes("energy"), "a face that reflects light and lets all of it through");
  // A cube whose reflection is in step with the light straight through:
  // both outputs would be bright, light made from nothing.
  const cube = withMistake({ file: "polar.js", from: "var phase = C.of(0, 1);", to: "var phase = C.of(1);" });
  assert.ok(failed(checks.check(cube, "bsCube")).includes("waves"), "a splitter without its phase");
  // A one-way mirror that sends light from both sides out the same way with
  // the same polarization: nature has none, it would make light.
  const oneWay = withMistake({
    file: "polar.js", from: "turnsInto(alongFromFront, across)", to: "turnsInto(alongFromFront, along)"
  });
  assert.ok(failed(checks.check(oneWay, "oneWayMirror")).includes("waves"), "a one-way mirror without the turn");
});

test("the checker catches light that goes on through a mount's corner", () => {
  // Until 2026-12-31 a part counted as a flat disc from every side, so a
  // thin beam on a mount's corner went on as if the mount were not there.
  const flat = Object.assign({}, tools, {
    O: loadEngine({
      file: "trace.js",
      from: "var half = (to - from) / 2;",
      to: "var half = Math.max(1e-6, place.built.reach * Math.abs(arrived.dir.x * place.c + arrived.dir.y * place.s));"
    })
  });
  assert.ok(failed(checks.check(flat, "mirror")).includes("metal"));
});
