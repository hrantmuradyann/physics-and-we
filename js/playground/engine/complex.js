/* ============================================================================
   complex.js — complex numbers and 2 × 2 complex matrices.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (js/playground/engine/, stage P3;
   docs/playground-physics.md). Plain arithmetic, used by every other
   engine file: Jones vectors and matrices (polar.js), Fresnel coefficients
   past the critical angle (surfaces.js), beam parameters (gauss.js).

   A complex number is a plain object { re, im }. A 2-vector is an array of
   two of them, [a, b]; a 2 × 2 matrix an array of two rows, [[a, b], [c, d]].
   Every function returns a new value and never changes its inputs.

   These are called thousands of times by the tracer, so they do not check
   their inputs (the functions that take physical values do).

     var C = OpticsEngine.complex;
     var z = C.mul(C.of(1, 2), C.expi(Math.PI / 2));    // (1 + 2i)·i = −2 + i

   Tests: tests/playground/complex.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};

  function of(re, im) {
    return { re: re, im: im || 0 };
  }

  function add(a, b) { return { re: a.re + b.re, im: a.im + b.im }; }
  function sub(a, b) { return { re: a.re - b.re, im: a.im - b.im }; }
  function mul(a, b) { return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }; }
  function scale(a, k) { return { re: a.re * k, im: a.im * k }; }
  function conj(a) { return { re: a.re, im: -a.im }; }
  function abs2(a) { return a.re * a.re + a.im * a.im; }
  function abs(a) { return Math.sqrt(abs2(a)); }
  function arg(a) { return Math.atan2(a.im, a.re); }

  function div(a, b) {
    var d = abs2(b);
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  }

  // e^(iφ)
  function expi(phase) {
    return { re: Math.cos(phase), im: Math.sin(phase) };
  }

  // The principal square root: its real part is never negative.
  function sqrt(a) {
    var r = abs(a);
    var re = Math.sqrt((r + a.re) / 2);
    var im = Math.sqrt(Math.max(0, (r - a.re) / 2));
    return { re: re, im: a.im < 0 ? -im : im };
  }

  // ----- 2 × 2 matrices -----

  var ZERO = of(0, 0);
  var ONE = of(1, 0);

  function matrix(a, b, c, d) {
    return [[a, b], [c, d]];
  }

  function identity() {
    return matrix(ONE, ZERO, ZERO, ONE);
  }

  function diag(a, b) {
    return matrix(a, ZERO, ZERO, b);
  }

  // A real rotation [[cos θ, −sin θ], [sin θ, cos θ]].
  function rotation(theta) {
    var c = of(Math.cos(theta));
    var s = Math.sin(theta);
    return matrix(c, of(-s), of(s), c);
  }

  function matMul(m, n) {
    return [
      [add(mul(m[0][0], n[0][0]), mul(m[0][1], n[1][0])), add(mul(m[0][0], n[0][1]), mul(m[0][1], n[1][1]))],
      [add(mul(m[1][0], n[0][0]), mul(m[1][1], n[1][0])), add(mul(m[1][0], n[0][1]), mul(m[1][1], n[1][1]))]
    ];
  }

  function matScale(m, k) {
    return [[mul(m[0][0], k), mul(m[0][1], k)], [mul(m[1][0], k), mul(m[1][1], k)]];
  }

  // The conjugate transpose M†.
  function dagger(m) {
    return [[conj(m[0][0]), conj(m[1][0])], [conj(m[0][1]), conj(m[1][1])]];
  }

  function trace(m) {
    return add(m[0][0], m[1][1]);
  }

  // M·v for a 2-vector v = [a, b].
  function apply(m, v) {
    return [add(mul(m[0][0], v[0]), mul(m[0][1], v[1])), add(mul(m[1][0], v[0]), mul(m[1][1], v[1]))];
  }

  O.complex = Object.freeze({
    of: of,
    add: add,
    sub: sub,
    mul: mul,
    div: div,
    scale: scale,
    conj: conj,
    abs: abs,
    abs2: abs2,
    arg: arg,
    expi: expi,
    sqrt: sqrt,
    matrix: matrix,
    identity: identity,
    diag: diag,
    rotation: rotation,
    matMul: matMul,
    matScale: matScale,
    dagger: dagger,
    trace: trace,
    apply: apply
  });
})(this);
