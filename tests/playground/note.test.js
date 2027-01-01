/* The notes to write on (js/playground/ui/note.js and their place in page.js,
   setups.js): real sizes, writing that stays on the paper, and no light. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadEngine } = require("./helpers.js");
const checks = require("./part-checks.js");

const ROOT = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const words = JSON.parse(read("data/playground.json"));
const loadNote = () => import(path.join(ROOT, "js/playground/ui/note.js"));

// A canvas that remembers the lines written on it, letter by letter, and
// where. Its letters are all 0.6 of their size wide. Small turns are ignored.
function paper() {
  const written = [];
  const kept = [];
  let now = { x: 0, y: 0, wide: 1, tall: 1 };
  let line = null;
  const context = {
    font: "",
    size() { return Number(this.font.match(/([\d.]+)px/)[1]); },
    measureText(text) { return { width: 0.6 * this.size() * Array.from(text).length }; },
    fillText(letter, x, y) {
      const size = this.size() * now.tall;
      const half = 0.3 * this.size() * now.wide;
      const at = { x: now.x + x * now.wide, y: now.y + y * now.tall };
      if (!line) written.push(line = { text: "", size, left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
      line.text += letter;
      line.left = Math.min(line.left, at.x - half);
      line.right = Math.max(line.right, at.x + half);
      line.top = Math.min(line.top, at.y - size / 2);
      line.bottom = Math.max(line.bottom, at.y + size / 2);
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    translate(x, y) { now = Object.assign({}, now, { x: now.x + x * now.wide, y: now.y + y * now.tall }); },
    scale(x, y) { now = Object.assign({}, now, { wide: now.wide * x, tall: now.tall * y }); },
    save() { kept.push(now); if (kept.length === 2) line = null; },      // writeLine's own save: a new line
    restore() { now = kept.pop(); }
  };
  for (const name of ["fillRect", "strokeText", "rotate", "beginPath", "closePath", "moveTo", "lineTo", "arc", "stroke", "fill", "clip"]) context[name] = () => {};
  return { canvas: { width: 0, height: 0, getContext: () => context }, written };
}

// CONTROLS[kind]'s choices, read from page.js: { size: { small: "noteSmall", … }, … }.
function choicesOf(kind) {
  const page = read("js/playground/page.js");
  const block = page.slice(page.indexOf("CONTROLS." + kind + " = ["));
  const found = {};
  const own = block.slice(0, block.indexOf("];"));
  const shared = own.includes("NOTE_COLOUR") ? page.match(/var NOTE_COLOUR = (noteChoice\(.*\));/)[1] : "";
  for (const [, key, names] of (own + shared).matchAll(/noteChoice\("(\w+)", "\w+", \{([^}]*)\}/g)) {
    found[key] = Object.fromEntries(Array.from(names.matchAll(/(\w+): "(\w+)"/g), (pair) => [pair[1], pair[2]]));
  }
  return found;
}

test("four kinds of note, each with real sizes, and the card's choices are the ones there are", async () => {
  const { NOTES } = await loadNote();
  assert.deepEqual(Object.keys(NOTES), ["note", "notePage", "noteTape", "noteArrow"]);
  for (const [kind, looks] of Object.entries(NOTES)) {
    const choices = choicesOf(kind);
    assert.deepEqual(Object.keys(choices.size), Object.keys(looks.sizes), kind + "'s sizes");
    assert.deepEqual(Object.keys(choices.colour).sort(), Object.keys(looks.papers).sort(), kind + "'s colours");
    for (const names of Object.values(choices)) {
      for (const word of Object.values(names)) for (const lang of ["hy", "en"]) assert.ok(words.controls[word][lang].trim(), word + "." + lang);
    }
    for (const [name, size] of Object.entries(looks.sizes)) {
      const cm = (side) => String(Math.floor(side * 1000 + 1e-6) / 10);
      const says = cm(size.width) + " × " + cm(size.height);
      const word = words.controls[choices.size[name]];
      assert.equal(word.en.replace(/\.0\b/g, ""), says + " cm");
      assert.equal(word.hy.replace(/\.0\b/g, ""), says + " սմ");
    }
  }
  const inches = (size) => [size.width, size.height].map((side) => Math.round(side / 0.0254));
  assert.deepEqual(Object.values(NOTES.note.sizes).map(inches), [[3, 3], [5, 3], [6, 4]], "as sticky notes are sold");
});

test("the paper lies flat where it is glued, curls up at its near edge, and stays far below the light", async () => {
  const { NOTES, curl } = await loadNote();
  for (const [kind, looks] of Object.entries(NOTES)) {
    for (const size of Object.values(looks.sizes)) {
      assert.equal(curl(kind, 0.5, 1, size), curl(kind, 0.5, 0.8, size), "flat at the glued edge");
      assert.ok(curl(kind, 1, 0, size) < 0.015, "a beam runs 0.1 m up");
      if (kind === "noteTape") {
        assert.equal(curl(kind, 1, 0, size), curl(kind, 0, 1, size), "tape sticks all over");
        continue;
      }
      assert.ok(curl(kind, 0.5, 0, size) > curl(kind, 0.5, 0.4, size) && curl(kind, 0.5, 0.4, size) > curl(kind, 0.5, 0.8, size), "rises towards the near edge");
      assert.ok(curl(kind, 1, 0, size) > curl(kind, 0, 0, size), "one corner higher");
    }
  }
});

const LONG = "Don't touch the mirror, it took me two hours to set it, and the laser is still warm from this morning";

test("the writing: few words big, many words small, every line on the paper, its own line breaks kept", async () => {
  const { NOTES, paintNote } = await loadNote();
  for (const [kind, looks] of Object.entries(NOTES)) {
    for (const size of Object.keys(looks.sizes)) {
      const write = (text, more) => {
        const { canvas, written } = paper();
        paintNote(canvas, Object.assign({ kind, text, size }, more));
        const real = looks.sizes[size];
        assert.ok(Math.abs(canvas.width / canvas.height - real.width / real.height) < 0.01, "the paper's shape");
        for (const line of written) {
          const what = kind + " " + size + ": \"" + line.text + "\"";
          assert.ok(line.left >= 0 && line.right <= canvas.width, what + " is wider than the paper");
          assert.ok(line.top >= 0 && line.bottom <= canvas.height, what + " is off the paper");
        }
        return written;
      };
      const short = write("Ruby");
      const long = write(LONG);
      assert.equal(short.length, 1);
      assert.ok(short[0].size > 1.5 * long[0].size, kind + " " + size);
      assert.equal(long.map((line) => line.text).join(" "), LONG, kind + " " + size + ": every word is there");
      assert.deepEqual(write("one\ntwo").map((line) => line.text), ["one", "two"]);
      assert.equal(write("W".repeat(100)).map((line) => line.text).join(""), "W".repeat(100), kind + " " + size + ": a word too long is cut, not lost");
      write("\n".repeat(99) + "x");
      write(Array(50).fill("a").join("\n"));
      write("Ruby", { points: "left", paper: "lined" });
      assert.equal(write("").filter((line) => line.text).length, 0);
    }
  }
  const { canvas, written } = paper();
  paintNote(canvas, { kind: "notePage", text: "λ = 633 nm\nd = 25 cm", size: "large", paper: "grid" });
  assert.deepEqual(written.map((line) => line.text), ["λ = 633 nm", "d = 25 cm"], "a typed line stays in one piece where it can");
});

test("page.js keeps the notes out of every trace, and out of the engine", async () => {
  const O = loadEngine();
  const { NOTES } = await loadNote();
  const page = read("js/playground/page.js");
  const kinds = new Function("return " + page.match(/\n\s+note: (\[[^\]]*\])/)[1])();
  assert.deepEqual(kinds, Object.keys(NOTES), "isNote knows every kind");
  for (const kind of kinds) assert.ok(!O.parts.KINDS.includes(kind), kind);
  assert.ok(page.match(/optics\([a-z]+\)\.map\(/g).length >= 3);
  assert.match(read("js/playground/table.js"), /parts: table\.filter\(function \(part\) \{ return !page\.isNote\(part\.kind\); \}\)/, "nor when a kept table or a link is checked");
  assert.doesNotMatch(page, /\b(table|parts)\.map\((forEngine|withoutPower)\)/, "always through optics()");
});

test("a note's model lies flat, and the light over it is drawn after it", async () => {
  const { models, kit } = await checks.load();
  const { NOTES } = await loadNote();
  const lightFrom = Number(read("js/playground/ui/light.js").match(/renderOrder = (-?\d+) \+ i/)[1]);
  for (const kind of Object.keys(NOTES)) {
    const group = models.buildPart(kind, kit);
    assert.ok(group.userData.flat, kind);
    group.traverse((object) => {
      if (object.isMesh) assert.ok(object.renderOrder < lightFrom, kind + " would cover a beam");
    });
    assert.equal(models.shapeNote(group, { size: "large" }), true);
    assert.equal(models.shapeNote(group, { size: "large" }), false, "the same size again");
  }
});

test("the setups' notes: words in both languages, and nothing on the table stands on one", async () => {
  const tools = await checks.load();
  const { THREE, models, O, kit } = tools;
  const { overlaps, besidePart } = await import(path.join(ROOT, "js/playground/ui/place.js"));
  const { NOTES } = await loadNote();
  const page = read("js/playground/page.js");
  const boxPlaces = new Function("return " + page.match(/var BOX_PLACES = (\{[\s\S]*?\n  \});/)[1])();
  // All a model covers, seen from above, in its own frame.
  const outline = (group) => {
    const box = new THREE.Box3().setFromObject(group);
    return { minX: box.min.x, maxX: box.max.x, minY: -box.max.z, maxY: -box.min.z };
  };
  const used = [];
  for (const setup of O.setups.LIST.filter((one) => one.notes)) {
    const pieces = [];
    for (const part of setup.parts) {
      const group = models.buildPart(part.kind, kit);
      models.updatePart(group, part.kind, Object.assign({}, O.parts.DEFAULTS[part.kind], part.settings));
      pieces.push({ name: part.id, x: part.x, y: part.y, angle: part.angle, footprint: outline(group) });
      const satellite = models.SATELLITES[part.kind];
      if (!satellite) continue;
      const place = (boxPlaces[setup.id] || {})[part.id] || besidePart(part, satellite.offset);
      pieces.push(Object.assign({ name: part.id + "'s box", footprint: outline(models.buildBox(part.kind, kit)) }, place));
    }
    for (const note of setup.notes) {
      used.push(note.id);
      assert.ok(!setup.parts.some((part) => part.id === note.id), note.id + " is no part's id");
      for (const lang of ["hy", "en"]) assert.ok(words.setups.notes[note.id][lang].trim(), note.id + "." + lang);
      const size = NOTES.note.sizes[note.size];
      assert.ok(size, note.id + ": a size there is");
      assert.ok(NOTES.note.papers[note.colour], note.id + ": a colour there is");
      const mine = {
        name: note.id, x: note.x, y: note.y, angle: note.angle,
        footprint: { minX: -size.width / 2, maxX: size.width / 2, minY: -size.height / 2, maxY: size.height / 2 }
      };
      for (const piece of pieces) assert.ok(!overlaps(mine, piece), note.id + " lies under " + piece.name);
      pieces.push(mine);
    }
  }
  assert.equal(new Set(used).size, used.length, "no id twice");
  assert.deepEqual(Object.keys(words.setups.notes).sort(), used.slice().sort(), "no words left over");
  assert.equal(O.setups.byId("lasers").notes.length, 4, "each of the four lasers says which it is (the owner, 2026-12-31)");
});
