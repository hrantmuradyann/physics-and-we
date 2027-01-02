// Where things stand on the optics playground's table, in plain numbers
// (stage P7 on; docs/playground-plan.md).
//
// An ES module with no three.js in it, so tests/playground/place.test.js
// can run it in Node. scene.js uses it.
//
//   besidePart(part, offset)   → { x, y, angle }: a box's place next to its part
//   cablePath({ from, fromDir, to, toDir, length, radius, side })
//                              → [[x, y, z], …]: the points a cable runs through
//   onHole, onStep, clampToArea, overlaps, withinReach, turnTowards
//                              moving and turning (stage P8)
//   nextId, freeHoleNear       adding a part (stage P9)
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
//
// `over` (optional): boxes the cable may lie across, each { place, footprint,
// top } (its table place, its footprint as in overlaps() below, its height):
// over one the cable rests on its top, and just past its edge it slopes
// down to the table (over DRAPE). `toLead` (optional) is how far the cable
// leaves the `to` end straight (a socket on a box's top: a short way up).

export const CABLE_POINTS = 40;
export const MAX_BOW = 0.1;      // m: a long cable's loop, kept tidy
const SETTLE = 0.006;            // m: how gently the cable settles onto the table
const DRAPE = 0.02;              // m: past a box's edge, the cable reaches the table within this

// How far a point of the scene (x, z) is outside a box's footprint (0 inside).
function outside(box, x, z) {
  const dx = x - box.place.x;
  const dy = -z - box.place.y;
  const cos = Math.cos(box.place.angle || 0);
  const sin = Math.sin(box.place.angle || 0);
  const lx = cos * dx + sin * dy;
  const ly = -sin * dx + cos * dy;
  const f = box.footprint;
  return Math.hypot(Math.max(f.minX - lx, 0, lx - f.maxX), Math.max(f.minY - ly, 0, ly - f.maxY));
}

// The lowest the cable may be at (x, z): its radius above the table, or
// above a box's top it lies on, easing down to the table past its edge.
function floorAt(boxes, x, z, radius) {
  let floor = radius;
  boxes.forEach(function (box) {
    const share = Math.min(1, outside(box, x, z) / DRAPE);
    const ease = 1 - share * share * (3 - 2 * share);
    floor = Math.max(floor, radius + box.top * ease);
  });
  return floor;
}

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
  const handleTo = plus(to, times(toDir, options.toLead > 0 ? Math.min(reach, options.toLead) : reach));
  const boxes = options.over || [];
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
    out[1] = softMax(point[1] - fall * grow, floorAt(boxes, out[0], out[2], radius), SETTLE * grow);
    return out;
  });
}

// ----- Moving and turning things on the table (stage P8) -----
//
// Places are { x, y, angle } in the table's frame. A piece (a part or its
// box) also has its footprint: the rectangle it covers in its own frame,
// { minX, maxX, minY, maxY } (m; x along it, y to its left).

// The nearest hole's centre, (i + ½)·pitch: where a post stands.
export function onHole(value, pitch) {
  return (Math.round(value / pitch - 0.5) + 0.5) * pitch;
}

// The nearest multiple of step (a finer grid through the middle).
export function onStep(value, step) {
  return Math.round(value / step) * step;
}

// Kept inside the area the light is followed in ({ xMin, xMax, yMin, yMax }).
export function clampToArea(place, area) {
  return {
    x: Math.min(area.xMax, Math.max(area.xMin, place.x)),
    y: Math.min(area.yMax, Math.max(area.yMin, place.y)),
    angle: place.angle
  };
}

// A piece's footprint's four corners on the table.
function corners(piece) {
  const f = piece.footprint;
  const cos = Math.cos(piece.angle || 0);
  const sin = Math.sin(piece.angle || 0);
  return [[f.minX, f.minY], [f.maxX, f.minY], [f.maxX, f.maxY], [f.minX, f.maxY]].map(function (corner) {
    return [piece.x + cos * corner[0] - sin * corner[1], piece.y + sin * corner[0] + cos * corner[1]];
  });
}

// Do two pieces stand on each other? Two rectangles, each turned its own
// way, are apart if some edge's direction separates them (the separating
// axis test: only the four edge directions need trying). Touching is not
// overlapping.
export function overlaps(a, b) {
  const ca = corners(a);
  const cb = corners(b);
  const axes = [a.angle || 0, (a.angle || 0) + Math.PI / 2, b.angle || 0, (b.angle || 0) + Math.PI / 2];
  for (const angle of axes) {
    const ax = Math.cos(angle);
    const ay = Math.sin(angle);
    const along = function (corner) { return corner[0] * ax + corner[1] * ay; };
    const pa = ca.map(along);
    const pb = cb.map(along);
    if (Math.max(...pa) <= Math.min(...pb) + 1e-9 || Math.max(...pb) <= Math.min(...pa) + 1e-9) return false;
  }
  return true;
}

// A box held within its cable's reach of its part: if `place` is further
// than `reach` from `anchor`, it is moved straight towards it until it is
// exactly that far (its angle kept). So a part dragged away pulls its box
// along, and a box cannot be dragged off further than its cable allows.
export function withinReach(anchor, place, reach) {
  const dx = place.x - anchor.x;
  const dy = place.y - anchor.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= reach) return { x: place.x, y: place.y, angle: place.angle };
  return { x: anchor.x + dx * reach / distance, y: anchor.y + dy * reach / distance, angle: place.angle };
}

// The angle from a piece's middle towards a point, in steps of `step`
// (rad; 0 for none): the turning knob follows the pointer.
export function turnTowards(centre, point, step) {
  const angle = Math.atan2(point.y - centre.y, point.x - centre.x);
  return step > 0 ? Math.round(angle / step) * step : angle;
}

// ----- Adding parts (stage P9) -----

// A new part's id: its kind's name, or with the first free number after it
// (mirror, mirror2, mirror3, …), so it never takes the id of a part on the table.
export function nextId(kind, ids) {
  if (ids.indexOf(kind) === -1) return kind;
  let n = 2;
  while (ids.indexOf(kind + n) !== -1) n += 1;
  return kind + n;
}

// The hole nearest `centre` (table frame) inside `area` where `fits(place)`
// says a new part may stand, place = { x, y, angle: 0 }; null if none does.
// Holes at the same distance are tried in a fixed order (by y, then x).
export function freeHoleNear(centre, pitch, area, fits) {
  // The table has about 96 000 holes, so they are looked at in a square
  // round the centre that doubles until a free one is found: one found no
  // farther than the square's half side (`reach`) is the nearest, as every
  // hole that near is in the square.
  const first = function (min) { return Math.ceil(min / pitch - 0.5); };
  const last = function (max) { return Math.floor(max / pitch - 0.5); };
  for (let reach = 8 * pitch; ; reach *= 2) {
    const whole = centre.x - reach <= area.xMin && centre.x + reach >= area.xMax &&
      centre.y - reach <= area.yMin && centre.y + reach >= area.yMax;
    const holes = [];
    for (let i = first(Math.max(area.xMin, centre.x - reach)); i <= last(Math.min(area.xMax, centre.x + reach)); i += 1) {
      for (let j = first(Math.max(area.yMin, centre.y - reach)); j <= last(Math.min(area.yMax, centre.y + reach)); j += 1) {
        const x = (i + 0.5) * pitch;
        const y = (j + 0.5) * pitch;
        holes.push({ x: x, y: y, distance: Math.hypot(x - centre.x, y - centre.y) });
      }
    }
    holes.sort(function (a, b) {
      return a.distance - b.distance || a.y - b.y || a.x - b.x;
    });
    for (const hole of holes) {
      if (!whole && hole.distance > reach) break;
      const place = { x: hole.x, y: hole.y, angle: 0 };
      if (fits(place)) return place;
    }
    if (whole) return null;
  }
}

// ----- The ruler -----

const MIDDLE_CATCH = 0.012;   // m: a part's middle this near the pointer is caught
const HOLE_CATCH = 0.008;     // and a hole
const RULER_STEP = 0.001;     // elsewhere the ruler goes in whole millimetres

// Where the ruler's end goes for the pointer at `point`: to the middle of a
// part near it (middles: [{ x, y }]), else to a hole near it, else there.
export function rulerCatch(point, middles, pitch) {
  const near = function (place, reach) { return Math.hypot(place.x - point.x, place.y - point.y) <= reach; };
  const caught = middles.filter(function (middle) { return near(middle, MIDDLE_CATCH); });
  if (caught.length) {
    caught.sort(function (a, b) {
      return Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y);
    });
    return { x: caught[0].x, y: caught[0].y };
  }
  const hole = { x: onHole(point.x, pitch), y: onHole(point.y, pitch) };
  if (near(hole, HOLE_CATCH)) return hole;
  return { x: onStep(point.x, RULER_STEP), y: onStep(point.y, RULER_STEP) };
}

// How far b is from a (m), and the angle of the line between them to the
// table's rows (rad, 0 along a row to π/2 across them).
export function measured(a, b) {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  return { distance: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
}

// ----- What a view shows -----

// Where a view must stand so that everything on the table is in sight.
// points: [[x, y, z]], the corners of what must be seen (scene frame);
// free: the part of the board nothing covers (the chosen part's card and the
// buttons lie over the rest), { left, right, top, bottom } with the board
// from −1 to 1, left to right and bottom to top.

// From straight above: the middle of the view and half the height it shows,
// never less than `least`.
export function frameTop({ points, free, aspect, least }) {
  const xs = points.map(function (point) { return point[0]; });
  const zs = points.map(function (point) { return point[2]; });
  const wide = Math.max(...xs) - Math.min(...xs);
  const deep = Math.max(...zs) - Math.min(...zs);
  const half = Math.max(least, wide / (free.right - free.left) / aspect, deep / (free.top - free.bottom));
  return {
    x: (Math.max(...xs) + Math.min(...xs)) / 2 - half * aspect * (free.left + free.right) / 2,
    z: (Math.max(...zs) + Math.min(...zs)) / 2 + half * (free.top + free.bottom) / 2,
    half: half
  };
}

// From an angle: the point of the table the camera looks at and how far it
// stands from it, between `nearest` and `farthest`. polar, azimuth and fov
// (rad) as three.js has them. What is nearer looks bigger, so there is no
// short formula: a few rounds of "look there, see what sticks out, correct".
export function frameAngled({ points, free, aspect, polar, azimuth, fov, nearest, farthest }) {
  const back = [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
  const right = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  const up = [-Math.cos(polar) * Math.sin(azimuth), Math.sin(polar), -Math.cos(polar) * Math.cos(azimuth)];
  const dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
  const lens = Math.tan(fov / 2);
  const place = { x: 0, z: 0, radius: nearest };

  // Where a point of the scene is on the board.
  const seen = function (point) {
    const from = [point[0] - place.x, point[1], point[2] - place.z];
    const far = Math.max(0.05, place.radius - dot(from, back));
    return [dot(from, right) / (far * lens * aspect), dot(from, up) / (far * lens)];
  };
  // The point of the table seen at a place of the board.
  const under = function (sx, sy) {
    const ray = [0, 1, 2].map(function (i) {
      return -back[i] + right[i] * sx * lens * aspect + up[i] * sy * lens;
    });
    const t = place.radius * back[1] / -ray[1];
    return { x: place.x + back[0] * place.radius + ray[0] * t, z: place.z + back[2] * place.radius + ray[2] * t };
  };

  for (let round = 0; round < 40; round += 1) {
    const all = points.map(seen);
    const sx = all.map(function (one) { return one[0]; });
    const sy = all.map(function (one) { return one[1]; });
    const box = { left: Math.min(...sx), right: Math.max(...sx), bottom: Math.min(...sy), top: Math.max(...sy) };
    const size = Math.max((box.right - box.left) / (free.right - free.left), (box.top - box.bottom) / (free.top - free.bottom));
    place.radius = Math.min(farthest, Math.max(nearest, place.radius * size));
    // The table's point in the middle of what is seen goes to the free part's middle.
    const middle = under((box.left + box.right) / 2, Math.min(0.9, (box.bottom + box.top) / 2));
    const wanted = under((free.left + free.right) / 2, (free.bottom + free.top) / 2);
    place.x += middle.x - wanted.x;
    place.z += middle.z - wanted.z;
  }
  return place;
}
