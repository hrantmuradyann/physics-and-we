/* ============================================================================
   helpers.js — shared by every laser-engine test.

   The engine files in js/laser/engine/ are ordinary browser scripts (no
   modules, no build step). To test them in Node we run the very same files
   inside an empty sandbox with Node's built-in "vm" module, and read back the
   LaserEngine object they create. No npm packages are needed.

   Run every test from the top folder of the project:   node --test
   ========================================================================== */
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const REAL_ROOT = path.join(__dirname, "..", "..");

// Normally the tests read the real project. tests/laser/mutation-check.js
// points them at a copy with one deliberate mistake in it, to prove the tests
// notice that mistake: it sets LASER_TEST_ROOT to the copy and
// LASER_MUTATION_CHECK=1. LASER_TEST_ROOT on its own — for example left over
// in a terminal — would quietly test an old copy instead of the real files,
// so it stops the tests with an error instead.
function chooseRoot() {
  const override = process.env.LASER_TEST_ROOT;
  if (!override) return REAL_ROOT;
  if (process.env.LASER_MUTATION_CHECK !== "1") {
    throw new Error("LASER_TEST_ROOT is set to " + override + ". It is only for " +
      "tests/laser/mutation-check.js; unset it (unset LASER_TEST_ROOT) to test the real files.");
  }
  return override;
}

const ROOT = chooseRoot();
const ENGINE_DIR = path.join(ROOT, "js", "laser", "engine");

// The order the files must load in. A file that uses another one comes after
// it. index.html must load them in this same order — engine-rules.test.js
// checks that as soon as index.html loads any of them.
const ENGINE_FILES = [
  "check.js",
  "constants.js",
  "spectrum.js",
  "media.js",
  "cavity.js",
  "ode.js",
  "rates.js",
  "pumps.js",
  "qswitch.js",
  "optics.js",
  "harmonic.js",
  "bench.js"
];

// The drawing and page files (js/laser/ui/), in the order index.html loads
// them: after the engine, before js/laser/page.js, which comes last. Each
// one only defines functions when it loads, so the order among them does
// not matter yet; it is listed once here so the index.html test can check
// that every file on disk is loaded (site-files.test.js).
const UI_FILES = [
  "loop.js",
  "format.js",
  "axis.js",
  "history.js",
  "materials.js",
  "draw-bench.js",
  "draw-plots.js",
  "draw-photons.js",
  "draw-atoms.js",
  "draw-stability.js"
];

// Loads the engine into a fresh, empty sandbox and returns
// { engine: the LaserEngine object, sandbox: the sandbox's global object }.
function loadEngineWithSandbox() {
  const sandbox = {};
  vm.createContext(sandbox);
  for (const file of ENGINE_FILES) {
    const fullPath = path.join(ENGINE_DIR, file);
    const code = fs.readFileSync(fullPath, "utf8");
    vm.runInContext(code, sandbox, { filename: fullPath });
  }
  return { engine: sandbox.LaserEngine, sandbox: sandbox };
}

// Most tests only need the engine itself.
function loadEngine() {
  return loadEngineWithSandbox().engine;
}

// Arrays and objects made inside the sandbox have the sandbox's own Array and
// Object, so assert.deepEqual calls them different from the same values typed
// in a test. structuredClone copies them into ordinary Node values. Unlike a
// copy through JSON, it keeps NaN, Infinity and undefined as they are, so a
// broken number cannot hide as null.
function plain(value) {
  return structuredClone(value);
}

// Freezes an object and everything inside it, and returns it. Engine
// functions must never change their inputs; a test that passes them a
// deep-frozen input makes any such change throw an error (engine files run
// in strict mode). It goes inside objects that are already frozen at the top,
// because Object.freeze alone only freezes the top level.
// Typed arrays (Float64Array, ...) cannot be frozen at all, so they are
// refused: engine inputs and outputs must be plain arrays.
function deepFreeze(value, seen) {
  if (value === null || typeof value !== "object") return value;
  if (ArrayBuffer.isView(value)) {
    throw new TypeError("deepFreeze: a typed array (" + value.constructor.name + ") cannot be " +
      "frozen. Engine inputs and outputs must be plain arrays (CLAUDE.md, engine rules).");
  }
  const visited = seen || new Set();
  if (visited.has(value)) return value;     // already done (or a loop back to it)
  visited.add(value);
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key], visited);
  return value;
}

// Passes when actual is close to expected:
//   |actual − expected| ≤ relTol·|expected|   (relTol 0.01 = 1 %)
//   or ≤ absTol, if given — needed when expected is exactly 0, because no
//   relative tolerance can work there.
// Fails on NaN or Infinity, whatever the tolerances.
function assertClose(actual, expected, relTol, message, absTol) {
  const label = message || "value";
  assert.ok(typeof actual === "number" && Number.isFinite(actual),
    label + ": expected a finite number, got " + actual);
  const allowed = Math.max(relTol * Math.abs(expected), absTol || 0);
  const error = Math.abs(actual - expected);
  assert.ok(
    error <= allowed,
    label + ": expected " + expected + " ± " + allowed + ", got " + actual +
      " (off by " + error + ")"
  );
}

// A mirror's curvature 1/R as optics.js takes it: positive for a concave
// mirror, negative for a convex one, 0 for a flat one (D9). Written here,
// not taken from bench.js, so the tests check bench.js against it.
function mirrorCurvature(shape, radius) {
  if (shape === "concave") return 1 / radius;
  if (shape === "convex") return -1 / radius;
  if (shape === "flat") return 0;
  throw new Error("mirrorCurvature: unknown shape " + shape);
}

// The power 1/f (m⁻¹) of a bench config's thermal lens (docs/laser-physics.md
// §8.7, stage 13c), written out here: a steady pump (diodes, a pump laser)
// on a medium with K and dn/dT heats the rod with (1 − η·λ_p/λ_l)·P_abs over
// the pumped area A, and 1/f = P_h·(dn/dT)/(K·A). 0 for every other bench.
function thermalLens(engine, config) {
  if (config.pump !== "diode" && config.pump !== "laser") return 0;
  const medium = engine.media.get(config.medium);
  if (medium.thermalK === null) return 0;
  const heat = config.pumpPower * (1 - config.eta * config.pumpLam / medium.lam);
  return heat * medium.dndT / (medium.thermalK * config.area);
}

// α_i with a bench config's mirrors' loss spread over the rod
// (docs/laser-physics.md §7.7): α_i + γ_m/l_g, from optics.resonator of
// the config's mirrors (with its thermal lens).
function alphaWithMirrors(engine, config) {
  const medium = engine.media.get(config.medium);
  const mirrors = engine.optics.resonator({
    L: config.L, l_g: config.l_g, n: medium.n,
    c1: mirrorCurvature(config.mirror1, config.Rc1), c2: mirrorCurvature(config.mirror2, config.Rc2),
    lens: thermalLens(engine, config), lam: medium.lam, aperture: config.aperture
  });
  return config.alpha_i + mirrors.gamma / config.l_g;
}

// ----- The engine rules (engine-rules.test.js; the playground's engine too) -----

// Removes /* ... */ and // ... comments AND the text inside strings, so a
// comment or an error message that mentions one of the forbidden words
// ("Brewster window", "waist location") is not mistaken for code that uses
// it. The quote marks stay, so the code around them is unchanged. It walks
// the code one character at a time, so a "//" inside a string ("http://...")
// is not taken for a comment. Limitation: it does not understand
// regular-expression literals — the engine has none; if one is ever added
// and contains a quote or "//", check this function still reads it right.
function withoutCommentsOrStrings(code) {
  let out = "";
  let quote = null;        // the quote character while inside a string
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (quote) {
      if (ch === "\\") {               // an escaped character: skip both
        i += 2;
        continue;
      }
      if (ch === quote) {               // the closing quote stays
        out += ch;
        quote = null;
      }
      i += 1;
    } else if (ch === "/" && next === "*") {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
      out += " ";
    } else if (ch === "/" && next === "/") {
      const end = code.indexOf("\n", i);
      i = end === -1 ? code.length : end;
    } else {
      if (ch === '"' || ch === "'" || ch === "`") quote = ch;
      out += ch;
      i += 1;
    }
  }
  return out;
}

// Whole words only (\b), so a physics name such as brewsterWindowLoss is fine
// but window, window.x or Date() are not.
const FORBIDDEN = [
  /\bwindow\b/,          // the page
  /\bdocument\b/,
  /\bself\b/,
  /\bglobalThis\b/,
  /\bnavigator\b/,
  /\blocation\b/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bfetch\b/,           // the network
  /\bXMLHttpRequest\b/,
  /\bDate\b/,            // the clock
  /\bperformance\b/,
  /\bsetTimeout\b/,      // timers
  /\bsetInterval\b/,
  /\brequestAnimationFrame\b/,
  /\bMath\.random\b/     // random numbers
];

// The forbidden words found in one piece of code, comments ignored.
function forbiddenWordsIn(code) {
  const bare = withoutCommentsOrStrings(code);
  return FORBIDDEN.filter((pattern) => pattern.test(bare)).map((pattern) => pattern.source);
}

module.exports = {
  forbiddenWordsIn,
  mirrorCurvature,
  thermalLens,
  alphaWithMirrors,
  REAL_ROOT,
  ROOT,
  ENGINE_DIR,
  ENGINE_FILES,
  UI_FILES,
  loadEngine,
  loadEngineWithSandbox,
  plain,
  deepFreeze,
  assertClose
};
