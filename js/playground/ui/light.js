// The light on the optical table (stage P6; docs/playground-plan.md): the
// beams and the spots where they land, drawn from the engine's trace, and
// the pictures the detectors show.
//
// An ES module, imported by scene.js (the beams) and, through scene.js, by
// js/playground/page.js (the pictures).
//
//   const light = createLight();        // add light.group to the scene
//   light.show(segments, pumps);        // the trace's segments, those that run together added
//                                       // up as waves (OpticsEngine.detect.beams; page.js);
//                                       // pumps: { a rod's id: "lamp", "laser" or "current" };
//                                       // gives back the pieces drawn (piecesOf), for beam-pick.js
//                                       // and arrows.js
//   light.setViewHeight(px);            // the canvas's height in CSS pixels
//   light.setDark(amount);              // 0 with the room's lights on, 1 off: the beams glow
//   light.dispose();
//   paintScreen(canvas, image, dark);   // OpticsEngine.detect.image(...): as an eye sees it
//   paintCamera(canvas, shot);          // OpticsEngine.detect.camera(...): grey counts
//   paintMeter(canvas, text);           // the meter's display
//
// - A beam is one tube as wide as its light on a screen looks (edgeOf, from
//   the segment's beam parameters, so a focus is drawn as one), but never thinner than about
//   a pixel on screen: the vertex shader widens it by its distance from
//   the camera. A faint, wider halo round a thin one reads as a little haze.
// - Its colour is its wavelength's (LaserUI.materials.beam), its
//   strength grows with the log of its power. The lamp's 31 wavelengths
//   that run together are drawn as one beam of their mixed colour, so its
//   light is white until a prism or a grating parts it. The light of two
//   sources that runs the same way adds up too (colourTogether), but not
//   infrared with visible light: its pink is no colour to mix, so the
//   visible beam is drawn over it in its own, and the infrared under it fades:
//   the eye sees only the green there (coverOf; the owner, 2027-01-02: seen
//   through each other they looked brown). How strongly a beam
//   shows goes, on a log scale, with its power over its width: haze seen
//   from the side glows with the light it scatters across the beam, so a
//   beam spread wide by a lens is fainter than a thin one, a focus bright,
//   and a weak wide ghost does not show. And light under LEFT_OVER.none of
//   its own source's power does not show at all, fading in up to
//   LEFT_OVER.full: crossed polarizers pass 3.5 × 10⁻⁵ of a laser, and
//   that must look dark (the owner, 2026-12-31), while the lamp's colours,
//   each a 31st of it, keep their look. Likewise SPREAD, for the share of
//   what its source sent out at its own wavelength, over the beam's width:
//   the last bit of a laser's light, spread wide (0.4 % of it going round a
//   laser's housing), is too thin to see, and a spreading beam fades out as
//   it widens, while each colour behind a prism still shows.
// - Light that lands on something it cannot pass makes a spot there, no
//   bigger than the part (the light outside it goes on past).
// - Light leaving the table fades out over its last FADE metres.
// - With the room's lights off (setDark) a third mesh is drawn under those
//   two: a soft glow round each beam and where it lands, added to the dark
//   behind it. Its strength is the beam's own, so a weak beam still glows
//   less than a strong one, and it has the beam's colour. Only the look
//   changes: the traced light, a screen's picture and every reading are the
//   same as with the lights on. With the lights on it is not drawn at all.
// - Everything is one geometry (the meshes: glow, halo and core), rebuilt on
//   each show(): a few hundred segments at most.

import * as THREE from "three";
import { BEAM_HEIGHT } from "./models.js";
import { FINISHES } from "./finishes.js";

const CORE = Object.freeze({ minPixels: 1.1, strength: 1 });
const HALO = Object.freeze({ minPixels: 3.2, strength: 0.22 });   // a glow round a thin beam only
const GLOW_ROUND = Object.freeze({ minPixels: 9, wider: 1.5, strength: 0.5 });   // in the dark: the glow's least radius, and it over the beam's own
const HOLE_FIT = 0.892;        // trace.js: the Gaussian that fits a round hole, over its radius
const SEEN = 1.7;              // 1/e² radii: a Gaussian looks dark past this (paintScreen's cube root)
const SIDES = Object.freeze({ thin: 12, wide: 48 });   // a tube's sides: a wide beam seen end on must look round
const WIDE = 0.5e-3;           // m: from this radius anywhere along it a beam is wide
const SAMPLES = 24;            // places along a segment where its width is worked out
const SPOT_SIDES = 48;
const SPOT_PIXELS = 1.6;       // a spot is at least this much wider than its beam's core
const FADE = 1.5;              // m: the light runs on to the table's far edge (setups.LIGHT_BOUNDS)
const BRIGHT = 20;             // W/m: power over width, a little over the HeNe's 6 W/m
const FAINT = 1e-5;            // W/m: and below this a beam does not show
const LEFT_OVER = Object.freeze({ none: 1e-4, full: 1e-2 });   // shares of the source's power
// A pumped rod's own glow: faint, so its beam turns strong only when the
// mirrors make it a laser (the owner, 2026-12-31), and as faint for every
// medium, though a helium-neon tube's is a billionth of a ruby's.
const GLOW = 0.13;
// But it does not show in a beam this many times stronger that runs the same
// way: the eye sees only the green where a green pump laser's leftover light
// runs with a ruby's glow (the owner, 2026-12-31: the red drawn over the green
// looked olive, and went on alone past a mirror that weakened both alike).
const COVERS = 4;              // where it runs with infrared, visible light shows this many times as strongly
const OUTSHINES = 100;
const SAME_WAY = 3e-3;         // m: beams closer than this run together
// The lasers the visitor builds go from a milliwatt (the gas tube) to tens of
// kilowatts (a rod beside a flashlamp), so on the common scale most would look
// the same: each has its own, from about the glow's look at 0 W to nearly
// solid at FULL W, about what runs between its mirrors, the partly reflecting
// one at its 95 to 99 % and the pump strong (the
// owner, 2026-12-31: turning the partly reflecting mirror's share must show,
// smoothly and all the way). least, most: how much of what is behind the beam
// it covers.
const LASER = Object.freeze({ least: 0.27, most: 0.97, curve: 0.25 });
const FULL = Object.freeze({
  lamp: Object.freeze({ ruby: 200e3, ndYag: 300e3 }),
  laser: Object.freeze({ ruby: 200, ndYag: 600 }),
  current: Object.freeze({ heneTube: 0.04 })
});
const FULL_GREEN = 0.1;        // W: the same for the green light of a doubling crystal, which must be seen to fade
const SPREAD = Object.freeze({ none: 0.1, full: 1 });      // 1/m: the share of its own colour's power, over the width
const PUMPS_UNDER = 900e-9;    // m: infrared light of a shorter wavelength is a pump's
const VEIL = 0.25;             // how much darker the unlit part of a white card looks beside white light
const SEEN_STRENGTH = 0.15;    // strengthOf: a beam fainter than this is not seen on the steel
const PHOTONS_SEEN = 0.1;
const SPOT_KINDS = ["stopped", "mirror-back", "absorbed", "into-laser", "detected"];
const SAME_PLACE = 1e-4;       // m: the lamp's wavelengths closer than this run together
const TOGETHER = Object.freeze({ cos: 0.7, apart: 0.025 });   // light of one lamp from one place (sameLight), m
const HARDLY_APART = 0.2;      // and closer than this share of their radius: the eye sees one white beam

// ----- Colours -----

function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function toLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function toDisplay(c) {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

// The light's colour from its wavelength, as linear red, green, blue.
const colourCache = new Map();
export function colourOf(lam) {
  const key = Math.round(lam * 1e12);
  if (!colourCache.has(key)) {
    const materials = window.LaserUI && window.LaserUI.materials;
    let hex = "#ffffff";
    if (materials) {
      const beam = materials.beam(lam);
      // Infrared has no colour the eye knows: the laser lab's two false
      // ones, the paler for a pump's (808 nm), so it is not taken for the
      // laser's own (1064 nm).
      hex = beam.band === "infrared" && lam < PUMPS_UNDER ? materials.PUMP_INFRARED : beam.color;
    }
    colourCache.set(key, hexToRgb(hex).map(toLinear));
  }
  return colourCache.get(key);
}

// The same, as red, green and blue from 0 to 1 for a picture (spectrum.js).
export function displayColour(lam) {
  return colourOf(lam).map(toDisplay);
}

// How much each of the white lamp's wavelengths counts in a mix of colours.
// By its power alone the lamp is orange (it is a 2800 K bulb), but the eye
// gets used to a lamp and takes it for white (the owner, 2027-01-02). So they
// are weighted until all of them together make white; each alone keeps its
// colour, and light that has lost some of them is coloured.
let lampWeights = null;

function weightOf(kind, lam) {
  if (kind !== "lamp") return 1;
  if (!lampWeights) lampWeights = whiteWeights();
  return lampWeights.get(Math.round(lam * 1e12)) || 1;
}

function whiteWeights() {
  const samples = window.OpticsEngine.sources.beamsOf("lamp").map(function (beam) {
    return { lam: beam.lam, colour: colourOf(beam.lam), power: window.OpticsEngine.polar.power(beam.J), weight: 1 };
  });
  for (let round = 0; round < 200; round += 1) {
    const sum = [0, 0, 0];
    samples.forEach(function (one) {
      for (let i = 0; i < 3; i += 1) sum[i] += one.weight * one.power * one.colour[i];
    });
    const mean = (sum[0] + sum[1] + sum[2]) / 3;
    // A wavelength whose colour there is too little of counts more.
    samples.forEach(function (one) {
      const c = one.colour;
      const all = c[0] + c[1] + c[2];
      if (!(all > 0)) return;
      let more = 0;
      for (let i = 0; i < 3; i += 1) more += c[i] / all * (sum[i] > 0 ? mean / sum[i] : 1);
      one.weight *= more;
    });
  }
  let plain = 0;
  let weighted = 0;
  samples.forEach(function (one) { plain += one.power; weighted += one.weight * one.power; });
  return new Map(samples.map(function (one) { return [Math.round(one.lam * 1e12), one.weight * plain / weighted]; }));
}

// A mix of linear colours weighted by power, brought to full brightness
// and back to display values.
function mixed(sum) {
  const top = Math.max(sum[0], sum[1], sum[2], 1e-30);
  return sum.map(function (c) { return toDisplay(c / top); });
}

// Light a rod or tube on the table makes itself: its laser light (its kind,
// as in the engine's media.js) or its glow (that and "Glow").
function isGlow(kind) { return /Glow$/.test(kind); }

function isOwnLight(kind) {
  return window.OpticsEngine.media.KINDS.indexOf(kind.replace(/Glow$/, "")) !== -1;
}

// The strongest a piece may show. A built laser's beam, and the green light of
// a doubling crystal, grow smoothly with their power, from as faint as the
// rod's glow (LASER).
function mostOf(piece) {
  if (isGlow(piece.segment.sourceKind)) return GLOW;
  if (!piece.full) return 0.9;
  const grown = Math.pow(Math.min(1, piece.power / piece.full), LASER.curve);
  const cover = LASER.least + (LASER.most - LASER.least) * grown;
  // The eye looks through the tube's front and back, and the halo's: this
  // much of each covers `cover` of what is behind.
  return (1 - Math.sqrt(1 - cover)) / (1 + HALO.strength);
}

// How strongly a piece (piecesOf) shows where its 1/e² radius is r.
function strengthOf(piece, r) {
  const width = 2 * Math.max(r, 1e-6);
  // A built laser's strength is mostOf's alone, and so is a glow's.
  const haze = isOwnLight(piece.segment.sourceKind) ? 1 : rise(piece.power / width, FAINT, BRIGHT);
  return mostOf(piece) * haze * rise(piece.share, LEFT_OVER.none, LEFT_OVER.full) *
    rise(piece.ownShare / width, SPREAD.none, SPREAD.full);
}

// Is a piece worth a mark on it (arrows.js) or a click (beam-pick.js) where
// its radius is r? As soon as it can be seen. The way single photons go is
// not drawn as a beam, but it counts too where more than one in ten goes.
export function isSeen(piece, r) {
  if (["photonSource", "pairSource"].indexOf(piece.segment.sourceKind) !== -1) return piece.share > PHOTONS_SEEN;
  // A built laser's beam starts faint and grows with its power (LASER), but
  // however weak, it is seen: only what is left over of it, or spread wide, is
  // not (the owner, 2027-01-02: no marks behind a calcite that halved it).
  const grown = piece.full && !isGlow(piece.segment.sourceKind) ? 0.9 / mostOf(piece) : 1;
  return grown * strengthOf(piece, r) > SEEN_STRENGTH;
}

// The same as it is drawn: visible light that runs with infrared covers it,
// the infrared fading as the visible light gets stronger.
export function drawnStrength(piece, r) {
  const own = strengthOf(piece, r);
  if (piece.over) return coverOf(piece, r);
  return piece.under.reduce(function (left, other) {
    return left * (1 - coverOf(other, radii(other.segment, other.segment.length / 2)));
  }, own);
}

function coverOf(piece, r) {
  return Math.min(1, COVERS * strengthOf(piece, r));
}

// From 0 at `none` to 1 at `full`, on a log scale.
function rise(value, none, full) {
  const k = Math.log10(value / none) / Math.log10(full / none);
  return Math.min(1, Math.max(0, k));
}

// ----- The beams' geometry -----

// From the table's (x, y) to three's (x, beam height, −y).
function place(point) {
  return new THREE.Vector3(point.x, BEAM_HEIGHT, -point.y);
}

// The segments to draw: the lamp's wavelengths that run together merged
// into one piece of their summed power and mixed colour. A built laser's light
// going there and back between its mirrors is one piece too: drawn one over
// the other, a mirror's 10 % coming back made the beam look twice as strong.
export function piecesOf(segments, pumps) {
  const pieces = [];
  const byPlace = new Map();
  const samples = new Map();      // how many wavelengths each source sends out
  const round = function (v) { return Math.round(v / SAME_PLACE); };
  // Each source's power, the sum of its first segments (the lamp's 31), and
  // the power of each of its wavelengths.
  const sourcePower = new Map();
  const colourPower = new Map();
  const colourKey = function (segment) { return segment.source + ":" + segment.sample; };
  segments.forEach(function (segment) {
    if (segment.parent !== -1) return;
    sourcePower.set(segment.source, (sourcePower.get(segment.source) || 0) + segment.power);
    colourPower.set(colourKey(segment), segment.power);
    samples.set(segment.source, Math.max(samples.get(segment.source) || 0, segment.sample + 1));
  });
  const bundles = bundlesOf(segments, samples);
  segments.forEach(function (segment) {
    if (!(segment.length > 0) || !(segment.power > 0)) return;
    const from = round(segment.start.x) + ":" + round(segment.start.y);
    const to = round(segment.end.x) + ":" + round(segment.end.y);
    let way = from + ":" + to;
    if (isOwnLight(segment.sourceKind)) {
      way = [from, to].sort().join(":");      // the same for light going back
    }
    const key = segment.source + ":" + way;
    const colour = colourOf(segment.lam);
    const weight = segment.power * weightOf(segment.sourceKind, segment.lam);
    let piece = byPlace.get(key);
    const bundle = piece ? null : bundles.find(function (one) { return one.first === segment || hardlyApart(segment, one.first); });
    if (bundle && bundle.piece) {
      piece = bundle.piece;
      byPlace.set(key, piece);
    }
    if (!piece) {
      piece = { segment: segment, power: 0, colour: [0, 0, 0], sentOut: 0, samples: samples.get(segment.source) || 1, members: [] };
      byPlace.set(key, piece);
      pieces.push(piece);
      if (bundle) bundle.piece = piece;
    }
    piece.power += segment.power;
    const sent = colourPower.get(colourKey(segment)) || 0;
    piece.sentOut += sent;
    piece.members.push({ segment: segment, sent: sent });
    for (let i = 0; i < 3; i += 1) piece.colour[i] += colour[i] * weight;
    if (segment.power > piece.segment.power) piece.segment = segment;
  });
  pieces.forEach(function (piece) {
    const total = sourcePower.get(piece.segment.source);
    piece.share = total > 0 ? piece.power / total : 1;
    piece.full = (FULL[pumps[piece.segment.source]] || {})[piece.segment.sourceKind] || 0;
    if (piece.segment.sourceKind === "doubler") piece.full = FULL_GREEN;
    piece.ownShare = piece.sentOut > 0 ? piece.power / piece.sentOut : 1;
  });
  // A rod's own light after the pump's that runs along the same way, and
  // light the eye sees after infrared.
  const last = function (piece) {
    return (isOwnLight(piece.segment.sourceKind) ? 1 : 0) + (eyeSees(piece) ? 2 : 0);
  };
  const shown = pieces.filter(function (piece) {
    return !isGlow(piece.segment.sourceKind) || !outshone(piece, pieces);
  });
  const together = shown.map(function (piece) { return colourTogether(piece, shown); });
  shown.forEach(function (piece, i) { piece.colour = together[i]; });
  shown.forEach(function (piece) {
    piece.over = eyeSees(piece) && shown.some(function (other) { return !eyeSees(other) && runsAlong(other, piece); });
    piece.under = eyeSees(piece) ? [] : shown.filter(function (other) { return eyeSees(other) && runsAlong(other, piece); });
  });
  return shown.sort(function (a, b) { return last(a) - last(b); });
}

// Where all of a lamp's colours that are there run almost the same way, the
// shortest wavelength and the longest too: [{ first: the shortest's segment }].
// Such as behind the calcite, which moves blue 0.2 mm farther aside than red.
// Drawn one over the other they would look like the last one, not white, and
// each alone is too faint for a mark or a click. A filter may have taken some
// colours out before (the owner, 2027-01-02: red light through the calcite had
// no marks). Behind a prism the two are far apart, and every colour stays a
// beam of its own.
function bundlesOf(segments, samples) {
  const lamps = segments.filter(function (one) { return samples.get(one.source) > 1; });
  return lamps.filter(function (first) {
    const all = lamps.filter(function (other) { return sameLight(other, first); });
    let last = first;
    for (const other of all) {
      if (other.sample < first.sample) return false;
      if (other.sample > last.sample) last = other;
    }
    return last !== first && all.some(function (other) { return other.sample === last.sample && hardlyApart(other, first); });
  }).map(function (first) { return { first: first, piece: null }; });
}

// Did two wavelengths of a lamp come out of the same place, after as many
// surfaces, and go much the same way, be they as far apart as a prism sends them?
function sameLight(one, other) {
  return one.source === other.source && one.depth === other.depth && one.medium === other.medium &&
    one.dir.x * other.dir.x + one.dir.y * other.dir.y > TOGETHER.cos &&
    Math.hypot(one.start.x - other.start.x, one.start.y - other.start.y) < TOGETHER.apart;
}

function hardlyApart(one, other) {
  if (one.source !== other.source || one.sample === other.sample || one.medium !== other.medium) return false;
  if (one.finish.partId !== other.finish.partId) return false;
  // At each end against the light's own width there: the calcite's two beams are
  // apart where they leave it, however wide they get far away.
  return Math.hypot(one.start.x - other.start.x, one.start.y - other.start.y) < HARDLY_APART * radii(other, 0) &&
    Math.hypot(one.end.x - other.end.x, one.end.y - other.end.y) < HARDLY_APART * radii(other, other.length);
}

// Does the other beam run all along this piece?
function runsAlong(other, piece) {
  return distanceTo(other.segment, piece.segment.start) < SAME_WAY &&
    distanceTo(other.segment, piece.segment.end) < SAME_WAY;
}

// Does much stronger light run all along this piece of a rod's glow?
function outshone(glow, pieces) {
  return pieces.some(function (other) {
    return other.power > OUTSHINES * glow.power && runsAlong(other, glow);
  });
}

// Visible light, drawn in its true colour (infrared is drawn in pink).
function eyeSees(piece) {
  const materials = window.LaserUI && window.LaserUI.materials;
  return !materials || materials.beam(piece.segment.lam).band === "visible";
}

// The piece's colour with the light of other sources that runs along it:
// light adds up, so a red laser and the green left of its pump make one
// orange beam. Drawn one over the other they were a dark olive.
function colourTogether(piece, pieces) {
  const sum = piece.colour.slice();
  const r = radii(piece.segment, piece.segment.length / 2);
  pieces.forEach(function (other) {
    if (other.segment.source === piece.segment.source || !runsAlong(other, piece)) return;
    if (eyeSees(other) !== eyeSees(piece)) return;
    const wide = radii(other.segment, other.segment.length / 2);
    // Of a wider beam only its middle is in this one; a much thinner one
    // runs down the middle and leaves the rest as it is.
    const share = wide < r / 2 ? 0 : Math.min(1, r * r / (wide * wide));
    for (let i = 0; i < 3; i += 1) sum[i] += share * other.colour[i];
  });
  return sum;
}

// How far a point is from the nearest place on a segment (m).
function distanceTo(segment, point) {
  const x = point.x - segment.start.x;
  const y = point.y - segment.start.y;
  const along = Math.min(segment.length, Math.max(0, x * segment.dir.x + y * segment.dir.y));
  return Math.hypot(x - along * segment.dir.x, y - along * segment.dir.y);
}

// The beam's 1/e² radius on one axis a distance z along its segment (the
// reduced q̂ moves on by z/n in glass of index n).
function radiusAt(segment, q, m2, z) {
  const describe = window.OpticsEngine.gauss.describe;
  const n = segment.n;
  return describe({ q: { re: q.re + z / n, im: q.im }, lam: segment.lam, m2: m2, n: n }).w;
}

// The spot where a segment lands: { centre, r }, the biggest disc that is
// both in the beam (radius `beam`, round its middle) and on the part as the
// beam sees it (finish.outline); centre along h, across the beam (m).
export function spotOf(beam, outline) {
  if (!outline) return { centre: 0, r: beam };
  const low = Math.max(-beam, outline.centre - outline.across);
  const high = Math.min(beam, outline.centre + outline.across);
  if (high <= low) return { centre: 0, r: 0 };
  return { centre: (low + high) / 2, r: Math.min((high - low) / 2, outline.up) };
}

// The tube is round: the mean of the two axes.
export function radii(segment, z) {
  const h = radiusAt(segment, segment.qStart.h, segment.m2.h, z);
  const v = radiusAt(segment, segment.qStart.v, segment.m2.v, z);
  return 0.5 * (h + v);
}

// Where a segment's visible light ends, in units of its 1/e² radius: SEEN,
// or the edge of the last round hole or lens it came through, if that cut
// it closer. So the drawn cone is as wide as its picture on a screen.
export function edgeOf(segment) {
  const hole = segment.aperture;
  if (!hole) return SEEN;
  if (!(hole.radius > 0)) return 1;          // a slit: its light is not round
  // The beam's radius just behind the hole, fitted as trace.js does (cutTo).
  const fit = HOLE_FIT * hole.radius;
  const w = 1 / Math.sqrt(1 / (hole.wh * hole.wh) + 1 / (fit * fit));
  return Math.min(SEEN, Math.max(1, hole.radius / w));
}

function buildGeometry(pieces) {
  const position = [];
  const across = [];
  const around = [];
  const radius = [];
  const tint = [];
  const fade = [];
  const spots = [];            // what glows in the dark: 0 a beam's tube, 1 a spot's disc, 2 a detector's (nothing:
                               // a screen's picture is its light, and the glow would cover it)
  const index = [];
  const up = new THREE.Vector3(0, 1, 0);

  function vertex(centre, side, a, b, r, seen, colour, alpha, axial, from, to) {
    position.push(centre.x, centre.y, centre.z);
    across.push(side.x, side.y, side.z);
    around.push(a, b);
    radius.push(r * seen);
    tint.push(colour[0], colour[1], colour[2], alpha);
    fade.push(axial, from, to);
  }

  pieces.forEach(function (piece) {
    const segment = piece.segment;
    const start = place(segment.start);
    const end = place(segment.end);
    const axis = new THREE.Vector3().subVectors(end, start);
    const length = axis.length();
    axis.normalize();
    const side = new THREE.Vector3().crossVectors(axis, up).normalize();
    const colour = mixed(piece.colour);
    const leaves = segment.finish.kind === "leaves";
    const from = leaves ? Math.max(0, length - FADE) : 1e9;
    const to = leaves ? length : 2e9;
    const first = position.length / 3;
    // Free light has one narrowest place, so it is widest at one of its ends.
    const widest = Math.max(radii(segment, 0), radii(segment, length));
    const seen = edgeOf(segment);
    const sides = widest > WIDE ? SIDES.wide : SIDES.thin;
    for (let k = 0; k <= SAMPLES; k += 1) {
      const z = length * k / SAMPLES;
      const centre = start.clone().addScaledVector(axis, z);
      const r = radii(segment, z);
      const alpha = drawnStrength(piece, r);
      for (let s = 0; s < sides; s += 1) {
        const angle = 2 * Math.PI * s / sides;
        vertex(centre, side, Math.cos(angle), Math.sin(angle), r, seen, colour, alpha, z, from, to);
        spots.push(0);
      }
    }
    for (let k = 0; k < SAMPLES; k += 1) {
      for (let s = 0; s < sides; s += 1) {
        const a = first + k * sides + s;
        const b = first + k * sides + (s + 1) % sides;
        index.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    // A spot where it lands: a disc across the beam, at its width there.
    if (SPOT_KINDS.indexOf(segment.finish.kind) !== -1) {
      const width = radii(segment, length);
      const spot = spotOf(width * Math.min(SPOT_PIXELS, seen), segment.finish.outline);
      const r = spot.r;
      const alpha = drawnStrength(piece, width);
      const spotAt = place({
        x: segment.end.x - spot.centre * segment.dir.y,
        y: segment.end.y + spot.centre * segment.dir.x
      });
      const middle = position.length / 3;
      const glows = segment.finish.kind === "detected" ? 2 : 1;
      vertex(spotAt, side, 0, 0, r, 1, colour, alpha, 0, 1e9, 2e9);
      spots.push(glows);
      for (let s = 0; s < SPOT_SIDES; s += 1) {
        const angle = 2 * Math.PI * s / SPOT_SIDES;
        vertex(spotAt, side, Math.cos(angle) * SPOT_PIXELS, Math.sin(angle) * SPOT_PIXELS, r, 1, colour, alpha, 0, 1e9, 2e9);
        spots.push(glows);
      }
      for (let s = 0; s < SPOT_SIDES; s += 1) {
        index.push(middle, middle + 1 + s, middle + 1 + (s + 1) % SPOT_SIDES);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("across", new THREE.Float32BufferAttribute(across, 3));
  geometry.setAttribute("around", new THREE.Float32BufferAttribute(around, 2));
  geometry.setAttribute("radius", new THREE.Float32BufferAttribute(radius, 1));
  geometry.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 4));
  geometry.setAttribute("fade", new THREE.Float32BufferAttribute(fade, 3));
  geometry.setAttribute("spot", new THREE.Float32BufferAttribute(spots, 1));
  geometry.setIndex(index);
  return geometry;
}

// ----- The beams' material -----

// The vertex is the beam's centre (position), pushed out across it by its
// radius, but at least minPixels pixels: a pixel is 2/(P₁₁·height) of the
// view at distance 1 for a perspective camera (times the distance), and
// that much of the view for an orthographic one.
const VERTEX = [
  "attribute vec3 across;",
  "attribute vec2 around;",
  "attribute float radius;",
  "attribute vec4 tint;",
  "attribute vec3 fade;",
  "uniform float viewHeight;",
  "uniform float minPixels;",
  "uniform float strength;",
  "varying vec4 vTint;",
  "void main() {",
  "  vec4 centre = modelViewMatrix * vec4(position, 1.0);",
  "  float perPixel = 2.0 / (projectionMatrix[1][1] * viewHeight);",
  "  if (projectionMatrix[2][3] == -1.0) perPixel *= -centre.z;",
  "  float r = max(radius, minPixels * perPixel * length(around));",
  "  vec2 unit = length(around) > 0.0 ? normalize(around) : vec2(0.0);",
  "  vec3 offset = (across * unit.x + vec3(0.0, 1.0, 0.0) * unit.y) * r;",
  "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + offset, 1.0);",
  "  float fading = 1.0 - smoothstep(fade.y, fade.z, fade.x);",
  "  vTint = vec4(tint.rgb, tint.a * strength * fading);",
  "}"
].join("\n");

const FRAGMENT = [
  "varying vec4 vTint;",
  "void main() {",
  "  gl_FragColor = vTint;",
  "}"
].join("\n");

// The glow in the dark: round a beam, strongest along its middle and gone at
// its edge (1 − x², squared, x from the middle to the edge); a soft round
// light where the beam lands, turned to the viewer. Each of a tube's two
// sides, the near and the far one, gives half.
const GLOW_VERTEX = [
  "attribute vec3 across;",
  "attribute vec2 around;",
  "attribute float radius;",
  "attribute vec4 tint;",
  "attribute vec3 fade;",
  "attribute float spot;",
  "uniform float viewHeight;",
  "uniform float minPixels;",
  "uniform float wider;",
  "uniform float strength;",
  "varying vec4 vTint;",
  "varying float vFacing;",
  "varying float vOut;",
  "varying float vSpot;",
  "void main() {",
  "  vec4 centre = modelViewMatrix * vec4(position, 1.0);",
  "  bool perspective = projectionMatrix[2][3] == -1.0;",
  "  float perPixel = 2.0 / (projectionMatrix[1][1] * viewHeight);",
  "  if (perspective) perPixel *= -centre.z;",
  "  float r = max(radius * (spot > 0.5 ? 1.0 : wider), minPixels * perPixel);",
  "  vec3 up = vec3(0.0, 1.0, 0.0);",
  "  vec3 out3 = normalize(mat3(modelViewMatrix) * (across * around.x + up * around.y + vec3(1e-9)));",
  "  vec3 axis = normalize(mat3(modelViewMatrix) * cross(across, up));",
  "  vec3 toEye = perspective ? normalize(-centre.xyz) : vec3(0.0, 0.0, 1.0);",
  // How squarely the tube's wall faces the eye: 1 in its middle, 0 at its edge.
  "  float most = length(toEye - dot(toEye, axis) * axis);",
  "  vFacing = dot(out3, toEye) / max(most, 0.05);",
  "  vOut = length(around) / " + SPOT_PIXELS.toFixed(2) + ";",
  "  vSpot = spot;",
  "  if (spot > 0.5) centre.xyz += vec3(around / " + SPOT_PIXELS.toFixed(2) + ", 0.0) * 1.6 * r + toEye * r;",
  "  else centre.xyz += out3 * r;",
  "  gl_Position = projectionMatrix * centre;",
  "  float fading = 1.0 - smoothstep(fade.y, fade.z, fade.x);",
  "  vTint = vec4(tint.rgb, spot > 1.5 ? 0.0 : tint.a * strength * fading);",
  "}"
].join("\n");

const GLOW_FRAGMENT = [
  "varying vec4 vTint;",
  "varying float vFacing;",
  "varying float vOut;",
  "varying float vSpot;",
  "void main() {",
  "  float middle = vSpot > 0.5 ? max(0.0, 1.0 - vOut * vOut) : clamp(vFacing * vFacing, 0.0, 1.0);",
  "  float side = vSpot > 0.5 ? 1.0 : 0.5;",
  "  gl_FragColor = vec4(vTint.rgb, vTint.a * side * middle * middle);",
  "}"
].join("\n");

function glowMaterial(viewHeight) {
  return new THREE.ShaderMaterial({
    uniforms: {
      viewHeight: viewHeight,
      minPixels: { value: GLOW_ROUND.minPixels },
      wider: { value: GLOW_ROUND.wider },
      strength: { value: 0 }
    },
    vertexShader: GLOW_VERTEX,
    fragmentShader: GLOW_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });
}

function material(look, viewHeight) {
  return new THREE.ShaderMaterial({
    uniforms: {
      viewHeight: viewHeight,
      minPixels: { value: look.minPixels },
      strength: { value: look.strength }
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

export function createLight() {
  const group = new THREE.Group();
  const viewHeight = { value: 600 };            // shared by both materials
  const halo = material(HALO, viewHeight);
  const core = material(CORE, viewHeight);
  const glow = glowMaterial(viewHeight);
  let darkness = 0;
  // The beams are drawn before the parts' glass, so a plate, a lens or a
  // cube lies over the light and a mount's metal hides it: the light is
  // seen going through them (drawn after the glass, it looked as if it
  // passed over every part). They keep no depth of their own: written,
  // the tube's overlapping pieces showed as bright dots along the beam.
  let meshes = [];

  function clear() {
    meshes.forEach(function (mesh) {
      group.remove(mesh);
    });
    if (meshes.length) meshes[0].geometry.dispose();
    meshes = [];
  }

  function show(segments, pumps) {
    clear();
    const pieces = piecesOf(segments || [], pumps || {});
    if (!pieces.length) return pieces;
    const geometry = buildGeometry(pieces);
    [glow, halo, core].forEach(function (look, i) {
      const mesh = new THREE.Mesh(geometry, look);
      mesh.frustumCulled = false;        // the shader moves the vertices
      mesh.renderOrder = -3 + i;         // before the parts' glass
      if (look === glow) mesh.visible = darkness > 0;
      group.add(mesh);
      meshes.push(mesh);
    });
    return pieces;
  }

  function setViewHeight(pixels) {
    if (pixels > 0) viewHeight.value = pixels;
  }

  function setDark(amount) {
    darkness = amount;
    glow.uniforms.strength.value = GLOW_ROUND.strength * amount;
    if (meshes.length) meshes[0].visible = amount > 0;       // the glow's (show)
  }

  function dispose() {
    clear();
    glow.dispose();
    halo.dispose();
    core.dispose();
  }

  return { group: group, show: show, setViewHeight: setViewHeight, setDark: setDark, dispose: dispose };
}

// ----- A single photon (stage P10) -----

// Its glowing dot: a small picture, nearly white in its middle, fading out
// in the light's own colour (scene.js draws it as a sprite).
export function photonTexture(lam) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const rgb = colourOf(lam).map(function (c) { return Math.round(255 * toDisplay(c)); });
  const paler = rgb.map(function (c) { return Math.round(c + (255 - c) * 0.7); });
  const rgba = function (values, alpha) { return "rgba(" + values.join(",") + "," + alpha + ")"; };
  const glow = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, rgba(paler, 1));
  glow.addColorStop(0.25, rgba(rgb, 1));
  glow.addColorStop(0.55, rgba(rgb, 0.45));
  glow.addColorStop(1, rgba(rgb, 0));
  context.fillStyle = glow;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ----- The detectors' pictures -----

// How an eye sees a screen. It adapts to the light there would be without
// interference (image.brightest, but not below EYE_FLOOR, the room's own
// light), so a place where the light cancels looks dark, and one where two
// beams add up twice as bright. Its sense of brightness grows as the cube
// root of the light (CIE's lightness). The colour is the light's own. The
// picture is see-through, for the white card on the table; dark: true
// paints it as in a dark room, its brightest places turning white, for the
// close-up on the board's card. A laser's small bright spot on the white
// card glares, so it is seen from across the table: glare. An image's X runs
// to the left for an eye on the side the light comes from (detect.js);
// turned: true paints it as that eye sees it. (The card on the table turns
// its picture itself.)
const EYE_FLOOR = 0.05;        // W/m²
const EYE_FULL = 2;            // the brightest shown, in units of the light without interference

const GLARE = Object.freeze({ from: 0.3, spot: 3.5e-3, radius: 2.25e-3 });   // m on the card; from: how bright

function lightness(share) {
  return share > 0.008856 ? 1.16 * Math.cbrt(share) - 0.16 : 9.033 * share;
}

export function paintScreen(canvas, image, dark, turned) {
  const nx = image.xs.length;
  const nz = image.zs.length;
  if (canvas.width !== nx) canvas.width = nx;
  if (canvas.height !== nz) canvas.height = nz;
  const context = canvas.getContext("2d");
  const night = dark ? hexToRgb(FINISHES.cameraDark) : null;
  const picture = context.createImageData(nx, nz);
  const looks = new Float64Array(nx * nz);
  const total = new Float64Array(nx * nz);
  const sums = new Float64Array(3 * nx * nz);
  image.layers.forEach(function (layer) {
    const weight = weightOf(layer.kind, layer.lam);
    const colour = colourOf(layer.lam).map(function (c) { return c * weight; });
    // The last bit of a source's light does not show, as in its beam.
    const shows = rise(layer.share, LEFT_OVER.none, LEFT_OVER.full);
    if (shows === 0) return;
    for (let i = 0; i < total.length; i += 1) {
      const value = layer.irradiance[i] * shows;
      total[i] += value;
      sums[3 * i] += value * colour[0];
      sums[3 * i + 1] += value * colour[1];
      sums[3 * i + 2] += value * colour[2];
    }
  });
  const full = EYE_FULL * Math.max(image.brightest, EYE_FLOOR);
  const veil = dark ? 0 : VEIL * whiteness(sums);
  for (let j = 0; j < nz; j += 1) {
    const row = nz - 1 - j;               // the picture's top is the highest z
    for (let i = 0; i < nx; i += 1) {
      const k = j * nx + i;
      const out = 4 * (row * nx + (turned ? nx - 1 - i : i));
      const seen = Math.min(1, lightness(total[k] / full));
      looks[k] = seen;
      if (seen <= 0 && !dark) {
        picture.data[out + 3] = 255 * veil;              // black, see-through
        continue;
      }
      const colour = mixed([sums[3 * k], sums[3 * k + 1], sums[3 * k + 2]]);
      const white = Math.max(0, (seen - 0.85) / 0.15) * 0.6;
      for (let c = 0; c < 3; c += 1) {
        picture.data[out + c] = 255 * (dark
          ? night[c] * (1 - seen) + (colour[c] + (1 - colour[c]) * white) * seen
          : colour[c] * seen / (seen + veil * (1 - seen)));
      }
      picture.data[out + 3] = dark ? 255 : 255 * (seen + veil * (1 - seen));
    }
  }
  context.putImageData(picture, 0, 0);
  if (!dark) glare(context, looks, sums, nx, nz, image.xs[1] - image.xs[0]);
}

// How white the light of a picture is: 0 pure colours (a rainbow too, whose
// every place has its own), 1 white. The brighter places count more.
function whiteness(sums) {
  let least = 0;
  let most = 0;
  for (let k = 0; k < sums.length; k += 3) {
    least += Math.min(sums[k], sums[k + 1], sums[k + 2]);
    most += Math.max(sums[k], sums[k + 1], sums[k + 2]);
  }
  return most > 0 ? least / most : 0;
}

// A soft glow behind each small bright spot: a run of lit columns (every
// beam lies at the same height) less than GLARE.spot wide and tall. point:
// how wide one point of the picture is on the card (m).
function glare(context, looks, sums, nx, nz, point) {
  const spot = GLARE.spot / point;
  const radius = GLARE.radius / point;
  let start = -1;
  for (let i = 0; i <= nx; i += 1) {
    let lit = false;
    for (let j = 0; i < nx && j < nz; j += 1) lit = lit || looks[j * nx + i] > GLARE.from;
    if (lit && start < 0) start = i;
    if (lit || start < 0) continue;
    // The run from column `start` to i − 1 has ended: its brightest point and height.
    let best = start;
    let low = nz;
    let high = 0;
    for (let j = 0; j < nz; j += 1) {
      for (let c = start; c < i; c += 1) {
        const k = j * nx + c;
        if (looks[k] <= GLARE.from) continue;
        low = Math.min(low, j);
        high = Math.max(high, j);
        if (looks[k] > looks[best]) best = k;
      }
    }
    if (i - start < spot && high - low < spot) {
      const x = (start + i) / 2;
      const y = nz - (low + high + 1) / 2;
      const colour = mixed([sums[3 * best], sums[3 * best + 1], sums[3 * best + 2]])
        .map(function (c) { return Math.round(255 * c); }).join(",");
      const glow = context.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, "rgba(" + colour + "," + looks[best] + ")");
      glow.addColorStop(0.4, "rgba(" + colour + "," + 0.8 * looks[best] + ")");
      glow.addColorStop(1, "rgba(" + colour + ",0)");
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = glow;
      context.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
      context.globalCompositeOperation = "source-over";
    }
    start = -1;
  }
}

// A monochrome camera's picture: its 10-bit counts as greys, as an eye in
// front of the sensor would see them.
export function paintCamera(canvas, shot) {
  const nx = shot.xs.length;
  const nz = shot.zs.length;
  if (canvas.width !== nx) canvas.width = nx;
  if (canvas.height !== nz) canvas.height = nz;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = FINISHES.cameraDark;
  context.fillRect(0, 0, nx, nz);
  const picture = context.getImageData(0, 0, nx, nz);
  for (let j = 0; j < nz; j += 1) {
    const row = nz - 1 - j;
    for (let i = 0; i < nx; i += 1) {
      const grey = 255 * shot.counts[j * nx + i] / 1023;
      const out = 4 * (row * nx + nx - 1 - i);
      picture.data[out] = grey;
      picture.data[out + 1] = grey;
      picture.data[out + 2] = grey;
    }
  }
  context.putImageData(picture, 0, 0);
}

// The meter's display: its reading in glowing digits.
export function paintMeter(canvas, text) {
  const context = canvas.getContext("2d");
  context.fillStyle = FINISHES.display;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = FINISHES.displayText;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const big = Math.round(canvas.height * 0.3);
  const small = Math.round(big * 0.62);
  const font = function (px) { return "600 " + px + "px 'Noto Sans', sans-serif"; };
  // "2.97 × 10⁻³ W" → "2.97 × 10", "−3" raised and smaller, " W": the
  // site's font has no superscript minus (it was left out: "10³").
  const parts = /^(.*?)([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)(.*)$/.exec(text);
  if (!parts) {
    context.font = font(big);
    context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width * 0.92);
    return;
  }
  const exponent = Array.from(parts[2]).map(function (c) { return "−0123456789"["⁻⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c)]; }).join("");
  context.font = font(big);
  const before = context.measureText(parts[1]).width;
  const after = context.measureText(parts[3]).width;
  context.font = font(small);
  const raised = context.measureText(exponent).width;
  const total = before + raised + after;
  const squeeze = Math.min(1, canvas.width * 0.92 / total);
  const middle = canvas.height / 2;
  context.save();
  context.translate(canvas.width / 2, middle);
  context.scale(squeeze, squeeze);
  context.textAlign = "left";
  let x = -total / 2;
  context.font = font(big);
  context.fillText(parts[1], x, 0);
  x += before;
  context.font = font(small);
  context.fillText(exponent, x, -big * 0.32);
  x += raised;
  context.font = font(big);
  context.fillText(parts[3], x, 0);
  context.restore();
}
