/* surfaces.js against docs/playground-physics.md §4 and §12's test values. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, deepFreeze, plain, DEG } = require("./helpers.js");

const O = loadEngine();
const S = O.surfaces;
const C = O.complex;
const N_BK7 = O.glass.index({ glass: "nbk7", lam: 632.8e-9 });

test("N-BK7 at 632.8 nm: 4.194 % head on, Brewster at 56.57°, critical angle 41.30° (doc §12)", () => {
  const head = S.fresnel(deepFreeze({ n1: 1, n2: N_BK7, theta: 0 }));
  assertClose(head.reflV, 0.04194, 1e-3, "R head on");
  assertClose(head.reflH, head.reflV, 1e-12, "both axes alike head on");
  assertClose(head.rh.re, -head.rv.re, 1e-12, "r_h = −r_v head on: h turns round with the beam");
  const brewster = Math.atan(N_BK7);
  assertClose(brewster / DEG, 56.57, 1e-4, "Brewster's angle");
  assertClose(S.fresnel({ n1: 1, n2: N_BK7, theta: brewster }).reflH, 0, 0, "p is not reflected there", 1e-15);
  const critical = Math.asin(1 / N_BK7);
  assertClose(critical / DEG, 41.30, 1e-4, "critical angle");
  assert.ok(S.snell({ n1: N_BK7, n2: 1, theta: critical - 1e-6 }) !== null);
  assert.equal(S.snell({ n1: N_BK7, n2: 1, theta: critical + 1e-6 }), null, "past it nothing is refracted");
  assertClose(S.snell({ n1: 1, n2: N_BK7, theta: 30 * DEG }), Math.asin(0.5 / N_BK7), 1e-12, "Snell");
});

test("at 45°: R_s 9.557 %, R_p 0.914 %, and R + T = 1 for both, either way through the surface", () => {
  const f = S.fresnel({ n1: 1, n2: N_BK7, theta: 45 * DEG });
  assertClose(f.reflV, 0.09557, 1e-3, "R_s");
  assertClose(f.reflH, 0.00914, 1e-2, "R_p");
  for (const [n1, n2, theta] of [[1, N_BK7, 45 * DEG], [N_BK7, 1, 30 * DEG], [1, 1.8, 80 * DEG]]) {
    const g = S.fresnel({ n1: n1, n2: n2, theta: theta });
    assertClose(g.reflV + g.transV, 1, 1e-12, "s");
    assertClose(g.reflH + g.transH, 1, 1e-12, "p");
    assertClose(C.abs2(g.th), g.transH, 1e-12, "th is power-normalised: |th|² = T");
  }
});

test("total internal reflection at 45° inside N-BK7: |r| = 1, 39.47° between the axes, nothing through", () => {
  const f = S.fresnel({ n1: N_BK7, n2: 1, theta: 45 * DEG });
  assert.equal(f.tir, true);
  assertClose(C.abs(f.rh), 1, 1e-12);
  assertClose(C.abs(f.rv), 1, 1e-12);
  assertClose(Math.abs(C.arg(f.rh) - C.arg(f.rv)) / DEG, 39.47, 3e-4, "phase difference");
  assert.equal(f.transH, 0);
  assert.equal(f.transV, 0);
  assert.equal(S.fresnel({ n1: 1, n2: N_BK7, theta: 45 * DEG }).tir, false);
});

test("reflect and refract directions: a 45° mirror turns the beam by 90°; refraction obeys Snell", () => {
  const out = S.reflect({ x: 1, y: 0 }, { x: -Math.SQRT1_2, y: Math.SQRT1_2 });
  assertClose(out.x, 0, 0, "x", 1e-12);
  assertClose(out.y, 1, 1e-12, "y");
  const dir = { x: Math.cos(30 * DEG), y: Math.sin(30 * DEG) };
  for (const normal of [{ x: -1, y: 0 }, { x: 1, y: 0 }]) {   // either way round
    const r = S.refract(dir, normal, 1, N_BK7);
    assert.equal(r.tir, false);
    assertClose(r.theta, 30 * DEG, 1e-12, "angle in");
    assertClose(r.thetaOut, Math.asin(0.5 / N_BK7), 1e-12, "angle out");
    assertClose(Math.hypot(r.dir.x, r.dir.y), 1, 1e-12, "still a unit vector");
    assertClose(r.dir.y, Math.sin(r.thetaOut), 1e-12, "turned towards the normal");
  }
  assert.equal(S.refract({ x: Math.SQRT1_2, y: Math.SQRT1_2 }, { x: 1, y: 0 }, N_BK7, 1).tir, true);
});

test("hits: a segment (in front, behind, past its ends, parallel) and a circle (nearest first, from inside)", () => {
  const o = { x: 0, y: 0 };
  const right = { x: 1, y: 0 };
  const hit = S.hitSegment(o, right, { x: 2, y: -1 }, { x: 2, y: 1 });
  assertClose(hit.distance, 2, 1e-12);
  assertClose(hit.along, 0.5, 1e-12);
  assertClose(Math.abs(hit.normal.x), 1, 1e-12, "the normal is across the segment");
  assert.equal(S.hitSegment(o, right, { x: -2, y: -1 }, { x: -2, y: 1 }), null, "behind");
  assert.equal(S.hitSegment(o, right, { x: 2, y: 0.5 }, { x: 2, y: 1 }), null, "past its end");
  assert.equal(S.hitSegment(o, right, { x: 0, y: 1 }, { x: 3, y: 1 }), null, "parallel");
  assert.equal(S.hitSegment({ x: 2, y: 0 }, right, { x: 2, y: -1 }, { x: 2, y: 1 }), null, "the surface it starts on");

  const hits = S.hitCircle(o, right, { x: 5, y: 0 }, 1);
  assert.deepEqual(plain(hits.map((h) => h.distance)), [4, 6]);
  assertClose(hits[0].normal.x, -1, 1e-12, "outward normal at the near side");
  const fromInside = S.hitCircle({ x: 5, y: 0 }, right, { x: 5, y: 0 }, 1);
  assert.equal(fromInside.length, 1);
  assertClose(fromInside[0].point.x, 6, 1e-12);
  assert.equal(S.hitCircle(o, right, { x: 5, y: 2 }, 1).length, 0, "a miss");
});

test("the plate splitter's offset: 5 mm of fused silica at 45° shifts the beam 1.57 mm (doc §12)", () => {
  const n = O.glass.index({ glass: "fusedSilica", lam: 632.8e-9 });
  // The plate's faces: two parallel lines at 45°, 5 mm apart (along their normal).
  const normal = { x: -Math.SQRT1_2, y: Math.SQRT1_2 };
  const along = { x: Math.SQRT1_2, y: Math.SQRT1_2 };
  const face = (offset) => [
    { x: offset * -normal.x - 0.02 * along.x, y: offset * -normal.y - 0.02 * along.y },
    { x: offset * -normal.x + 0.02 * along.x, y: offset * -normal.y + 0.02 * along.y }
  ];
  let origin = { x: -0.01, y: 0 };
  let dir = { x: 1, y: 0 };
  const front = S.hitSegment(origin, dir, ...face(0));
  const inside = S.refract(dir, front.normal, 1, n);
  const back = S.hitSegment(front.point, inside.dir, ...face(5e-3));
  const out = S.refract(inside.dir, back.normal, n, 1);
  assertClose(out.dir.x, 1, 1e-12, "it leaves parallel to how it came");
  // The offset is the distance between the line it came on (y = 0) and the one it leaves on.
  assertClose(Math.abs(back.point.y), 1.57e-3, 3e-3, "offset");
});

test("fresnel and snell check their inputs, naming themselves", () => {
  assert.throws(() => S.fresnel({ n1: 1, n2: 0.5, theta: 0 }), /OpticsEngine\.surfaces\.fresnel: n2/);
  assert.throws(() => S.snell({ n1: 1, n2: 1.5, theta: 2 }), /OpticsEngine\.surfaces\.snell: theta/);
  assert.throws(() => S.fresnel({ n1: 1, n2: 1.5, theta: 0, lam: 1 }), /lam is not one of its inputs/);
});
