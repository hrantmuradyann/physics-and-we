// Where things stand on the optics playground's table, in plain numbers
// (stage P7 on; docs/playground-plan.md).
//
// An ES module with no three.js in it, so tests/playground/place.test.js
// can run it in Node. scene.js uses it.
//
//   besidePart(part, offset)   → { x, y, angle }: a box's place next to its part
//   cablePath({ from, fromDir, to, toDir, length, radius, side })
//                              → [[x, y, z], …]: the points a cable runs through
//
// Two frames:
// - The table's (besidePart): x along the table, y across it, angles
//   counterclockwise from x, as OpticsEngine.trace takes them.
// - The scene's (cablePath): [x, y, z] with y up and the table top at
//   y = 0, as three.js has it.

// A box's place on the table, from its part's place and the box's offset
// in the part's own frame (x along the part's beam, y to its left).
export function besidePart(part, offset) {
  const cos = Math.cos(part.angle || 0);
  const sin = Math.sin(part.angle || 0);
  return {
    x: part.x + cos * offset.x - sin * offset.y,
    y: part.y + sin * offset.x + cos * offset.y,
    angle: (part.angle || 0) + (offset.angle || 0)
  };
}

// ----- A cable between a part and its box -----
//
// The cable leaves each end along that end's direction, falls to the table
// and lies on it. Its shape is a cubic curve from one end to the other,
// with two changes made to it:
// - gravity: the middle is pulled down onto the table (never below it:
//   the cable's own radius is the lowest it goes);
// - slack: a cable longer than the curve bows out sideways. A bow of
//   height h over a span c is about c + 8h²/(3c) long (a flat parabola),
//   so the slack L − c gives h = √(3c(L − c)/8), at most MAX_BOW.
// `side` (+1 or −1) is the side it bows to, along (−Δz, 0, Δx) of the line
// from `from` to `to`. The caller keeps it, so the bow never jumps across
// while a box is moved (sideOf gives a first one).
//
// Both changes grow as sin²(πt) along the cable, which is 0 and flat at
// its ends: the cable still leaves each end along its direction. Every
// number moves smoothly with the ends, so a moved box drags a smoothly
// changing cable.

export const CABLE_POINTS = 40;
export const MAX_BOW = 0.1;      // m: a long cable's loop, kept tidy
const SETTLE = 0.006;            // m: how gently the cable settles onto the table

function plus(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function times(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
function size(a) { return Math.hypot(a[0], a[1], a[2]); }
function unit(a) {
  const length = size(a);
  return length > 0 ? times(a, 1 / length) : [1, 0, 0];
}

// The larger of a and b, with the corner between them rounded over a
// width k: (a + b + √((a − b)² + k²))/2. Never below either; k = 0 is max().
function softMax(a, b, k) {
  return (a + b + Math.sqrt((a - b) * (a - b) + k * k)) / 2;
}

function cubic(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return plus(plus(times(p0, u * u * u), times(p1, 3 * u * u * t)), plus(times(p2, 3 * u * t * t), times(p3, t * t * t)));
}

// The side a cable bows to at first: away from `away` (a horizontal
// direction, e.g. where the part's light goes), so a loop stays out of the beam.
export function sideOf(from, to, away) {
  const across = [-(to[2] - from[2]), 0, to[0] - from[0]];
  return across[0] * away[0] + across[2] * away[2] > 0 ? -1 : 1;
}

export function cablePath(options) {
  const from = options.from;
  const to = options.to;
  const fromDir = unit(options.fromDir);
  const toDir = unit(options.toDir);
  const radius = options.radius;
  const side = options.side < 0 ? -1 : 1;
  const span = size(plus(to, times(from, -1)));

  // The curve leaves each end along its direction for about a third of the span.
  const reach = Math.min(0.1, Math.max(0.02, 0.35 * span));
  const handleFrom = plus(from, times(fromDir, reach));
  const handleTo = plus(to, times(toDir, reach));
  const base = [];
  let baseLength = 0;
  for (let i = 0; i < CABLE_POINTS; i += 1) {
    base.push(cubic(from, handleFrom, handleTo, to, i / (CABLE_POINTS - 1)));
    if (i > 0) baseLength += size(plus(base[i], times(base[i - 1], -1)));
  }

  // Sideways: across the line between the ends (or across the first end's
  // direction, if the ends are above each other).
  let across = [-(to[2] - from[2]), 0, to[0] - from[0]];
  if (Math.hypot(across[0], across[2]) < 1e-9) across = [-fromDir[2], 0, fromDir[0]];
  if (Math.hypot(across[0], across[2]) < 1e-9) across = [0, 0, 1];
  across = unit(across);

  const slack = Math.max(0, options.length - baseLength);
  const bow = Math.min(MAX_BOW, Math.sqrt(3 * baseLength * slack / 8));
  const fall = 1.5 * Math.max(from[1], to[1]);   // deep enough to bring the middle down to the table

  return base.map(function (point, i) {
    const t = i / (CABLE_POINTS - 1);
    const grow = Math.pow(Math.sin(Math.PI * t), 2);
    const out = plus(point, times(across, side * bow * grow));
    out[1] = softMax(point[1] - fall * grow, radius, SETTLE * grow);
    return out;
  });
}
