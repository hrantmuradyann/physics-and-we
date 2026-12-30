/* ============================================================================
   detect.js — what the detectors see: interference, coherence, diffraction,
   the screen's and camera's pictures and the power meter's reading.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P5; docs/playground-physics.md
   §8–§10). It takes the hits trace.js records on one detector:

     var hits = OpticsEngine.trace.run(table).hits.filter(function (hit) {
       return hit.partId === "card";
     });
     OpticsEngine.detect.image({ hits: hits, grid: { xMin: -0.01, xMax: 0.01, nx: 200,
                                                     zMin: -0.01, zMax: 0.01, nz: 200 } })
       → { xs, zs, layers: [{ source, sample, lam, irradiance }] }
     OpticsEngine.detect.meter({ hits: hits }) → { power, underRange, overRange }
     OpticsEngine.detect.counter({ hits: hits }) → { chances: [{ source, chance }], light, lit }
     OpticsEngine.detect.camera({ hits: hits, grid: ..., exposure: 1e-3 })
       → { counts, electrons, saturated, peak }

   THE FACE'S COORDINATES. X along the face from its middle, in the
   direction of the face's `along` (a hit's `offset` is its X), and Z up
   from the beam height; a grid's points are its cells' centres, and
   irradiance[j·nx + i] is at (xs[i], zs[j]), j = 0 at the bottom. Seen from
   the other side of the face, X runs the other way (the page mirrors it).

   THE FIELD of each hit on the face (§8): its astigmatic Gaussian, with
   its curvature and Gouy phase, projected onto the face (x = (X − X_a)·c,
   c = along·h, and the tilt's phase k·(X − X_a)·(along·k̂)), times √|c| so
   that the irradiance on the face integrates to the beam's power. Behind
   a slit, pinhole or iris that clips the beam, the field is the Collins
   integral of the clipped beam through the matrices from the aperture to
   the face (§9), by the midpoint rule, with at least 4 points a fringe;
   where that needs more than the budget (a big hole close to the face) the
   sharp shadow of the hole on the beam is used instead, as geometric
   optics gives it.

   INTERFERENCE. Light of one source and one wavelength sample adds as
   fields: I = Σ P_a|u_a|² + 2 Re Σ_(a<b) tr(G M_a J₀ M_b†)·γ(τ_ab)·u_a u_b*,
   G = diag(k̂_a·k̂_b, 1); τ_ab is the difference of group paths over c, and
   γ the source's coherence (`coherence`). Different sources, different
   wavelengths and the lamp add as irradiances: one layer each.

   THE METER sums the light inside its Ø9.5 mm disc: each beam's share in
   the disc (gauss.shareInHole), and the cross terms as overlap integrals
   of the Gaussians over the whole face (the fringes inside the disc).
   Behind an aperture it counts the fitted Gaussian the tracer goes on with.

   THE CAMERA: electrons = energy on a pixel (3.45 µm, whatever the grid's
   spacing) / hν × QE(λ), 10-bit counts, full at 11 000 e⁻ (§10).

   Tests: tests/playground/detect.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;
  var check = root.LaserEngine.check;
  var LIGHT = 299792458;             // m/s, exact (SI)
  var PLANCK = 6.62607015e-34;       // J·s, exact (SI)
  var nm = 1e-9;

  var METER = Object.freeze({ radius: 4.75e-3, min: 50e-9, max: 50e-3 });
  // The photon detector (stage P10): its Ø8 mm window, and the light of an
  // ordinary source that keeps its lamp lit.
  var COUNTER = Object.freeze({ radius: 4e-3, lightFloor: 1e-12 });
  var CAMERA = Object.freeze({
    pixel: 3.45e-6, columns: 1440, rows: 1080,
    fullWell: 11000, levels: 1024,
    exposureMin: 40e-6, exposureMax: 26.8,
    qeLam: Object.freeze([405, 450, 500, 550, 600, 650, 700]),
    qe: Object.freeze([0.525, 0.654, 0.687, 0.695, 0.672, 0.595, 0.496])
  });

  // The diffraction's budgets: points across a clipped axis (a slit's, or
  // each axis of a round hole), and how far out the pattern is followed
  // (SPREAD zeros of a slit as wide as the light through the hole).
  var MIN_POINTS = 64;
  var MAX_POINTS_SLIT = 2048;
  var MAX_POINTS_HOLE = 256;
  var SPREAD = 5;
  var FULL = 0.9999;                 // a hole passing more than this is not diffracted
  var EDGE = 3;                      // the light within 3 w counts

  function dot(a, b) { return a.x * b.x + a.y * b.y; }

  // ----- Coherence -----

  // γ(τ) of a source for a group delay τ (s), as a complex number: the
  // envelope only; the carrier is in the fields' phases (§8).
  function envelope(kind, delay) {
    var source = O.sources.SOURCES[kind];
    var spectrum = source.spectrum;
    if (spectrum.kind === "lines") {
      var middle = (spectrum.weights.length - 1) / 2;
      var sum = C.of(0);
      for (var l = 0; l < spectrum.weights.length; l++) {
        sum = C.add(sum, C.scale(C.expi(2 * Math.PI * (l - middle) * spectrum.spacing * delay), spectrum.weights[l]));
      }
      return sum;
    }
    if (spectrum.kind === "gaussian") {
      var width = LIGHT * spectrum.fwhm / (source.lam * source.lam);
      var x = Math.PI * width * delay;
      return C.of(Math.exp(-x * x / (4 * Math.LN2)));
    }
    return C.of(0);
  }

  function coherence(params) {
    var where = "OpticsEngine.detect.coherence";
    check.params(where, params, ["kind", "delay"]);
    if (O.sources.KINDS.indexOf(params.kind) === -1) {
      check.fail(where, "kind must be one of " + O.sources.KINDS.join(", ") + ", got " + check.describe(params.kind) + ".");
    }
    return envelope(params.kind, check.finite(where, "delay", params.delay));
  }

  // ----- Inputs -----

  function readHits(where, hits) {
    if (!Array.isArray(hits)) check.fail(where, "hits must be an array, got " + check.describe(hits) + ".");
    hits.forEach(function (hit, i) {
      if (!hit || typeof hit.partId !== "string" || !hit.along || !hit.jones) {
        check.fail(where, "hits[" + i + "] is not a hit from OpticsEngine.trace.run.");
      }
      if (hit.partId !== hits[0].partId) {
        check.fail(where, "every hit must be on one part: " + check.describe(hits[0].partId) + " and " +
          check.describe(hit.partId) + ".");
      }
    });
    return hits;
  }

  function readGrid(where, grid) {
    check.params(where + " (grid)", grid, ["xMin", "xMax", "nx", "zMin", "zMax", "nz"]);
    ["xMin", "xMax", "zMin", "zMax"].forEach(function (key) { check.finite(where, key, grid[key]); });
    if (grid.xMin >= grid.xMax || grid.zMin >= grid.zMax) check.fail(where, "the grid must have min < max.");
    ["nx", "nz"].forEach(function (key) {
      if (!Number.isInteger(grid[key]) || grid[key] < 1 || grid[key] > 4096) {
        check.fail(where, key + " must be a whole number from 1 to 4096, got " + check.describe(grid[key]) + ".");
      }
    });
    var xs = [];
    var zs = [];
    for (var i = 0; i < grid.nx; i++) xs.push(grid.xMin + (i + 0.5) * (grid.xMax - grid.xMin) / grid.nx);
    for (var j = 0; j < grid.nz; j++) zs.push(grid.zMin + (j + 0.5) * (grid.zMax - grid.zMin) / grid.nz);
    return { xs: xs, zs: zs };
  }

  // Hits of one source and one wavelength sample, which can interfere.
  function groupsOf(hits) {
    var groups = [];
    var byKey = {};
    hits.forEach(function (hit) {
      var key = hit.source + "#" + hit.sample;
      if (!byKey[key]) {
        byKey[key] = { source: hit.source, kind: hit.sourceKind, sample: hit.sample, lam: hit.lam, hits: [] };
        groups.push(byKey[key]);
      }
      byKey[key].hits.push(hit);
    });
    return groups;
  }

  // tr(G M_a J₀ M_b†)·γ(τ_ab): how strongly beams a and b interfere.
  function crossFactor(a, b, kind) {
    if (O.sources.SOURCES[kind].spectrum.kind === "incoherent") return null;
    var both = C.matMul(C.matMul(a.jones, a.J0), C.dagger(b.jones));
    var hh = C.scale(both[0][0], dot(a.dir, b.dir));
    var strength = C.add(hh, both[1][1]);
    return C.mul(strength, envelope(kind, (a.group - b.group) / LIGHT));
  }

  // ----- One beam on the face -----

  // The beam's shape across one axis at the face: 1/e² radius w and curvature.
  function shapeOf(q, lam, m2) {
    return G.describe({ q: q, lam: lam, m2: m2, n: 1 });
  }

  // A normalised 1-D Gaussian at the points x (∫|u|² dx = 1).
  function gaussian(xs, w, curvature, k) {
    var norm = Math.pow(2 / (Math.PI * w * w), 0.25);
    return xs.map(function (x) {
      var r = x * x;
      return C.scale(C.expi(0.5 * k * curvature * r), norm * Math.exp(-r / (w * w)));
    });
  }

  // The Gaussian an axis arrives with, behind an unclipped axis of an
  // aperture: q from the aperture through the matrices, with its factor.
  function carried(q1, m, lam, xs) {
    var step = G.propagate(q1, m);
    var before = shapeOf(q1, lam, 1);
    var norm = Math.pow(2 / (Math.PI * before.w * before.w), 0.25);
    var k = 2 * Math.PI / lam;
    var inverse = C.div(C.of(1), step.q);
    return xs.map(function (x) {
      // exp(i k x²/(2q)): the width and the curvature together
      var e = C.scale(inverse, 0.5 * k * x * x);
      return C.scale(C.mul(step.factor, C.expi(e.re)), norm * Math.exp(-e.im));
    });
  }

  // The points of a clipped axis [lo, hi] needed to follow the pattern out
  // to |x2| ≤ reach: 4 a fringe of the kernel's fastest phase.
  function pointsFor(lo, hi, curvature, m, lam, reach) {
    var A = m[0][0];
    var B = Math.abs(m[0][1]);
    var far = Math.max(Math.abs(lo), Math.abs(hi));
    var rate = Math.abs(curvature + A / m[0][1]) * far + reach / B;
    return Math.max(MIN_POINTS, Math.ceil(4 * (hi - lo) * rate / lam));
  }

  // How far out the pattern of light through [lo, hi] is followed.
  function reachOf(lo, hi, curvature, m, lam) {
    var magnification = m[0][0] + m[0][1] * curvature;
    var half = (hi - lo) / 2;
    return Math.abs(magnification) * Math.max(Math.abs(lo), Math.abs(hi)) + SPREAD * lam * Math.abs(m[0][1]) / half;
  }

  // The Collins kernel of one axis, as rows: kernel[m][i] for x1 = points[m]
  // and x2 = targets[i], with the incoming field and the step folded in.
  // The common factor (iλB)^(−1/2) e^(iπ D x2²/(λB)) is in `outer`.
  function kernel(points, step, field, m, lam, targets, reach) {
    var A = m[0][0];
    var B = m[0][1];
    var D = m[1][1];
    var rows = points.map(function (x1, index) {
      var inner = C.scale(C.mul(field[index], C.expi(Math.PI * A * x1 * x1 / (lam * B))), step);
      return targets.map(function (x2) {
        if (Math.abs(x2) > reach) return C.of(0);
        return C.mul(inner, C.expi(-2 * Math.PI * x1 * x2 / (lam * B)));
      });
    });
    var front = C.div(C.of(1), C.sqrt(C.of(0, lam * B)));
    var outer = targets.map(function (x2) {
      return C.mul(front, C.expi(Math.PI * D * x2 * x2 / (lam * B)));
    });
    return { rows: rows, outer: outer };
  }

  // Midpoints of [lo, hi] in n pieces.
  function midpoints(lo, hi, n) {
    var points = [];
    for (var i = 0; i < n; i++) points.push(lo + (i + 0.5) * (hi - lo) / n);
    return points;
  }

  // The field across one clipped axis behind a slit: { values, norm } on
  // `targets`, or null when it needs more points than the budget.
  function slitAxis(q1, lam, lo, hi, m, targets, budget) {
    var shape = shapeOf(q1, lam, 1);
    var k = 2 * Math.PI / lam;
    var reach = reachOf(lo, hi, shape.curvature, m, lam);
    var farthest = 0;
    targets.forEach(function (x) { farthest = Math.max(farthest, Math.min(reach, Math.abs(x))); });
    var n = pointsFor(lo, hi, shape.curvature, m, lam, farthest);
    if (n > budget) return null;
    var points = midpoints(lo, hi, n);
    var field = gaussian(points, shape.w, shape.curvature, k);
    var norm = 0;
    field.forEach(function (value) { norm += C.abs2(value); });
    var step = (hi - lo) / n;
    norm *= step;
    var made = kernel(points, step, field, m, lam, targets, reach);
    var values = targets.map(function (x2, i) {
      var sum = C.of(0);
      for (var p = 0; p < n; p++) sum = C.add(sum, made.rows[p][i]);
      return C.mul(sum, made.outer[i]);
    });
    return { values: values, norm: norm };
  }

  // The sharp shadow of [lo, hi] on the Gaussian carried through m, for a
  // hole too big and too near for the integral (geometric optics).
  function shadowAxis(q1, lam, lo, hi, m, targets) {
    var shape = shapeOf(q1, lam, 1);
    var magnification = m[0][0] + m[0][1] * shape.curvature;
    var values = carried(q1, m, lam, targets).map(function (value, i) {
      var back = targets[i] / magnification;
      return back >= lo && back <= hi ? value : C.of(0);
    });
    return { values: values, norm: G.shareInSlit((hi - lo) / 2, -(hi + lo) / 2, shape.w) };
  }

  // The 1/e² radius an axis has at the aperture.
  function widthAt(q, lam) {
    return shapeOf(q, lam, 1).w;
  }

  // The field of a beam diffracted by its last aperture, on the face's
  // points (beam coordinates across, xs, and up, zs): an nz × nx array.
  function diffracted(hit, across, ups) {
    var ap = hit.aperture;
    var lam = hit.lam;
    var wh = widthAt(ap.qh, lam);
    var wv = widthAt(ap.qv, lam);
    var mh = hit.abcd.h;
    var mv = hit.abcd.v;
    var h;
    var v;
    if (ap.hole === "slit") {
      var loH = Math.max(ap.centre - ap.width / 2, -EDGE * wh);
      var hiH = Math.min(ap.centre + ap.width / 2, EDGE * wh);
      h = slitAxis(ap.qh, lam, loH, hiH, mh, across, MAX_POINTS_SLIT) || shadowAxis(ap.qh, lam, loH, hiH, mh, across);
      if (ap.length / 2 >= EDGE * wv) {
        v = { values: carried(ap.qv, mv, lam, ups), norm: 1 };
      } else {
        var half = ap.length / 2;
        v = slitAxis(ap.qv, lam, -half, half, mv, ups, MAX_POINTS_SLIT) || shadowAxis(ap.qv, lam, -half, half, mv, ups);
      }
      var scale = 1 / Math.sqrt(h.norm * v.norm);
      return ups.map(function (z, j) {
        return across.map(function (x, i) { return C.scale(C.mul(h.values[i], v.values[j]), scale); });
      });
    }
    return hole(ap, lam, wh, wv, mh, mv, across, ups);
  }

  // A round hole: the 2-D integral over the hole as two matrix products,
  // Σ_n Ev[n][j] Σ_m mask(m, n) Eh[m][i].
  function hole(ap, lam, wh, wv, mh, mv, across, ups) {
    var a = ap.radius;
    var loH = Math.max(ap.centre - a, -EDGE * wh);
    var hiH = Math.min(ap.centre + a, EDGE * wh);
    var loV = Math.max(-a, -EDGE * wv);
    var hiV = Math.min(a, EDGE * wv);
    var shapeH = shapeOf(ap.qh, lam, 1);
    var shapeV = shapeOf(ap.qv, lam, 1);
    var reachH = reachOf(loH, hiH, shapeH.curvature, mh, lam);
    var reachV = reachOf(loV, hiV, shapeV.curvature, mv, lam);
    var farH = 0;
    var farV = 0;
    across.forEach(function (x) { farH = Math.max(farH, Math.min(reachH, Math.abs(x))); });
    ups.forEach(function (z) { farV = Math.max(farV, Math.min(reachV, Math.abs(z))); });
    var nh = pointsFor(loH, hiH, shapeH.curvature, mh, lam, farH);
    var nv = pointsFor(loV, hiV, shapeV.curvature, mv, lam, farV);
    var k = 2 * Math.PI / lam;

    if (nh > MAX_POINTS_HOLE || nv > MAX_POINTS_HOLE) {
      // Geometric optics: the Gaussian carried on, inside the hole's shadow.
      var gh = carried(ap.qh, mh, lam, across);
      var gv = carried(ap.qv, mv, lam, ups);
      var magH = mh[0][0] + mh[0][1] * shapeH.curvature;
      var magV = mv[0][0] + mv[0][1] * shapeV.curvature;
      var scale = 1 / Math.sqrt(ap.share);
      return ups.map(function (z, j) {
        return across.map(function (x, i) {
          var dx = x / magH - ap.centre;
          var dz = z / magV;
          return dx * dx + dz * dz <= a * a ? C.scale(C.mul(gh[i], gv[j]), scale) : C.of(0);
        });
      });
    }

    var pointsH = midpoints(loH, hiH, nh);
    var pointsV = midpoints(loV, hiV, nv);
    var stepH = (hiH - loH) / nh;
    var stepV = (hiV - loV) / nv;
    var fieldH = gaussian(pointsH, shapeH.w, shapeH.curvature, k);
    var fieldV = gaussian(pointsV, shapeV.w, shapeV.curvature, k);
    var kh = kernel(pointsH, stepH, fieldH, mh, lam, across, reachH);
    var kv = kernel(pointsV, stepV, fieldV, mv, lam, ups, reachV);
    var norm = 0;
    var inside = pointsV.map(function (z1) {
      return pointsH.map(function (x1) {
        var dx = x1 - ap.centre;
        return dx * dx + z1 * z1 <= a * a;
      });
    });
    pointsV.forEach(function (z1, n) {
      pointsH.forEach(function (x1, m) {
        if (inside[n][m]) norm += C.abs2(fieldH[m]) * C.abs2(fieldV[n]);
      });
    });
    norm *= stepH * stepV;
    // partial[n][i] = Σ_m inside(m, n)·Eh[m][i]
    var partial = pointsV.map(function (z1, n) {
      return across.map(function (x2, i) {
        var re = 0;
        var im = 0;
        for (var m = 0; m < nh; m++) {
          if (!inside[n][m]) continue;
          re += kh.rows[m][i].re;
          im += kh.rows[m][i].im;
        }
        return C.of(re, im);
      });
    });
    var scaleHole = 1 / Math.sqrt(norm);
    return ups.map(function (z2, j) {
      return across.map(function (x2, i) {
        var re = 0;
        var im = 0;
        for (var n = 0; n < nv; n++) {
          var e = kv.rows[n][j];
          var p = partial[n][i];
          re += e.re * p.re - e.im * p.im;
          im += e.re * p.im + e.im * p.re;
        }
        var value = C.mul(C.mul(C.of(re, im), kh.outer[i]), kv.outer[j]);
        return C.scale(value, scaleHole);
      });
    });
  }

  // Is the beam diffracted at the face, or does its Gaussian do?
  // The lamp's light (M² > 1) is not diffracted: it is the sum of many
  // independent beams, and its fitted Gaussian is what it looks like.
  function clipped(hit) {
    return Boolean(hit.aperture) && hit.aperture.share < FULL && hit.m2.h < 1.5 && hit.m2.v < 1.5;
  }

  // The field of one hit on the grid, power-normalised: field[j][i].
  function fieldOf(hit, xs, zs) {
    var lam = hit.lam;
    var k = 2 * Math.PI / lam;
    var h = { x: -hit.dir.y, y: hit.dir.x };
    var c = dot(hit.along, h);
    var s = dot(hit.along, hit.dir);
    var across = xs.map(function (x) { return (x - hit.offset) * c; });
    var tilt = xs.map(function (x) { return C.expi(k * s * (x - hit.offset)); });
    var lean = Math.sqrt(Math.abs(c));
    var profile;
    var phase;
    if (clipped(hit)) {
      profile = diffracted(hit, across, zs);
      phase = k * hit.opl + C.arg(hit.aperture.fh) + C.arg(hit.aperture.fv);
    } else {
      var sh = shapeOf(hit.qh, lam, hit.m2.h);
      var sv = shapeOf(hit.qv, lam, hit.m2.v);
      var uh = gaussian(across, sh.w, sh.curvature, k);
      var uv = gaussian(zs, sv.w, sv.curvature, k);
      profile = zs.map(function (z, j) {
        return xs.map(function (x, i) { return C.mul(uh[i], uv[j]); });
      });
      phase = k * hit.opl + C.arg(hit.factor.h) + C.arg(hit.factor.v);
    }
    var common = C.scale(C.expi(phase), lean);
    return profile.map(function (row) {
      return row.map(function (value, i) { return C.mul(C.mul(value, tilt[i]), common); });
    });
  }

  // ----- The image -----

  function image(params) {
    var where = "OpticsEngine.detect.image";
    check.params(where, params, ["hits", "grid"]);
    var hits = readHits(where, params.hits);
    var axes = readGrid(where, params.grid);
    var xs = axes.xs;
    var zs = axes.zs;
    var layers = groupsOf(hits).map(function (group) {
      var fields = group.hits.map(function (hit) { return fieldOf(hit, xs, zs); });
      var irradiance = [];
      for (var j = 0; j < zs.length; j++) {
        for (var i = 0; i < xs.length; i++) {
          var sum = 0;
          for (var a = 0; a < fields.length; a++) sum += group.hits[a].power * C.abs2(fields[a][j][i]);
          irradiance.push(sum);
        }
      }
      for (var a2 = 0; a2 < fields.length; a2++) {
        for (var b = a2 + 1; b < fields.length; b++) {
          var factor = crossFactor(group.hits[a2], group.hits[b], group.kind);
          if (!factor) continue;
          for (var jj = 0; jj < zs.length; jj++) {
            for (var ii = 0; ii < xs.length; ii++) {
              var both = C.mul(C.mul(fields[a2][jj][ii], C.conj(fields[b][jj][ii])), factor);
              irradiance[jj * xs.length + ii] += 2 * both.re;
            }
          }
        }
      }
      // Rounding can leave a dark fringe a hair below 0.
      irradiance = irradiance.map(function (value) { return Math.max(0, value); });
      return { source: group.source, sample: group.sample, lam: group.lam, irradiance: irradiance };
    });
    return { xs: xs, zs: zs, layers: layers };
  }

  // ----- The power meter -----

  // One axis of a Gaussian hit as exp(−p (X − X_a)² + i t (X − X_a)) times
  // its normalisation: p = c²(1/w² − i k κ/2), t = k·s.
  function axisOf(hit) {
    var lam = hit.lam;
    var k = 2 * Math.PI / lam;
    var h = { x: -hit.dir.y, y: hit.dir.x };
    var c = dot(hit.along, h);
    var sh = shapeOf(hit.qh, lam, hit.m2.h);
    var sv = shapeOf(hit.qv, lam, hit.m2.v);
    return {
      centre: hit.offset,
      lean: Math.abs(c),
      wFace: sh.w / Math.abs(c),
      wv: sv.w,
      ph: C.scale(C.of(1 / (sh.w * sh.w), -0.5 * k * sh.curvature), c * c),
      pv: C.of(1 / (sv.w * sv.w), -0.5 * k * sv.curvature),
      normH: Math.pow(2 / (Math.PI * sh.w * sh.w), 0.25),
      normV: Math.pow(2 / (Math.PI * sv.w * sv.w), 0.25),
      tilt: k * dot(hit.along, hit.dir),
      phase: k * hit.opl + C.arg(hit.factor.h) + C.arg(hit.factor.v)
    };
  }

  // ∫ u_a u_b* over the whole face, both axes (closed-form Gaussian integrals).
  function overlap(a, b) {
    var pb = C.conj(b.ph);
    var alpha = C.add(a.ph, pb);
    var beta = C.add(C.add(C.scale(a.ph, 2 * a.centre), C.scale(pb, 2 * b.centre)), C.of(0, a.tilt - b.tilt));
    var gamma = C.add(C.add(C.scale(a.ph, -a.centre * a.centre), C.scale(pb, -b.centre * b.centre)),
      C.of(0, -(a.tilt * a.centre - b.tilt * b.centre)));
    var across = C.mul(C.sqrt(C.div(C.of(Math.PI), alpha)),
      expComplex(C.add(C.div(C.mul(beta, beta), C.scale(alpha, 4)), gamma)));
    var alphaV = C.add(a.pv, C.conj(b.pv));
    var up = C.sqrt(C.div(C.of(Math.PI), alphaV));
    var norms = a.normH * b.normH * a.normV * b.normV * Math.sqrt(a.lean * b.lean);
    return C.scale(C.mul(C.mul(across, up), C.expi(a.phase - b.phase)), norms);
  }

  function expComplex(z) {
    return C.scale(C.expi(z.im), Math.exp(z.re));
  }

  // The light of one group (one source's wavelength sample) inside a disc
  // of the given radius in the face's middle: each beam's share in it, and
  // the cross terms as overlaps over the whole face (the fringes inside).
  function powerInDisc(group, radius) {
    var shapes = group.hits.map(axisOf);
    var power = 0;
    group.hits.forEach(function (hit, a) {
      power += hit.power * G.shareInHole(radius, shapes[a].centre, shapes[a].wFace, shapes[a].wv);
    });
    for (var a = 0; a < group.hits.length; a++) {
      for (var b = a + 1; b < group.hits.length; b++) {
        var factor = crossFactor(group.hits[a], group.hits[b], group.kind);
        if (!factor) continue;
        power += 2 * C.mul(overlap(shapes[a], shapes[b]), factor).re;
      }
    }
    return power;
  }

  function meter(params) {
    var where = "OpticsEngine.detect.meter";
    check.params(where, params, ["hits"]);
    var hits = readHits(where, params.hits);
    var power = 0;
    groupsOf(hits).forEach(function (group) {
      power += powerInDisc(group, METER.radius);
    });
    power = Math.max(0, power);
    return { power: power, underRange: power < METER.min, overRange: power > METER.max };
  }

  // ----- The photon detector (stage P10) -----
  //
  // For each single-photon source whose light reaches the window, the
  // chance that the detector clicks for one photon it sends: the share of
  // the source's light inside the window (an ideal detector: every photon
  // that lands there clicks). Photons are not split: of the detectors, at
  // most one clicks for each photon, and the page draws which.
  // light: the other sources' light in the window (W); lit: enough of it
  // to keep the detector's lamp on.
  function counter(params) {
    var where = "OpticsEngine.detect.counter";
    check.params(where, params, ["hits"]);
    var hits = readHits(where, params.hits);
    var chances = [];
    var light = 0;
    groupsOf(hits).forEach(function (group) {
      var power = Math.max(0, powerInDisc(group, COUNTER.radius));
      var source = O.sources.SOURCES[group.kind];
      if (source.photons) chances.push({ source: group.source, chance: Math.min(1, power / source.power) });
      else light += power;
    });
    return { chances: chances, light: light, lit: light > COUNTER.lightFloor };
  }

  // ----- The camera -----

  function quantumEfficiency(lam) {
    var x = lam / nm;
    var xs = CAMERA.qeLam;
    var ys = CAMERA.qe;
    if (x <= xs[0]) return ys[0];
    for (var i = 1; i < xs.length; i++) {
      if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    }
    return ys[ys.length - 1];
  }

  function camera(params) {
    var where = "OpticsEngine.detect.camera";
    check.params(where, params, ["hits", "grid", "exposure"]);
    var exposure = check.between(where, "exposure", params.exposure, CAMERA.exposureMin, CAMERA.exposureMax);
    var seen = image({ hits: params.hits, grid: params.grid });
    var area = CAMERA.pixel * CAMERA.pixel;
    var electrons = seen.xs.length * seen.zs.length;
    var total = [];
    for (var p = 0; p < electrons; p++) total.push(0);
    seen.layers.forEach(function (layer) {
      var perJoule = layer.lam / (PLANCK * LIGHT) * quantumEfficiency(layer.lam);
      layer.irradiance.forEach(function (value, i) { total[i] += value * area * exposure * perJoule; });
    });
    var saturated = 0;
    var peak = 0;
    var top = CAMERA.levels - 1;
    var counts = total.map(function (value) {
      peak = Math.max(peak, value);
      if (value >= CAMERA.fullWell) saturated++;
      return Math.round(Math.min(value, CAMERA.fullWell) / CAMERA.fullWell * top);
    });
    return { xs: seen.xs, zs: seen.zs, counts: counts, electrons: total, saturated: saturated, peak: peak };
  }

  O.detect = Object.freeze({
    METER: METER,
    COUNTER: COUNTER,
    counter: counter,
    CAMERA: CAMERA,
    coherence: coherence,
    quantumEfficiency: quantumEfficiency,
    image: image,
    meter: meter,
    camera: camera
  });
})(this);
