/* ============================================================================
   helpers.js — shared by the optics playground's engine tests.

   The engine files in js/playground/engine/ are plain browser scripts, like
   the laser's. They use LaserEngine.check (js/laser/engine/check.js, loaded
   on every page before them), so the sandbox loads that first, then the
   playground's files in ENGINE_FILES order, and hands back OpticsEngine.

   plain, deepFreeze and assertClose are the laser tests' own
   (tests/laser/helpers.js).
   ========================================================================== */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const laser = require("../laser/helpers.js");

const ENGINE_DIR = path.join(laser.ROOT, "js", "playground", "engine");
const CHECK_FILE = path.join(laser.ENGINE_DIR, "check.js");

// The load order: a file that uses another comes after it.
const ENGINE_FILES = [
  "complex.js",
  "glass.js",
  "gauss.js",
  "polar.js",
  "surfaces.js",
  "sources.js",
  "parts.js",
  "trace.js",
  "detect.js",
  "setups.js"
];

// mistake (optional): { file, from, to }, one piece of code changed on the
// way in, to see that a check catches it.
function loadEngineWithSandbox(mistake) {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(CHECK_FILE, "utf8"), sandbox, { filename: CHECK_FILE });
  for (const file of ENGINE_FILES) {
    const fullPath = path.join(ENGINE_DIR, file);
    let code = fs.readFileSync(fullPath, "utf8");
    if (mistake && mistake.file === file) {
      if (!code.includes(mistake.from)) throw new Error(file + " does not have " + mistake.from);
      code = code.replace(mistake.from, mistake.to);
    }
    vm.runInContext(code, sandbox, { filename: fullPath });
  }
  return { engine: sandbox.OpticsEngine, sandbox: sandbox };
}

function loadEngine(mistake) {
  return loadEngineWithSandbox(mistake).engine;
}

const DEG = Math.PI / 180;

module.exports = {
  ENGINE_DIR,
  ENGINE_FILES,
  DEG,
  loadEngine,
  loadEngineWithSandbox,
  forbiddenWordsIn: laser.forbiddenWordsIn,
  plain: laser.plain,
  deepFreeze: laser.deepFreeze,
  assertClose: laser.assertClose
};
