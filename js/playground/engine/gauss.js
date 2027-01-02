/* ============================================================================
   gauss.js — Gaussian beams and their ABCD matrices, one axis at a time.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P3; docs/playground-physics.md
   §0 conventions, §3). Every beam has two axes, h (horizontal, across the
   beam) and v (vertical), each with its own beam parameter q. Every tilt is
   in the horizontal plane, so the two never mix.

   Conventions (the doc's, fixed once):
   - Time dependence e^(−iωt), so a beam a distance z past its waist has
     q = z − i·z_R (Siegman's books use e^(+iωt) and the opposite sign).
   - The engine keeps the REDUCED parameter q̂ = q/n:
       1/q̂ = n/R_w + i·M²λ₀/(π w²),
     so a length d of glass is B = d/n and every matrix has determinant 1.
   - A matrix is [[A, B], [C, D]], plain numbers. A surface's curvature c
     is 1/R_s, positive when its centre lies after the surface (in the
     direction the light goes), 0 for a flat one; a mirror's is positive
     when it is concave (it focuses).
   - Each element also multiplies the beam's amplitude by 1/√(A + B/q̂)
     (q̂ before the element), which carries the Gouy phase: −π/2 per axis
     through a focus. A + B/q̂ always lies in the upper half of the complex
     plane for B > 0, so the principal square root is the right one.
   - Reflections keep A = D = +1 (a Gaussian is even, so the mirror image
     changes nothing; A = D = −1 would put a false ±i into the amplitude).

     var G = OpticsEngine.gauss;
     var q = G.fromWaist({ w0: 0.405e-3, lam: 632.8e-9, m2: 1, distance: 0 });
     var after = G.propagate(q, G.multiply(G.space({ length: 0.1, n: 1 }), G.thinLens(10)));
     G.describe({ q: after.q, lam: 632.8e-9, m2: 1, n: 1 }).w          // the radius there

   propagate and multiply are plain arithmetic for the tracer and do not
   check their inputs; the functions that take physical values do. So are
   the shares of a beam through a hole (stage P4), shareInSlit(half,
   offset, w) and shareInHole(radius, offset, wh, wv), for the tracer's
   apertures and the power meter's disc, part(lo, hi, w), the piece of a
   beam that meets something beside its middle, and erf; and the share on a long
   round housing seen from any side, shareOnTube(radius, middle, cos,
   offset, wh, wv), and in a slit of a finite length, shareInBox(half,
   halfUp, offset, wh, wv). The last three take the beam's shadows: light
   that went on past a part has that part's shadow in it, a list of
   { centre, middle, round, up }, each a tube's outline as in shareOnTube
   (round = a·cos) in units of the beam's own radii, across in wh and up in
   wv. In those units a shadow stays the same as the beam spreads or is
   focused: it takes the same share of the light. A share is then of the
   whole Gaussian, without the shadows.

   Tests: tests/playground/gauss.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var check = root.LaserEngine.check;

  // ----- Beam parameters -----

  // q̂ (in air) a distance after the waist w0 (negative: before it).
  function fromWaist(params) {
    var where = "OpticsEngine.gauss.fromWaist";
    check.params(where, params, ["w0", "lam", "m2", "distance"]);
    var w0 = check.positive(where, "w0", params.w0);
    var lam = check.positive(where, "lam", params.lam);
    var m2 = check.atLeast(where, "m2", params.m2, 1);
    var distance = check.finite(where, "distance", params.distance);
    return C.of(distance, -Math.PI * w0 * w0 / (m2 * lam));
  }

  // What a beam parameter means in a medium of index n: its radius w, the
  // wavefront's curvature 1/R_w (0 at a waist; positive when the beam
  // spreads), how far past its waist it is (z, negative before), the waist
  // w0 and the Rayleigh range z_R in that medium.
  function describe(params) {
    var where = "OpticsEngine.gauss.describe";
    check.params(where, params, ["q", "lam", "m2", "n"]);
    var q = params.q;
    if (!q || !isFinite(q.re) || !isFinite(q.im) || q.im >= 0) {
      check.fail(where, "q must be a complex number { re, im } with im < 0 (a real beam), got " +
        check.describe(q && q.im) + ".");
    }
    var lam = check.positive(where, "lam", params.lam);
    var m2 = check.atLeast(where, "m2", params.m2, 1);
    var n = check.atLeast(where, "n", params.n, 1);
    var inverse = C.div(C.of(1), q);
    return {
      w: Math.sqrt(m2 * lam / (Math.PI * inverse.im)),
      curvature: inverse.re / n,
      z: n * q.re,
      w0: Math.sqrt(-q.im * m2 * lam / Math.PI),
      zR: -n * q.im
    };
  }

  // Through one element: q̂' = (A q̂ + B)/(C q̂ + D), and the amplitude
  // factor 1/√(A + B/q̂) (a complex number: its argument is the Gouy phase).
  function propagate(q, m) {
    var top = C.add(C.scale(q, m[0][0]), C.of(m[0][1]));
    var bottom = C.add(C.scale(q, m[1][0]), C.of(m[1][1]));
    var spread = C.add(C.of(m[0][0]), C.div(C.of(m[0][1]), q));
    return { q: C.div(top, bottom), factor: C.div(C.of(1), C.sqrt(spread)) };
  }

  // m·n: n first, then m (the order light meets them is right to left).
  function multiply(m, n) {
    return [
      [m[0][0] * n[0][0] + m[0][1] * n[1][0], m[0][0] * n[0][1] + m[0][1] * n[1][1]],
      [m[1][0] * n[0][0] + m[1][1] * n[1][0], m[1][0] * n[0][1] + m[1][1] * n[1][1]]
    ];
  }

  // ----- Matrices -----

  // A length of air or glass.
  function space(params) {
    var where = "OpticsEngine.gauss.space";
    check.params(where, params, ["length", "n"]);
    var length = check.atLeast(where, "length", params.length, 0);
    var n = check.atLeast(where, "n", params.n, 1);
    return [[1, length / n], [0, 1]];
  }

  // A thin lens of power 1/f (m⁻¹; 0 is no lens, negative spreads).
  function thinLens(power) {
    check.finite("OpticsEngine.gauss.thinLens", "power", power);
    return [[1, 0], [-power, 1]];
  }

  function readAngles(where, params) {
    var theta = check.between(where, "theta", params.theta, 0, Math.PI / 2 - 1e-9);
    var thetaOut = check.between(where, "thetaOut", params.thetaOut, 0, Math.PI / 2 - 1e-9);
    return { cosIn: Math.cos(theta), cosOut: Math.cos(thetaOut) };
  }

  // A refracting surface met at the angle theta, the light leaving at
  // thetaOut (Snell's law: surfaces.snell). Coddington's equations, with
  // P = (n2 cos θ' − n1 cos θ)·c:
  //   v (sagittal):   [[1, 0], [−P, 1]]
  //   h (tangential): [[cos θ'/cos θ, 0], [−P/(cos θ cos θ'), cos θ/cos θ']]
  // The tangential axis is stretched by cos θ'/cos θ: what widens or
  // narrows a beam in a prism. At normal incidence both are the lensmaker's
  // C = −(n2 − n1)·c.
  function surface(params) {
    var where = "OpticsEngine.gauss.surface";
    check.params(where, params, ["n1", "n2", "curvature", "theta", "thetaOut"]);
    var n1 = check.atLeast(where, "n1", params.n1, 1);
    var n2 = check.atLeast(where, "n2", params.n2, 1);
    var c = check.finite(where, "curvature", params.curvature);
    var angles = readAngles(where, params);
    var p = (n2 * angles.cosOut - n1 * angles.cosIn) * c;
    return {
      h: [[angles.cosOut / angles.cosIn, 0], [-p / (angles.cosIn * angles.cosOut), angles.cosIn / angles.cosOut]],
      v: [[1, 0], [-p, 1]]
    };
  }

  // A flat face that turns the beam from theta to thetaOut without
  // focusing it: a grating's order, for example. Only h is stretched.
  function anamorphic(params) {
    var where = "OpticsEngine.gauss.anamorphic";
    check.params(where, params, ["theta", "thetaOut"]);
    var angles = readAngles(where, params);
    return {
      h: [[angles.cosOut / angles.cosIn, 0], [0, angles.cosIn / angles.cosOut]],
      v: [[1, 0], [0, 1]]
    };
  }

  // A curved mirror (in air) met at the angle theta: f = R/2 seen
  // differently by the two axes, C_h = −2c/cos θ, C_v = −2c·cos θ.
  function mirror(params) {
    var where = "OpticsEngine.gauss.mirror";
    check.params(where, params, ["curvature", "theta"]);
    var c = check.finite(where, "curvature", params.curvature);
    var theta = check.between(where, "theta", params.theta, 0, Math.PI / 2 - 1e-9);
    var cos = Math.cos(theta);
    return {
      h: [[1, 0], [-2 * c / cos, 1]],
      v: [[1, 0], [-2 * c * cos, 1]]
    };
  }

  function erf(x) {
    // Abramowitz & Stegun 7.1.26: good to 1.5e-7.
    var sign = x < 0 ? -1 : 1;
    var t = 1 / (1 + 0.3275911 * Math.abs(x));
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t *
      Math.exp(-x * x);
    return sign * y;
  }

  // The share of a Gaussian of 1/e² radius w, centred at offset, inside |x| ≤ half.
  function shareInSlit(half, offset, w) {
    var k = Math.SQRT2 / w;
    return 0.5 * (erf(k * (half - offset)) + erf(k * (half + offset)));
  }

  // The part of a Gaussian of 1/e² radius w, centred at 0, between lo and hi:
  // its share of the light, its middle, and its own radius (twice its
  // standard deviation), for a beam that only partly meets something.
  function part(lo, hi, w) {
    var a = 2 * lo / w;
    var b = 2 * hi / w;
    var share = shareInSlit((hi - lo) / 2, (hi + lo) / 2, w);
    var density = function (x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); };
    if (share < 1e-5) {                   // too far out in the tail: at its near edge
      var near = lo > 0 ? lo : (hi < 0 ? hi : 0);
      return { share: share, middle: near, w: Math.min(w, hi - lo) / 2 };
    }
    var middle = (density(a) - density(b)) / share;
    var spread = 1 + (a * density(a) - b * density(b)) / share - middle * middle;
    return { share: share, middle: middle * w / 2, w: w * Math.sqrt(Math.max(1e-6, spread)) };
  }

  // The light between lo and hi across the beam at the height y, outside
  // the shadows (each a stretch of that row, joined where they overlap).
  function litBetween(lo, hi, y, wh, wv, shadows) {
    var all = shareInSlit((hi - lo) / 2, (hi + lo) / 2, wh);
    if (!shadows || !shadows.length) return all;
    var dark = [];
    shadows.forEach(function (shadow) {
      var t = (y / wv - (shadow.rise || 0)) / shadow.up;
      if (Math.abs(t) >= 1) return;
      var half = (shadow.middle + shadow.round * Math.sqrt(1 - t * t)) * wh;
      var from = Math.max(lo, shadow.centre * wh - half);
      var to = Math.min(hi, shadow.centre * wh + half);
      if (to > from) dark.push([from, to]);
    });
    dark.sort(function (a, b) { return a[0] - b[0]; });
    var done = lo;
    dark.forEach(function (stretch) {
      var from = Math.max(done, stretch[0]);
      if (stretch[1] <= from) return;
      all -= shareInSlit((stretch[1] - from) / 2, (stretch[1] + from) / 2, wh);
      done = stretch[1];
    });
    return Math.max(0, all);
  }

  // The rows in which light between low and high is added up, [{ y, share }]
  // (share: of the beam's light, how much falls in the row, wherever across):
  // closer together at each shadow's top and bottom, where its outline runs
  // round, so a small shadow in a big opening counts as well as a big one.
  function rowsPast(low, high, wv, shadows) {
    var ends = [low, high];
    shadows.forEach(function (shadow) {
      [-shadow.up, shadow.up].forEach(function (edge) {
        var y = ((shadow.rise || 0) + edge) * wv;
        if (y > low && y < high) ends.push(y);
      });
    });
    ends.sort(function (a, b) { return a - b; });
    var steps = 32;
    var rows = [];
    for (var n = 1; n < ends.length; n++) {
      var middle = (ends[n] + ends[n - 1]) / 2;
      var half = (ends[n] - ends[n - 1]) / 2;
      for (var i = 0; i < steps; i++) {
        var from = middle - half * Math.cos(Math.PI * i / steps);
        var to = middle - half * Math.cos(Math.PI * (i + 1) / steps);
        rows.push({ y: (from + to) / 2, share: shareInSlit((to - from) / 2, (to + from) / 2, wv) });
      }
    }
    return rows;
  }

  // Is the point (x across, y up) of a beam in one of its shadows?
  function inShadow(x, y, wh, wv, shadows) {
    for (var i = 0; i < shadows.length; i++) {
      var t = (y / wv - (shadows[i].rise || 0)) / shadows[i].up;
      if (Math.abs(t) >= 1) continue;
      if (Math.abs(x / wh - shadows[i].centre) < shadows[i].middle + shadows[i].round * Math.sqrt(1 - t * t)) return true;
    }
    return false;
  }

  // The share of an elliptical Gaussian (wh across, wv up), its centre
  // offset across, through a round hole of radius a: the doc's 1-D
  // integral over the height of the closed form across (y = a sin φ).
  // The shares are inner-loop arithmetic: their inputs are not checked.
  function shareInHole(a, offset, wh, wv, shadows) {
    return shareOnTube(a, 0, 1, offset, wh, wv, shadows);
  }

  // The share of the same beam on a tube of radius a lying across or along
  // it (a laser's housing), as the beam sees it: a rectangle 2·middle wide
  // (middle = half the tube's length · sin θ, θ between the tube and the
  // beam) between its two round ends, each a circle a·cos θ wide. End on
  // (middle 0, cos 1) it is the round hole above.
  function shareOnTube(a, middle, cos, offset, wh, wv, shadows) {
    var steps = 64;
    var total = 0;
    var up = function (y) { return Math.sqrt(2 / Math.PI) / wv * Math.exp(-2 * y * y / (wv * wv)); };
    var tall = 6 * wv;
    if (shadows && shadows.length) {
      var most = Math.min(a, tall);
      rowsPast(-most, most, wv, shadows).forEach(function (row) {
        var wide = middle + cos * Math.sqrt(Math.max(0, a * a - row.y * row.y));
        total += row.share * litBetween(offset - wide, offset + wide, row.y, wh, wv, shadows);
      });
      return Math.min(1, total);
    }
    if (tall < a) {
      // A beam far lower than the hole (a laser in a lens's 25 mm): only
      // its own height, ±6 wv, holds light; steps over the whole hole
      // would miss it (they gave 0.74 for a 0.4 mm beam in 12.7 mm).
      for (var k = 0; k < steps; k++) {
        var yk = -tall + 2 * tall * (k + 0.5) / steps;
        var half = middle + cos * Math.sqrt(a * a - yk * yk);
        total += up(yk) * shareInSlit(half, offset, wh) * 2 * tall / steps;
      }
      return Math.min(1, total);
    }
    for (var i = 0; i < steps; i++) {
      var phi = -Math.PI / 2 + Math.PI * (i + 0.5) / steps;
      var y = a * Math.sin(phi);
      var dy = a * Math.cos(phi) * Math.PI / steps;
      var across = middle + cos * Math.sqrt(Math.max(0, a * a - y * y));
      total += up(y) * shareInSlit(across, offset, wh) * dy;
    }
    return Math.min(1, total);
  }

  // The share in a slit: half its width, half its length (up), its middle;
  // offsetUp: how high its middle is above the beam's (0 without one).
  function shareInBox(half, halfUp, offset, wh, wv, shadows, offsetUp) {
    var height = offsetUp || 0;
    if (!shadows || !shadows.length) return shareInSlit(half, offset, wh) * shareInSlit(halfUp, height, wv);
    var low = Math.max(height - halfUp, -6 * wv);
    var high = Math.min(height + halfUp, 6 * wv);
    if (!(high > low)) return 0;
    var total = 0;
    rowsPast(low, high, wv, shadows).forEach(function (row) {
      total += row.share * litBetween(offset - half, offset + half, row.y, wh, wv, shadows);
    });
    return Math.min(1, total);
  }

  // The share of the light that is in one shadow and in none of `others`. Only
  // a rectangle (a post, a clamp) stands higher or lower than the beam's middle.
  function shareInShadow(shadow, wh, wv, others) {
    if (shadow.rise) {
      return shareInBox((shadow.middle + shadow.round) * wh, shadow.up * wv, shadow.centre * wh, wh, wv, others, shadow.rise * wv);
    }
    return shareOnTube(shadow.up * wv, shadow.middle * wh, shadow.round * wh / (shadow.up * wv), shadow.centre * wh, wh, wv, others);
  }

  O.gauss = Object.freeze({
    fromWaist: fromWaist,
    describe: describe,
    propagate: propagate,
    multiply: multiply,
    space: space,
    thinLens: thinLens,
    surface: surface,
    anamorphic: anamorphic,
    mirror: mirror,
    erf: erf,
    part: part,
    shareInSlit: shareInSlit,
    shareInHole: shareInHole,
    shareOnTube: shareOnTube,
    shareInShadow: shareInShadow,
    shareInBox: shareInBox,
    inShadow: inShadow
  });
})(this);
