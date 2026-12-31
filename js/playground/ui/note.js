// The sticky note's looks: its real sizes, how its paper curls, and its
// writing painted on a canvas (the owner's wish, 2026-12-31).
//
// An ES module of plain numbers and 2D canvas calls, no three: models.js
// makes the sheet, scene.js puts the painted canvas on it. A note lies flat
// on the table, 10 cm below the beams, so light never meets it: it is not
// one of the engine's parts (page.js keeps it out of every trace).
//
//   NOTE_SIZES                       the sizes real ones are sold in (m)
//   noteSize(name), noteColour(name) a known one, else the first
//   curl(u, v, size)                 the paper's height over the table (m)
//   paintNote(canvas, { text, size, colour })

import { FINISHES } from "./finishes.js";

// 3 × 3, 5 × 3 and 6 × 4 inches.
export const NOTE_SIZES = Object.freeze({
  small: Object.freeze({ width: 0.076, height: 0.076 }),
  wide: Object.freeze({ width: 0.127, height: 0.076 }),
  large: Object.freeze({ width: 0.152, height: 0.101 })
});

export function noteSize(name) {
  return NOTE_SIZES[name] || NOTE_SIZES.small;
}

export function noteColour(name) {
  return FINISHES.notes[name] || FINISHES.notes.yellow;
}

// Glued along its far edge, the paper lies flat there and rises towards
// the near edge, one corner a little more than the other. u runs 0 to 1
// from left to right, v from the near edge to the far one.
const GLUED = 0.3;            // the share of its height that is glued down
const PAPER = 0.0006;         // m: just over the table, so the two never flicker
const RISE = 0.085;           // the near edge's height, as a share of the note's

export function curl(u, v, size) {
  const free = Math.max(0, (1 - GLUED - v) / (1 - GLUED));
  return PAPER + RISE * size.height * Math.pow(free, 2.4) * (0.75 + 0.5 * u);
}

// ----- The writing -----

const PIXELS = 8;             // a millimetre of paper
const MARGIN = 0.07;          // of the note's shorter side
const LINE = 1.12;            // from one line to the next, in letter sizes
const LARGEST = 0.36;         // the letters, as a share of the note's height
const SMALLEST = 0.06;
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

// The largest letters whose lines fill no more than the paper.
function fitText(c, text, width, height, noteHeight) {
  for (let letters = LARGEST; letters > SMALLEST; letters *= 0.94) {
    const pixels = letters * noteHeight;
    setLetters(c, pixels);
    const lines = linesOf(c, text, width, false);
    if (lines && lines.length * pixels * LINE <= height) return { pixels: pixels, lines: lines };
  }
  const least = SMALLEST * noteHeight;
  setLetters(c, least);
  const most = Math.floor(height / (least * LINE));
  return { pixels: least, lines: linesOf(c, text, width, true).slice(0, most) };
}

export function paintNote(canvas, note) {
  const size = noteSize(note.size);
  const paper = noteColour(note.colour);
  const width = Math.round(size.width * 1000 * PIXELS);
  const height = Math.round(size.height * 1000 * PIXELS);
  canvas.width = width;       // also wipes it
  canvas.height = height;
  const c = canvas.getContext("2d");

  // The paper: a shade darker where it is glued down, lighter where it rises.
  const shade = c.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, paper.dark);
  shade.addColorStop(GLUED, paper.plain);
  shade.addColorStop(1, paper.light);
  c.fillStyle = shade;
  c.fillRect(0, 0, width, height);

  const text = String(note.text || "").trim();
  if (!text) return;
  const margin = MARGIN * Math.min(width, height);
  const fitted = fitText(c, text, width - 2 * margin, height - 2 * margin, height);
  c.save();
  c.translate(width / 2, height / 2);
  c.rotate(TILT);
  c.fillStyle = FINISHES.ink;
  c.textAlign = "center";
  c.textBaseline = "middle";
  fitted.lines.forEach(function (line, i) {
    c.fillText(line, 0, (i - (fitted.lines.length - 1) / 2) * fitted.pixels * LINE);
  });
  c.restore();
}
