/* ============================================================================
   engine-rules.test.js — checks the rules every engine file must keep.

   The engine is pure physics: it must run the same in a browser and in this
   test, so it may not touch the page, the clock, timers or random numbers.
   If one of these fails, the fix is to move that code to js/laser/ui/ or
   js/laser/page.js.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ENGINE_DIR, ENGINE_FILES, loadEngineWithSandbox, forbiddenWordsIn } = require("./helpers.js");

test("the rules check itself: catches what it should, allows what it should", () => {
  assert.deepEqual(forbiddenWordsIn("var x = brewsterWindowLoss(theta);"), []);
  assert.deepEqual(forbiddenWordsIn("// window is only mentioned here\nvar a = 1;"), []);
  assert.deepEqual(forbiddenWordsIn("/* uses document */ var a = 1;"), []);
  assert.equal(forbiddenWordsIn("var t = Date();").length, 1);
  assert.equal(forbiddenWordsIn("globalThis.document.title = 1;").length, 2);
  assert.equal(forbiddenWordsIn('var u = "http://x"; window.y = 1;').length, 1);
  assert.equal(forbiddenWordsIn("fetch ('data.json');").length, 1);
  // Words inside strings are text, not code.
  assert.deepEqual(forbiddenWordsIn('throw new Error("loss at the Brewster window");'), []);
  assert.deepEqual(forbiddenWordsIn("var label = 'waist location';"), []);
  assert.deepEqual(forbiddenWordsIn('var s = "say \\"window\\" twice"; var t = 1;'), []);
  assert.equal(forbiddenWordsIn('var s = "a"; self.x = 1;').length, 1);
});

test("every engine file is in the load list in tests/laser/helpers.js", () => {
  const onDisk = fs.readdirSync(ENGINE_DIR).filter((name) => name.endsWith(".js")).sort();
  assert.deepEqual(onDisk, ENGINE_FILES.slice().sort());
});

test("engine files do not touch the page, the network, the clock, timers or random numbers", () => {
  for (const file of ENGINE_FILES) {
    const found = forbiddenWordsIn(fs.readFileSync(path.join(ENGINE_DIR, file), "utf8"));
    assert.deepEqual(found, [], file + " uses " + found.join(", "));
  }
});

test("the engine adds exactly one global, LaserEngine", () => {
  const { sandbox } = loadEngineWithSandbox();
  assert.deepEqual(Object.keys(sandbox), ["LaserEngine"]);
});

// index.html's load order (engine, then UI, then page.js) is checked in
// site-files.test.js.
