// Which beam a click on the table meant, and what its light is there: the
// small label on the board (page.js showBeam). Plain numbers, no drawing. An
// ES module, imported by scene.js.
//
//   beamAt({ pieces, origin, toward, perPixel, slack })
//     → { piece, z, point: { x, y } } or null
//     pieces: light.js piecesOf(...); origin, toward (a unit vector): the line
//     of sight through the pointer in the table's frame, [x, y, z up] (m);
//     perPixel(x, y): how much of the table one pixel covers there (m);
//     slack: how many pixels beside a beam still count as on it
//   readBeam(pieces, found)
//     → { source, sourceKind, power (W), width (m, 1/e²), J, from, to (the
//         shortest and longest wavelength in it, m), white, others }
//     others: how many more beams run at that place (one coming back along
//     the same line, say)

import { BEAM_HEIGHT } from "./models.js";
import { radii, radiiOf, isSeen, edgeOf } from "./light.js";

const SAME_DISTANCE = 3;       // pixels: of beams this close to the pointer alike, the strongest counts
const HERE = 3e-3;             // m: other beams this close run at the same place
const COUNTS = 0.1;            // a wavelength with less than this share of the strongest's power is left out
const EVEN = 0.5;              // white: no wavelength weakened to less than this share of the one that came best

// The place on a beam nearest to the line of sight: { z, gap }, z along the
// beam from its start (m), gap from the line to there, [x, y, z up] (m).
function nearest(segment, origin, toward) {
  const beam = [segment.dir.x, segment.dir.y, 0];
  const from = [segment.start.x - origin[0], segment.start.y - origin[1], BEAM_HEIGHT - origin[2]];
  const dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
  // Two lines: the beam's start + z·beam, and origin + t·toward.
  const c = dot(beam, toward);
  const slant = 1 - c * c;
  let z = slant > 1e-9 ? (c * dot(from, toward) - dot(from, beam)) / slant : 0;
  z = Math.min(segment.length, Math.max(0, z));
  const t = Math.max(0, dot(from, toward) + z * c);
  const gap = [0, 1, 2].map(function (i) { return from[i] + z * beam[i] - t * toward[i]; });
  return { z: z, gap: gap };
}

function pointOn(segment, z) {
  return { x: segment.start.x + segment.dir.x * z, y: segment.start.y + segment.dir.y * z };
}

// How far the line of sight passes beside the beam's light, 0 through it (m).
// The light may be wider than it is high.
function besideLight(segment, spot) {
  const both = radiiOf(segment, spot.z);
  const edge = edgeOf(segment);
  const dir = segment.dir;
  const along = spot.gap[0] * dir.x + spot.gap[1] * dir.y;       // past the beam's end
  const across = spot.gap[1] * dir.x - spot.gap[0] * dir.y;
  const up = spot.gap[2];
  const off = Math.hypot(across, up);
  // The point is at `places` times the distance of the light's edge.
  const places = Math.hypot(across / (both.h * edge.h), up / (both.v * edge.v));
  const beside = places > 1 ? off * (1 - 1 / places) : 0;
  return Math.hypot(along, beside);
}

export function beamAt(params) {
  const near = [];
  params.pieces.forEach(function (piece) {
    const segment = piece.segment;
    const spot = nearest(segment, params.origin, params.toward);
    const width = radii(segment, spot.z);
    if (!isSeen(piece, width)) return;
    const point = pointOn(segment, spot.z);
    const pixels = besideLight(segment, spot) / params.perPixel(point.x, point.y);
    if (pixels <= params.slack) near.push({ piece: piece, z: spot.z, point: point, pixels: pixels });
  });
  if (!near.length) return null;
  const least = Math.min.apply(null, near.map(function (one) { return one.pixels; }));
  const meant = near.filter(function (one) { return one.pixels <= least + SAME_DISTANCE; });
  meant.sort(function (a, b) { return b.piece.power - a.piece.power; });
  // The label's ring goes to the middle of that beam. If a stronger one runs
  // there, a thin beam inside the wide light coming back, it is the one read.
  const point = meant[0].point;
  let piece = meant[0].piece;
  params.pieces.forEach(function (other) {
    if (other.power > piece.power && runsThrough(other, point)) piece = other;
  });
  const start = piece.segment.start;
  const z = (point.x - start.x) * piece.segment.dir.x + (point.y - start.y) * piece.segment.dir.y;
  return { piece: piece, z: z, point: point };
}

// Does a piece run through this point of the table, bright enough to see?
function runsThrough(piece, point) {
  const segment = piece.segment;
  const x = point.x - segment.start.x;
  const y = point.y - segment.start.y;
  const z = x * segment.dir.x + y * segment.dir.y;
  if (z < 0 || z > segment.length) return false;
  return Math.abs(y * segment.dir.x - x * segment.dir.y) < HERE && isSeen(piece, radii(segment, z));
}

export function readBeam(pieces, found) {
  const P = window.OpticsEngine.polar;
  const segment = found.piece.segment;
  // A built laser's light going there and back is drawn as one beam: read
  // the stronger way, the other is one more beam there.
  const sameWay = found.piece.members.filter(function (one) {
    return one.segment.dir.x * segment.dir.x + one.segment.dir.y * segment.dir.y > 0;
  });
  const power = sameWay.reduce(function (sum, one) { return sum + one.segment.power; }, 0);

  const strongest = Math.max.apply(null, sameWay.map(function (one) { return one.segment.power; }));
  const colours = sameWay.filter(function (one) { return one.segment.power > COUNTS * strongest; })
    .map(function (one) { return one.segment.lam; });
  // White: every wavelength the lamp sends out is in it, none much weaker
  // than the others against what was sent.
  const left = sameWay.map(function (one) { return one.sent > 0 ? one.segment.power / one.sent : 0; });
  const white = found.piece.samples > 1 && sameWay.length === found.piece.samples &&
    Math.min.apply(null, left) > EVEN * Math.max.apply(null, left);

  const others = pieces.filter(function (piece) { return piece !== found.piece && runsThrough(piece, found.point); }).length;
  return {
    source: segment.source,
    sourceKind: segment.sourceKind,
    power: power,
    width: 2 * radii(segment, found.z),
    J: P.sum(sameWay.map(function (one) { return one.segment.J; })),
    from: Math.min.apply(null, colours),
    to: Math.max.apply(null, colours),
    white: white,
    others: others + (sameWay.length < found.piece.members.length ? 1 : 0)
  };
}
