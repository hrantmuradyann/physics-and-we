// The notes' looks: their real sizes, how their paper curls, and their
// writing painted on a canvas (the owner's wish, 2026-12-31). Four kinds:
//
//   note        a sticky note
//   notePage    a page torn from a spiral notebook, held down with tape
//   noteTape    a strip of lab tape, torn off at both ends
//   noteArrow   a sticky arrow
//
// An ES module of plain numbers and 2D canvas calls, no three: models.js
// makes the sheet, scene.js puts the painted canvas on it. A note lies flat
// on the table, 10 cm below the beams, so light never meets it: it is not
// one of the engine's parts (page.js keeps it out of every trace).
//
//   NOTES                            each kind's sizes (m), papers and curl
//   noteSize(kind, name)             a size of that kind, else its first
//   curl(kind, u, v, size)           the paper's height over the table (m)
//   paintNote(canvas, { kind, text, size, colour, paper, points })
//   paintShadow(canvas, kind)        the soft shadow under it
//
// A sheet is always a rectangle: what is not paper (round an arrow, between
// the teeth of a torn edge) is left clear on the canvas.

import { FINISHES } from "./finishes.js";

function size(width, height) {
  return Object.freeze({ width: width / 1000, height: height / 1000 });
}

// curl: glued, the share of its height that lies flat along its far edge;
// rise, its near edge's height, as a share of the note's.
export const NOTES = Object.freeze({
  // 3 × 3, 5 × 3 and 6 × 4 inches.
  note: Object.freeze({
    sizes: Object.freeze({ small: size(76, 76), wide: size(127, 76), large: size(152, 101) }),
    papers: FINISHES.notes, glued: 0.3, rise: 0.085
  }),
  // A7 and A6, lying on their long side.
  notePage: Object.freeze({
    sizes: Object.freeze({ small: size(105, 74), large: size(148, 105) }),
    papers: FINISHES.pages, glued: 0.4, rise: 0.05
  }),
  // Rolls 1, 1.5 and 2 inches wide.
  noteTape: Object.freeze({
    sizes: Object.freeze({ small: size(100, 25), wide: size(150, 38), large: size(200, 50) }),
    papers: FINISHES.tapes, glued: 1, rise: 0
  }),
  noteArrow: Object.freeze({
    sizes: Object.freeze({ small: size(100, 50), large: size(150, 76) }),
    papers: FINISHES.notes, glued: 0.4, rise: 0.05
  })
});

function named(list, name) {
  return list[name] || list[Object.keys(list)[0]];
}

export function noteSize(kind, name) {
  return named(NOTES[kind].sizes, name);
}

// u runs 0 to 1 from left to right, v from the near edge to the far one.
// One near corner stands a little higher than the other.
const PAPER = 0.0006;         // m: just over the table, so the two never flicker

export function curl(kind, u, v, size) {
  const looks = NOTES[kind];
  if (!looks.rise) return PAPER;
  const free = Math.max(0, (1 - looks.glued - v) / (1 - looks.glued));
  return PAPER + looks.rise * size.height * Math.pow(free, 2.4) * (0.75 + 0.5 * u);
}

// ----- The writing -----

const PIXELS = 8;             // a millimetre of paper
const LINE = 1.12;            // from one line to the next, in letter sizes
const TILT = -0.025;          // rad: written by hand, not quite level

// Handwriting fonts that computers already have (macOS and iOS, Windows);
// without one of them, the site's own letters.
const HAND = '"Chalkboard SE", "Segoe Print", "Comic Sans MS", "Noto Sans", sans-serif';

function setLetters(c, pixels) {
  c.font = "700 " + pixels.toFixed(1) + "px " + HAND;
}

// A word too long for a line, cut into pieces that fit.
function cutWord(c, word, width) {
  const pieces = [];
  let piece = "";
  Array.from(word).forEach(function (letter) {
    if (piece && c.measureText(piece + letter).width > width) {
      pieces.push(piece);
      piece = "";
    }
    piece += letter;
  });
  return pieces.concat(piece);
}

// The text in lines no wider than `width`, its own line breaks kept.
// cut: may a long word be cut? If not and one does not fit, null.
function linesOf(c, text, width, cut) {
  const lines = [];
  let fits = true;
  text.split("\n").forEach(function (paragraph) {
    let line = "";
    paragraph.split(/\s+/).forEach(function (whole) {
      const words = c.measureText(whole).width <= width ? [whole] : cutWord(c, whole, width);
      if (words.length > 1) fits = false;
      words.forEach(function (word) {
        const longer = line ? line + " " + word : word;
        if (line && c.measureText(longer).width > width) {
          lines.push(line);
          line = word;
        } else {
          line = longer;
        }
      });
    });
    lines.push(line);
  });
  return fits || cut ? lines : null;
}

// The largest letters whose lines fill no more than the space: from
// `largest` px down to `smallest`, where long words are cut and lines past
// the bottom left out.
function fitText(c, text, space) {
  for (let pixels = space.largest; pixels > space.smallest; pixels *= 0.94) {
    setLetters(c, pixels);
    const lines = linesOf(c, text, space.width, false);
    if (lines && lines.length * pixels * LINE <= space.height) return { pixels: pixels, lines: lines };
  }
  setLetters(c, space.smallest);
  const most = Math.max(1, Math.floor(space.height / (space.smallest * LINE)));
  return { pixels: space.smallest, lines: linesOf(c, text, space.width, true).slice(0, most) };
}

// Lines in the middle of (x, y), written by hand, not quite level.
function writeInMiddle(c, text, x, y, space) {
  const fitted = fitText(c, text, space);
  c.save();
  c.translate(x, y);
  c.rotate(TILT);
  c.fillStyle = FINISHES.ink;
  c.textAlign = "center";
  c.textBaseline = "middle";
  fitted.lines.forEach(function (line, i) {
    c.fillText(line, 0, (i - (fitted.lines.length - 1) / 2) * fitted.pixels * LINE);
  });
  c.restore();
}

// ----- Each kind's paper -----

// A shade darker along the far edge, lighter where the paper rises.
function shaded(c, paper, height) {
  const shade = c.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, paper.dark);
  shade.addColorStop(0.35, paper.plain);
  shade.addColorStop(1, paper.light);
  return shade;
}

function paintSticky(c, note, paper, width, height) {
  c.fillStyle = shaded(c, paper, height);
  c.fillRect(0, 0, width, height);
  const margin = 0.07 * Math.min(width, height);
  writeInMiddle(c, note.text, width / 2, height / 2, {
    width: width - 2 * margin, height: height - 2 * margin, largest: 0.36 * height, smallest: 0.06 * height
  });
}

// The notebook page: its rulings, the holes its spiral tore open along the
// far edge, and writing that stands on the lines.
const RULE = 5 * PIXELS;      // the grid's squares, 5 mm
const RULED = 7.1 * PIXELS;   // the lines' distance, 7.1 mm
const HOLES = 8.47 * PIXELS;  // three spiral holes to an inch
const TOP = 11 * PIXELS;      // the part with the holes, left free
const SIDE = 8 * PIXELS;

function paintPage(c, note, paper, width, height) {
  c.fillStyle = shaded(c, paper, height);
  c.fillRect(0, 0, width, height);
  const pitch = note.paper === "lined" ? RULED : RULE;
  c.strokeStyle = paper.rule;
  c.lineWidth = 1.6;
  c.beginPath();
  if (note.paper !== "plain") {
    for (let y = TOP; y < height; y += pitch) {
      c.moveTo(0, y);
      c.lineTo(width, y);
    }
  }
  if (note.paper !== "plain" && note.paper !== "lined") {
    for (let x = pitch / 2; x < width; x += pitch) {
      c.moveTo(x, TOP);
      c.lineTo(x, height);
    }
  }
  c.stroke();

  // The torn holes: each a round one with a ragged slit out to the edge.
  c.save();
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = FINISHES.ink;
  c.beginPath();
  for (let x = HOLES / 2, i = 0; x < width; x += HOLES, i += 1) {
    const lean = 0.5 * PIXELS * Math.sin(5 * i);
    c.moveTo(x + 2 * PIXELS, 4.5 * PIXELS);
    c.arc(x, 4.5 * PIXELS, 2 * PIXELS, 0, 2 * Math.PI);
    c.moveTo(x - 1.1 * PIXELS + lean, -1);
    c.lineTo(x + 1.3 * PIXELS + lean, -1);
    c.lineTo(x + 0.7 * PIXELS, 4.5 * PIXELS);
    c.lineTo(x - 0.7 * PIXELS, 4.5 * PIXELS);
    c.closePath();
  }
  c.fill();
  c.restore();

  // Letters as high as a whole number of squares or lines, standing on the
  // rulings: the largest that keep each line the visitor typed in one piece,
  // and for a long text the largest that fit at all.
  const rows = Math.floor((height - TOP - 2 * PIXELS) / pitch);
  const typed = note.text.split("\n").length;
  let step = 0;
  let lines = null;
  for (let tries = Math.max(1, Math.floor(rows / 2)); tries >= 1; tries -= 1) {
    setLetters(c, 0.8 * tries * pitch);
    const these = linesOf(c, note.text, width - 2 * SIDE, tries === 1);
    // A quarter of a line more: room under the last one for the tail of a y.
    if (!these || ((these.length + 0.25) * tries > rows && tries > 1)) continue;
    const whole = these.length === typed;
    if (!lines || whole) {
      step = tries;
      lines = these;
    }
    if (whole) break;
  }
  setLetters(c, 0.8 * step * pitch);
  lines = lines.slice(0, Math.floor(rows / step));
  const first = Math.floor((rows - lines.length * step) / 2) + step;
  c.fillStyle = FINISHES.pen;
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  lines.forEach(function (line, i) {
    c.fillText(line, SIDE, TOP + (first + i * step) * pitch - 0.12 * pitch);
  });
}

// The tape: both ends torn on a dispenser's teeth, a faint sheen of creases.
const TOOTH = 2.2 * PIXELS;

function tornEnd(c, x, inwards, height) {
  const teeth = Math.round(height / TOOTH);
  for (let i = 0; i <= teeth; i += 1) {
    const deep = i % 2 ? (1 + 0.5 * Math.sin(7 * i)) * PIXELS : 0.2 * PIXELS;
    c.lineTo(x + inwards * deep, inwards > 0 ? height - i * height / teeth : i * height / teeth);
  }
}

function paintTape(c, note, paper, width, height) {
  c.fillStyle = shaded(c, paper, height);
  c.beginPath();
  c.moveTo(0, height);
  tornEnd(c, 0, 1, height);
  tornEnd(c, width, -1, height);
  c.closePath();
  c.fill();
  c.save();
  c.clip();
  c.strokeStyle = paper.dark;
  c.globalAlpha = 0.35;
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 0; i < width / (1.7 * PIXELS); i += 1) {        // crepe paper's fine creases
    const x = i * 1.7 * PIXELS + 3 * Math.sin(3 * i);
    c.moveTo(x, 0);
    c.lineTo(x + 4 * Math.sin(5 * i), height);
  }
  c.stroke();
  c.restore();
  writeInMiddle(c, note.text, width / 2, height / 2, {
    width: width - 8 * PIXELS, height: 0.86 * height, largest: 0.62 * height, smallest: 0.16 * height
  });
}

// The arrow: a body and a head, its tip at the right, or at the left.
const HEAD = 0.36;            // of its length
const BODY = 0.66;            // of its height

function arrowPath(c, width, height, left) {
  const across = function (u) { return left ? width - u : u; };
  const neck = width - HEAD * width;
  const top = (1 - BODY) / 2 * height;
  c.beginPath();
  c.moveTo(across(0), top);
  c.lineTo(across(neck), top);
  c.lineTo(across(neck), 0);
  c.lineTo(across(width), height / 2);
  c.lineTo(across(neck), height);
  c.lineTo(across(neck), height - top);
  c.lineTo(across(0), height - top);
  c.closePath();
}

function paintArrow(c, note, paper, width, height) {
  const left = note.points === "left";
  arrowPath(c, width, height, left);
  c.fillStyle = shaded(c, paper, height);
  c.fill();
  const long = 0.76 * width;            // the writing runs a little into the head
  const middle = 0.04 * width + long / 2;
  writeInMiddle(c, note.text, left ? width - middle : middle, height / 2, {
    width: long, height: 0.88 * BODY * height, largest: 0.44 * height, smallest: 0.1 * height
  });
}

const PAINT = { note: paintSticky, notePage: paintPage, noteTape: paintTape, noteArrow: paintArrow };

export function paintNote(canvas, note) {
  const size = noteSize(note.kind, note.size);
  const width = Math.round(size.width * 1000 * PIXELS);
  const height = Math.round(size.height * 1000 * PIXELS);
  canvas.width = width;       // also wipes it
  canvas.height = height;
  const said = Object.assign({}, note, { text: String(note.text || "").trim() });
  PAINT[note.kind](canvas.getContext("2d"), said, named(NOTES[note.kind].papers, note.colour), width, height);
}

// ----- The shadow -----

// The sheet's shape, blurred, in the middle of a clear picture: SHADOW_EDGE
// of the picture's width and height is left round it for the blur.
export const SHADOW_EDGE = 0.14;

export function paintShadow(canvas, kind) {
  const size = 256;
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext("2d");
  const edge = SHADOW_EDGE * size;
  const inside = size - 2 * edge;
  // Only the shape's shadow falls on the picture, not the shape itself.
  c.shadowColor = FINISHES.noteShadow;
  c.shadowBlur = NOTES[kind].rise ? edge : edge / 3;
  c.shadowOffsetX = 2 * size;
  c.globalAlpha = 0.42;
  c.translate(edge - 2 * size, edge);
  if (kind === "noteArrow") {
    arrowPath(c, inside, inside, false);
    c.fill();
  } else {
    c.fillRect(0, 0, inside, inside);
  }
}
