/* ============================================================================
   calcite.js — light in a crystal that splits it in two.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §17).
   Plain numbers in and out, SI units. Needs glass.js.

   Calcite has one special direction, its optic axis. Here the axis lies
   level, in the plane that the beams run in, so light is two kinds:

   - upright light is across the axis whichever way it goes. Its index is
     n_o = 1.658 always, as in glass: the ORDINARY ray;
   - level light has an index between n_o (running along the axis) and
     n_e = 1.486 (across it): the EXTRAORDINARY ray. Its wave fronts go one
     way and its power another, farther from the axis by up to 6.2°.

   For the extraordinary ray the wave vector k (in units of ω/c) ends on an
   ellipse, kᵀMk = 1, with M = ccᵀ/n_o² + ppᵀ/n_e² (c along the axis, p
   across it). The power runs along Mk, at right angles to the ellipse. Along
   a ray s the phase grows by k·s = √(sᵀM⁻¹s) per metre: its ray index. At a
   face the part of k along the face stays as it is, as in Snell's law.

   A narrow beam spreads in the crystal, too, and not as in glass: over a
   length l it does what l/n_h of air would do to it across (level) and
   l/n_v up and down, with

     n_h = |Mk| / (tᵀMt),   n_v = |Mk|·n_e²   (t: across the ray).

     OpticsEngine.calcite.CUT          from a cleaved face's normal to the axis, rad
     OpticsEngine.calcite.along({ lam, dir, axis })
       → { n, ng, h, v }: for the extraordinary ray along dir, the ray index,
         the same for a pulse, n_h and n_v. dir, axis: unit vectors { x, y }
     OpticsEngine.calcite.enter({ lam, dir, normal, axis })
       → { dir, theta, thetaOut }: the extraordinary ray of light that comes
         from the air, and its angles to the normal before and after
     OpticsEngine.calcite.leave({ lam, dir, normal, axis })
       → the same for the extraordinary ray on its way out, or null when it
         cannot get out

   Tests: tests/playground/calcite.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;

  // Calcite breaks along faces whose normal is 44.6° from its axis.
  var CUT = 44.6 * Math.PI / 180;

  function dot(a, b) { return a.x * b.x + a.y * b.y; }

  function indices(lam) {
    return { o: O.glass.index({ glass: "calciteO", lam: lam }), e: O.glass.index({ glass: "calciteE", lam: lam }) };
  }

  // M·v, or with `inverse` M⁻¹·v.
  function timesM(v, axis, n, inverse) {
    var across = { x: -axis.y, y: axis.x };
    var o = inverse ? n.o * n.o : 1 / (n.o * n.o);
    var e = inverse ? n.e * n.e : 1 / (n.e * n.e);
    var c = o * dot(v, axis);
    var p = e * dot(v, across);
    return { x: c * axis.x + p * across.x, y: c * axis.y + p * across.y };
  }

  function rayIndex(lam, dir, axis) {
    return Math.sqrt(dot(dir, timesM(dir, axis, indices(lam), true)));
  }

  function along(params) {
    var where = "OpticsEngine.calcite.along";
    check.params(where, params, ["lam", "dir", "axis"]);
    var lam = check.positive(where, "lam", params.lam);
    var n = indices(lam);
    var across = { x: -params.dir.y, y: params.dir.x };
    var ray = rayIndex(lam, params.dir, params.axis);
    var step = 1e-3 * lam;
    var slope = (rayIndex(lam + step, params.dir, params.axis) - rayIndex(lam - step, params.dir, params.axis)) / (2 * step);
    return {
      n: ray,
      ng: ray - lam * slope,
      h: 1 / (ray * dot(across, timesM(across, params.axis, n))),       // |Mk| = 1/ray, as k·Mk = 1
      v: n.e * n.e / ray
    };
  }

  function enter(params) {
    var where = "OpticsEngine.calcite.enter";
    check.params(where, params, ["lam", "dir", "normal", "axis"]);
    var n = indices(check.positive(where, "lam", params.lam));
    var normal = params.normal;
    if (dot(params.dir, normal) < 0) normal = { x: -normal.x, y: -normal.y };     // the way the light goes
    var face = { x: -normal.y, y: normal.x };
    var t = dot(params.dir, face);                     // k along the face
    // k = t·face + s·normal on the ellipse: a s² + 2b s + c = 0, s forwards.
    var mNormal = timesM(normal, params.axis, n);
    var a = dot(normal, mNormal);
    var b = t * dot(face, mNormal);
    var c = t * t * dot(face, timesM(face, params.axis, n)) - 1;
    var s = (-b + Math.sqrt(b * b - a * c)) / a;
    var power = timesM({ x: t * face.x + s * normal.x, y: t * face.y + s * normal.y }, params.axis, n);
    var size = Math.hypot(power.x, power.y);
    var dir = { x: power.x / size, y: power.y / size };
    return { dir: dir, theta: Math.asin(Math.min(1, Math.abs(t))), thetaOut: Math.acos(Math.min(1, dot(dir, normal))) };
  }

  function leave(params) {
    var where = "OpticsEngine.calcite.leave";
    check.params(where, params, ["lam", "dir", "normal", "axis"]);
    var lam = check.positive(where, "lam", params.lam);
    var normal = params.normal;
    if (dot(params.dir, normal) < 0) normal = { x: -normal.x, y: -normal.y };
    var face = { x: -normal.y, y: normal.x };
    var k = timesM(params.dir, params.axis, indices(lam), true);
    var t = dot(k, face) / rayIndex(lam, params.dir, params.axis);
    if (Math.abs(t) >= 1) return null;
    var s = Math.sqrt(1 - t * t);
    return {
      dir: { x: t * face.x + s * normal.x, y: t * face.y + s * normal.y },
      theta: Math.acos(Math.min(1, dot(params.dir, normal))), thetaOut: Math.asin(Math.abs(t))
    };
  }

  O.calcite = Object.freeze({ CUT: CUT, along: along, enter: enter, leave: leave });
})(this);
