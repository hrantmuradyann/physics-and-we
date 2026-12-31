/* The sticky note (js/playground/ui/note.js and its place in page.js,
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

// A canvas that remembers what is written on it. Its letters are all 0.6 of
// their size wide.
function paper() {
  const written = [];
  const context = {
    font: "",
    size() { return Number(this.font.match(/([\d.]+)px/)[1]); },
    measureText(text) { return { width: 0.6 * this.size() * Array.from(text).length }; },
    fillText(text, x, y) { written.push({ text, x, y, size: this.size(), width: this.measureText(text).width }); },
    createLinearGradient: () => ({ addColorStop() {} }),
    fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}
  };
  return { canvas: { width: 0, height: 0, getContext: () => context }, written };
}

test("a note's sizes are real ones, and the card says them in cm", async () => {
  const { NOTE_SIZES } = await loadNote();
  const names = { small: "noteSmall", wide: "noteWide", large: "noteLarge" };
  assert.deepEqual(Object.keys(NOTE_SIZES), Object.keys(names));
  for (const [name, size] of Object.entries(NOTE_SIZES)) {
    for (const side of [size.width, size.height]) {
      const inches = side / 0.0254;
      assert.ok(Math.abs(inches - Math.round(inches)) < 0.03, name + ": whole inches, as they are sold");
    }
    const says = (size.width * 100).toFixed(1) + " × " + (size.height * 100).toFixed(1);
    assert.equal(words.controls[names[name]].en, says + " cm");
    assert.equal(words.controls[names[name]].hy, says + " սմ");
  }
});

test("the paper lies flat where it is glued, curls up at its near edge, and stays far below the light", async () => {
  const { NOTE_SIZES, curl } = await loadNote();
  for (const size of Object.values(NOTE_SIZES)) {
    assert.equal(curl(0.5, 1, size), curl(0.5, 0.8, size), "flat at the glued edge");
    assert.ok(curl(0.5, 0, size) > curl(0.5, 0.4, size) && curl(0.5, 0.4, size) > curl(0.5, 0.8, size), "rises towards the near edge");
    assert.ok(curl(1, 0, size) > curl(0, 0, size), "one corner higher");
    assert.ok(curl(1, 0, size) < 0.015, "a beam runs 0.1 m up");
  }
});

test("the writing: few words big, many words small, every line on the paper, its own line breaks kept", async () => {
  const { NOTE_SIZES, paintNote } = await loadNote();
  const write = (text, size) => {
    const { canvas, written } = paper();
    paintNote(canvas, { text, size, colour: "yellow" });
    assert.ok(Math.abs(canvas.width / canvas.height - NOTE_SIZES[size].width / NOTE_SIZES[size].height) < 0.01, "the paper's shape");
    for (const line of written) {
      assert.ok(line.width <= canvas.width, size + ": \"" + line.text + "\" is wider than the paper");
      assert.ok(Math.abs(line.y) + line.size / 2 <= canvas.height / 2, size + ": \"" + line.text + "\" is off the paper");
    }
    return written;
  };
  for (const size of Object.keys(NOTE_SIZES)) {
    const short = write("Ruby", size);
    const long = write("Don't touch the mirror, it took me two hours to set it, and the laser is still warm from this morning", size);
    assert.equal(short.length, 1);
    assert.ok(short[0].size > 2 * long[0].size);
    assert.equal(long.map((line) => line.text).join(" "),
      "Don't touch the mirror, it took me two hours to set it, and the laser is still warm from this morning", "every word is there");
    assert.deepEqual(write("one\ntwo", size).map((line) => line.text), ["one", "two"]);
    assert.equal(write("W".repeat(100), size).map((line) => line.text).join(""), "W".repeat(100), "a word too long is cut, not lost");
    write("\n".repeat(99) + "x", size);
    write(Array(50).fill("a").join("\n"), size);
    assert.equal(write("", size).length, 0);
  }
});

test("page.js keeps the notes out of every trace, and out of the engine", () => {
  const O = loadEngine();
  assert.ok(!O.parts.KINDS.includes("note"));
  const page = read("js/playground/page.js");
  assert.ok(page.match(/optics\([a-z]+\)\.map\(/g).length >= 4);
  assert.doesNotMatch(page, /\b(table|parts)\.map\((forEngine|withoutPower)\)/, "always through optics()");
});

test("the setups' notes: words in both languages, and nothing on the table stands on one", async () => {
  const tools = await checks.load();
  const { THREE, models, O, kit } = tools;
  const { overlaps, besidePart } = await import(path.join(ROOT, "js/playground/ui/place.js"));
  const { NOTE_SIZES, noteColour } = await loadNote();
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
      const size = NOTE_SIZES[note.size];
      assert.ok(size, note.id + ": a size there is");
      if (note.colour !== "yellow") assert.notEqual(noteColour(note.colour), noteColour("yellow"), note.id + ": a colour there is");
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
