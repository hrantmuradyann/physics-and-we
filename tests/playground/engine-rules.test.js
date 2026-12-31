/* The optics playground's engine keeps the laser engine's rules (CLAUDE.md,
   "Engine rules"): plain scripts, no page, network, clock, timers or random
   numbers, one global, frozen objects. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ENGINE_DIR, ENGINE_FILES, loadEngineWithSandbox, forbiddenWordsIn } = require("./helpers.js");

test("every playground engine file is in the load list in tests/playground/helpers.js", () => {
  const onDisk = fs.readdirSync(ENGINE_DIR).filter((name) => name.endsWith(".js")).sort();
  assert.deepEqual(onDisk, ENGINE_FILES.slice().sort());
});

test("each file is a plain script that adds to OpticsEngine, and touches no page, clock or random numbers", () => {
  for (const file of ENGINE_FILES) {
    const code = fs.readFileSync(path.join(ENGINE_DIR, file), "utf8");
    assert.match(code, /\(function \(root\) \{/, file + " is wrapped as the laser engine's files are");
    assert.match(code, /var O = root\.OpticsEngine = root\.OpticsEngine \|\| \{\};/, file);
    assert.doesNotMatch(code, /^\s*(import|export)\b/m, file + " is not a module");
    const found = forbiddenWordsIn(code);
    assert.deepEqual(found, [], file + " uses " + found.join(", "));
  }
});

test("the engine adds one global, OpticsEngine (next to the laser's LaserEngine), and its parts are frozen", () => {
  const { engine, sandbox } = loadEngineWithSandbox();
  assert.deepEqual(Object.keys(sandbox).sort(), ["LaserEngine", "OpticsEngine"]);
  for (const name of ["complex", "glass", "gauss", "polar", "surfaces", "media", "pumping", "sources", "parts", "trace", "detect", "waves", "lasers", "rods", "setups"]) {
    assert.ok(engine[name], name + " is there");
    assert.ok(Object.isFrozen(engine[name]), name + " is frozen");
  }
  assert.ok(Object.isFrozen(engine.glass.NAMES));
});
