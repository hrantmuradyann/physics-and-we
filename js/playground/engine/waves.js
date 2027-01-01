/* ============================================================================
   waves.js — light as a wave across one axis, for the light that goes round
   and round between mirrors (lasers.js).

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §15).
   A Gaussian beam (gauss.js) is enough for light that passes a part once.
   Light that passes a rod a hundred times takes the shape that survives,
   and between flat mirrors that shape is made by the rod's sharp edge, so
   here the wave itself is followed, point by point.

     var W = OpticsEngine.waves.create({ width: 0.0106, lam: 694.3e-9 });
     var way = W.way();                       // what the wave goes through, in order:
     way.through([[1, 0.4], [0, 1]], 0);      // 40 cm of air: a matrix of gauss.js,
                                              // and how far it moves the light aside
     way.cut(-2.7e-3, 2.7e-3);                // an opening
     var f = W.gaussian(0, 1.5e-3, 0);        // the wave across x, its power 1
     way.follow(f);                           // the same way any number of times
     W.power(f)                               // what is left

   The wave is N points across `width`, their middle x = 0. Air is crossed
   in waves of one direction each (a Fourier transform and back). Light that
   leaves so steeply that it would run out of the picture, or bends faster
   than the points can show, is dropped: it could only come back from the
   other edge, which nature does not do. So the loss is never too small.

   A way is worked out once: between two Fourier transforms everything on it
   is one list of numbers to multiply the points by.

   Arithmetic for inner loops: the inputs are not checked. The waves change
   in place.

   Tests: tests/playground/lasers.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var N = 1024;                        // a power of 2
  var BITS = 10;

  // The Fourier transform's fixed numbers.
  var REVERSED = [];
  var COS = [];
  var SIN = [];
  (function () {
    for (var i = 0; i < N; i++) {
      var reversed = 0;
      for (var b = 0; b < BITS; b++) if (i & (1 << b)) reversed |= 1 << (BITS - 1 - b);
      REVERSED.push(reversed);
      COS.push(Math.cos(2 * Math.PI * i / N));
      SIN.push(Math.sin(2 * Math.PI * i / N));
    }
  })();

  // sign −1: into waves of one direction each; +1: back (not divided by N).
  function transform(re, im, sign) {
    for (var i = 0; i < N; i++) {
      var j = REVERSED[i];
      if (j <= i) continue;
      var r = re[i]; re[i] = re[j]; re[j] = r;
      var m = im[i]; im[i] = im[j]; im[j] = m;
    }
    for (var size = 2; size <= N; size *= 2) {
      var half = size / 2;
      var stride = N / size;
      for (var k = 0; k < half; k++) {
        var c = COS[k * stride];
        var s = sign * SIN[k * stride];
        for (var a = k; a < N; a += size) {
          var b = a + half;
          var x = re[b] * c - im[b] * s;
          var y = re[b] * s + im[b] * c;
          re[b] = re[a] - x;
          im[b] = im[a] - y;
          re[a] += x;
          im[a] += y;
        }
      }
    }
  }

  // Lengths of air to try first, m.
  var EXTRA = [0.02, -0.02, 0.05, -0.05, 0.1, -0.1, 0.2, -0.2, 0.5, -0.5];

  // The matrix m of a chain of parts without a length of air at its start.
  function without(m, length) {
    return [[m[0][0], m[0][1] - length * m[0][0]], [m[1][0], m[1][1] - length * m[1][0]]];
  }

  // The stronger of the two lenses (1/m) that `through` makes m of.
  function strongestLens(m) {
    var b = m[0][1];
    if (Math.abs(b) < 1e-9) return Math.abs(m[0][0] - 1) < 1e-6 ? Math.abs(m[1][0]) : Infinity;
    return Math.max(Math.abs(m[0][0] - 1), Math.abs(m[1][1] - 1)) / Math.abs(b);
  }

  function create(params) {
    var width = params.width;
    var lam = params.lam;
    var k = 2 * Math.PI / lam;
    var dx = width / N;
    var steepest = 0.45 / dx;          // waves per metre the points can still show
    var xs = [];
    var perMetre = [];                 // each direction's waves per metre across
    for (var i = 0; i < N; i++) {
      xs.push((i - N / 2) * dx);
      perMetre.push((i < N / 2 ? i : i - N) / width);
    }

    // A Gaussian beam: its middle, its 1/e² radius, and how fast it opens
    // (bend, 1/m: the light at x goes at the angle bend·(x − centre)).
    function gaussian(centre, w, bend) {
      var f = { re: new Float64Array(N), im: new Float64Array(N) };
      for (var i = 0; i < N; i++) {
        var x = xs[i] - centre;
        var size = Math.exp(-Math.pow(x / w, 2));
        f.re[i] = size * Math.cos(k * bend * x * x / 2);
        f.im[i] = size * Math.sin(k * bend * x * x / 2);
      }
      return scaled(f, 1 / Math.sqrt(power(f)));
    }

    function copy(f) {
      return { re: Float64Array.from(f.re), im: Float64Array.from(f.im) };
    }

    function power(f) {
      var sum = 0;
      for (var i = 0; i < N; i++) sum += f.re[i] * f.re[i] + f.im[i] * f.im[i];
      return sum;
    }

    function scaled(f, by) {
      for (var i = 0; i < N; i++) {
        f.re[i] *= by;
        f.im[i] *= by;
      }
      return f;
    }

    // What a wave goes through, in order. Its steps: "points", a list of
    // numbers to multiply the points by, "directions", the same for the
    // waves of one direction each, and "flip".
    function way() {
      var steps = [];

      // The last step of this kind, or a new one that changes nothing.
      function step(kind) {
        var last = steps[steps.length - 1];
        if (last && last.kind === kind) return last;
        var next = { kind: kind, re: new Float64Array(N).fill(1), im: new Float64Array(N) };
        steps.push(next);
        return next;
      }

      function turn(list, i, phase) {
        var c = Math.cos(phase);
        var s = Math.sin(phase);
        var re = list.re[i] * c - list.im[i] * s;
        list.im[i] = list.re[i] * s + list.im[i] * c;
        list.re[i] = re;
      }

      function weaken(list, i, by) {
        list.re[i] *= by;
        list.im[i] *= by;
      }

      // Only the light between from and to goes on. The two points at the
      // edges count for the share of them that is inside.
      function cut(from, to) {
        var list = step("points");
        for (var i = 0; i < N; i++) {
          var inside = Math.min(xs[i] + dx / 2, to) - Math.max(xs[i] - dx / 2, from);
          if (inside < dx * (1 - 1e-9)) weaken(list, i, Math.sqrt(Math.max(0, inside / dx)));
        }
      }

      // The light between from and to is stopped: the metal between two slits.
      function block(from, to) {
        var list = step("points");
        for (var i = 0; i < N; i++) {
          var inside = Math.min(xs[i] + dx / 2, to) - Math.max(xs[i] - dx / 2, from);
          if (inside > 0) weaken(list, i, Math.sqrt(Math.max(0, 1 - inside / dx)));
        }
      }

      // The whole wave turned by a small angle (rad).
      function tilt(angle) {
        if (!angle) return;
        var list = step("points");
        for (var i = 0; i < N; i++) {
          if (Math.abs(angle) / lam > steepest) weaken(list, i, 0);
          else turn(list, i, k * angle * xs[i]);
        }
      }

      // A lens with its middle at x = middle: every ray turned by
      // `by`·(x − middle) (1/m, negative focuses).
      function bend(by, middle) {
        if (!by) return;
        var list = step("points");
        for (var i = 0; i < N; i++) {
          var x = xs[i] - middle;
          if (Math.abs(by * x) / lam > steepest) weaken(list, i, 0);
          else turn(list, i, k * by * x * x / 2);
        }
      }

      // A length of air (m), and the whole wave moved aside by `aside`.
      function travel(length, aside) {
        var list = step("directions");
        for (var i = 0; i < N; i++) {
          if (Math.abs(lam * perMetre[i] * length + aside) > width / 2) weaken(list, i, 0);
          else turn(list, i, -Math.PI * lam * length * perMetre[i] * perMetre[i] - 2 * Math.PI * perMetre[i] * aside);
        }
      }

      // Of light from an opening 2·half wide, only the directions in which it
      // can end up in one as wide after all of `m` and `aside` (as through's).
      // For a way of several pieces: each may keep the light inside the
      // picture, and all of them together carry it out and round to the
      // other edge.
      function aim(m, aside, half) {
        var list = step("directions");
        var most = half * (1 + Math.abs(m[0][0]));
        for (var i = 0; i < N; i++) {
          if (Math.abs(lam * perMetre[i] * m[0][1] + aside) > most) weaken(list, i, 0);
        }
      }

      // Left and right change places.
      function flip() { steps.push({ kind: "flip" }); }

      // Any chain of parts, as its matrix [[A, B], [C, D]], the light then
      // moved aside by `aside`. A lens, a length of air and a lens do the
      // same. Where those lenses would be too strong for the points to show
      // (near an image), some air first, and that much less in the matrix.
      function through(m, aside) {
        if (m[0][0] + m[1][1] < 0) {     // an image upside down
          flip();
          m = [[-m[0][0], -m[0][1]], [-m[1][0], -m[1][1]]];
        }
        var first = 0;
        EXTRA.forEach(function (length) {
          if (strongestLens(without(m, length)) < 0.7 * strongestLens(without(m, first))) first = length;
        });
        if (first) {
          travel(first, 0);
          m = without(m, first);
        }
        var b = m[0][1];
        if (Math.abs(b) < 1e-9) {
          if (aside) travel(0, aside);
          bend(m[1][0], aside);
          return;
        }
        bend((m[0][0] - 1) / b, 0);
        travel(b, aside);
        bend((m[1][1] - 1) / b, aside);
      }

      function follow(f) {
        steps.forEach(function (one) {
          if (one.kind === "flip") {
            turnRound(f);
          } else if (one.kind === "points") {
            multiply(f, one, 1);
          } else {
            transform(f.re, f.im, -1);
            multiply(f, one, 1 / N);
            transform(f.re, f.im, 1);
          }
        });
      }

      return { cut: cut, block: block, tilt: tilt, travel: travel, aim: aim, flip: flip, through: through, follow: follow };
    }

    function multiply(f, list, by) {
      for (var i = 0; i < N; i++) {
        var re = (f.re[i] * list.re[i] - f.im[i] * list.im[i]) * by;
        f.im[i] = (f.re[i] * list.im[i] + f.im[i] * list.re[i]) * by;
        f.re[i] = re;
      }
    }

    function turnRound(f) {
      for (var i = 1; i < N / 2; i++) {
        var j = N - i;
        var re = f.re[i]; f.re[i] = f.re[j]; f.re[j] = re;
        var im = f.im[i]; f.im[i] = f.im[j]; f.im[j] = im;
      }
    }

    // ∫ a*·b: how much of the wave b is the wave a, a complex number.
    function overlap(a, b) {
      var re = 0;
      var im = 0;
      for (var i = 0; i < N; i++) {
        re += a.re[i] * b.re[i] + a.im[i] * b.im[i];
        im += a.re[i] * b.im[i] - a.im[i] * b.re[i];
      }
      return { re: re, im: im };
    }

    // The Gaussian beam nearest to the wave: its middle, the way it goes
    // (rad), its 1/e² radius and the bend of its wavefront (1/m).
    function shape(f) {
      var total = power(f);
      var middle = 0;
      var angle = 0;
      for (var i = 1; i < N - 1; i++) {
        var here = f.re[i] * f.re[i] + f.im[i] * f.im[i];
        middle += xs[i] * here / total;
        angle += slope(f, i) / total;
      }
      var spread = 0;
      var both = 0;
      for (i = 1; i < N - 1; i++) {
        here = f.re[i] * f.re[i] + f.im[i] * f.im[i];
        spread += Math.pow(xs[i] - middle, 2) * here / total;
        both += (xs[i] - middle) * slope(f, i) / total;
      }
      return { middle: middle, angle: angle, w: 2 * Math.sqrt(spread), bend: both / spread };
    }

    // The light at point i times the way it goes there.
    function slope(f, i) {
      var re = (f.re[i + 1] - f.re[i - 1]) / (2 * dx);
      var im = (f.im[i + 1] - f.im[i - 1]) / (2 * dx);
      return (f.re[i] * im - f.im[i] * re) / k;
    }

    return {
      way: way, gaussian: gaussian, copy: copy, power: power, scaled: scaled,
      overlap: overlap, shape: shape
    };
  }

  O.waves = Object.freeze({ create: create });
})(this);
