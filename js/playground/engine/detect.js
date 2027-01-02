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
       → { xs, zs, layers: [{ source, sample, lam, share, irradiance }], brightest }
     OpticsEngine.detect.meter({ hits: hits }) → { power, underRange }
     OpticsEngine.detect.counter({ hits: hits }) → { chances: [{ source, chance }], pairs, meets, several, light, lit }
     OpticsEngine.detect.photonCamera({ hits: hits }) → the same, each chance with its places
     (pairs, meets: of the entangled pairs' photons, pairs.js; several: of
     single photons from two sources or more, photons.js)
     OpticsEngine.detect.landing({ places: one of them, random: [r1, r2, r3] }) → { x, z }
     OpticsEngine.detect.camera({ hits: hits, grid: ..., exposure: 1e-3 })
       → { counts, electrons, saturated, peak }
     OpticsEngine.detect.meeting({ hits: hits })
       → { path, coherence, polarization, contrast, fringes, step } or null
     OpticsEngine.detect.closeUp({ hits: hits, within: the whole face's xMin, xMax, zMin, zMax })
       → { xMin, xMax, zMin, zMax }, a window round the light
     OpticsEngine.detect.beams({ segments: OpticsEngine.trace.run(table).segments })
       → [{ index, members, power, J }]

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
   optics gives it. The light of a double slit is two lights, one from each
   slit (fieldsOf): each has its own pattern, and their stripes are the
   waves of the two added up (INTERFERENCE), so stripes too fine for the
   picture fade into an even light like all others. A later opening that
   cut less of the light than the hole (the edge of an iris, a lens or a
   mirror) is its sharp shadow on the pattern (aperture.edges). The light of a
   slide is slide.js's.

   INTERFERENCE. Light of one source and one wavelength sample adds as
   fields: I = Σ P_a|u_a|² + 2 Re Σ_(a<b) tr(G M_a J₀ M_b†)·γ(τ_ab)·u_a u_b*,
   G = diag(k̂_a·k̂_b, 1); τ_ab is the difference of group paths over c, and
   γ the source's coherence (`coherence`: 1 for the ideal lasers, whatever
   the paths). Different sources and different
   wavelengths add as irradiances, one layer each; so does the light on a
   face's front and back. A sample of the lamp is a slice of its band,
   spread as wide as a prism or a grating spreads it. Each point of a
   picture stands for its whole cell: fringes finer than a cell are averaged
   over it, so they fade into an even grey as they would to an eye, and
   never show a false pattern. `brightest` is the brightest place the picture would have
   without interference, so a dark place can be shown as dark; a layer's
   `share` is how much of its source's light at that wavelength arrives.

   ON THE WAY (`beams`): pieces of light of one source that run along the
   same line, after a beam splitter has brought them together, are one beam;
   its power is theirs added as waves (the overlap of their Gaussians), so
   one way out of an interferometer can be dark and the other carry it all.

   A MEETING (`meeting`) says how two beams of one source meet on a face (the
   two that interfere most, else the two strongest): the difference of their paths (m), how far the laser's
   coherence allows fringes at it (0 to 1), how alike their polarizations
   are (0 to 1), the fringes' contrast (0 to 1), about how many fringes lie
   across the light, and whether they are in step in its middle (step, from
   1, bright, to −1, dark).

   THE METER sums the light inside its Ø9.5 mm disc: each beam's share in
   the disc (gauss.shareInHole), and the cross terms: the overlap integral
   of the two Gaussians when both are inside it whole, else their sum over
   the disc, point by point.
   Behind a round aperture it counts the fitted Gaussian the tracer goes on
   with, behind a slit or two the true pattern (slitInDisc).

   THE CAMERA: electrons = energy on a pixel (3.45 µm, whatever the grid's
   spacing) / hν × QE(λ), 10-bit counts, full at 11 000 e⁻ (§10).

   Tests: tests/playground/detect.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;
  var P = O.polar;
  var check = root.LaserEngine.check;
  var inStep = O.shadow.inStep;
  var LIGHT = 299792458;             // m/s, exact (SI)
  var PLANCK = 6.62607015e-34;       // J·s, exact (SI)
  var nm = 1e-9;

  // The meter has no upper limit (the owner, 2026-12-31): a ruby laser's
  // hundreds of watts are read too.
  var METER = Object.freeze({ radius: 4.75e-3, min: 50e-9 });
  // The photon detector (stage P10): its Ø8 mm window, and the light of an
  // ordinary source that keeps its lamp lit.
  var COUNTER = Object.freeze({ radius: 4e-3, lightFloor: 1e-12 });
  // The spectrometer: its Ø10 mm lens, what it shows (400 to 700 nm and a
  // little more, or on to 1100 nm, where silicon stops, when more than the
  // share `shows` of the light is infrared), and the weakest light it sees.
  // A source whose highest peak is under `low` of the strongest would be lost
  // on an even scale: then the picture's height goes in powers of ten,
  // `decades` of them.
  var SPECTROMETER = Object.freeze({
    radius: 5e-3, resolution: 1.5 * nm, step: 0.25 * nm,
    from: 380 * nm, visibleTo: 720 * nm, to: 1100 * nm,
    min: 1e-9, shows: 0.001, low: 0.02, decades: 6
  });
  // The photon camera: the square sensor of a real one (1024 × 1024 pixels of
  // 13 µm, 13.3 mm), the cells its light is worked out on, across and up,
  // and the light of an ordinary source that is too much for it. (1 pW is
  // three million photons a second: a real one, which makes hundreds of
  // electrons of each, is full within a second.)
  var PHOTON_CAMERA = Object.freeze({ size: 13.3e-3, cells: 256, lightFloor: COUNTER.lightFloor });
  var CAMERA = Object.freeze({
    pixel: 3.45e-6, columns: 1440, rows: 1080,
    fullWell: 11000, levels: 1024,
    exposureMin: 40e-6, exposureMax: 26.8,
    // Up to 700 nm the maker's; beyond, as such silicon sensors fall off.
    qeLam: Object.freeze([405, 450, 500, 550, 600, 650, 700, 800, 900, 1000, 1064]),
    qe: Object.freeze([0.525, 0.654, 0.687, 0.695, 0.672, 0.595, 0.496, 0.31, 0.14, 0.04, 0.012])
  });

  // The diffraction's budgets: points across a clipped axis (a slit's, or
  // each axis of a round hole), and how far out the pattern is followed
  // (SPREAD zeros of a slit as wide as the light through the hole).
  var MIN_POINTS = 64;
  var MAX_POINTS_SLIT = 2048;
  var MAX_POINTS_HOLE = 256;
  var SPREAD = 5;
  var BUNCH = 4;                     // rounds between two mirrors added up as one light (addWave)
  var FEW_ROUNDS = 24;               // no more than this many are added two by two
  var FULL = 0.9999;                 // a hole passing more than this is not diffracted
  var EDGE = 3;                      // the light within 3 w counts
  var ALIKE = 0.1;               // less of their light in the same places than this: two beams (litAlike)
  var ROOM_ROUND = 1.4;              // a small shadow's close-up is this many times as wide
  var CLOSE_UPS = [400, 300, 200, 150, 100, 60, 40, 30, 20, 15, 10, 7, 5, 3, 2].map(function (size) { return size * 1e-3; });   // m wide

  function dot(a, b) { return a.x * b.x + a.y * b.y; }

  // ----- Coherence -----

  // γ(τ) of a source for a group delay τ (s), as a complex number: the
  // envelope only; the carrier is in the fields' phases (§8). An ideal
  // laser's never dies away: it is in step with itself at any delay. The
  // lamp's is that of one of its samples, a slice of its band round lam;
  // the gas lamp's that of one line, as wide as its slice.
  function envelope(kind, delay, lam) {
    var spectrum = O.sources.spectrumOf(kind);
    if (spectrum.kind === "line" && !spectrum.slice) return C.of(1);
    return C.of(dyingAway(LIGHT * spectrum.slice / (lam * lam), delay));
  }

  // The same for a path difference (m), as a plain number (rounds.js).
  function stepAfter(kind, path, lam) {
    return envelope(kind, path / LIGHT, lam).re;
  }

  // The same for a source's own colour (pairs.js).
  function inStepAfter(params) {
    var where = "OpticsEngine.detect.inStepAfter";
    check.params(where, params, ["kind", "path"]);
    return stepAfter(params.kind, check.finite(where, "path", params.path), O.sources.SOURCES[params.kind].lam);
  }

  // A Gaussian slice of light `width` wide (its full width at half height, Hz).
  function dyingAway(width, delay) {
    var x = Math.PI * width * delay;
    return Math.exp(-x * x / (4 * Math.LN2));
  }

  function coherence(params) {
    var where = "OpticsEngine.detect.coherence";
    check.params(where, params, ["kind", "delay"]);
    if (O.sources.KINDS.indexOf(params.kind) === -1) {
      check.fail(where, "kind must be one of " + O.sources.KINDS.join(", ") + ", got " + check.describe(params.kind) + ".");
    }
    var delay = check.finite(where, "delay", params.delay);
    if (O.sources.spectrumOf(params.kind).kind === "line") return envelope(params.kind, delay, O.sources.SOURCES[params.kind].lam);
    // All of a lamp's samples together, each turning at its own colour's
    // rate (counted from the middle one's).
    var beams = O.sources.beamsOf(params.kind);
    var middle = LIGHT / beams[Math.floor(beams.length / 2)].lam;
    var sum = C.of(0);
    var power = 0;
    beams.forEach(function (beam) {
      var turn = C.expi(2 * Math.PI * (LIGHT / beam.lam - middle) * delay);
      sum = C.add(sum, C.scale(C.mul(turn, envelope(params.kind, delay, beam.lam)), beam.power));
      power += beam.power;
    });
    return C.scale(sum, 1 / power);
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

  // Hits of one source and one wavelength sample on the same side of the
  // face, which can interfere.
  function groupsOf(hits) {
    var groups = [];
    var byKey = {};
    hits.forEach(function (hit) {
      var front = hit.dir.x * hit.along.y - hit.dir.y * hit.along.x > 0;
      var key = hit.source + "#" + hit.sample + (front ? "#front" : "#back");
      if (!byKey[key]) {
        byKey[key] = { source: hit.source, kind: hit.sourceKind, sample: hit.sample, lam: hit.lam, hits: [] };
        groups.push(byKey[key]);
      }
      byKey[key].hits.push(hit);
    });
    return groups;
  }

  // M_a J₀ M_b†·γ(τ_ab): what beams a and b have in common.
  function crossMatrix(a, b, kind) {
    var gamma = C.scale(envelope(kind, (a.group - b.group) / LIGHT, a.lam), alikeAcross(a, b, kind));
    return C.matScale(C.matMul(C.matMul(a.jones, a.J0), C.dagger(b.jones)), gamma);
  }

  // A beam worse than a perfect one (M² > 1: the lamp's) is in step with
  // itself only over a short way across, σ = w/√(M⁴ − 1). Two copies of it
  // that lie s apart across interfere by e^(−s²/2σ²), and not at all when a
  // mirror has turned one of them left to right. (Behind two slits a laser's
  // beam has M² > 1 too, and is still one wave.)
  function alikeAcross(a, b, kind) {
    if (oneWave(kind) || a.m2.h <= 1) return 1;
    if (a.swaps !== b.swaps) return 0;
    var h = { x: -a.dir.y, y: a.dir.x };
    return inStepOver((a.offset - b.offset) * dot(a.along, h), shapeOf(a.qh, a.lam, a.m2.h).w, a.m2.h);
  }

  function inStepOver(apart, w, m2) {
    return Math.exp(-apart * apart * (m2 * m2 - 1) / (2 * w * w));
  }

  // A laser's light is one wave all over the beam.
  function oneWave(kind) {
    return O.sources.spectrumOf(kind).kind === "line";
  }

  // tr(G M_a J₀ M_b†)·γ(τ_ab): how strongly beams a and b interfere.
  function crossFactor(a, b, kind) {
    var both = crossMatrix(a, b, kind);
    return C.add(C.scale(both[0][0], dot(a.dir, b.dir)), both[1][1]);
  }

  // ----- One beam on the face -----

  // The beam's shape across one axis at the face: 1/e² radius w and curvature.
  function shapeOf(q, lam, m2) {
    return G.describe({ q: q, lam: lam, m2: m2, n: 1 });
  }

  // A normalised 1-D Gaussian at the points x (∫|u|² dx = 1), its wavefront
  // round x = 0, its brightest place at `aside`.
  function gaussian(xs, w, curvature, k, aside) {
    var norm = Math.pow(2 / (Math.PI * w * w), 0.25);
    return xs.map(function (x) {
      var off = x - aside;
      return C.scale(C.expi(0.5 * k * curvature * x * x), norm * Math.exp(-off * off / (w * w)));
    });
  }

  // A beam narrower than the distance between the points would fall between
  // them, or shine too strongly on one: it is as wide as that, its power the same.
  function widthOn(points, w) {
    return Math.max(w, Math.abs(step(points)));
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

  // The field across one clipped axis behind a slit, of a beam with its
  // middle at `aside`: { values, norm } on `targets`, or null when it needs
  // more points than the budget.
  function slitAxis(q1, lam, lo, hi, m, targets, budget, aside) {
    var shape = shapeOf(q1, lam, 1);
    var k = 2 * Math.PI / lam;
    var reach = reachOf(lo, hi, shape.curvature, m, lam);
    var farthest = 0;
    targets.forEach(function (x) { farthest = Math.max(farthest, Math.min(reach, Math.abs(x))); });
    var n = pointsFor(lo, hi, shape.curvature, m, lam, farthest);
    if (n > budget) return null;
    var points = midpoints(lo, hi, n);
    var field = gaussian(points, shape.w, shape.curvature, k, aside);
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
  function shadowAxis(q1, lam, lo, hi, m, targets, aside) {
    var shape = shapeOf(q1, lam, 1);
    var magnification = m[0][0] + m[0][1] * shape.curvature;
    var values = carried(q1, m, lam, targets).map(function (value, i) {
      var back = targets[i] / magnification;
      if (back < lo || back > hi) return C.of(0);
      // `carried` has the beam's middle at 0.
      return C.scale(value, Math.exp((back * back - (back - aside) * (back - aside)) / (shape.w * shape.w)));
    });
    return { values: values, norm: G.shareInSlit((hi - lo) / 2, (hi + lo) / 2 - aside, shape.w) };
  }

  // The lit part of each slit of an aperture, and where its light goes on
  // the face: [{ lo, hi, middle, reach }], all across, as the hole lies.
  function slitsOf(hit) {
    var ap = hit.aperture;
    var m = hit.abcd.h;
    var curvature = shapeOf(ap.qh, hit.lam, 1).curvature;
    var magnification = m[0][0] + m[0][1] * curvature;
    return ap.open.map(function (slit) {
      var lo = Math.max(slit[0], ap.aside - EDGE * ap.wh);
      var hi = Math.min(slit[1], ap.aside + EDGE * ap.wh);
      return {
        lo: lo, hi: hi, middle: magnification * (lo + hi) / 2,
        reach: reachOf(-(hi - lo) / 2, (hi - lo) / 2, curvature, m, hit.lam)
      };
    }).filter(function (slit) { return slit.hi > slit.lo; });
  }

  // The light behind a slit or two, on the face's points (across, as the
  // hole lies, and up, ups): { rows: one for each slit, { values, turn },
  // column }. turn: how much faster its phase turns across the face than
  // that of light from the ray's own place in the hole (rad/m).
  function behindSlits(hit, across, ups) {
    var ap = hit.aperture;
    var lam = hit.lam;
    var m = hit.abcd.h;
    var slits = slitsOf(hit);
    var lights = slits.map(function (slit) {
      return slitAxis(ap.qh, lam, slit.lo, slit.hi, m, across, MAX_POINTS_SLIT, ap.aside);
    });
    var near = lights.some(function (light) { return !light; });
    if (near) {
      lights = slits.map(function (slit) { return shadowAxis(ap.qh, lam, slit.lo, slit.hi, m, across, ap.aside); });
    }
    var norm = lights.reduce(function (sum, light) { return sum + light.norm; }, 0);
    return {
      rows: lights.map(function (light, i) {
        return {
          values: light.values.map(function (value) { return C.scale(value, 1 / Math.sqrt(norm)); }),
          turn: near || slits.length < 2 ? 0 : -Math.PI * (slits[i].lo + slits[i].hi) / (lam * m[0][1])
        };
      }),
      column: upSlit(hit, ups)
    };
  }

  // Two slits in light that is in step with itself over less than one of
  // them (the lamp's): each slit's own light is the fitted Gaussian.
  function behindLampSlits(hit, across, ups) {
    var ap = hit.aperture;
    var lam = hit.lam;
    var one = oneSlit(ap);
    var curvature = shapeOf(ap.qh, lam, 1).curvature;
    var q = C.div(C.of(1), C.of(curvature, one.m2 * lam / (Math.PI * one.w * one.w)));
    var shape = shapeOf(G.propagate(q, hit.abcd.h).q, lam, one.m2);
    var k = 2 * Math.PI / lam;
    var shares = ap.open.map(function (slit) { return G.part(slit[0] - ap.aside, slit[1] - ap.aside, ap.wh).share; });
    var all = shares[0] + shares[1];
    return {
      rows: slitsOf(hit).map(function (slit, i) {
        var places = across.map(function (x) { return x - slit.middle; });
        return {
          values: gaussian(places, shape.w, shape.curvature, k, 0).map(function (value) { return C.scale(value, Math.sqrt(shares[i] / all)); }),
          turn: 0
        };
      }),
      column: upSlit(hit, ups)
    };
  }

  // The Gaussian fitted to the light of one slit (trace.js cutTo): its
  // radius in the slit, and its M².
  function oneSlit(ap) {
    var fit = 0.505 * (ap.open[0][1] - ap.open[0][0]);
    var w = 1 / Math.sqrt(1 / (ap.wh * ap.wh) + 1 / (fit * fit));
    return { w: w, m2: Math.max(1, ap.m2h * w / ap.wh) };
  }

  // How far the light of an aperture's two slits is in step: 1 for a
  // laser, 0 for the lamp, whose light is one wave only over micrometres.
  function slitsInStep(hit) {
    var ap = hit.aperture;
    if (oneWave(hit.sourceKind)) return 1;
    if (!inStep(hit.sourceKind, oneSlit(ap).m2)) return 0;
    return inStepOver((ap.open[1][0] + ap.open[1][1] - ap.open[0][0] - ap.open[0][1]) / 2, ap.wh, ap.m2h);
  }

  // The light up and down behind a slit: cut by its ends where it reaches them.
  function upSlit(hit, ups) {
    var ap = hit.aperture;
    var lam = hit.lam;
    var half = ap.length / 2;
    if (!inStep(hit.sourceKind, hit.m2.v)) {
      var shape = shapeOf(hit.qv, lam, hit.m2.v);
      return gaussian(ups, shape.w, shape.curvature, 2 * Math.PI / lam, 0);
    }
    // Ends that cut off less than 0.01 % (at 2w) do not show, as for a hole.
    if (half >= 2 * ap.wv) return carried(ap.qv, hit.abcd.v, lam, ups);
    var light = slitAxis(ap.qv, lam, -half, half, hit.abcd.v, ups, MAX_POINTS_SLIT, 0) ||
      shadowAxis(ap.qv, lam, -half, half, hit.abcd.v, ups, 0);
    return light.values.map(function (value) { return C.scale(value, 1 / Math.sqrt(light.norm)); });
  }

  // Is this place of an aperture open? (Across from the ray that goes on,
  // and up from the beam's height.)
  function isOpen(ap, x, z) {
    return Math.pow(x - ap.centre, 2) + z * z <= ap.radius * ap.radius;
  }

  // The light behind a round hole (isOpen), the same points: the 2-D integral
  // over the hole as two matrix products, Σ_n Ev[n][j] Σ_m mask(m, n) Eh[m][i].
  function behindHole(hit, across, ups) {
    var ap = hit.aperture;
    var lam = hit.lam;
    var mh = hit.abcd.h;
    var mv = hit.abcd.v;
    var a = ap.radius;
    var loH = Math.max(ap.centre - a, ap.aside - EDGE * ap.wh);
    var hiH = Math.min(ap.centre + a, ap.aside + EDGE * ap.wh);
    var loV = Math.max(-a, -EDGE * ap.wv);
    var hiV = Math.min(a, EDGE * ap.wv);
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
          return isOpen(ap, x / magH, z / magV) ? C.scale(C.mul(gh[i], gv[j]), scale) : C.of(0);
        });
      });
    }

    var pointsH = midpoints(loH, hiH, nh);
    var pointsV = midpoints(loV, hiV, nv);
    var stepH = (hiH - loH) / nh;
    var stepV = (hiV - loV) / nv;
    var fieldH = gaussian(pointsH, shapeH.w, shapeH.curvature, k, ap.aside);
    var fieldV = gaussian(pointsV, shapeV.w, shapeV.curvature, k, 0);
    var kh = kernel(pointsH, stepH, fieldH, mh, lam, across, reachH);
    var kv = kernel(pointsV, stepV, fieldV, mv, lam, ups, reachV);
    var norm = 0;
    var inside = pointsV.map(function (z1) {
      return pointsH.map(function (x1) { return isOpen(ap, x1, z1); });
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
  function clipped(hit) {
    var ap = hit.aperture;
    if (!ap || !(ap.share < FULL)) return false;
    if (ap.open) return inStep(hit.sourceKind, oneSlit(ap).m2);
    return inStep(hit.sourceKind, hit.m2.h) && inStep(hit.sourceKind, hit.m2.v);
  }

  // Is it a slide's light, whose picture slide.js gives?
  function fromSlide(hit) {
    return Boolean(hit.aperture && hit.aperture.letter);
  }

  // A pattern of its own, which the fitted Gaussian does not show.
  function patterned(hit) {
    return throughSlits(hit) || fromSlide(hit);
  }

  // Is its light cut by a slit or two, with a pattern of its own across?
  function throughSlits(hit) {
    return clipped(hit) && Boolean(hit.aperture.open);
  }

  // The shape of a hit's light on the face's points, and its phase there.
  // column: a row across times a column up; rows one for each light (two
  // behind a double slit). planes: behind a round hole, a whole row for each
  // height.
  function shapeOnFace(hit, across, ups, fitted) {
    var ap = hit.aperture;
    var k = 2 * Math.PI / hit.lam;
    if (!fitted && ap) {
      var mirrored = across.map(function (x) { return x * hit.mirrored; });       // the hole's own left and right
      var phase = C.arg(ap.fh) + C.arg(ap.fv);
      if (fromSlide(hit)) {
        return { field: O.slide.field({ hit: hit, across: mirrored, ups: ups }), phase: phase };
      }
      if (throughSlits(hit)) return Object.assign(behindSlits(hit, mirrored, ups), { phase: phase });
      if (clipped(hit)) return { planes: behindHole(hit, mirrored, ups), phase: phase };
      if (ap.open && ap.open.length > 1 && ap.share < FULL) return Object.assign(behindLampSlits(hit, mirrored, ups), { phase: phase });
    }
    var sh = shapeOf(hit.qh, hit.lam, hit.m2.h);
    var sv = shapeOf(hit.qv, hit.lam, hit.m2.v);
    return {
      rows: [{ values: gaussian(across, widthOn(across, sh.w), sh.curvature, k, 0), turn: 0 }],
      column: gaussian(ups, widthOn(ups, sv.w), sv.curvature, k, 0),
      phase: C.arg(hit.factor.h) + C.arg(hit.factor.v)
    };
  }

  // Openings after the hole that cut off the edge of its light (trace.js
  // cutTo): a function that says whether a place on the face is lit, or null
  // for none. The light spreads from the hole to the opening and on to the
  // face, so a place is told in units of the beam's width there; a beam that
  // has crossed its middle on the way has changed sides.
  function insideEdges(hit) {
    var ap = hit.aperture;
    if (!ap || !ap.edges.length || fromSlide(hit)) return null;
    function size(q, m, m2) {
      var spread = C.add(C.of(m[0][0]), C.div(C.of(m[0][1]), q));
      return shapeOf(G.propagate(q, m).q, hit.lam, m2).w * (spread.re < 0 ? -1 : 1);
    }
    function sizes(h, v) {
      return { h: size(ap.fitted.qh, h, ap.fitted.m2h), v: size(ap.fitted.qv, v, ap.fitted.m2v) };
    }
    var here = sizes(hit.abcd.h, hit.abcd.v);
    var edges = ap.edges.map(function (edge) { return { edge: edge, there: sizes(edge.h, edge.v) }; });
    return function (x, z) {
      return edges.every(function (one) {
        var across = (x * hit.mirrored / here.h * one.there.h - one.edge.centre) / one.edge.half;
        var up = z / here.v * one.there.v / one.edge.up;
        return across * across + up * up <= 1;
      });
    };
  }

  // The fields of one hit on the grid, power-normalised: a list of lights,
  // one for each slit of a double slit, else one alone. Each has its real
  // and imaginary parts row by row (at j·nx + i). fitted: the Gaussian the
  // tracer goes on with, even behind an aperture.
  function fieldsOf(hit, xs, zs, fitted) {
    var lam = hit.lam;
    var k = 2 * Math.PI / lam;
    var nx = xs.length;
    var nz = zs.length;
    var h = { x: -hit.dir.y, y: hit.dir.x };
    var c = dot(hit.along, h);
    var s = dot(hit.along, hit.dir);
    var across = xs.map(function (x) { return (x - hit.offset) * c; });
    var tilt = xs.map(function (x) { return C.expi(k * s * (x - hit.offset)); });
    var sh = shapeOf(hit.qh, lam, hit.m2.h);
    var sv = shapeOf(hit.qv, lam, hit.m2.v);
    var size = Math.sqrt(Math.abs(c) / hit.lit);
    var inside = fitted ? null : insideEdges(hit);
    // What those edges cut off is gone from the picture and from its power.
    if (inside || !fitted && fromSlide(hit)) hit.aperture.edges.forEach(function (edge) { size /= Math.sqrt(edge.share); });

    var behind = behindShadows(hit, across, zs, { across: Math.abs(step(xs) * c), up: Math.abs(step(zs)) }, sh.w, sv.w);

    var shape = shapeOnFace(hit, across, zs, fitted);
    var start = C.scale(C.expi(k * hit.opl + shape.phase), size);
    var turns = tilt.map(function (value) { return C.mul(value, start); });
    if (shape.field) return [slideLight(hit, shape.field, turns, across, zs, behind)];
    return (shape.rows || [{ values: null, turn: 0 }]).map(function (row) {
      var re = new Float64Array(nx * nz);
      var im = new Float64Array(nx * nz);
      for (var j = 0; j < nz; j++) {
        var values = shape.planes ? shape.planes[j] : row.values;
        var up = shape.planes ? C.of(1) : shape.column[j];
        for (var i = 0; i < nx; i++) {
          if (inside && !inside(across[i], zs[j])) continue;
          var a = values[i].re * turns[i].re - values[i].im * turns[i].im;
          var b = values[i].re * turns[i].im + values[i].im * turns[i].re;
          re[j * nx + i] = a * up.re - b * up.im;
          im[j * nx + i] = a * up.im + b * up.re;
          if (behind) throughShadow(re, im, j * nx + i, behind);
        }
      }
      return {
        re: re, im: im,
        // How fast its phase turns along X at each column, and along Z at
        // each row (rad/m), from its direction and curvature.
        slopeX: across.map(function (x) { return k * (sh.curvature * x * c + s) + row.turn * c * hit.mirrored; }),
        slopeZ: zs.map(function (z) { return k * sv.curvature * z; })
      };
    });
  }

  // What the parts a beam went past make of its field at each place
  // (shadow.js), or null without any.
  function behindShadows(hit, across, ups, cell, wh, wv) {
    if (!hit.shadows.length) return null;
    // A beam drawn wider than it is (widthOn) has its shadows wider too.
    var narrower = { h: wh / widthOn(across, wh), v: wv / widthOn(ups, wv) };
    return O.shadow.behind({
      shadows: hit.shadows, w: { h: wh, v: wv }, waves: inStep(hit.sourceKind, Math.max(hit.m2.h, hit.m2.v)),
      across: across.map(function (x) { return x * narrower.h; }), ups: ups.map(function (z) { return z * narrower.v; }),
      cell: { across: cell.across * narrower.h, up: cell.up * narrower.v }
    });
  }

  function throughShadow(re, im, n, behind) {
    var a = re[n];
    re[n] = a * behind.re[n] - im[n] * behind.im[n];
    im[n] = a * behind.im[n] + im[n] * behind.re[n];
  }

  // A slide's field as one of fieldsOf's lights: turned by the beam's own
  // phases, and behind the parts it went past.
  function slideLight(hit, field, turns, across, zs, behind) {
    var k = 2 * Math.PI / hit.lam;
    var nx = across.length;
    var sh = shapeOf(hit.qh, hit.lam, hit.m2.h);
    var sv = shapeOf(hit.qv, hit.lam, hit.m2.v);
    for (var n = 0; n < field.re.length; n++) {
      var i = n % nx;
      var a = field.re[n];
      var b = field.im[n];
      field.re[n] = a * turns[i].re - b * turns[i].im;
      field.im[n] = a * turns[i].im + b * turns[i].re;
      if (behind) throughShadow(field.re, field.im, n, behind);
    }
    var c = dot(hit.along, { x: -hit.dir.y, y: hit.dir.x });
    var s = dot(hit.along, hit.dir);
    return {
      re: field.re, im: field.im,
      slopeX: across.map(function (x) { return k * (sh.curvature * x * c + s); }),
      slopeZ: zs.map(function (z) { return k * sv.curvature * z; })
    };
  }

  // A wave averaged over a cell of the grid across which its phase turns
  // by 2u: sin(u)/u.
  function averaged(u) {
    return Math.abs(u) < 1e-6 ? 1 : Math.sin(u) / u;
  }

  function step(points) {
    return points.length > 1 ? points[1] - points[0] : 0;
  }

  // Adds one beam's own light to the picture, each row spread evenly over
  // `cells` cells (a slice of the lamp's band, sliceWidth) when that is
  // more than one.
  function addBeam(total, field, power, nx, cells) {
    var n;
    if (!(cells > 1)) {
      for (n = 0; n < total.length; n++) {
        total[n] += power * (field.re[n] * field.re[n] + field.im[n] * field.im[n]);
      }
      return;
    }
    var upTo = new Float64Array(nx + 1);          // the row's light before each cell
    function lightBefore(x) {
      if (x <= 0) return 0;
      if (x >= nx) return upTo[nx];
      var cell = x | 0;                           // the whole part
      return upTo[cell] + (upTo[cell + 1] - upTo[cell]) * (x - cell);
    }
    for (var first = 0; first < total.length; first += nx) {
      for (var i = 0; i < nx; i++) {
        n = first + i;
        upTo[i + 1] = upTo[i] + power * (field.re[n] * field.re[n] + field.im[n] * field.im[n]);
      }
      for (i = 0; i < nx; i++) {
        total[first + i] += (lightBefore(i + 0.5 + cells / 2) - lightBefore(i + 0.5 - cells / 2)) / cells;
      }
    }
  }

  // Each of the lamp's samples stands for a slice of its band. Behind a
  // prism or a grating the slice is itself spread out across the face, half
  // way to the samples on either side: its width there (m), 0 for a laser.
  // The same light at the next wavelength is the hit nearest to this one;
  // when it missed the face (the nearest is then another order, far away),
  // the other side's distance serves for both.
  function sliceWidth(groups, g, a) {
    var group = groups[g];
    if (O.sources.spectrumOf(group.kind).kind !== "band") return 0;
    var distances = [];
    [groups[g - 1], groups[g + 1]].forEach(function (other) {
      if (!other || other.source !== group.source || Math.abs(other.sample - group.sample) !== 1) return;
      var nearest = Infinity;
      other.hits.forEach(function (hit) {
        nearest = Math.min(nearest, Math.abs(hit.offset - group.hits[a].offset));
      });
      distances.push(nearest);
    });
    if (!distances.length) return 0;
    if (distances.length === 1) return distances[0];
    var least = Math.min(distances[0], distances[1]);
    var most = Math.max(distances[0], distances[1]);
    return most > 2 * least ? least : (least + most) / 2;
  }

  // Adds beams a and b's fringes, 2 Re(factor·u_a u_b*), to the picture,
  // each point the average over its cell.
  function addFringes(total, a, b, factor, xs, zs) {
    var nx = xs.length;
    var dx = step(xs) / 2;
    var dz = step(zs) / 2;
    var alongX = xs.map(function (x, i) { return averaged((a.slopeX[i] - b.slopeX[i]) * dx); });
    for (var j = 0; j < zs.length; j++) {
      var alongZ = averaged((a.slopeZ[j] - b.slopeZ[j]) * dz);
      for (var i = 0; i < nx; i++) {
        var n = j * nx + i;
        var re = a.re[n] * b.re[n] + a.im[n] * b.im[n];
        var im = a.im[n] * b.re[n] - a.re[n] * b.im[n];
        total[n] += 2 * (re * factor.re - im * factor.im) * alongX[i] * alongZ;
      }
    }
  }

  // The same for all the lights of two beams of a group: the light of one
  // slit meets that of the same slit as the beams do, and that of the other
  // as far as the two slits are in step.
  function addAllFringes(total, hitA, lightsA, lightsB, factor, xs, zs) {
    lightsA.forEach(function (a, i) {
      lightsB.forEach(function (b, j) {
        addFringes(total, a, b, i === j || lightsA.length < 2 ? factor : C.scale(factor, slitsInStep(hitA)), xs, zs);
      });
    });
  }

  // The many rounds of laser light between two mirrors (rounds.js) as one
  // wave, [{ hit, by }]: each is `by` times the first one's amplitude,
  // polarized alike. Added up as waves all at once, as two by two would take
  // far too long. Empty when there are few: the group's beams are then added
  // two by two.
  function roundsOf(group) {
    if (!oneWave(group.kind) || !group.hits.some(function (hit) { return hit.rounds; })) return [];
    var first = group.hits.filter(function (hit) { return hit.rounds; })[0];
    var wave = [];
    group.hits.forEach(function (hit) {
      var by = patterned(hit) || hit.m2.h > 1 || hit.m2.v > 1 ? null : O.rounds.leaves(first.jones, hit.jones);
      if (by) wave.push({ hit: hit, by: by });
    });
    wave.sort(function (one, other) { return one.hit.opl - other.hit.opl; });
    return wave.length > FEW_ROUNDS ? wave : [];
  }

  function isIn(wave, hit) {
    return wave.some(function (one) { return one.hit === hit; });
  }

  // Adds all the fringes of such a wave's beams with each other. lights[i]
  // is beam i's light (fieldsOf). A few rounds after one another (BUNCH) are
  // so alike that their sum is one light; those lights are then added two by
  // two, like any others.
  function addWave(total, wave, lights, xs, zs) {
    var power = wave[0].hit.power / Math.pow(C.abs(wave[0].by), 2);
    var sums = [];
    for (var from = 0; from < wave.length; from += BUNCH) {
      sums.push(addBunch(total, wave.slice(from, from + BUNCH), lights.slice(from, from + BUNCH), power, xs, zs));
    }
    for (var a = 0; a < sums.length; a++) {
      for (var b = a + 1; b < sums.length; b++) addFringes(total, sums[a], sums[b], C.of(power), xs, zs);
    }
  }

  // The light of these beams together, and their fringes added to the
  // picture: the square of the sum less the sum of the squares. What is
  // finer than a cell is averaged, each beam against all of them
  // (meanSlope).
  function addBunch(total, wave, lights, power, xs, zs) {
    var nx = xs.length;
    var re = new Float64Array(total.length);
    var im = new Float64Array(total.length);
    var meanX = meanSlope(wave, lights, nx, zs.length, "slopeX");
    var meanZ = meanSlope(wave, lights, nx, zs.length, "slopeZ");
    wave.forEach(function (one, a) {
      var light = lights[a];
      var alongX = xs.map(function (x, i) { return averaged((light.slopeX[i] - meanX[i]) * step(xs) / 2); });
      for (var j = 0; j < zs.length; j++) {
        var alongZ = averaged((light.slopeZ[j] - meanZ[j]) * step(zs) / 2);
        for (var i = 0; i < nx; i++) {
          var n = j * nx + i;
          var size = alongX[i] * alongZ;
          var p = size * (light.re[n] * one.by.re - light.im[n] * one.by.im);
          var q = size * (light.re[n] * one.by.im + light.im[n] * one.by.re);
          re[n] += p;
          im[n] += q;
          total[n] -= power * (p * p + q * q);
        }
      }
    });
    for (var n = 0; n < total.length; n++) total[n] += power * (re[n] * re[n] + im[n] * im[n]);
    return { re: re, im: im, slopeX: meanX, slopeZ: meanZ };
  }

  // How fast the phase of all these beams turns at each column (slopeX) or
  // each row (slopeZ) of the picture: their mean, the brighter ones more.
  function meanSlope(wave, lights, nx, nz, which) {
    var alongX = which === "slopeX";
    var count = alongX ? nx : nz;
    // Seen along the picture's middle row or column.
    var middle = Math.floor((alongX ? nz : nx) / 2);
    var means = [];
    for (var i = 0; i < count; i++) {
      var n = alongX ? middle * nx + i : i * nx + middle;
      var sum = 0;
      var all = 1e-300;
      wave.forEach(function (one, a) {
        var light = lights[a];
        var bright = (light.re[n] * light.re[n] + light.im[n] * light.im[n]) * (one.by.re * one.by.re + one.by.im * one.by.im);
        sum += bright * light[which][i];
        all += bright;
      });
      means.push(sum / all);
    }
    return means;
  }

  // ----- The image -----

  // A plain array, for the engine's answer; rounding can leave a dark
  // fringe a hair below 0.
  function plainArray(total) {
    var values = [];
    for (var n = 0; n < total.length; n++) values.push(total[n] > 0 ? total[n] : 0);
    return values;
  }

  // The share of what its source sends out at this wavelength.
  function shareOfSource(group) {
    var power = 0;
    group.hits.forEach(function (hit) { power += hit.power; });
    return power / O.polar.power(group.hits[0].J0);
  }

  function image(params) {
    var where = "OpticsEngine.detect.image";
    check.params(where, params, ["hits", "grid"]);
    var hits = readHits(where, params.hits);
    var axes = readGrid(where, params.grid);
    var xs = axes.xs;
    var zs = axes.zs;
    var size = xs.length * zs.length;
    var plain = new Float64Array(size);          // all the light, as if nothing interfered
    var groups = groupsOf(hits);
    var layers = groups.map(function (group, g) {
      var total = new Float64Array(size);
      var fields = group.hits.map(function (hit) { return fieldsOf(hit, xs, zs); });
      // Each beam by itself, a double slit's with its stripes.
      fields.forEach(function (lights, a) {
        var power = group.hits[a].power;
        lights.forEach(function (light) {
          addBeam(total, light, power, xs.length, sliceWidth(groups, g, a) / (step(xs) || 1));
        });
        if (lights.length > 1) addFringes(total, lights[0], lights[1], C.of(power * slitsInStep(group.hits[a])), xs, zs);
      });
      for (var n = 0; n < size; n++) plain[n] += total[n];
      var wave = roundsOf(group);
      var inWave = group.hits.map(function (hit) { return isIn(wave, hit); });
      if (wave.length) addWave(total, wave, wave.map(function (one) { return fields[group.hits.indexOf(one.hit)][0]; }), xs, zs);
      for (var a = 0; a < fields.length; a++) {
        for (var b = a + 1; b < fields.length; b++) {
          if (inWave[a] && inWave[b]) continue;
          var factor = crossFactor(group.hits[a], group.hits[b], group.kind);
          if (C.abs(factor) > 0) addAllFringes(total, group.hits[a], fields[a], fields[b], factor, xs, zs);
        }
      }
      return {
        source: group.source, kind: group.kind, sample: group.sample, lam: group.lam,
        share: shareOfSource(group),
        irradiance: plainArray(total)
      };
    });
    var brightest = 0;
    for (var n = 0; n < size; n++) {
      if (plain[n] > brightest) brightest = plain[n];
    }
    return { xs: xs, zs: zs, layers: layers, brightest: brightest };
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

  // Two beams that went on past parts meet only where neither is in
  // shadow: with the same shadows their overlap is a whole beam's; the
  // light round a part and the light through it do not overlap.
  function sameShadows(a, b) {
    if (a.shadows.length !== b.shadows.length) return false;
    return a.shadows.every(function (one, i) {
      return ["centre", "middle", "round", "up", "rise"].every(function (key) { return Math.abs((one[key] || 0) - (b.shadows[i][key] || 0)) < 1e-3; });
    });
  }

  // What is left of two beams' overlap where parts have left shadows in them:
  // they meet only where both are lit. 1 without shadows or with the same ones
  // (each beam's power is what is left of it), 0 for the light through a hole
  // and the light round it: whatever their shapes say, a part cut them from one
  // beam, and two pieces without a place in common have no light in common
  // farther on either (the owner's iris, 2027-01-02: open to 25 mm, the light
  // round its mount was taken for the light through it, and not drawn).
  function litByBoth(a, b) {
    if (cutApart(a, b)) return 0;
    if (sameShadows(a, b)) return 1;
    var wa = { h: shapeOf(a.qh, a.lam, a.m2.h).w, v: shapeOf(a.qv, a.lam, a.m2.v).w };
    var wb = { h: shapeOf(b.qh, b.lam, b.m2.h).w, v: shapeOf(b.qv, b.lam, b.m2.v).w };
    // The product of two Gaussians is one too.
    var wh = Math.SQRT2 * wa.h * wb.h / Math.hypot(wa.h, wb.h);
    var wv = Math.SQRT2 * wa.v * wb.v / Math.hypot(wa.v, wb.v);
    var before = [];
    var dark = 0;
    [{ hit: a, w: wa }, { hit: b, w: wb }].forEach(function (one) {
      one.hit.shadows.forEach(function (shadow) {
        // In units of that product. Of each shadow only what is outside the others.
        var now = {
          centre: shadow.centre * one.w.h / wh, middle: shadow.middle * one.w.h / wh,
          round: shadow.round * one.w.h / wh, up: shadow.up * one.w.v / wv, rise: (shadow.rise || 0) * one.w.v / wv
        };
        dark += G.shareInShadow(now, wh, wv, before);
        before.push(now);
      });
    });
    return Math.min(1, Math.max(0, 1 - dark) / Math.sqrt(a.lit * b.lit));
  }

  // Are they two different pieces of a beam that one part has cut (trace.js, pieceOf)?
  function cutApart(a, b) {
    return a.parted.some(function (one) {
      var where = one.split(":")[0] + ":";
      return b.parted.some(function (other) { return other !== one && other.indexOf(where) === 0; });
    });
  }

  // Is this place of the face, at the beam's height, in a plain shadow of this light?
  function isDarkAt(hit, x) {
    var c = dot(hit.along, { x: -hit.dir.y, y: hit.dir.x });
    return G.inShadow((x - hit.offset) * c, 0, shapeOf(hit.qh, hit.lam, hit.m2.h).w, 1, hit.shadows);
  }

  function withoutShadows(hit) {
    return Object.assign({}, hit, { shadows: [] });
  }

  // Where each light of a hit (fieldsOf) lies along the face: [[from, to]].
  function extentsOf(hit, shape) {
    if (fromSlide(hit)) {
      var lean = dot(hit.along, { x: -hit.dir.y, y: hit.dir.x });
      var ends = O.slide.reach({ hit: hit }).across.map(function (x) { return hit.offset + x * hit.mirrored / lean; });
      return [[Math.min(ends[0], ends[1]), Math.max(ends[0], ends[1])]];
    }
    if (!throughSlits(hit)) return [[shape.centre - EDGE * shape.wFace, shape.centre + EDGE * shape.wFace]];
    var c = dot(hit.along, { x: -hit.dir.y, y: hit.dir.x });
    return slitsOf(hit).map(function (slit) {
      var middle = hit.offset + slit.middle * hit.mirrored / c;
      var reach = slit.reach / Math.abs(c);
      return [middle - reach, middle + reach];
    });
  }

  // And how far up and down it reaches.
  function heightOf(hit, shape) {
    if (!fromSlide(hit)) return EDGE * shape.wv;
    var ends = O.slide.reach({ hit: hit }).up;
    return Math.max(Math.abs(ends[0]), Math.abs(ends[1]));
  }

  // The light `add(total, xs, zs)` puts on the part of a disc in the face's
  // middle between from and to and no higher than up, point by point (coarse:
  // fewer of them).
  function sumInDisc(radius, from, to, up, add, coarse) {
    var nx = coarse ? 120 : 240;
    var nz = coarse ? 64 : 96;
    from = Math.max(from, -radius);
    to = Math.min(to, radius);
    up = Math.min(up, radius);
    if (to <= from) return 0;
    var xs = midpoints(from, to, nx);
    var zs = midpoints(-up, up, nz);
    var total = new Float64Array(nx * nz);
    add(total, xs, zs);
    var sum = 0;
    for (var j = 0; j < nz; j++) {
      for (var i = 0; i < nx; i++) {
        if (xs[i] * xs[i] + zs[j] * zs[j] <= radius * radius) sum += total[j * nx + i];
      }
    }
    return sum * (to - from) / nx * 2 * up / nz;
  }

  // 2 Re ∫ factor·u_a u_b* over the disc, where both beams reach.
  function fringesInDisc(a, b, shapeA, shapeB, factor, radius) {
    var up = Math.min(heightOf(a, shapeA), heightOf(b, shapeB));
    var sum = 0;
    extentsOf(a, shapeA).forEach(function (one, i) {
      extentsOf(b, shapeB).forEach(function (other, j) {
        sum += sumInDisc(radius, Math.max(one[0], other[0]), Math.min(one[1], other[1]), up, function (total, xs, zs) {
          var lightA = fieldsOf(a, xs, zs, !patterned(a))[i];
          var lightB = fieldsOf(b, xs, zs, !patterned(b))[j];
          addFringes(total, lightA, lightB, C.scale(factor, i === j || !throughSlits(a) ? 1 : slitsInStep(a)), xs, zs);
        });
      });
    });
    return sum;
  }

  // The share of a beam's light behind a slit, two or a slide that falls in
  // the disc: each slit's own, and the stripes the two make together.
  function slitInDisc(hit, shape, radius) {
    var up = heightOf(hit, shape);
    var extents = extentsOf(hit, shape);
    var whole = !hit.shadows.length && !hit.aperture.edges.length && extents.every(function (one) {
      return Math.hypot(Math.max(Math.abs(one[0]), Math.abs(one[1])), up) < radius;
    });
    if (whole) return 1;
    var sum = 0;
    extents.forEach(function (one, i) {
      sum += sumInDisc(radius, one[0], one[1], up, function (total, xs, zs) {
        addBeam(total, fieldsOf(hit, xs, zs)[i], 1, xs.length, 0);
      }, fromSlide(hit));           // a picture, without a slit's fine stripes
    });
    if (extents.length < 2) return sum;
    return sum + sumInDisc(radius, Math.max(extents[0][0], extents[1][0]), Math.min(extents[0][1], extents[1][1]), up, function (total, xs, zs) {
      var lights = fieldsOf(hit, xs, zs);
      addFringes(total, lights[0], lights[1], C.of(slitsInStep(hit)), xs, zs);
    });
  }

  // Does a part's shadow in this light have a soft edge (shadow.js)?
  function hasSoftShadow(hit) {
    if (!hit.shadows.length) return false;
    return O.shadow.isSoft({
      shadows: hit.shadows, w: { h: shapeOf(hit.qh, hit.lam, hit.m2.h).w, v: shapeOf(hit.qv, hit.lam, hit.m2.v).w },
      waves: inStep(hit.sourceKind, Math.max(hit.m2.h, hit.m2.v))
    });
  }

  // The share of such a beam's light in the disc.
  function shadowInDisc(hit, shape, radius) {
    var reach = EDGE * shape.wFace;
    return sumInDisc(radius, shape.centre - reach, shape.centre + reach, EDGE * shape.wv, function (total, xs, zs) {
      addBeam(total, fieldsOf(hit, xs, zs, true)[0], 1, xs.length, 0);
    });
  }

  // The fringes of such a wave (roundsOf) in the disc, point by point.
  function waveInDisc(wave, radius) {
    var from = Infinity;
    var to = -Infinity;
    var up = 0;
    wave.forEach(function (one) {
      var shape = axisOf(one.hit);
      from = Math.min(from, shape.centre - EDGE * shape.wFace);
      to = Math.max(to, shape.centre + EDGE * shape.wFace);
      up = Math.max(up, EDGE * shape.wv);
    });
    return sumInDisc(radius, from, to, up, function (total, xs, zs) {
      addWave(total, wave, wave.map(function (one) { return fieldsOf(one.hit, xs, zs)[0]; }), xs, zs);
    });
  }

  // The light of one group (one source's wavelength sample) inside a disc
  // of the given radius in the face's middle: each beam's share in it, and
  // the fringes between them.
  function powerInDisc(group, radius) {
    var hits = group.hits;
    var shapes = hits.map(axisOf);
    var shares = hits.map(function (hit, a) {
      if (patterned(hit)) return slitInDisc(hit, shapes[a], radius);
      if (hasSoftShadow(hit)) return shadowInDisc(hit, shapes[a], radius);
      // The disc's middle as the beam sees it, along its own h.
      var side = dot(hit.along, { x: -hit.dir.y, y: hit.dir.x }) >= 0 ? 1 : -1;
      return G.shareInHole(radius, -side * shapes[a].centre, shapes[a].wFace, shapes[a].wv, hit.shadows) / hit.lit;
    });
    var power = 0;
    hits.forEach(function (hit, a) { power += hit.power * shares[a]; });
    // Many rounds of light between two mirrors, wider than the disc: all at once.
    var wave = roundsOf(group);
    if (wave.every(function (one) { return shares[hits.indexOf(one.hit)] > FULL; })) wave = [];
    if (wave.length) power += waveInDisc(wave, radius);
    for (var a = 0; a < hits.length; a++) {
      for (var b = a + 1; b < hits.length; b++) {
        if (isIn(wave, hits[a]) && isIn(wave, hits[b])) continue;
        var factor = crossFactor(hits[a], hits[b], group.kind);
        if (!(C.abs(factor) > 0)) continue;
        if (shares[a] > FULL && shares[b] > FULL && !patterned(hits[a]) && !patterned(hits[b])) {
          if (sameShadows(hits[a], hits[b])) power += 2 * C.mul(overlap(shapes[a], shapes[b]), factor).re;
        } else {
          power += fringesInDisc(hits[a], hits[b], shapes[a], shapes[b], factor, radius);
        }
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
    return { power: power, underRange: power < METER.min };
  }

  // ----- The spectrometer -----
  //
  // How much of each colour comes into its lens, as the instrument shows
  // it: { from, step, curve, lines, power, dark, infrared, decades }. curve[i] is the light
  // per nanometre at from + i·step (m), as a share of the highest place: the
  // strongest colour always fills the picture's height (linear, so two
  // lasers' peaks are as high as their powers). A laser or a gas's line is
  // a peak of the instrument's resolution, 1.5 nm wide at half its height;
  // the white lamp's 10 nm samples join into one smooth curve. lines: the
  // sharp ones among them, [{ lam, power, height }], those closer than the
  // resolution as one (sodium's two). The curve goes on into the infrared
  // (`infrared` true) only when some arrives; dark: under `min` W, no light.
  // decades: null for an even scale; else how many powers of ten the
  // picture's height is, because one source's light is far weaker than
  // another's (the green of a doubling crystal beside its infrared; the
  // owner, 2027-01-02). The numbers in curve stay even ones.
  // Assumed: it is calibrated, so its sensor sees every colour alike.
  function spectrum(params) {
    var where = "OpticsEngine.detect.spectrum";
    check.params(where, params, ["hits"]);
    var groups = groupsOf(readHits(where, params.hits)).map(function (group) {
      return { group: group, power: Math.max(0, powerInDisc(group, SPECTROMETER.radius)) };
    });
    var power = 0;
    var beyond = 0;
    groups.forEach(function (one) {
      power += one.power;
      if (one.group.lam > SPECTROMETER.visibleTo) beyond += one.power;
    });
    var dark = power < SPECTROMETER.min;
    var infrared = !dark && beyond > SPECTROMETER.shows * power;
    var to = infrared ? SPECTROMETER.to : SPECTROMETER.visibleTo;
    var curve = [];
    for (var i = 0; i <= Math.round((to - SPECTROMETER.from) / SPECTROMETER.step); i++) curve.push(0);
    var lines = [];
    if (!dark) {
      groups.forEach(function (one) {
        var width = sliceOf(one.group.kind);
        var broad = width > 2 * SPECTROMETER.resolution;
        addColour(curve, one.group.lam, one.power, broad ? width : Math.hypot(width, SPECTROMETER.resolution), broad);
        if (!broad && one.power > 0) lines.push({ lam: one.group.lam, power: one.power });
      });
    }
    var highest = curve.reduce(function (most, value) { return Math.max(most, value); }, 0);
    var hidden = !dark && peaksOf(groups).some(function (peak) {
      return peak < SPECTROMETER.low * highest && peak > Math.pow(10, -SPECTROMETER.decades) * highest;
    });
    if (highest > 0) curve = curve.map(function (value) { return value / highest; });
    return {
      from: SPECTROMETER.from, step: SPECTROMETER.step, curve: curve,
      lines: joined(lines).map(function (line) {
        var at = Math.round((line.lam - SPECTROMETER.from) / SPECTROMETER.step);
        return { lam: line.lam, power: line.power, height: at >= 0 && at < curve.length ? curve[at] : 0 };
      }),
      power: power, dark: dark, infrared: infrared, decades: hidden ? SPECTROMETER.decades : null
    };
  }

  // The highest place of each source's own curve, W/m.
  function peaksOf(groups) {
    var peaks = {};
    groups.forEach(function (one) {
      var width = Math.hypot(sliceOf(one.group.kind), SPECTROMETER.resolution);
      var peak = one.power / width * Math.sqrt(4 * Math.LN2 / Math.PI);
      peaks[one.group.source] = Math.max(peaks[one.group.source] || 0, peak);
    });
    return Object.keys(peaks).map(function (source) { return peaks[source]; });
  }

  // How wide one sample of this source's light is (m): 0 for an ideal laser.
  function sliceOf(kind) {
    var source = O.sources.spectrumOf(kind);
    return source.kind === "line" ? 0 : source.slice;
  }

  // Adds one colour's power to the curve (W/m): a Gaussian `width` wide at
  // half its height, or, for a slice of white light (broad), a triangle
  // that reaches the slices on either side, so together they are smooth.
  function addColour(curve, lam, power, width, broad) {
    var middle = (lam - SPECTROMETER.from) / SPECTROMETER.step;
    var half = width / SPECTROMETER.step;                // in steps of the curve
    var reach = broad ? half : 3 * half;
    var first = Math.max(0, Math.ceil(middle - reach));
    var last = Math.min(curve.length - 1, Math.floor(middle + reach));
    for (var i = first; i <= last; i++) {
      var x = (i - middle) / half;
      var shape = broad ? 1 - Math.abs(x) : Math.sqrt(4 * Math.LN2 / Math.PI) * Math.exp(-4 * Math.LN2 * x * x);
      curve[i] += power / width * shape;
    }
  }

  // Lines closer together than the instrument can tell apart, as one line
  // at their middle, weighted by power.
  function joined(lines) {
    var together = [];
    lines.slice().sort(function (a, b) { return a.lam - b.lam; }).forEach(function (line) {
      var last = together[together.length - 1];
      if (last && line.lam - last.lam < SPECTROMETER.resolution) {
        last.lam = (last.lam * last.power + line.lam * line.power) / (last.power + line.power);
        last.power += line.power;
      } else {
        together.push({ lam: line.lam, power: line.power });
      }
    });
    return together;
  }

  // ----- A close-up -----

  // The part of a face that shows its light large: { xMin, xMax, zMin,
  // zMax }, a square window of one of the sizes CLOSE_UPS round the light, or
  // round the shadow of something small in it, cut to the whole face `within`, which it never passes. The whole face
  // when there is no light on it.
  function closeUp(params) {
    var where = "OpticsEngine.detect.closeUp";
    check.params(where, params, ["hits", "within"]);
    var hits = readHits(where, params.hits);
    var within = params.within;
    var whole = { xMin: within.xMin, xMax: within.xMax, zMin: within.zMin, zMax: within.zMax };
    if (!hits.length) return whole;
    var halfX = (within.xMax - within.xMin) / 2;
    var halfZ = (within.zMax - within.zMin) / 2;
    var most = 0;
    hits.forEach(function (hit) { most = Math.max(most, hit.power); });
    var from = Infinity;
    var to = -Infinity;
    var up = 0;
    hits.forEach(function (hit) {
      if (!(hit.power > 0.01 * most)) return;
      // A hole's diffraction spreads wider than the Gaussian that fits it;
      // a double slit's stripes are best seen in the middle of it.
      var widths = clipped(hit) && !(throughSlits(hit) && hit.aperture.open.length > 1) ? 4 : 1.7;
      var shape = axisOf(hit);
      if (fromSlide(hit)) {
        var slide = extentsOf(hit, shape)[0];
        from = Math.min(from, slide[0]);
        to = Math.max(to, slide[1]);
        up = Math.max(up, heightOf(hit, shape));
        return;
      }
      from = Math.min(from, shape.centre - widths * shape.wFace);
      to = Math.max(to, shape.centre + widths * shape.wFace);
      up = Math.max(up, widths * shape.wv);
    });
    var small = smallShadow(hits, most, (to - from) / 2);
    if (small && small.x - small.half > within.xMin && small.x + small.half < within.xMax) {
      from = small.x - small.half;
      to = small.x + small.half;
      up = small.half;
    }
    // Light wider than the face is seen only on the face.
    var wanted = Math.max(Math.min((to - from) / 2, halfX), Math.min(up, halfZ));
    var side = Infinity;
    CLOSE_UPS.forEach(function (size) {
      if (size / 2 >= wanted) side = size / 2;      // the smallest that holds it
    });
    var half = Math.min(side, halfX);
    var tall = Math.min(side, halfZ);
    if (half === halfX && tall === halfZ) return whole;
    var x = Math.min(within.xMax - half, Math.max(within.xMin + half, (from + to) / 2));
    var z = Math.min(within.zMax - tall, Math.max(within.zMin + tall, 0));
    return { xMin: x - half, xMax: x + half, zMin: z - tall, zMax: z + tall };
  }

  // The shadow of something small in wide light, with a little room round it:
  // { x, half } (m on the face), or null. What there is to see is in it and at
  // its edge (Poisson's spot), far too fine in a picture of all the light.
  function smallShadow(hits, most, halfOfLight) {
    var found = null;
    hits.forEach(function (hit) {
      if (!(hit.power > 0.5 * most)) return;
      var c = dot(hit.along, { x: -hit.dir.y, y: hit.dir.x });
      var wh = shapeOf(hit.qh, hit.lam, hit.m2.h).w;
      var wv = shapeOf(hit.qv, hit.lam, hit.m2.v).w;
      hit.shadows.forEach(function (shadow) {
        var half = ROOM_ROUND * Math.max((shadow.middle + shadow.round) * wh / Math.abs(c), shadow.up * wv);
        if (!shadow.rise && half < halfOfLight / 2) found = { x: hit.offset + shadow.centre * wh / c, half: half };
      });
    });
    return found;
  }

  // ----- Light on the same way -----

  // How a segment's beam lies on the plane across the beam `first` where
  // that one starts, as a hit there (for axisOf and overlap).
  function asHit(segment, first) {
    var h = { x: -first.dir.y, y: first.dir.x };
    var from = { x: segment.start.x - first.start.x, y: segment.start.y - first.start.y };
    var ahead = dot(from, first.dir);
    return {
      along: h, dir: segment.dir, offset: dot(from, h), lam: segment.lam,
      qh: segment.qStart.h, qv: segment.qStart.v, m2: segment.m2, factor: segment.factor,
      opl: segment.opl - segment.n * ahead, group: segment.group - segment.n * ahead,
      jones: segment.jones, J0: segment.J0, swaps: segment.swaps, shadows: segment.shadows || [], lit: segment.lit || 1, parted: segment.parted || []
    };
  }

  // Do two segments run together: from the same place to the same place
  // (within half their width), and about as wide? Light that goes round
  // between two mirrors (rounds.js) does whatever its width, and only some
  // of its rounds are here, so the next one may be farther off.
  function runTogether(a, b) {
    var rounds = a.segment.rounds || b.segment.rounds;
    function near(p, q, w1, w2) {
      var w = rounds ? Math.max(w1, w2) : 0.5 * Math.min(w1, w2);
      return Math.hypot(p.x - q.x, p.y - q.y) < Math.max(1e-4, w);
    }
    function alike(w1, w2) { return rounds || (w1 < 1.5 * w2 && w2 < 1.5 * w1); }
    return alike(a.from, b.from) && alike(a.to, b.to) &&
      near(a.segment.start, b.segment.start, a.from, b.from) &&
      near(a.segment.end, b.segment.end, a.to, b.to);
  }

  // Are they, where they run together, mostly lit in the same places? The
  // light through a hole and the light round it are two beams, not one.
  function litAlike(a, b) {
    return litByBoth(asHit(a.segment, a.segment), asHit(b.segment, a.segment)) > ALIKE;
  }

  function beams(params) {
    var where = "OpticsEngine.detect.beams";
    check.params(where, params, ["segments"]);
    if (!Array.isArray(params.segments)) check.fail(where, "segments must be an array.");
    var segments = params.segments;
    var ways = [];
    var byKey = {};
    segments.forEach(function (segment, index) {
      var key = [segment.source, segment.sample, segment.medium, segment.finish.partId].join("#");
      var one = {
        segment: segment, index: index,
        from: shapeOf(segment.qStart.h, segment.lam, segment.m2.h).w,
        to: shapeOf(segment.qEnd.h, segment.lam, segment.m2.h).w
      };
      if (!byKey[key]) byKey[key] = [];
      var found = null;
      byKey[key].forEach(function (way) {
        // With any of them, not only the first: between two half-mirrors each
        // round trip's beam is a little wider than the last.
        if (!found && way.some(function (other) { return runTogether(other, one) && litAlike(other, one); })) found = way;
      });
      if (found) {
        found.push(one);
        return;
      }
      byKey[key].push([one]);
      ways.push(byKey[key][byKey[key].length - 1]);
    });
    return ways.map(addUp);
  }

  // The members of one way added as waves: J = Σ_ab M_a J₀ M_b†·γ_ab·∫u_a u_b*.
  function addUp(way) {
    var strongest = way[0];
    var J = C.matScale(C.identity(), C.of(0));
    way.forEach(function (one) {
      if (one.segment.power > strongest.segment.power) strongest = one;
      J = plus(J, O.polar.transform(one.segment.jones, one.segment.J0));
    });
    if (way.length > 1) {
      var hits = way.map(function (one) { return asHit(one.segment, way[0].segment); });
      var shapes = hits.map(axisOf);
      for (var a = 0; a < hits.length; a++) {
        for (var b = a + 1; b < hits.length; b++) {
          var both = crossMatrix(hits[a], hits[b], way[a].segment.sourceKind);
          var shared = C.matScale(both, C.scale(overlap(shapes[a], shapes[b]), litByBoth(hits[a], hits[b])));
          J = plus(plus(J, shared), C.dagger(shared));
        }
      }
    }
    return {
      index: strongest.index,
      members: way.map(function (one) { return one.index; }),
      power: Math.max(0, O.polar.power(J)),
      J: J
    };
  }

  function plus(m, n) {
    return [
      [C.add(m[0][0], n[0][0]), C.add(m[0][1], n[0][1])],
      [C.add(m[1][0], n[1][0]), C.add(m[1][1], n[1][1])]
    ];
  }

  // How two beams of one source meet on a face (the header), or null when no
  // two do. The lamp's samples count together: they are in
  // step with each other only near equal paths.
  function meeting(params) {
    var where = "OpticsEngine.detect.meeting";
    check.params(where, params, ["hits"]);
    var pairs = [];
    var best = null;
    groupsOf(readHits(where, params.hits)).forEach(function (group) {
      var pair = pairOf(group);
      if (!pair) return;
      pairs.push(pair);
      if (!best || pair.weight > best.weight) best = pair;
    });
    if (!best) return null;
    var sum = C.of(0);
    var most = 0;
    pairs.forEach(function (pair) {
      if (pair.source !== best.source) return;
      sum = C.add(sum, pair.together);
      most += C.abs(pair.together);
    });
    var agree = most > 0 ? C.abs(sum) / most : 0;
    return {
      path: best.path,
      coherence: best.coherence * agree,
      polarization: best.polarization,
      contrast: best.contrast * agree,
      fringes: best.fringes,
      step: C.abs(sum) > 0 ? sum.re / C.abs(sum) : 0
    };
  }

  // One group's two beams that interfere most, or, when none do, its two
  // strongest; null when no two meet. Not simply the two strongest: light
  // that went round a part can be stronger than the beams that make the
  // rings, and it does not interfere with them.
  function pairOf(group) {
    var sorted = group.hits.slice().sort(function (one, other) { return other.power - one.power; }).slice(0, 6);
    var best = null;
    var most = 0;
    for (var i = 0; i < sorted.length; i += 1) {
      for (var j = i + 1; j < sorted.length; j += 1) {
        if (sorted[j].power < 0.01 * sorted[0].power) break;
        var pair = howTheyMeet(group, sorted[i], sorted[j]);
        if (!pair) continue;
        var share = pair.weight * (0.01 + pair.coherence * pair.polarization);
        if (share > most) {
          most = share;
          best = pair;
        }
      }
    }
    return best;
  }

  // Two beams of a group, a the stronger, or null when they do not meet.
  function howTheyMeet(group, a, b) {
    var one = axisOf(a);
    var other = axisOf(b);
    if (Math.abs(one.centre - other.centre) > one.wFace + other.wFace) return null;
    var k = 2 * Math.PI / group.lam;
    var both = C.matMul(C.matMul(a.jones, a.J0), C.dagger(b.jones));
    var size = Math.sqrt(a.power * b.power);
    var alike = Math.min(1, C.abs(C.add(C.scale(both[0][0], dot(a.dir, b.dir)), both[1][1])) / size);
    var gamma = C.abs(envelope(group.kind, (a.group - b.group) / LIGHT, group.lam)) * alikeAcross(a, b, group.kind);
    // Fringes across the light: from the angle between the beams, and from
    // the difference of their wavefronts' curvatures.
    var reach = Math.min(one.wFace, other.wFace);
    var curved = Math.abs(shapeOf(a.qh, group.lam, a.m2.h).curvature - shapeOf(b.qh, group.lam, b.m2.h).curvature);
    // In step or not, at the middle between the two beams. A shadow both
    // have is left out: they are still in step or not round it. Where only
    // one is dark (it went round a part, the other came through it), they
    // do not meet.
    var alikeShadows = sameShadows(a, b);
    if (!alikeShadows && (isDarkAt(a, (a.offset + b.offset) / 2) || isDarkAt(b, (a.offset + b.offset) / 2))) return null;
    var xs = [(a.offset + b.offset) / 2];
    var fieldA = fieldsOf(alikeShadows ? withoutShadows(a) : a, xs, [0], true)[0];
    var fieldB = fieldsOf(alikeShadows ? withoutShadows(b) : b, xs, [0], true)[0];
    var product = C.mul(C.of(fieldA.re[0], fieldA.im[0]), C.of(fieldB.re[0], -fieldB.im[0]));
    if (C.abs(product) === 0) return null;
    return {
      source: group.source,
      weight: b.power,
      path: Math.abs(a.group - b.group),
      coherence: gamma,
      polarization: alike,
      contrast: Math.min(1, 2 * size / (a.power + b.power) * gamma * alike),
      fringes: (Math.abs(one.tilt - other.tilt) * 2 * reach + 0.5 * k * curved * reach * reach) / (2 * Math.PI),
      together: C.mul(product, crossFactor(a, b, group.kind))
    };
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
    var apart = pairsApart(hits);
    var pairs = apart.photons.map(function (one) {
      return {
        source: one.source, photon: one.photon,
        answer: answerTo(one, allInDisc(COUNTER.radius))
      };
    });
    groupsOf(apart.others).forEach(function (group) {
      var power = Math.max(0, powerInDisc(group, COUNTER.radius));
      var source = O.sources.SOURCES[group.kind];
      if (source && source.photons) chances.push({ source: group.source, chance: Math.min(1, power / source.power) });
      else light += power;
    });
    return {
      chances: chances, pairs: pairs, meets: meetsOf(apart.photons, COUNTER.radius),
      several: severalOf(apart.others.filter(isSinglePhoton), COUNTER.radius, allInDisc(COUNTER.radius)),
      light: light, lit: light > COUNTER.lightFloor
    };
  }

  // ----- The photons of entangled pairs (doc §16) -----
  //
  // Whether a detector clicks for such a photon depends on its polarization,
  // and that on what happened to its partner (pairs.js). So for each photon
  // the detector has an `answer`, four numbers [e0, e1, e2, e3]: a photon
  // with the Stokes vector [1, s1, s2, s3] makes it click with the chance
  // e0 + e1·s1 + e2·s2 + e3·s3. They are found by asking: how much light is
  // there if the source's is unpolarized, level, at 45°, circular?
  var MOST_WAYS = 5;             // of one photon to one detector (meetsOf)
  var ASKED = [[1, 0, 0, 0], [1, 1, 0, 0], [1, 0, 1, 0], [1, 0, 0, 1]];

  // The hits of pair sources, photon by photon, and all the others.
  function pairsApart(hits) {
    var photons = [];
    var others = [];
    var byKey = {};
    hits.forEach(function (hit) {
      var source = O.sources.SOURCES[hit.sourceKind];
      if (!source || !source.pairs) {
        others.push(hit);
        return;
      }
      var key = hit.source + "#" + hit.sample;
      if (!byKey[key]) {
        byKey[key] = { source: hit.source, photon: hit.sample, sent: source.power, hits: [] };
        photons.push(byKey[key]);
      }
      byKey[key].hits.push(hit);
    });
    return { photons: photons, others: others };
  }

  // The same light, had its source sent it with this Stokes vector.
  function asIf(hits, stokes, sent) {
    var J0 = P.fromStokes(stokes.map(function (value) { return value * sent; }));
    return hits.map(function (hit) {
      return Object.assign({}, hit, { J0: J0, power: P.power(P.transform(hit.jones, J0)) });
    });
  }

  // A trace's segments or hits, had their source sent out light with this
  // Stokes vector (the page's, for the way a pair's second photon takes).
  function polarizedAs(params) {
    check.params("OpticsEngine.detect.polarizedAs", params, ["pieces", "stokes"]);
    return params.pieces.map(function (piece) {
      return asIf([piece], params.stokes, O.sources.SOURCES[piece.sourceKind].power)[0];
    });
  }

  function answerTo(photon, measure) {
    var seen = ASKED.map(function (stokes) { return measure(asIf(photon.hits, stokes, photon.sent)) / photon.sent; });
    return seen.map(function (value, i) { return i === 0 ? value : value - seen[0]; });
  }

  // Different ways for a pair to end add as waves (doc §16; pairs.js ends):
  // nobody can tell which of its photons clicked a detector that both reach, nor
  // how long ago they were made when each had a short and a long way. For that
  // pairs.js needs each photon's ways to the detector and what every two of
  // them have in common there:
  // [{ source, ways: [{ photon, path }], shared }], path the group path (m),
  // shared[a][b][k][l] = ∫ E_a E_b* over the window for light sent polarized
  // along k (way a) and l (way b), 0 for h and 1 for v, per photon sent.
  function meetsOf(photons, radius) {
    var bySource = {};
    photons.forEach(function (one) {
      (bySource[one.source] = bySource[one.source] || []).push(one);
    });
    return Object.keys(bySource).map(function (id) {
      var ways = [];
      bySource[id].forEach(function (photon) {
        var strongest = photon.hits.slice().sort(function (a, b) { return b.power - a.power; }).slice(0, MOST_WAYS);
        strongest.forEach(function (hit) { ways.push({ photon: photon.photon, hit: hit, shape: axisOf(hit) }); });
      });
      return {
        source: id,
        ways: ways.map(function (way) { return { photon: way.photon, path: way.hit.group }; }),
        shared: ways.map(function (a) {
          return ways.map(function (b) { return sharedBy(a, b, radius); });
        }),
        // Light between two mirrors stands for many rounds (rounds.js).
        rounds: ways.some(function (way) { return way.hit.rounds; })
      };
    }).filter(function (one) { return !one.rounds; });
  }

  // ∫ E_a E_b* for the four pairs of polarizations.
  function sharedBy(a, b, radius) {
    var across = C.of(0);
    var sameSide = dot(a.hit.dir, normalOf(a.hit)) * dot(b.hit.dir, normalOf(b.hit)) > 0;
    if (a === b) {
      across = C.of(powerInDisc({ kind: a.hit.sourceKind, lam: a.hit.lam, hits: [a.hit] }, radius) / a.hit.power);
    } else if (sameSide) {
      // fringesInDisc gives 2 Re(factor·∫): asked with 1 and with −i.
      across = C.of(
        fringesInDisc(a.hit, b.hit, a.shape, b.shape, C.of(1), radius) / 2,
        fringesInDisc(a.hit, b.hit, a.shape, b.shape, C.of(0, -1), radius) / 2
      );
    }
    var turned = dot(a.hit.dir, b.hit.dir);
    return [0, 1].map(function (k) {
      return [0, 1].map(function (l) {
        var h = C.scale(C.mul(a.hit.jones[0][k], C.conj(b.hit.jones[0][l])), turned);
        var v = C.mul(a.hit.jones[1][k], C.conj(b.hit.jones[1][l]));
        return C.mul(C.add(h, v), across);
      });
    });
  }

  // ----- Single photons from several sources (doc §16) -----
  //
  // Photons sent at the same moment from different sources can meet too: for
  // photons.js, what the light of every two sources has in common here, as in
  // meetsOf. null: the light of fewer than two gets here. { sources: [ids],
  // parts: for each source [the share of its photons sent polarized level,
  // upright], answers: for each [the chance that a level, an upright one
  // clicks], common[a][b][k][l] = ∫ E_a E_b*, a and b different sources }.
  function severalOf(hits, radius, measure) {
    var bySource = {};
    hits.forEach(function (hit) {
      (bySource[hit.source] = bySource[hit.source] || []).push(hit);
    });
    var ids = Object.keys(bySource);
    if (ids.length < 2) return null;
    var photons = ids.map(function (id) {
      var all = bySource[id];
      var sent = O.sources.SOURCES[all[0].sourceKind].power;
      var strongest = all.slice().sort(function (a, b) { return b.power - a.power; }).slice(0, MOST_WAYS);
      return {
        parts: [all[0].J0[0][0].re / sent, all[0].J0[1][1].re / sent],
        answers: [1, -1].map(function (s1) { return measure(asIf(all, [1, s1, 0, 0], sent)) / sent; }),
        // Light between two mirrors stands for many rounds (rounds.js).
        ways: all.some(function (hit) { return hit.rounds; }) ? [] : strongest.map(function (hit) { return { hit: hit, shape: axisOf(hit) }; })
      };
    });
    return {
      sources: ids,
      parts: photons.map(function (one) { return one.parts; }),
      answers: photons.map(function (one) { return one.answers; }),
      common: photons.map(function (one, a) {
        return photons.map(function (other, b) { return a === b ? null : sumOfWays(one.ways, other.ways, radius); });
      })
    };
  }

  function sumOfWays(ways, others, radius) {
    var sum = [[C.of(0), C.of(0)], [C.of(0), C.of(0)]];
    ways.forEach(function (a) {
      others.forEach(function (b) {
        var one = sharedBy(a, b, radius);
        for (var k = 0; k < 2; k++) {
          for (var l = 0; l < 2; l++) sum[k][l] = C.add(sum[k][l], one[k][l]);
        }
      });
    });
    return sum;
  }

  function isSinglePhoton(hit) {
    var source = O.sources.SOURCES[hit.sourceKind];
    return Boolean(source && source.photons);
  }

  // All the light of these hits in a disc (W).
  function allInDisc(radius) {
    return function (hits) {
      return groupsOf(hits).reduce(function (sum, group) { return sum + Math.max(0, powerInDisc(group, radius)); }, 0);
    };
  }

  function normalOf(hit) {
    return { x: -hit.along.y, y: hit.along.x };
  }

  // The answer of every place on the photon camera: places.sums[k][n] is
  // e_k of the cells 0 to n added up. null: none of its light gets there.
  function placesOfPair(photon) {
    var asked = ASKED.map(function (stokes) { return placesOf(asIf(photon.hits, stokes, photon.sent)); });
    if (!asked[0]) return null;
    var grid = asked[0];
    var cell = (grid.xMax - grid.xMin) / grid.nx * (grid.zMax - grid.zMin) / grid.nz / photon.sent;
    return Object.assign({}, grid, {
      sums: asked.map(function (one, k) {
        return one.sums.map(function (sum, n) { return cell * (k === 0 ? sum : sum - grid.sums[n]); });
      })
    });
  }

  // ----- The photon camera -----
  //
  // For each single-photon source whose light reaches the sensor: the chance
  // that one photon it sends lands there (an ideal camera: each one that does
  // leaves a dot), and `places`, how likely each place is: the irradiance
  // (image), so with every stripe and ring. places.sums[n] is the irradiance
  // of the cells 0 to n of its grid added up, row by row from the bottom.
  // light, lit: other sources' light, as the photon detector's; lit: far
  // too much for it, the whole picture is white.
  function photonCamera(params) {
    var where = "OpticsEngine.detect.photonCamera";
    check.params(where, params, ["hits"]);
    var radius = PHOTON_CAMERA.size / Math.sqrt(Math.PI);      // of a disc as big as the square sensor
    var bySource = {};
    var ordinary = [];
    var apart = pairsApart(readHits(where, params.hits));
    var pairs = [];
    apart.photons.forEach(function (one) {
      var places = placesOfPair(one);
      if (!places) return;
      var answer = places.sums.map(function (sums) { return sums[sums.length - 1]; });
      if (answer[0] > 0) pairs.push({ source: one.source, photon: one.photon, answer: answer, places: places });
    });
    apart.others.forEach(function (hit) {
      var source = O.sources.SOURCES[hit.sourceKind];
      if (!source || !source.photons) ordinary.push(hit);
      else (bySource[hit.source] = bySource[hit.source] || []).push(hit);
    });
    var chances = [];
    Object.keys(bySource).forEach(function (id) {
      var places = placesOf(bySource[id]);
      if (!places) return;
      var power = onSensor(places);
      var sent = O.sources.SOURCES[bySource[id][0].sourceKind].power;
      if (power > 0) chances.push({ source: id, chance: Math.min(1, power / sent), places: places });
    });
    var light = 0;
    groupsOf(ordinary).forEach(function (group) {
      light += Math.max(0, powerInDisc(group, radius));
    });
    return {
      chances: chances, pairs: pairs, meets: meetsOf(apart.photons, radius),
      several: severalOf(apart.others.filter(isSinglePhoton), radius, function (hits) { return onSensor(placesOf(hits)); }),
      light: light, lit: light > PHOTON_CAMERA.lightFloor
    };
  }

  // The power of the light whose places these are (W).
  function onSensor(places) {
    if (!places) return 0;
    var cell = (places.xMax - places.xMin) / places.nx * (places.zMax - places.zMin) / places.nz;
    return places.sums[places.sums.length - 1] * cell;
  }

  // The light of one source on the sensor: a grid over the part of it the
  // light reaches, so that a small spot has fine cells too. null: none.
  function placesOf(hits) {
    var from = Infinity;
    var to = -Infinity;
    var up = 0;
    hits.forEach(function (hit) {
      var shape = axisOf(hit);
      // A round hole's rings reach farther than the Gaussian that fits it.
      var wider = clipped(hit) && !patterned(hit) ? 4 : 1;
      extentsOf(hit, shape).forEach(function (one) {
        var middle = (one[0] + one[1]) / 2;
        var half = (one[1] - one[0]) / 2 * wider;
        from = Math.min(from, middle - half);
        to = Math.max(to, middle + half);
      });
      up = Math.max(up, wider * heightOf(hit, shape));
    });
    var half = PHOTON_CAMERA.size / 2;
    var grid = {
      xMin: Math.max(-half, from), xMax: Math.min(half, to), nx: PHOTON_CAMERA.cells,
      zMin: -Math.min(half, up), zMax: Math.min(half, up), nz: PHOTON_CAMERA.cells
    };
    if (!(grid.xMin < grid.xMax)) return null;
    var layers = image({ hits: hits, grid: grid }).layers;
    var sums = [];
    var sum = 0;
    for (var n = 0; n < grid.nx * grid.nz; n++) {
      for (var i = 0; i < layers.length; i++) sum += layers[i].irradiance[n];
      sums.push(sum);
    }
    return Object.assign(grid, { sums: sums });
  }

  // Where one photon lands, X and Z on the sensor (m). The engine uses no
  // random numbers of its own: random is three of them, from 0 up to 1. The
  // first picks a cell, each as likely as its light; the other two a place
  // in it, all alike, as a cell is small beside the stripes.
  function landing(params) {
    var where = "OpticsEngine.detect.landing";
    check.params(where, params, ["places", "random"]);
    var random = params.random;
    check.finiteArray(where, "random", random);
    for (var i = 0; i < 3; i++) check.between(where, "random[" + i + "]", random[i], 0, 1);
    var places = params.places;
    var sums = places.sums;
    var wanted = random[0] * sums[sums.length - 1];
    // The first cell whose sum is over `wanted`.
    var low = 0;
    var high = sums.length - 1;
    while (low < high) {
      var middle = Math.floor((low + high) / 2);
      if (sums[middle] > wanted) high = middle;
      else low = middle + 1;
    }
    var column = low % places.nx;
    var row = Math.floor(low / places.nx);
    return {
      x: places.xMin + (column + random[1]) * (places.xMax - places.xMin) / places.nx,
      z: places.zMin + (row + random[2]) * (places.zMax - places.zMin) / places.nz
    };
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
    inStepAfter: inStepAfter,
    counter: counter,
    PHOTON_CAMERA: PHOTON_CAMERA,
    photonCamera: photonCamera,
    polarizedAs: polarizedAs,
    landing: landing,
    SPECTROMETER: SPECTROMETER,
    spectrum: spectrum,
    CAMERA: CAMERA,
    coherence: coherence,
    stepAfter: stepAfter,
    quantumEfficiency: quantumEfficiency,
    image: image,
    closeUp: closeUp,
    beams: beams,
    meeting: meeting,
    meter: meter,
    camera: camera
  });
})(this);
