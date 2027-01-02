// The spectrometer's picture: the light it gets, by colour.
//
// An ES module, no three: paintSpectrum(canvas, spectrum) draws the
// engine's OpticsEngine.detect.spectrum on a canvas of any size, for the
// box on the table and, the same, for the part's card (js/playground/page.js).
//
// Along the bottom a rainbow with its wavelengths in nm; above it a bright
// curve, as high as there is light of each colour and filled with that
// colour. The strongest colour reaches the top. Where one light is far weaker
// than another (spectrum.decades), the height goes in powers of ten, with a
// line across at each hundredth of the one above. Each sharp line has its
// wavelength written over it, the strongest first. Where a number would
// cover another one or the curve, it goes up a little; where that does not
// help, it is left out (the card lists the strongest in words).

import { FINISHES } from "./finishes.js";
import { displayColour } from "./light.js";

const NM = 1e-9;
const MARGIN = 0.035;          // of the width, left and right
const LETTERS = 0.042;         // the numbers' height, of the width
const LEAST = 0.02;            // a line lower than this (of the strongest) gets no number
const MOST_UP = 1.3;           // how far a number may stand above its line's place, in letters

function rgb(lam) {
  return "rgb(" + displayColour(lam).map(function (c) { return Math.round(255 * c); }).join(",") + ")";
}

export function paintSpectrum(canvas, spectrum) {
  const c = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const letters = Math.round(LETTERS * width);
  const left = MARGIN * width;
  const right = width - left;
  const ground = height - 3 * letters;             // where the curve stands
  const top = 2.2 * letters;                       // the strongest colour's height
  const curve = spectrum.curve;
  const from = spectrum.from;
  const to = from + (curve.length - 1) * spectrum.step;

  function xOf(lam) { return left + (right - left) * (lam - from) / (to - from); }
  // The middle of a number over x, kept inside the picture (half: half its width).
  function inside(x, half) { return Math.min(right - half, Math.max(left + half, x)); }
  function lamAt(x) { return from + (to - from) * (x - left) / (right - left); }

  // How high a value of the curve (0 to 1) stands, 0 to 1.
  function heightOf(value) {
    if (!spectrum.decades) return value;
    return value > 0 ? Math.max(0, 1 + Math.log10(value) / spectrum.decades) : 0;
  }

  c.fillStyle = FINISHES.spectrumDark;
  c.fillRect(0, 0, width, height);
  c.font = "600 " + letters + "px 'Noto Sans', sans-serif";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";

  // The rainbow, its numbers and a thin line up from each.
  const strip = 0.55 * letters;
  for (let x = Math.round(left); x < right; x += 1) {
    c.fillStyle = rgb(lamAt(x + 0.5));
    c.fillRect(x, ground, 1, strip);
  }
  const between = to - from > 400 * NM ? 200 : 50;   // nm
  for (let nm = Math.ceil(from / NM / between) * between; nm <= to / NM; nm += between) {
    const x = xOf(nm * NM);
    c.fillStyle = FINISHES.spectrumGrid;
    c.fillRect(x - 1, top, 2, ground - top);
    c.fillStyle = FINISHES.spectrumText;
    const half = 0.5 * c.measureText(String(nm)).width;
    c.fillText(String(nm), inside(x, half), ground + strip + 1.05 * letters);
  }
  c.textAlign = "right";
  c.fillText("nm", right, height - 0.25 * letters);
  c.textAlign = "center";
  if (spectrum.dark) return;
  const placed = [];                               // the numbers already written
  if (spectrum.decades) {
    c.textAlign = "left";
    for (let down = 2; down < spectrum.decades; down += 2) {
      const y = ground - (1 - down / spectrum.decades) * (ground - top);
      c.fillStyle = FINISHES.spectrumGrid;
      c.fillRect(left, y - 1, right - left, 2);
      c.fillStyle = FINISHES.spectrumText;
      const text = "1/" + String(Math.pow(10, down)).replace("0000", "0 000");
      const half = 0.5 * c.measureText(text).width;
      c.fillText(text, left, y - 0.25 * letters);
      placed.push({ x: left + half, y: y - 0.25 * letters, half: half });
    }
    c.textAlign = "center";
  }

  // The curve: in each column of the canvas its highest value there.
  const values = [];
  for (let x = Math.round(left); x < right; x += 1) {
    const first = Math.floor((lamAt(x) - from) / spectrum.step);
    const last = Math.ceil((lamAt(x + 1) - from) / spectrum.step);
    let most = 0;
    for (let i = Math.max(0, first); i <= Math.min(curve.length - 1, last); i += 1) most = Math.max(most, heightOf(curve[i]));
    values.push({ x: x, y: ground - most * (ground - top), lit: most });
  }
  // Each colour's glow, then its column. A thin line is seen from across
  // the table by its glow.
  c.save();
  values.forEach(function (one) {
    if (one.lit < 0.002) return;
    c.fillStyle = rgb(lamAt(one.x + 0.5));
    c.shadowColor = c.fillStyle;
    c.shadowBlur = 0.35 * letters;
    c.fillRect(one.x, one.y, 1, ground - one.y);
  });
  c.restore();
  c.strokeStyle = FINISHES.spectrumText;
  c.lineWidth = Math.max(1.5, 0.05 * letters);
  c.lineJoin = "round";
  c.beginPath();
  values.forEach(function (one, i) {
    if (i === 0) c.moveTo(one.x, one.y);
    else c.lineTo(one.x, one.y);
  });
  c.stroke();

  writeLines();

  function writeLines() {
    // Is another number, or the curve, where this one would stand?
    function isTaken(x, y, half) {
      return placed.some(function (other) {
        return Math.abs(other.x - x) < other.half + half && Math.abs(other.y - y) < 1.05 * letters;
      }) || values.some(function (one) {
        return Math.abs(one.x - x) < half && one.y < y;
      });
    }
    spectrum.lines.filter(function (line) { return heightOf(line.height) > LEAST; })
      .sort(function (a, b) { return b.height - a.height; })
      .forEach(function (line) {
        const text = String(Math.round(line.lam / NM));
        const half = 0.5 * c.measureText(text).width + 0.15 * letters;
        const x = inside(xOf(line.lam), half);
        const lowest = ground - heightOf(line.height) * (ground - top) - 0.35 * letters;
        const highest = Math.max(letters, lowest - (spectrum.decades ? 2 : 1) * MOST_UP * letters);
        let y = lowest;
        while (y >= highest && isTaken(x, y, half)) y -= 0.25 * letters;
        if (y < highest) return;
        placed.push({ x: x, y: y, half: half });
        c.fillStyle = FINISHES.spectrumText;
        c.fillText(text, x, y);
      });
  }
}
