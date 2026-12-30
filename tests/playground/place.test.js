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
