/* Where things stand on the table (js/playground/ui/place.js, stage P7 on):
   a box's place beside its part, and the cable between them. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { assertClose } = require("./helpers.js");

const load = () => import(path.join(__dirname, "../../js/playground/ui/place.js"));

function lengthOf(points) {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]);
  }
  return total;
}

function direction(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = Math.hypot(d[0], d[1], d[2]);
  return d.map((x) => x / n);
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test("a box beside its part: the offset turns with the part", async () => {
  const { besidePart } = await load();
  const box = besidePart({ x: 0.1, y: 0.2, angle: Math.PI / 2 }, { x: -0.12, y: -0.05, angle: 0.5 });
  assertClose(box.x, 0.1 + 0.05, 1e-12);
  assertClose(box.y, 0.2 - 0.12, 1e-12);
  assertClose(box.angle, Math.PI / 2 + 0.5, 1e-12);
  assert.deepEqual(besidePart({ x: 0, y: 0, angle: 0 }, { x: 0.3, y: 0 }), { x: 0.3, y: 0, angle: 0 });
});

test("a cable: from one end to the other, leaving each along its direction, never below the table", async () => {
  const { cablePath, CABLE_POINTS } = await load();
  const from = [0, 0.1, 0];                 // a laser head's back, at beam height
  const to = [-0.2, 0.025, 0.15];           // its supply's socket
  const points = cablePath({ from, fromDir: [-1, 0, 0], to, toDir: [1, 0, 0], length: 1, radius: 0.0035, side: 1 });
  assert.equal(points.length, CABLE_POINTS);
  assert.deepEqual(points[0], from);
  points[points.length - 1].forEach((value, i) => assertClose(value, to[i], 1e-12, "the far end", 1e-12));
  assert.ok(dot(direction(points[0], points[1]), [-1, 0, 0]) > 0.95, "leaves the head backwards");
  assert.ok(dot(direction(points[points.length - 1], points[points.length - 2]), [1, 0, 0]) > 0.95, "goes into the socket");
  for (const point of points) assert.ok(point[1] >= 0.0035 - 1e-12, "never below its own radius");
  const lowest = Math.min(...points.map((point) => point[1]));
  assert.ok(lowest < 0.006, "its middle lies on the table");
});

test("a tight cable runs straight; slack bows it out, more slack further, always to its own side", async () => {
  const { cablePath, MAX_BOW } = await load();
  const lay = (length, side, to) => cablePath({
    from: [0, 0.004, 0], fromDir: [1, 0, 0], to: to || [0.5, 0.004, 0], toDir: [-1, 0, 0], length, radius: 0.002, side
  });
  const tight = lay(0.5, 1);
  assertClose(lengthOf(tight), 0.5, 0.01, "about its own length");
  for (const point of tight) assert.ok(Math.abs(point[2]) < 1e-9, "straight");
  const bowOf = (points) => points.reduce((most, point) => (Math.abs(point[2]) > Math.abs(most) ? point[2] : most), 0);
  const some = bowOf(lay(0.52, 1));
  const more = bowOf(lay(0.55, 1));
  assert.ok(Math.abs(more) > Math.abs(some) && Math.abs(some) > 0.05, "more slack, a wider bow");
  assert.ok(Math.abs(bowOf(lay(5, 1))) <= MAX_BOW + 1e-12, "a very long cable keeps a tidy loop");
  assert.equal(Math.sign(bowOf(lay(0.52, -1))), -Math.sign(some), "the other side");
  // Moving the far end a little moves the cable a little, on the same side.
  const near = lay(0.52, 1, [0.45, 0.004, 0.02]);
  assert.equal(Math.sign(bowOf(near)), Math.sign(some));
  const before = lay(0.52, 1, [0.45, 0.004, 0.0201]);
  const most = Math.max(...near.map((point, i) => Math.hypot(point[0] - before[i][0], point[2] - before[i][2])));
  assert.ok(most < 0.001, "a 0.1 mm move shifts it by under 1 mm");
});

test("a cable's first side: its loop away from the part's beam", async () => {
  const { cablePath, sideOf } = await load();
  const from = [0, 0.1, 0];
  const to = [-0.05, 0.02, 0.15];
  const side = sideOf(from, to, [1, 0, 0]);
  const points = cablePath({ from, fromDir: [-1, 0, 0], to, toDir: [1, 0, 0], length: 1, radius: 0.002, side });
  const middle = points[Math.floor(points.length / 2)];
  assert.ok(middle[0] < Math.min(from[0], to[0]), "it bows backwards, away from the light");
});

test("moving: posts snap to the holes' centres, a box to a finer grid, all inside the area", async () => {
  const { onHole, onStep, clampToArea } = await load();
  assertClose(onHole(0.0, 0.025), 0.0125, 1e-12);
  assertClose(onHole(0.0374, 0.025), 0.0375, 1e-12);
  assertClose(onHole(-0.026, 0.025), -0.0375, 1e-12);
  assertClose(onStep(0.0123, 0.005), 0.01, 1e-12);
  assertClose(onStep(-0.0127, 0.005), -0.015, 1e-12);
  const area = { xMin: -0.72, xMax: 0.72, yMin: -0.52, yMax: 0.52 };
  assert.deepEqual(clampToArea({ x: 0.9, y: -0.6, angle: 1 }, area), { x: 0.72, y: -0.52, angle: 1 });
  assert.deepEqual(clampToArea({ x: 0.1, y: 0.2, angle: 0 }, area), { x: 0.1, y: 0.2, angle: 0 });
});

test("overlaps: apart, touching, on each other, and two turned squares whose boxes would overlap", async () => {
  const { overlaps } = await load();
  const square = { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5 };
  const at = (x, y, angle) => ({ x, y, angle, footprint: square });
  assert.equal(overlaps(at(0, 0, 0), at(2, 0, 0)), false, "apart");
  assert.equal(overlaps(at(0, 0, 0), at(1, 0, 0)), false, "touching");
  assert.equal(overlaps(at(0, 0, 0), at(0.9, 0.3, 0)), true, "on each other");
  const turn = Math.PI / 4;
  // Their upright bounding boxes (±0.71) overlap, but along the diagonal they are 1.06 apart.
  assert.equal(overlaps(at(0, 0, turn), at(0.75, 0.75, turn)), false, "turned, apart");
  assert.equal(overlaps(at(0, 0, turn), at(0.6, 0.6, turn)), true, "turned, on each other");
  const long = { x: 0, y: 0, angle: Math.PI / 2, footprint: { minX: -0.3, maxX: 0, minY: -0.02, maxY: 0.02 } };
  assert.equal(overlaps(long, at(0, -0.2, 0)), true, "a laser turned to point along y reaches 0.3 behind it");
  assert.equal(overlaps(long, at(0.6, -0.2, 0)), false);
});

test("a box within its cable's reach: left where it is, or pulled to exactly the reach", async () => {
  const { withinReach } = await load();
  assert.deepEqual(withinReach({ x: 0, y: 0 }, { x: 0.3, y: 0.4, angle: 2 }, 0.6), { x: 0.3, y: 0.4, angle: 2 });
  const pulled = withinReach({ x: 0.1, y: 0 }, { x: 0.1, y: -1.0, angle: 2 }, 0.5);
  assertClose(pulled.x, 0.1, 1e-12);
  assertClose(pulled.y, -0.5, 1e-12);
  assert.equal(pulled.angle, 2);
});

test("turning towards the pointer, in 5° steps or freely", async () => {
  const { turnTowards } = await load();
  const DEG = Math.PI / 180;
  assertClose(turnTowards({ x: 1, y: 1 }, { x: 2, y: 2 }, 0), 45 * DEG, 1e-12);
  assertClose(turnTowards({ x: 0, y: 0 }, { x: Math.cos(47 * DEG), y: Math.sin(47 * DEG) }, 5 * DEG), 45 * DEG, 1e-12);
  assertClose(turnTowards({ x: 0, y: 0 }, { x: 0, y: -1 }, 5 * DEG), -90 * DEG, 1e-12);
});

test("a cable from a socket on a box's top rises out of it and lies across the box, never through it", async () => {
  const { cablePath } = await load();
  const radius = 0.002;
  const box = { place: { x: 0, y: 0, angle: 0.4 }, footprint: { minX: -0.045, maxX: 0.045, minY: -0.08, maxY: 0.08 }, top: 0.03 };
  const cos = Math.cos(0.4);
  const sin = Math.sin(0.4);
  const inside = (point) => {
    const lx = cos * point[0] + sin * -point[2];
    const ly = -sin * point[0] + cos * -point[2];
    return lx > -0.045 && lx < 0.045 && ly > -0.08 && ly < 0.08;
  };
  const socket = [-sin * -0.06, 0.036, -(cos * -0.06)];    // (0, −0.06) in the box's frame, on its top
  for (const head of [[0, 0.1, -0.36], [0.3, 0.1, 0.2], [-0.25, 0.1, 0.25], [0.1, 0.1, -0.1]]) {
    const points = cablePath({ from: head, fromDir: [-1, 0, 0], to: socket, toDir: [0, 1, 0], toLead: 0.03,
      length: 1.2, radius, side: 1, over: [box] });
    for (const point of points) {
      if (inside(point)) assert.ok(point[1] >= box.top + radius - 1e-9, "on the box's top, not through it");
      assert.ok(point[1] >= radius - 1e-12, "never below the table");
    }
    const last = points[points.length - 1];
    assert.ok(direction(last, points[points.length - 2])[1] > 0.6, "it leaves the socket upwards");
  }
});

test("a new part's id: its kind, or the first free number after it", async () => {
  const { nextId } = await load();
  assert.equal(nextId("mirror", ["laser", "lens"]), "mirror");
  assert.equal(nextId("mirror", ["mirror"]), "mirror2");
  assert.equal(nextId("mirror", ["mirror", "mirror2", "mirror4"]), "mirror3");
});

test("the free hole nearest the middle: the nearest one that fits, inside the area, or none", async () => {
  const { freeHoleNear } = await load();
  const area = { xMin: -0.1, xMax: 0.1, yMin: -0.05, yMax: 0.05 };
  const everywhere = () => true;
  const isAt = (place, x, y) => {
    assertClose(place.x, x, 1e-12, "x", 1e-12);
    assertClose(place.y, y, 1e-12, "y", 1e-12);
    assert.equal(place.angle, 0);
  };
  isAt(freeHoleNear({ x: 0.03, y: 0.01 }, 0.025, area, everywhere), 0.0375, 0.0125);
  // The nearest taken: the next nearest.
  const notThere = (place) => !(Math.abs(place.x - 0.0375) < 1e-9 && Math.abs(place.y - 0.0125) < 1e-9);
  const next = freeHoleNear({ x: 0.03, y: 0.01 }, 0.025, area, notThere);
  assertClose(Math.hypot(next.x - 0.03, next.y - 0.01), Math.hypot(0.0125 - 0.03, 0.0125 - 0.01), 1e-12, "one hole further");
  // Far outside: the nearest hole inside the area.
  const edge = freeHoleNear({ x: 5, y: 5 }, 0.025, area, everywhere);
  isAt(edge, 0.0875, 0.0375);
  assert.equal(freeHoleNear({ x: 0, y: 0 }, 0.025, area, () => false), null);
});

test("the free hole on the whole 10 × 6 m table: the same nearest hole as looking at every one, found quickly", async () => {
  const { freeHoleNear } = await load();
  const area = { xMin: -4.97, xMax: 4.97, yMin: -2.97, yMax: 2.97 };
  const centre = { x: 1.23, y: -0.41 };
  // Taken: everything within 0.3 m of the centre (a crowded middle).
  const fits = (place) => Math.hypot(place.x - centre.x, place.y - centre.y) > 0.3;
  const started = Date.now();
  const found = freeHoleNear(centre, 0.025, area, fits);
  assert.ok(Date.now() - started < 200, "quick");
  let best = null;
  for (let i = -199; i <= 198; i += 1) {
    for (let j = -119; j <= 118; j += 1) {
      const place = { x: (i + 0.5) * 0.025, y: (j + 0.5) * 0.025 };
      if (place.x < area.xMin || place.x > area.xMax || place.y < area.yMin || place.y > area.yMax || !fits(place)) continue;
      const d = Math.hypot(place.x - centre.x, place.y - centre.y);
      if (!best || d < best.d) best = { d: d };
    }
  }
  assertClose(Math.hypot(found.x - centre.x, found.y - centre.y), best.d, 1e-12, "as near as the nearest", 1e-12);
  // A far corner of the table is in reach too.
  const corner = freeHoleNear({ x: 4.9, y: 2.9 }, 0.025, area, () => true);
  assert.ok(corner.x > 4.8 && corner.y > 2.8);
});

test("a view from above: everything fits in the part of the board nothing covers", async () => {
  const { frameTop } = await load();
  const points = [[-0.5, 0, 0.1], [0.3, 0.1, -0.2]];
  const free = { left: -0.4, right: 0.8, bottom: -0.9, top: 0.9 };
  const aspect = 1.6;
  const view = frameTop({ points, free, aspect, least: 0.1 });
  const across = points.map((p) => (p[0] - view.x) / (view.half * aspect));
  const upward = points.map((p) => -(p[2] - view.z) / view.half);
  assertClose(across[0], -0.4, 1e-9);                      // as wide as the free part
  assertClose(across[1], 0.8, 1e-9);
  assertClose((upward[0] + upward[1]) / 2, 0, 1e-9);       // and in its middle
  assert.equal(frameTop({ points, free, aspect, least: 2 }).half, 2);
});

test("a view from an angle: everything fits beside a card, above one, and however it lies", async () => {
  const { frameAngled } = await load();
  const polar = 55 * Math.PI / 180;
  const azimuth = 18 * Math.PI / 180;
  const fov = 35 * Math.PI / 180;
  // Where three.js's camera on that sphere shows a point.
  const seen = (point, place, aspect) => {
    const back = [Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)];
    const right = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
    const up = [                                           // back × right
      back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]
    ];
    const from = [point[0] - place.x, point[1], point[2] - place.z];
    const far = (place.radius - dot(from, back)) * Math.tan(fov / 2);
    return [dot(from, right) / far / aspect, dot(from, up) / far];
  };
  const box = (x0, x1, z0, z1) => [x0, x1].flatMap((x) => [0, 0.15].flatMap((y) => [z0, z1].map((z) => [x, y, z])));
  const tables = [box(-0.5, 0.5, -0.05, 0.05), box(0, 0.1, -0.6, 0.6), box(1.2, 2, -1.5, -1), box(-0.02, 0.02, 0, 0.02)];
  const boards = [
    { free: { left: -0.4, right: 0.75, bottom: -0.88, top: 0.95 }, aspect: 1.57 },
    { free: { left: -0.9, right: 0.9, bottom: 0.18, top: 0.92 }, aspect: 0.76 }
  ];
  tables.forEach((points, i) => boards.forEach(({ free, aspect }) => {
    const place = frameAngled({ points, free, aspect, polar, azimuth, fov, nearest: 0.8, farthest: 30 });
    const all = points.map((point) => seen(point, place, aspect));
    all.forEach(([sx, sy]) => {
      assert.ok(sx > free.left - 0.01 && sx < free.right + 0.01 && sy > free.bottom - 0.01 && sy < free.top + 0.01,
        `table ${i}: a corner at ${sx.toFixed(3)}, ${sy.toFixed(3)}`);
    });
    if (i < 3) {                                           // as near as it can be: it fills the free part one way
      const wide = (Math.max(...all.map((one) => one[0])) - Math.min(...all.map((one) => one[0]))) / (free.right - free.left);
      const high = (Math.max(...all.map((one) => one[1])) - Math.min(...all.map((one) => one[1]))) / (free.top - free.bottom);
      assertClose(Math.max(wide, high), 1, 0.01);
    } else {
      assert.equal(place.radius, 0.8);
    }
  }));
});
