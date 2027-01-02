/* ============================================================================
   doubling.js — the crystal that turns two infrared photons into a green one.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §17).
   Plain numbers in and out, SI units. Needs glass.js and gauss.js.

   THE CRYSTAL is periodically poled KTP (PPKTP), 10 mm long. Light runs along
   its x axis. Light polarized along its z axis, the crystal's own axis, makes
   green light polarized the same way; light polarized across it makes none.

   KEEPING IN STEP. Green light runs more slowly in the crystal than the
   infrared that makes it, so after a few µm new green light would cancel the
   old. The crystal is turned over every half period to put it in step again:
   Λ = λ/(2(n(λ/2) − n(λ))), 9 µm for 1064 nm. Another colour, or light at an
   angle to the axis, slips out of step: mismatch, in radians per metre.

   HOW MUCH. Each slice of the crystal adds green light in proportion to the
   square of the infrared's field there, and passes on what came before. A
   Gaussian beam's square is a Gaussian beam with the same beam parameter, so
   the slices add up in one beam, as sharp a focus and all:

     P(green)/P = 8π d² P |S|² / (n(λ)² n(λ/2) ε₀ c λ² w_h w_v),
     S = ∫ (the field on the axis, 1 where the light comes in) e^(−iΔk z) dz

   (Boyd and Kleinman 1968, without walk-off: this crystal has none.) That is
   for weak light; the green light uses up the infrared, and the share that is
   turned never passes 1: tanh² of its square root.

   Its oven keeps the crystal at the temperature where a parallel beam stays
   in step. A tightly focused one would want it a little warmer or cooler
   (the focus shifts the light's phase): up to 1.8 times as much green.

     OpticsEngine.doubling.CRYSTAL        its numbers
     OpticsEngine.doubling.mismatch({ lam, angle })   Δk, rad/m
     OpticsEngine.doubling.share({ lam, power, length, angle, qh, qv, m2h, m2v })
                     the share of this light that turns green: power along
                     the crystal's axis (W), qh and qv where it comes in
     OpticsEngine.doubling.retardance({ lam, length })   how far light along
                     the axis falls behind light across it, rad

   Tests: tests/playground/doubling.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;
  var check = root.LaserEngine.check;
  var constants = root.LaserEngine.constants;

  var DESIGN = 1064e-9;                 // m, the colour the crystal is made for

  function index(lam) { return O.glass.index({ glass: "ktpZ", lam: lam }); }

  // d: 2/π of KTP's d33 = 14.9 pm/V, as Arie et al. measured in such a
  // crystal (Opt. Commun. 142, 265, 1997).
  var CRYSTAL = Object.freeze({
    length: 10e-3,
    design: DESIGN,
    period: DESIGN / (2 * (index(DESIGN / 2) - index(DESIGN))),
    d: 2 / Math.PI * 14.9e-12
  });

  var SHORTEST = 700e-9;                // m: the harmonic of anything shorter is absorbed in the crystal
  var OUT_OF_STEP = 100;                // rad over half the crystal: under 10⁻⁴ of the most is made
  var STEPS = 64;                       // of the integral, at least

  function mismatch(params) {
    var where = "OpticsEngine.doubling.mismatch";
    check.params(where, params, ["lam", "angle"]);
    var lam = check.positive(where, "lam", params.lam);
    var angle = check.finite(where, "angle", params.angle);
    return 4 * Math.PI / lam * (index(lam / 2) - index(lam)) - 2 * Math.PI / CRYSTAL.period * Math.cos(angle);
  }

  // |S|²: Simpson's rule along the crystal.
  function slices(qh, qv, lam, length, slip) {
    var n = index(lam);
    var count = 2 * Math.ceil(Math.max(STEPS, Math.abs(slip) * length) / 2);
    var sum = C.of(0);
    for (var i = 0; i <= count; i++) {
      var z = i / count * length;
      var step = G.space({ length: z, n: n });
      var field = C.mul(G.propagate(qh, step).factor, G.propagate(qv, step).factor);
      var weight = i === 0 || i === count ? 1 : i % 2 ? 4 : 2;
      sum = C.add(sum, C.scale(C.mul(field, C.expi(-slip * z)), weight));
    }
    return C.abs2(sum) * Math.pow(length / (3 * count), 2);
  }

  function share(params) {
    var where = "OpticsEngine.doubling.share";
    check.params(where, params, ["lam", "power", "length", "angle", "qh", "qv", "m2h", "m2v"]);
    var lam = check.positive(where, "lam", params.lam);
    var power = check.atLeast(where, "power", params.power, 0);
    var length = check.positive(where, "length", params.length);
    if (lam < SHORTEST || power === 0) return 0;
    var slip = mismatch({ lam: lam, angle: params.angle });
    if (Math.abs(slip) * length / 2 > OUT_OF_STEP) return 0;
    var wh = G.describe({ q: params.qh, lam: lam, m2: params.m2h, n: 1 }).w;
    var wv = G.describe({ q: params.qv, lam: lam, m2: params.m2v, n: 1 }).w;
    var weak = 8 * Math.PI * CRYSTAL.d * CRYSTAL.d * power * slices(params.qh, params.qv, lam, length, slip) /
      (index(lam) * index(lam) * index(lam / 2) * constants.eps0 * constants.c * lam * lam * wh * wv);
    return Math.pow(Math.tanh(Math.sqrt(weak)), 2);
  }

  function retardance(params) {
    var where = "OpticsEngine.doubling.retardance";
    check.params(where, params, ["lam", "length"]);
    var lam = check.positive(where, "lam", params.lam);
    var length = check.positive(where, "length", params.length);
    return 2 * Math.PI * length / lam * (index(lam) - O.glass.index({ glass: "ktpY", lam: lam }));
  }

  O.doubling = Object.freeze({ CRYSTAL: CRYSTAL, mismatch: mismatch, share: share, retardance: retardance });
})(this);
