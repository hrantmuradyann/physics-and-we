// The table as data (js/playground/table.js): a table in a link and back,
// links made to do harm, the kept table's checks, Undo and Redo; and the
// tools on the page that use it.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { loadEngine, ROOT: GIVEN_ROOT } = require("./helpers.js");

const ROOT = GIVEN_ROOT || path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const source = read("js/playground/page.js");
const O = loadEngine();

// page.js's own lists and pageFor, run on their own.
function between(from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start > 0 && end > start, from);
  return source.slice(start, end);
}
const page = new Function("engine",
  "var DEG = Math.PI / 180, MM = 1e-3, EXPOSURE = 1e-3;\n" + between("  var FOCALS = ", "  var SCREEN_STEP = ") +
  between("  function pageFor(kind) {", "  function loadSetup(id) {") +
  "\nreturn { CONTROLS: CONTROLS, isNote: isNote, pageFor: pageFor, NOTE_LENGTH: NOTE_LENGTH, controls: CONTROLS };")(() => O);

const sandbox = { TextEncoder, TextDecoder, Uint8Array, btoa, atob };
vm.createContext(sandbox);
vm.runInContext(read("js/playground/table.js"), sandbox, { filename: "table.js" });
const T = sandbox.PlaygroundTable;
const MAX = 40;
const tables = T.create({ engine: O, controls: page.CONTROLS, isNote: page.isNote, pageFor: page.pageFor, maxParts: MAX, noteLength: page.NOTE_LENGTH });
const plain = (value) => JSON.parse(JSON.stringify(value));

// A link's text from any JSON, as a stranger could make it.
const linkOf = (json) => "1." + Buffer.from(typeof json === "string" ? json : JSON.stringify(json), "utf8").toString("base64url");

function part(id, kind, x, y, settings, more) {
  return Object.assign({ id, kind, x, y, angle: 0, settings: Object.assign({}, O.parts.DEFAULTS[kind], settings), page: page.pageFor(kind) }, more);
}

function setupTable(setup) {
  return setup.parts.map((one) => part(one.id, one.kind, one.x, one.y, one.settings, { angle: one.angle, page: Object.assign(page.pageFor(one.kind), (setup.pages || {})[one.id]) })).concat((setup.notes || []).map((note) =>
    part(note.id, "note", note.x, note.y, {}, { angle: note.angle, page: Object.assign(page.pageFor("note"), { words: note.id, size: note.size, colour: note.colour }) })));
}

const traced = (table) => O.trace.run({
  parts: table.filter((one) => !page.isNote(one.kind)).map(({ id, kind, x, y, angle, settings }) => ({ id, kind, x, y, angle, settings })),
  bounds: O.setups.LIGHT_BOUNDS
});

// The same but for the ids and the last digits.
function assertSame(found, wanted, where) {
  if (typeof wanted === "number") {
    assert.ok(Math.abs(found - wanted) <= 1e-9 * Math.max(1, Math.abs(wanted)), where + ": " + found + " for " + wanted);
  } else if (wanted && typeof wanted === "object") {
    assert.deepEqual(Object.keys(found), Object.keys(wanted), where);
    for (const key of Object.keys(wanted)) assertSame(found[key], wanted[key], where + "." + key);
  } else assert.equal(found, wanted, where);
}
const noIds = (table) => plain(table).map((one) => Object.assign(one, { id: 0 }));

test("every ready setup through a link: the same table, and the same light", () => {
  for (const setup of O.setups.LIST) {
    const table = setupTable(setup);
    const text = tables.write(table, setup.id);
    assert.match(text, /^1\.[A-Za-z0-9_-]+$/, "letters any address holds");
    const back = tables.read(text);
    assert.equal(back.setupId, setup.id);
    assertSame(noIds(back.table), noIds(table), setup.id);
    const was = traced(table);
    const now = traced(back.table);
    assert.equal(now.segments.length, was.segments.length, setup.id);
    was.segments.forEach((segment, i) => {
      const other = now.segments[i];
      for (const key of ["x0", "y0", "x1", "y1", "length", "power", "lam"]) {
        if (typeof segment[key] === "number") assertSame(other[key], segment[key], setup.id + " " + key);
      }
    });
    assertSame(plain(now.hits.map((hit) => hit.power)), plain(was.hits.map((hit) => hit.power)), setup.id + " hits");
  }
});

test("every part, with every setting and page value its card can give, through a link", () => {
  // Driven by the engine's defaults and the page's controls, so a new part is in it by itself.
  const kinds = Array.from(O.parts.KINDS).concat(["note", "notePage", "noteTape", "noteArrow"]);
  for (const kind of kinds) {
    for (const control of page.CONTROLS[kind] || []) {
      let values = [];
      if (control.type === "switch") values = [true, false];
      else if (control.values) values = control.values;
      else if (control.type === "range" && control.min) values = [control.min, control.max];
      else if (control.type === "angle") values = [0.5 * Math.PI / 180, 5.9];
      else if (control.type === "text") values = ["Բարև <b>\n\"%&#\" 🔦"];
      for (const value of values) {
        const one = part("a", kind, 0.0125, -0.0125);
        (control.page ? one.page : one.settings)[control.key] = value;
        if (kind === "lens" && control.key === "focal") one.settings.size = 0.01;
        if (kind === "slit" && control.key === "width") one.settings.separation = 1e-3;
        if (kind === "slit" && control.key === "separation") one.settings.width = 5e-6;
        const back = tables.read(tables.write([one], null));
        assert.ok(back, kind + "." + control.key + " = " + value);
        assertSame(noIds(back.table), noIds([one]), kind + "." + control.key);
      }
    }
  }
});

test("a box is in the link only where it does not stand beside its part as a new one's", () => {
  const usual = (one) => ({ x: one.x - 0.15, y: one.y - 0.15, angle: 0 });
  const one = part("a", "hene", 0.0125, 0.0125);
  one.box = usual(one);
  assert.equal(tables.read(tables.write([one], null, usual)).table[0].box, undefined);
  one.box = { x: -0.3, y: 0.2, angle: 0.5 };
  assertSame(plain(tables.read(tables.write([one], null, usual)).table[0].box), one.box, "box");
});

test("links stay short, and forty notes full of the longest letters still fit", () => {
  for (const setup of O.setups.LIST) assert.ok(tables.write(setupTable(setup), setup.id).length < 2000, setup.id);
  for (const letter of ["Ֆ", "中", "\u0001", "\ud83d"]) {
    const notes = [];
    for (let i = 0; i < MAX; i++) {
      notes.push(part("n" + i, "notePage", -4.9 + i / 7, 2.9, {}, { angle: 1.2345, page: { text: letter.repeat(100), size: "large", paper: "plain", colour: "cream", words: "" } }));
    }
    const text = tables.write(notes, null);
    assert.ok(text.length <= T.MOST_LETTERS, text.length + " letters");
    assert.ok(tables.read(text));
  }
});

test("links made to do harm, cut or broken are refused", () => {
  const hene = ["hene", 0, 0, 0];
  const good = tables.write(setupTable(O.setups.LIST[0]), null);
  const bad = {
    "nothing": "", "no version": good.slice(2), "another version": "2" + good.slice(1), "not base64": "1.%%%%", "HTML": "1.<img src=x onerror=alert(1)>",
    "huge": "1." + "A".repeat(50e6), "no JSON": linkOf("hello"), "deep": linkOf("[".repeat(20000)), "null": linkOf(null), "a number": linkOf(3),
    "an object": linkOf({ table: [] }), "no list": linkOf([0]), "a text for a list": linkOf([0, "hene"]), "a long false list": linkOf([0, { length: 3 }]),
    "no part": linkOf([0, [null]]), "a text for a part": linkOf([0, ["hene"]]), "an unknown kind": linkOf([0, [["bomb", 0, 0, 0]]]),
    "__proto__ as a kind": linkOf([0, [["__proto__", 0, 0, 0]]]), "constructor as a kind": linkOf([0, [["constructor", 0, 0, 0]]]),
    "a list as a kind": linkOf([0, [[["hene"], 0, 0, 0]]]),
    "no place": linkOf([0, [["hene"]]]), "NaN": linkOf("[0,[[\"hene\",NaN,0,0]]]"), "1e999": linkOf("[0,[[\"hene\",1e999,0,0]]]"), "a text for x": linkOf([0, [["hene", "0", 0, 0]]]),
    "off the table": linkOf([0, [["hene", 6000, 0, 0]]]), "far off it": linkOf([0, [["hene", 1e300, 0, 0]]]),
    "a wrong setting": linkOf([0, [["lens", 0, 0, 0, { focal: "0.1" }]]]), "a setting out of range": linkOf([0, [["lens", 0, 0, 0, { focal: 1e-9 }]]]),
    "an infinite setting": linkOf("[0,[[\"polarizer\",0,0,0,{\"theta\":1e999}]]]"), "a setting null": linkOf([0, [["hene", 0, 0, 0, { on: null }]]]),
    "a name of every object's as a value": linkOf([0, [["gasLamp", 0, 0, 0, { gas: "constructor" }]]]), "another one": linkOf([0, [["colourFilter", 0, 0, 0, { colour: "__proto__" }]]]),
    "41 parts": linkOf([0, Array(MAX + 1).fill(hene)])
  };
  for (const [name, text] of Object.entries(bad)) assert.equal(tables.read(text), null, name);
  for (const value of [undefined, null, 5, {}, []]) assert.equal(tables.read(value), null);
  // Cut anywhere: refused, never an error.
  for (let n = 0; n < good.length; n++) assert.equal(tables.read(good.slice(0, n)), null, "cut after " + n);
});

test("what a link may not decide is harmless: names, HTML, odd looks, unknown settings", () => {
  const open = (one) => tables.read(linkOf([0, [one]])).table[0];
  const proto = tables.read(linkOf('["__proto__",[["hene",0,0,0,{"__proto__":{"on":false},"constructor":1,"x":2},{"__proto__":{"y":1}}]]]'));
  assert.equal(proto.setupId, null);
  assert.deepEqual(plain(proto.table[0].settings), { on: true });
  assert.deepEqual(plain(proto.table[0].page), {});
  assert.equal({}.y, undefined);
  const html = "<img src=x onerror=alert(1)>";
  assert.equal(open(["note", 0, 0, 0, 0, { text: html }]).page.text, html, "a text like any other");
  assert.equal(open(["note", 0, 0, 0, 0, { text: "a".repeat(5000) }]).page.text.length, page.NOTE_LENGTH);
  assert.deepEqual(plain(open(["note", 0, 0, 0, 0, { text: 5, size: "constructor", colour: ["pink"], words: "__proto__" }]).page), plain(page.pageFor("note")));
  assert.equal(open(["camera", 0, 0, 0, 0, { exposure: 1e9 }]).page.exposure, 1e-3);
  assert.equal(open(["photonSource", 0, 0, 0, 0, { rate: 1e6, auto: "no" }]).page.rate, page.pageFor("photonSource").rate);
  assert.equal(open(["hene", 0, 0, 0, 0, 0, [1e9, 0, 0]]).box, undefined);
  assert.equal(open(["hene", 0, 0, 0, 0, 0, "box"]).box, undefined);
  // The page writes a note only as text.
  assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(read("js/playground/ui/scene.js") + read("js/playground/ui/note.js"), /innerHTML|insertAdjacentHTML|outerHTML/);
});

test("two links open the same table twice: new ids, each its own", () => {
  const back = tables.read(linkOf([0, [["hene", 0, 0, 0], ["hene", 0, 100, 0]]]));
  assert.notEqual(back.table[0].id, back.table[1].id);
});

test("the kept table: good ones come back, those with two parts of one id or settings the engine refuses do not", () => {
  const good = { setupId: "malus", table: plain(setupTable(O.setups.byId("malus"))) };
  assert.deepEqual(plain(tables.check(good)), good);
  const twice = plain(good);
  twice.table.push(twice.table[0]);
  assert.equal(tables.check(twice), null);
  const wrong = plain(good);
  wrong.table[0].settings.on = "yes";
  assert.equal(tables.check(wrong), null);
  const old = plain(good);
  old.table[0].settings.gone = 5;
  assert.equal(tables.check(old).table[0].settings.gone, undefined, "a setting the part no longer has");
  for (const none of [null, 3, "x", [], {}, { table: 3 }]) assert.equal(tables.check(none), null);
});

test("Undo and Redo: back and forward in order, a new placing or setting leaves nothing to redo", () => {
  const steps = T.createHistory(3);
  assert.equal(steps.undo("a"), null);
  assert.equal(steps.redo("a"), null);
  steps.add("a");
  steps.add("b");                                    // the table is now "c"
  assert.equal(steps.undo("c"), "b");
  assert.equal(steps.undo("b2"), "a");               // "b" with a setting changed
  assert.equal(steps.canUndo(), false);
  assert.equal(steps.redo("a"), "b2", "as it was left");
  assert.equal(steps.redo("b2"), "c");
  assert.equal(steps.canRedo(), false);
  assert.equal(steps.undo("c"), "b2");
  steps.changed();
  assert.equal(steps.redo("b2"), null);
  assert.equal(steps.canUndo(), true);
  steps.add("b2");
  steps.undo("d");
  steps.add("b2");
  assert.equal(steps.canRedo(), false);
  ["1", "2", "3", "4"].forEach((state) => steps.add(state));
  assert.deepEqual([steps.undo("5"), steps.undo("4"), steps.undo("3"), steps.undo("2")], ["4", "3", "2", null], "the three latest");
});

test("a duplicate's place: the nearest hole where it stands clear, turned as the first is", async () => {
  const { freeHoleNear, overlaps } = await import(path.join(ROOT, "js/playground/ui/place.js"));
  const area = { xMin: -1, xMax: 1, yMin: -1, yMax: 1 };
  const footprint = { minX: -0.04, maxX: 0.04, minY: -0.02, maxY: 0.02 };
  const first = { x: 0.0125, y: 0.0125, angle: Math.PI / 2, footprint };
  const beside = { x: 0.0625, y: 0.0125, angle: Math.PI / 2, footprint };              // the right is taken
  const fits = (place) => ![first, beside].some((other) => overlaps({ x: place.x, y: place.y, angle: first.angle, footprint }, other));
  const spot = freeHoleNear(first, 0.025, area, fits);
  assert.ok(Math.abs(spot.x + 0.0375) < 1e-9 && Math.abs(spot.y - 0.0125) < 1e-9, JSON.stringify(spot));
  const scene = read("js/playground/ui/scene.js");
  const beside2 = scene.slice(scene.indexOf("function freeSpotBeside"), scene.indexOf("function hideGhost"));
  assert.match(beside2, /group\.userData\.footprint/, "its own size, not a new part's");
  assert.match(beside2, /angle: from\.angle/);
  assert.match(between("  function duplicatePart(", "  // A new note: the pen"), /table\.length >= MAX_PARTS/);
});

test("the ruler: it catches parts' middles, then holes, and measures", async () => {
  const { rulerCatch, measured } = await import(path.join(ROOT, "js/playground/ui/place.js"));
  const near = (found, x, y) => assert.ok(Math.hypot(found.x - x, found.y - y) < 1e-12, JSON.stringify(found));
  near(rulerCatch({ x: 0.0165, y: 0.0105 }, [], 0.025), 0.0125, 0.0125);
  near(rulerCatch({ x: 0.0003, y: 0.0251 }, [], 0.025), 0, 0.025);                                          // between the holes: whole mm
  near(rulerCatch({ x: 0.0165, y: 0.0105 }, [{ x: 0.02, y: 0.01 }, { x: 0.1, y: 0 }], 0.025), 0.02, 0.01);  // a part before a hole
  near(rulerCatch({ x: 0.0165, y: 0.0105 }, [{ x: 0.025, y: 0.01 }, { x: 0.017, y: 0.01 }], 0.025), 0.017, 0.01);
  const line = measured({ x: 0.0125, y: 0.0125 }, { x: -0.0625, y: 0.1125 });                               // 3 holes one way, 4 the other
  assert.ok(Math.abs(line.distance - 0.125) < 1e-12);
  assert.ok(Math.abs(line.angle - Math.atan2(4, 3)) < 1e-12, "to the rows, whichever way it is drawn");
});

test("the tools on the page: the ruler out of the table, redo's keys, the link's scripts in order", () => {
  const setRuler = between("  function setRuler(current, on) {", "  // \"27.5 cm");
  assert.doesNotMatch(setRuler, /table\b|schedule|placed|keep/);
  const scene = read("js/playground/ui/scene.js");
  assert.doesNotMatch(scene.slice(0, scene.indexOf("export function makePictures")), /preserveDrawingBuffer: true/);
  const html = read("index.html");
  assert.ok(html.indexOf("js/playground/engine/setups.js") < html.indexOf("js/playground/table.js"));
  assert.ok(html.indexOf("js/playground/table.js") < html.indexOf("js/playground/page.js"));
  assert.match(source, /letter === "z"[\s\S]{0,80}undo\(current, key\.shiftKey\)/);
  assert.match(source, /letter === "y" && key\.ctrlKey/);
});
