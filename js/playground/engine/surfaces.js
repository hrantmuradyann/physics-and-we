/* ============================================================================
   surfaces.js — what happens where light meets a surface, and where it meets.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P3; docs/playground-physics.md
   §1, §4). Two kinds of thing:

   - The physics of one surface: Snell's law and the Fresnel coefficients of
     bare glass, total internal reflection included.
       OpticsEngine.surfaces.fresnel({ n1: 1, n2: 1.515, theta: 0.785 })
   - The geometry the tracer needs, in the table's horizontal plane (points
     and directions { x, y }, in m; directions of length 1): where a ray hits
     a flat segment or a circle (a lens face, the cube's diagonal, a prism's
     side), and which way it goes on, reflected or refracted.

   Fresnel, in the doc's basis (h = ẑ × k̂ = p, v = ẑ = s; Hecht's form, so
   r_h = r_∥): at normal incidence r_h = −r_v, which is the same physical
   reflection because h turns round with the beam; a perfect mirror is
   r_h = +1, r_v = −1. The transmitted amplitudes th, tv are for the
   doc's power-normalised fields: √(n2 cos θ′/(n1 cos θ))·t, so |th|² is
   the power transmittance itself (multiplying by t alone would count the
   cos ratio twice).

   The geometry functions are called for every surface of every part on
   every step of the tracer, so they do not check their inputs.

   Tests: tests/playground/surfaces.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var check = root.LaserEngine.check;

  // A hit closer than this (m) is the surface the ray starts on.
  var EPS = 1e-9;

  function readSurface(where, params) {
    check.params(where, params, ["n1", "n2", "theta"]);
    return {
      n1: check.atLeast(where, "n1", params.n1, 1),
      n2: check.atLeast(where, "n2", params.n2, 1),
      theta: check.between(where, "theta", params.theta, 0, Math.PI / 2)
    };
  }

  // The angle of the refracted light, or null past the critical angle.
  function snell(params) {
    var s = readSurface("OpticsEngine.surfaces.snell", params);
    var sinOut = s.n1 * Math.sin(s.theta) / s.n2;
    return sinOut > 1 ? null : Math.asin(sinOut);
  }

  // The Fresnel coefficients of a bare surface: rh, rv, th, tv (complex;
  // th, tv power-normalised), the power fractions reflH, reflV, transH,
  // transV (R + T = 1), and tir. Past the critical angle cos θ′ is
  // i·√(sin²θ′ − 1) (the wave beyond decays), so |r| = 1 with a phase, and
  // nothing goes through.
  function fresnel(params) {
    var s = readSurface("OpticsEngine.surfaces.fresnel", params);
    var cosIn = C.of(Math.cos(s.theta));
    var sinOut = s.n1 * Math.sin(s.theta) / s.n2;
    var tir = sinOut > 1;
    var cosOut = tir ? C.of(0, Math.sqrt(sinOut * sinOut - 1)) : C.of(Math.sqrt(1 - sinOut * sinOut));
    var a = C.scale(cosIn, s.n1);       // n1 cos θ
    var b = C.scale(cosOut, s.n2);      // n2 cos θ′
    var c = C.scale(cosOut, s.n1);      // n1 cos θ′
    var d = C.scale(cosIn, s.n2);       // n2 cos θ
    var rv = C.div(C.sub(a, b), C.add(a, b));
    var rh = C.div(C.sub(d, c), C.add(c, d));
    var th = C.of(0);
    var tv = C.of(0);
    if (!tir && s.theta < Math.PI / 2) {
      var normalise = Math.sqrt(s.n2 * cosOut.re / (s.n1 * cosIn.re));
      tv = C.scale(C.div(C.scale(a, 2), C.add(a, b)), normalise);
      th = C.scale(C.div(C.scale(a, 2), C.add(c, d)), normalise);
    }
    return {
      rh: rh, rv: rv, th: th, tv: tv,
      reflH: C.abs2(rh), reflV: C.abs2(rv),
      transH: C.abs2(th), transV: C.abs2(tv),
      tir: tir
    };
  }

  // ----- Geometry in the table's plane -----

  function dot(a, b) {
    return a.x * b.x + a.y * b.y;
  }

  // The direction after a mirror whose normal (either way round) is normal.
  function reflect(dir, normal) {
    var k = 2 * dot(dir, normal);
    return { x: dir.x - k * normal.x, y: dir.y - k * normal.y };
  }

  // The direction after refraction from n1 into n2 (vector Snell), the
  // angles of incidence and refraction, or { tir: true } past the critical
  // angle. normal may point either way.
  function refract(dir, normal, n1, n2) {
    var cosIn = -dot(dir, normal);
    var facing = normal;
    if (cosIn < 0) {
      facing = { x: -normal.x, y: -normal.y };
      cosIn = -cosIn;
    }
    cosIn = Math.min(1, cosIn);
    var ratio = n1 / n2;
    var k = 1 - ratio * ratio * (1 - cosIn * cosIn);
    if (k < 0) return { tir: true, theta: Math.acos(cosIn), thetaOut: null, dir: null };
    var cosOut = Math.sqrt(k);
    var along = ratio * cosIn - cosOut;
    return {
      tir: false,
      theta: Math.acos(cosIn),
      thetaOut: Math.acos(cosOut),
      dir: { x: ratio * dir.x + along * facing.x, y: ratio * dir.y + along * facing.y }
    };
  }

  // How far the ray origin + s·dir goes to the segment from a to b, or
  // Infinity if it misses. The tracer asks this for every face.
  function toSegment(origin, dir, a, b) {
    var ex = b.x - a.x;
    var ey = b.y - a.y;
    var cross = dir.x * ey - dir.y * ex;
    if (Math.abs(cross) < 1e-15) return Infinity;        // parallel
    var ox = a.x - origin.x;
    var oy = a.y - origin.y;
    var along = (ox * dir.y - oy * dir.x) / cross;
    if (along < 0 || along > 1) return Infinity;
    var s = (ox * ey - oy * ex) / cross;
    return s > EPS ? s : Infinity;
  }

  // Where it crosses the segment: { distance: s, point, along (0 at a, 1 at
  // b), normal (unit, to the left of a → b) }, or null if it misses.
  function hitSegment(origin, dir, a, b) {
    var s = toSegment(origin, dir, a, b);
    if (s === Infinity) return null;
    var ex = b.x - a.x;
    var ey = b.y - a.y;
    var length = Math.sqrt(ex * ex + ey * ey);
    var point = { x: origin.x + s * dir.x, y: origin.y + s * dir.y };
    return {
      distance: s,
      point: point,
      along: ((point.x - a.x) * ex + (point.y - a.y) * ey) / (length * length),
      normal: { x: -ey / length, y: ex / length }
    };
  }

  // Where the ray crosses a circle: every crossing ahead of it, nearest
  // first, each { distance, point, normal (outward, unit) }.
  function hitCircle(origin, dir, centre, radius) {
    var fx = origin.x - centre.x;
    var fy = origin.y - centre.y;
    var b = fx * dir.x + fy * dir.y;
    var c = fx * fx + fy * fy - radius * radius;
    var disc = b * b - c;
    if (disc < 0) return [];
    var root = Math.sqrt(disc);
    var hits = [];
    [-b - root, -b + root].forEach(function (s) {
      if (s <= EPS) return;
      var point = { x: origin.x + s * dir.x, y: origin.y + s * dir.y };
      hits.push({
        distance: s,
        point: point,
        normal: { x: (point.x - centre.x) / radius, y: (point.y - centre.y) / radius }
      });
    });
    return hits;
  }

  O.surfaces = Object.freeze({
    EPS: EPS,
    snell: snell,
    fresnel: fresnel,
    reflect: reflect,
    refract: refract,
    toSegment: toSegment,
    hitSegment: hitSegment,
    hitCircle: hitCircle
  });
})(this);
