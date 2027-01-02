// The optics playground's page files (stage P1, docs/playground-plan.md):
// the route, the banner, the words, the scripts, the vendored three.js.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const readJSON = (file) => JSON.parse(read(file));
const noComments = (html) => html.replace(/<!--[\s\S]*?-->/g, "");

function valueAt(source, key) {
  return key.split(".").reduce((value, part) => (value == null ? undefined : value[part]), source);
}

test("data/site.json: the playground route is there, hidden, named in both languages", () => {
  const entries = readJSON("data/site.json").nav.filter((entry) => entry.route === "playground");
  assert.equal(entries.length, 1);
  assert.equal(entries[0].hidden, true);
  for (const lang of ["hy", "en"]) assert.ok(entries[0].label[lang].trim());
});

test("sections/labs.html: one banner leads to the playground, from a list in data/labs.json", () => {
  const html = noComments(read("sections/labs.html"));
  const links = html.match(/<a\b[^>]*data-goto="playground"[^>]*>/g) || [];
  assert.equal(links.length, 1);
  assert.match(links[0], /\shref="\?view=playground"/);
  assert.match(html, /data-list="playground\.items"/);
  const items = readJSON("data/labs.json").playground.items;
  assert.equal(items.length, 1);
  for (const lang of ["hy", "en"]) assert.ok(items[0].title[lang].trim());
  assert.ok(fs.existsSync(path.join(ROOT, "images/playground-banner.svg")));
});

test("sections/playground.html: every word it asks for is in data/playground.json, in both languages", () => {
  const html = noComments(read("sections/playground.html"));
  const data = readJSON("data/playground.json");
  // Keys outside the lists, and the keys inside each list's items.
  const outside = html.replace(/<template>[\s\S]*?<\/template>/g, "");
  const keys = Array.from(outside.matchAll(/data-text="([^"]+)"/g), (m) => m[1]);
  assert.ok(keys.length > 5);
  for (const key of keys) {
    const value = valueAt(data, key);
    for (const lang of ["hy", "en"]) assert.ok(value && String(value[lang] || "").trim(), key + "." + lang);
  }
  for (const group of data.parts.groups) {
    for (const lang of ["hy", "en"]) assert.ok(group.title[lang].trim());
    for (const item of group.items) for (const lang of ["hy", "en"]) assert.ok(item.name[lang].trim());
  }
  for (const group of data.setups.groups) for (const lang of ["hy", "en"]) assert.ok(group.title[lang].trim());
  for (const item of data.setups.groups.flatMap((group) => group.items)) for (const key of ["name", "try"]) for (const lang of ["hy", "en"]) assert.ok(item[key][lang].trim(), item.id + "." + key);
  // The words page.js writes into the card.
  for (const group of ["controls", "help", "readouts", "meeting", "laser"]) {
    for (const [key, value] of Object.entries(data[group])) {
      if (key === "_readme") continue;
      for (const lang of ["hy", "en"]) assert.ok(value[lang] && value[lang].trim(), group + "." + key + "." + lang);
    }
  }
  const page = read("js/playground/page.js");
  for (const key of Array.from(page.matchAll(/word: "([^"]+)"/g), (m) => m[1])) assert.ok(data.controls[key], "controls." + key);
  for (const key of Array.from(page.matchAll(/says\("([a-zA-Z]+)"\)/g), (m) => m[1])) assert.ok(data.readouts[key], "readouts." + key);
  const meetings = Array.from(page.matchAll(/says = "([a-zA-Z]+)"/g), (m) => m[1]);
  assert.ok(meetings.length >= 7);
  for (const key of meetings.concat("path", "contrast")) assert.ok(data.meeting[key], "meeting." + key);
  const verdicts = Array.from(page.matchAll(/verdict = "([a-zA-Z]+)"/g), (m) => m[1]);
  assert.ok(verdicts.length >= 5);
  for (const key of verdicts) for (const lang of ["hy", "en"]) assert.ok(data.doubling[key] && data.doubling[key][lang].trim(), "doubling." + key + "." + lang);
  assert.ok(data.readouts.screenPicture.hy.includes("{width}") && data.readouts.screenPicture.en.includes("{width}"));
  // The board's messages (stage P9).
  const messages = Array.from(page.matchAll(/say\([a-zA-Z.]+, "([a-zA-Z]+)"\)/g), (m) => m[1]);
  assert.ok(messages.length >= 3);
  for (const key of messages) for (const lang of ["hy", "en"]) assert.ok(data.notes[key] && data.notes[key][lang].trim(), "notes." + key + "." + lang);
  // What page.js needs.
  for (const name of ["data-playground-canvas", "data-playground-eye", "data-playground-eye-name=\"top\"", "data-playground-eye-name=\"angled\"", "data-playground-hint=\"top\"", "data-playground-status=\"failed\"", "data-playground-part", "data-playground-picture", "data-playground-part-text", "data-playground-inspect", "data-playground-inspect-close", "data-playground-inspect-name", "data-playground-inspect-place", "data-playground-inspect-text", "data-playground-setup", "data-playground-setup-try", "data-playground-try", "data-playground-remove", "data-playground-undo", "data-playground-clear", "data-playground-empty", "data-playground-message", "data-playground-turn-on", "data-playground-shoot-word", "data-playground-controls", "data-playground-readouts", "data-playground-meeting", "data-playground-overexposed", "data-playground-figure", "data-playground-figure-canvas", "data-playground-figure-caption", "data-playground-board-note=\"leaves\"", "data-playground-board-note=\"intoLaser\"", "data-playground-board-note=\"mirrorBack\"", "data-playground-search", "data-playground-search-none", "data-playground-scale", "data-playground-polarization", "data-playground-polarization-note", "data-playground-beam", "data-playground-dark", "data-playground-redo", "data-playground-ruler", "data-playground-ruler-note", "data-playground-save", "data-playground-link", "data-playground-link-box", "data-playground-link-field", "data-playground-link-close", "data-playground-duplicate", "data-playground-challenge", "data-playground-challenge-body", "data-playground-challenge-tick", "data-playground-challenge-done", "data-playground-challenge-count", "data-playground-challenge-again", "data-playground-challenge-close", "data-playground-challenge-lead", "data-playground-aim", "data-playground-aim-row", "data-playground-aim-note", "data-playground-aim-cancel", "data-playground-sound", "data-playground-keys", "data-playground-keys-box", "data-playground-keys-close", "data-playground-more"]) {
    assert.ok(html.includes(name), name);
  }
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.doesNotMatch(html, /<script\b/i);
});

test("index.html: the stylesheet, the import map and page.js; three.js is not loaded up front", () => {
  const html = noComments(read("index.html"));
  assert.match(html, /<link rel="stylesheet" href="css\/playground\.css">/);
  assert.ok(html.indexOf("css/playground.css") < html.indexOf("css/design.css"), "before design.css, which is linked last");
  const map = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(map, "an import map");
  const imports = JSON.parse(map[1]).imports;
  assert.equal(imports.three, "/vendor/three/three.module.js");
  assert.equal(imports["three/addons/"], "/vendor/three/addons/");
  assert.ok(html.indexOf("importmap") < html.indexOf("js/playground/page.js"));
  assert.match(html, /<script src="js\/playground\/page\.js"><\/script>/);
  assert.doesNotMatch(html, /<script[^>]*vendor\/three/);
});

test("index.html: the playground's engine, in ENGINE_FILES' order, after the laser's engine and before page.js", () => {
  const html = noComments(read("index.html"));
  const { ENGINE_FILES } = require("./helpers.js");
  const found = Array.from(html.matchAll(/<script src="js\/playground\/engine\/([^"]+)"><\/script>/g), (m) => m[1]);
  assert.deepEqual(found, ENGINE_FILES);
  assert.ok(html.lastIndexOf("js/laser/engine/") < html.indexOf("js/playground/engine/"));
  assert.ok(html.lastIndexOf("js/playground/engine/") < html.indexOf("js/playground/page.js"));
});

test("vendor/three: the files listed in its README, with their sha256", () => {
  const readme = read("vendor/three/README.md");
  const listed = Array.from(readme.matchAll(/`([^`]+\.js)` ([0-9a-f]{64})/g));
  assert.equal(listed.length, 4);
  for (const [, file, sum] of listed) {
    const bytes = fs.readFileSync(path.join(ROOT, "vendor/three", file));
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), sum, file);
  }
  assert.ok(fs.existsSync(path.join(ROOT, "vendor/three/LICENSE")));
});

test("css/playground.css: theme variables only, no colour written out", () => {
  const css = read("css/playground.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(css, /\b(rgba?|hsla?)\(/);
});

test("js/playground: page.js loads the scene only when the page is shown; colours only in finishes.js", () => {
  const page = read("js/playground/page.js");
  assert.match(page, /import\(SCENE_URL\)/);
  // The one import() sits in loadModule, called from startScene, called on view:shown
  // (and on a rebuild while the page is on screen), never on a hidden build.
  assert.match(page, /if \(shown\) \{\s*pinBelowHeader\(current\.container\);\s*startScene\(current\)/);
  const scene = read("js/playground/ui/scene.js");
  assert.match(scene, /forceContextLoss\(\)/, "a rebuild frees its WebGL context");
  assert.match(scene, /renderer\.dispose\(\)/);
  assert.doesNotMatch(page, /#[0-9a-fA-F]{3,8}\b/);
  for (const file of fs.readdirSync(path.join(ROOT, "js/playground/ui")).filter((name) => name !== "finishes.js" && name !== "light.js")) {
    assert.doesNotMatch(read("js/playground/ui/" + file), /["']#[0-9a-fA-F]{3,8}["']/, file + " takes its colours from finishes.js");
  }
  assert.match(read("js/playground/ui/finishes.js"), /#[0-9a-fA-F]{6}/);
});

test("data/playground.json: every part has an id that js/playground/ui/models.js builds, and words in both languages", () => {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data/playground.json"), "utf8"));
  const models = fs.readFileSync(path.join(ROOT, "js/playground/ui/models.js"), "utf8");
  const listed = models.match(/PART_IDS = Object\.freeze\(\[([^\]]*)\]/)[1].match(/"([^"]+)"/g).map((q) => q.slice(1, -1));
  // The newer parts are in two files of their own, each listed by its builder.
  const more = ["light", "glass"].map((name) => read("js/playground/ui/models-" + name + ".js")).join("\n");
  for (const found of more.matchAll(/\n  (\w+): function \(kit\)/g)) listed.push(found[1]);
  const ids = [];
  for (const group of data.parts.groups) {
    for (const item of group.items) {
      ids.push(item.id);
      for (const key of ["name", "text"]) {
        assert.ok(item[key] && item[key].hy && item[key].en, item.id + " has its " + key + " in hy and en");
      }
      // Three tiles are one part, with one opening each (page.js SHAPES).
      const kind = item.id === "doubleSlit" || item.id === "pinhole" ? "slit" : item.id;
      assert.ok(new RegExp("\\n  " + kind + ": function").test(models + more), item.id + " has a builder");
    }
  }
  assert.deepEqual([...ids].sort(), [...listed, "doubleSlit", "pinhole"].sort());
  assert.match(read("js/playground/page.js"), /var SHAPES = \{ slit: "slit", doubleSlit: "double", pinhole: "pinhole" \};/);
  assert.equal(new Set(ids).size, ids.length, "no id twice");
});

test("the board's corner says how far apart the holes are, the engine's pitch in cm", () => {
  const { loadEngine } = require("./helpers.js");
  const pitch = loadEngine().setups.PITCH;
  const words = readJSON("data/playground.json").view.holes;
  const cm = String(pitch * 100);
  assert.ok(words.en.includes(cm + " cm"), words.en);
  assert.ok(words.hy.includes(cm + " սմ"), words.hy);
  assert.match(noComments(read("sections/playground.html")), /<p class="playground-view__scale" data-playground-scale>[\s\S]*?data-text="view\.holes"/);
});

test("the screen has a width and a height slider, their ranges the engine's; the table keeps both", () => {
  const { loadEngine } = require("./helpers.js");
  const parts = loadEngine().parts;
  const page = read("js/playground/page.js");
  for (const key of ["width", "height"]) {
    assert.match(page, new RegExp('\\{ key: "' + key + '", type: "range", word: "screen[A-Z][a-z]+", unit: "cm", digits: 3, screen: true \\}'));
    assert.ok(parts.SCREEN_SIZES[key].min < parts.DEFAULTS.screen[key] && parts.DEFAULTS.screen[key] < parts.SCREEN_SIZES[key].max, key);
  }
  assert.match(page, /engine\(\)\.parts\.SCREEN_SIZES\[control\.key\]/);
  // The double slit's distance: the engine's range, and its choices.
  assert.deepEqual([parts.SLITS.separation.min, parts.SLITS.separation.max], [100e-6, 1e-3]);
  assert.match(page, /key: "separation", type: "range", word: "separation", min: 100e-6, max: 1 \* MM/);
  assert.match(page, /key: "shape", type: "choice", values: \["slit", "double", "pinhole"\], byTile: true/);
});

test("the photon source shoots by itself, so many a second, or once for a click on the card or on the table", () => {
  const page = read("js/playground/page.js");
  const rows = page.slice(page.indexOf("photonSource: SWITCH_ON.concat(["));
  assert.match(rows, /key: "auto", type: "switch", word: "auto", page: true/);
  assert.match(rows, /key: "rate", type: "range", word: "rate", min: 0\.5, max: 1000, log: true,[^}]*only: \{ key: "auto", is: true \}/);
  assert.match(rows, /key: "shoot", type: "button", word: "shoot", action: "shoot", only: \{ key: "auto", is: false \}/);
  assert.match(page, /touched\.control === "shoot"\) shootOne\(current, id\)/, "the trigger on the table");
  assert.match(page, /\[data-playground-action=shoot\]/, "the button on the card");
  assert.match(read("js/playground/ui/models.js"), /userData\.control = "shoot"/);
  const view = readJSON("data/playground.json").view;
  for (const lang of ["hy", "en"]) assert.ok(view.shoot[lang].trim());
});

test("no footer under the playground: hidden while it is on screen, back on every other page", () => {
  const css = read("css/playground.css");
  assert.match(css, /html\.playground-open #site-footer \{\s*display: none;\s*\}/);
  const page = read("js/playground/page.js");
  assert.match(page, /classList\.toggle\("playground-open", !show\)/);
  assert.match(page, /shown = event\.detail\.route === ROUTE;\s*showFooter\(!shown\);/, "set on every view:shown, whatever the route");
  assert.doesNotMatch(page, /fitBoard|--playground-height/, "nothing comes up under the board to fit it to");
});

test("every setting of every part has a ? that says what it does, in both languages, and no words are left over", () => {
  const O = require("./helpers.js").loadEngine();
  const data = readJSON("data/playground.json");
  const page = read("js/playground/page.js");
  // page.js's own tables of settings, run on their own.
  const start = page.indexOf("  var FOCALS = ");
  const end = page.indexOf("  var SCREEN_STEP = ");
  assert.ok(start > 0 && end > start);
  const { CONTROLS, TURNED, HELP_GROUPS, helpNames } = new Function(
    "var DEG = Math.PI / 180, MM = 1e-3;\n" + page.slice(start, end) + "\nreturn { CONTROLS, TURNED, HELP_GROUPS, helpNames };")();
  const kinds = Array.from(O.parts.KINDS).concat(HELP_GROUPS.note);          // the page's own parts, which light never meets
  for (const kind of Object.keys(CONTROLS)) assert.ok(kinds.includes(kind), kind);

  const used = new Set();
  const check = (kind, control, isBox) => {
    const name = helpNames(kind, control, isBox).find((one) => data.help[one]);
    assert.ok(name, kind + ": no words in help for the setting \"" + control.word + "\"");
    used.add(name);
  };
  for (const kind of kinds) {
    for (const control of (CONTROLS[kind] || []).concat([TURNED])) {
      if (control.type !== "button" && !control.byTile) check(kind, control, false);   // a button says itself what it does
    }
    check(kind, TURNED, true);
  }
  assert.deepEqual(Object.keys(data.help).filter((name) => name !== "_readme" && !used.has(name)), [], "words no part shows");

  // The groups are the engine's, so a new source or medium is not forgotten.
  // A choice whose options have names has a word for each.
  for (const control of Object.values(CONTROLS).flat()) {
    for (const value of control.names ? control.values : []) assert.ok(data.controls[control.names[value]], control.word + ": " + value);
  }
  assert.deepEqual(HELP_GROUPS.source.slice().sort(), Array.from(O.parts.KINDS).filter((kind) => O.sources.SOURCES[kind]).sort());
  assert.deepEqual(HELP_GROUPS.medium.slice().sort(), Array.from(O.media.KINDS).sort());
  // The two angles are not the same thing, and their names say so (the owner, 2026-12-31).
  assert.equal(data.controls.polarAngle.en, "Polarization angle");
  assert.equal(data.controls.angle, undefined);
});

test("every round optic has a size slider on its card, its range the engine's; a lens no wider than its focal length allows", () => {
  const { loadEngine } = require("./helpers.js");
  const parts = loadEngine().parts;
  const page = read("js/playground/page.js");
  assert.match(page, /var SIZE = \{ key: "size", type: "range", word: "diameter", unit: "cm", digits: 3, sized: true \};/);
  assert.match(page, /engine\(\)\.parts\.SIZES\[part\.kind\]/, "the range from the engine");
  for (const kind of Object.keys(parts.SIZES)) {
    // The kind's entry in CONTROLS: one line, or up to its closing "    ]".
    const start = page.indexOf("\n    " + kind + ": [");
    assert.ok(start > 0, kind + " in CONTROLS");
    const lineEnd = page.indexOf("\n", start + 1);
    const block = page.slice(start, page.slice(start, lineEnd).trim().endsWith("[") ? page.indexOf("\n    ]", start) : lineEnd);
    assert.match(block, /\bSIZE\b/, kind + " has the size row");
    assert.equal(parts.DEFAULTS[kind].size, 25.4e-3, kind + ": 1 inch by default");
  }
  // Their models grow with them: the lenses make their own ring, the others scale (models.js GROWS).
  const grows = ["models.js", "models-light.js", "models-glass.js"].flatMap((file) =>
    (read("js/playground/ui/" + file).match(/const GROWS = \[([^\]]*)\]/)[1].match(/"([^"]+)"/g) || []).map((q) => q.slice(1, -1)));
  assert.deepEqual(grows.concat(["lens", "cylinderLens"]).sort(), Object.keys(parts.SIZES).sort());
  assert.match(page, /part\.settings = fitLens\(part\.settings\)/, "every lens change goes through fitLens");
  assert.match(page, /lensMaxDiameter\(settings\.focal\)/);
});

test("the notes on the board go by themselves, after enough time to read them (the owner's wish)", () => {
  const page = read("js/playground/page.js");
  // Each is shown by showNote, which takes it away again; never by `hidden` alone.
  for (const name of ["board-note", "polarization-note", "ruler-note", "hint"]) {
    const uses = page.split("each(").filter((use) => use.includes("\"[data-playground-" + name + "]\""));
    assert.ok(uses.length > 0, name);
    for (const use of uses) {
      assert.ok(use.includes("showNote("), name + " is shown by showNote");
      assert.ok(!/\.hidden = /.test(use.slice(0, use.indexOf("});"))), name + " is not hidden by hand");
    }
  }
  assert.match(read("css/playground.css"), /\[data-leaving\] \{\s*opacity: 0;/);
});

test("the buttons among the words under the table can be pressed: those words let clicks through, the buttons do not", () => {
  const html = read("sections/playground.html");
  const css = read("css/playground.css");
  const foot = html.slice(html.indexOf("playground-view__foot"));
  assert.match(css, /\.playground-view__foot \{[^}]*pointer-events: none/);
  for (const [box, rule] of [["data-playground-link-box", ".playground-link {"], ["data-playground-aim-note", ".playground-aim .playground-tool {"]]) {
    assert.ok(foot.includes(box), box);
    const start = css.indexOf("\n" + rule);
    assert.ok(start > 0, rule);
    assert.match(css.slice(start, css.indexOf("}", start)), /pointer-events: auto/, rule);
  }
});
