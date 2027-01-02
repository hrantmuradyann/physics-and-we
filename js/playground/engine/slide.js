/* ============================================================================
   slide.js — the picture that a slide's light makes, anywhere behind it.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §16).
   A slide is a plate with a letter cut out of it, a few boxes (parts.js
   LETTER). trace.js sends its light on as one beam round the letter and
   keeps the letter (aperture.letter), the matrices from it, and every later
   opening that cuts the light (aperture.edges). Here the light on a face is
   worked out from those alone, so nothing knows of "a lens that makes an
   image": where the matrix's B is 0 all the light of one point of the
   letter comes together again, and there it is, sharp, A times as large.

     OpticsEngine.slide.field({ hit, across, ups })
       → { re, im }, the field at (across[i], ups[j]), at j·nx + i; its
         square integrates to 1 over all the light the slide lets through
         (less where later openings cut it)
     OpticsEngine.slide.reach({ hit })
       → { across: [from, to], up: [from, to] }, where the light falls
     OpticsEngine.slide.share({ hit, opening })
       → how much of the light at the opening gets through it (an iris, a
         slit, a second slide: trace.js, which has no hit there yet but gives
         what a hit has; opening: as one of aperture.edges)
   across: beside the beam's ray, along the letter's own left and right
   (detect.js turns it round for a mirror); ups: above the beam's height.

   LAMP LIGHT is in step with itself only over micrometres, so every point
   of the letter shines by itself: its light leaves at every angle the lamp
   sends there, θ = κx give or take the lamp's spread M²λ/(πw). A ray at x,
   θ comes to X = Ax + Bθ. The light at X is the sum over all the angles it
   can arrive at; for a letter of boxes, and openings on the way, each a
   stretch of that sum, which is an error function: exact, one axis at a
   time. A round opening is a stack of strips (STRIPS). Diffraction is added
   as a little more spread: at the letter that of its strokes, and at the
   opening that cuts most its own (a pinhole's blur).

   LASER LIGHT is one wave: each box gives a product of two one-dimensional
   Collins integrals, and the boxes add up as waves. Behind an opening the
   wave is worked out twice, from the letter to the opening and on from
   there, so an iris in a lens's focal plane takes the fine detail away.
   Where an integral would need too many points (a face close behind, or an
   image, B ≈ 0) the sharp shadow is used, as geometric optics gives it.

   Simple on purpose: of several later openings one, that cuts most, is as it
   is; for lamp light the other round ones are squares of the same area, for
   laser light they only weaken the picture. A lens's errors (its blur at
   the edges) are not in the matrices, so images are as sharp as an ideal
   lens's, except that each colour has a focus of its own.

   Tests: tests/playground/slide.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;

  var STRIPS = 5;                    // a round opening, from its middle to its edge
  var ROUND_FIT = 0.892;             // the Gaussian that fits a round hole, and a slit (doc §9)
  var SLIT_FIT = 0.505;
  var MAX_POINTS = 16384;            // across one box, from there to the face
  var MAX_BY_OPENING = 4096;         // across a box or an opening, when there is one on the way
  var MIN_POINTS = 64;
  var SHARE_POINTS = 32;             // across an opening, to add up the light in it
  var SHARE_FINE = 128;              // and a laser's, with its fringes
  var SPREAD = 10;                   // zeros of a stroke's pattern that are followed

  // The beam of light that falls on the slide, across or up: its radius w,
  // its middle at `aside`, how its rays lean (bend·x), and the spread of
  // angles round that.
  function arriving(ap, lam, up) {
    var shape = G.describe({ q: up ? ap.qv : ap.qh, lam: lam, m2: 1, n: 1 });
    return {
      q: up ? ap.qv : ap.qh, w: shape.w, bend: shape.curvature, aside: up ? 0 : ap.aside,
      spread: (up ? ap.m2v : ap.m2h) * lam / (Math.PI * shape.w)
    };
  }

  // ----- Openings behind the slide -----

  // A later opening as boxes, in the letter's own left and right:
  // [{ across: [from, to], ups: [[from, to], ...] }].
  function boxesOf(edge, fine) {
    if (edge.boxes) return edge.boxes.map(function (box) { return { across: box.across, ups: [box.up] }; });
    if (!fine) {
      var side = Math.sqrt(Math.PI) / 2;
      return [{
        across: [edge.centre - side * edge.half, edge.centre + side * edge.half],
        ups: [[-side * edge.up, side * edge.up]]
      }];
    }
    var boxes = [];
    for (var i = 0; i < STRIPS; i++) {
      // Between two angles of a circle: as wide as the circle is on average.
      var a = Math.PI / 2 * i / STRIPS;
      var b = Math.PI / 2 * (i + 1) / STRIPS;
      var low = Math.sin(a);
      var high = Math.sin(b);
      var wide = edge.half * ((b - a) / 2 + (Math.sin(2 * b) - Math.sin(2 * a)) / 4) / (high - low);
      boxes.push({
        across: [edge.centre - wide, edge.centre + wide],
        ups: [[low * edge.up, high * edge.up], [-high * edge.up, -low * edge.up]]
      });
    }
    return boxes;
  }

  // The opening that cuts the light most.
  function strongest(edges) {
    return edges.reduce(function (most, edge) { return !most || edge.share < most.share ? edge : most; }, null);
  }

  // ----- Lamp light: rays from every point -----

  // The light at each of `points` that comes from the letter between lo and
  // hi, through gates [{ m, from, to }], one axis.
  function rays(light, lo, hi, kick, m, gates, points) {
    var A = m[0][0];
    var B = m[0][1];
    var cc = m[1][0];
    var D = m[1][1];
    var spread = Math.hypot(light.spread, kick);
    // At X every ray with the angle t: it left x = DX − Bt at θ = −CX + At.
    var lean = A + light.bend * B;                  // of θ − bend·x, per t
    var alpha = 2 * (B * B / (light.w * light.w) + lean * lean / (spread * spread));
    var root = Math.sqrt(alpha);
    var front = 2 / (Math.PI * light.w * spread) * 0.5 * Math.sqrt(Math.PI / alpha);
    // Inside each limit, t runs from low + slope·X to high + slope·X.
    var limits = [];
    var nowhere = [];                               // limits that do not depend on t
    [{ at0: D, at1: -B, from: lo, to: hi }].concat(gates.map(function (gate) {
      return {
        at0: gate.m[0][0] * D - gate.m[0][1] * cc, at1: gate.m[0][1] * A - gate.m[0][0] * B,
        from: gate.from, to: gate.to
      };
    })).forEach(function (limit) {
      if (Math.abs(limit.at1) < 1e-12) {
        nowhere.push(limit);
        return;
      }
      var ends = [limit.from / limit.at1, limit.to / limit.at1];
      limits.push({ low: Math.min(ends[0], ends[1]), high: Math.max(ends[0], ends[1]), slope: -limit.at0 / limit.at1 });
    });
    var byX = 1 / (light.w * light.w);
    var byAngle = 1 / (spread * spread);
    var perX = -(cc + light.bend * D);
    var out = new Float64Array(points.length);
    for (var i = 0; i < points.length; i++) {
      var X = points[i];
      var from = -Infinity;
      var to = Infinity;
      for (var g = 0; g < limits.length; g++) {
        var moved = limits[g].slope * X;
        if (limits[g].low + moved > from) from = limits[g].low + moved;
        if (limits[g].high + moved < to) to = limits[g].high + moved;
      }
      for (g = 0; g < nowhere.length; g++) {
        var at = nowhere[g].at0 * X;
        if (at < nowhere[g].from || at > nowhere[g].to) to = -Infinity;
      }
      if (!(to > from)) continue;
      var x0 = D * X - light.aside;
      var u0 = perX * X;
      var middle = -2 * (lean * u0 * byAngle - B * x0 * byX) / alpha;
      var x = x0 - B * middle;
      var u = u0 + lean * middle;
      var least = 2 * (x * x * byX + u * u * byAngle);
      if (least > 40) continue;
      out[i] = front * Math.exp(-least) * (G.erf(root * (to - middle)) - G.erf(root * (from - middle)));
    }
    return out;
  }

  // The same, blurred by a Gaussian of 1/e² radius `blur` (a pinhole's): the
  // light at places a quarter of it apart, each the mean of those round it,
  // and a straight line between them.
  function blurred(blur, points, make) {
    var n = points.length;
    var spacing = n > 1 ? Math.abs(points[1] - points[0]) : 0;
    if (!(blur > spacing)) return make(points);
    var step = blur / 4;
    var side = 6;                                   // places each way: 1.5·blur
    var first = Math.min(points[0], points[n - 1]) - side * step;
    var count = Math.ceil(Math.abs(points[n - 1] - points[0]) / step) + 2 * side + 2;
    var places = new Float64Array(count);
    for (var p = 0; p < count; p++) places[p] = first + p * step;
    var light = make(places);
    var weights = [];
    var all = 0;
    for (var k = -side; k <= side; k++) {
      weights.push(Math.exp(-2 * k * k / 16));
      all += weights[k + side];
    }
    var smooth = new Float64Array(count);
    for (p = side; p < count - side; p++) {
      var sum = 0;
      for (k = -side; k <= side; k++) sum += weights[k + side] * light[p + k];
      smooth[p] = sum / all;
    }
    var out = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      var place = (points[i] - first) / step;
      var before = Math.min(count - side - 2, Math.max(side, Math.floor(place)));
      var rest = place - before;
      out[i] = smooth[before] * (1 - rest) + smooth[before + 1] * rest;
    }
    return out;
  }

  // How far the diffraction at an opening spreads the light on the face.
  function openingBlur(edge, m, gate, lam, up) {
    var size = up ? edge.up : edge.half;
    if (edge.boxes) {
      size = edge.boxes.reduce(function (least, box) {
        var side = up ? box.up : box.across;
        return Math.min(least, side[1] - side[0]);
      }, Infinity);
    }
    var fit = (edge.boxes ? SLIT_FIT : ROUND_FIT) * size;
    return Math.abs(m[0][1] * gate[0][0] - m[0][0] * gate[0][1]) * lam / (Math.PI * fit);
  }

  function lampField(hit, across, ups) {
    var ap = hit.aperture;
    var lam = hit.lam;
    var mh = hit.abcd.h;
    var mv = hit.abcd.v;
    var lightH = arriving(ap, lam, false);
    var lightV = arriving(ap, lam, true);
    var nx = across.length;
    var bright = new Float64Array(nx * ups.length);
    var main = strongest(ap.edges);

    // Every way through the openings: one box of each.
    var ways = [{ h: [], v: [[]] }];
    ap.edges.forEach(function (edge) {
      var next = [];
      boxesOf(edge, edge === main).forEach(function (box) {
        ways.forEach(function (way) {
          var v = [];
          box.ups.forEach(function (up) {
            way.v.forEach(function (gates) { v.push(gates.concat({ m: edge.v, from: up[0], to: up[1] })); });
          });
          next.push({ h: way.h.concat({ m: edge.h, from: box.across[0], to: box.across[1] }), v: v });
        });
      });
      ways = next;
    });
    var blurH = main ? openingBlur(main, mh, main.h, lam, false) : 0;
    var blurV = main ? openingBlur(main, mv, main.v, lam, true) : 0;
    ap.letter.forEach(function (box) {
      var kickH = lam / (Math.PI * SLIT_FIT * (box.across[1] - box.across[0]));
      var kickV = lam / (Math.PI * SLIT_FIT * (box.up[1] - box.up[0]));
      ways.forEach(function (way) {
        var row = blurred(blurH, across, function (points) {
          return rays(lightH, box.across[0], box.across[1], kickH, mh, way.h, points);
        });
        var column = new Float64Array(ups.length);
        way.v.forEach(function (gates) {
          blurred(blurV, ups, function (points) {
            return rays(lightV, box.up[0], box.up[1], kickV, mv, gates, points);
          }).forEach(function (value, j) { column[j] += value; });
        });
        for (var j = 0; j < ups.length; j++) {
          if (!column[j]) continue;
          for (var i = 0; i < nx; i++) bright[j * nx + i] += column[j] * row[i];
        }
      });
    });
    // As a field: its square is that light; its wavefront the whole beam's.
    var k = 2 * Math.PI / lam;
    var bendH = G.describe({ q: hit.qh, lam: lam, m2: hit.m2.h, n: 1 }).curvature;
    var bendV = G.describe({ q: hit.qv, lam: lam, m2: hit.m2.v, n: 1 }).curvature;
    var re = new Float64Array(bright.length);
    var im = new Float64Array(bright.length);
    for (var j = 0; j < ups.length; j++) {
      for (var i = 0; i < nx; i++) {
        var n = j * nx + i;
        if (!bright[n]) continue;
        var size = Math.sqrt(bright[n] / ap.share);
        var phase = k * (bendH * across[i] * across[i] + bendV * ups[j] * ups[j]) / 2;
        re[n] = size * Math.cos(phase);
        im[n] = size * Math.sin(phase);
      }
    }
    return { re: re, im: im };
  }

  // ----- Laser light: waves -----

  // The arriving wave at x, one axis, its light 1 in all.
  function waveAt(light, lam, x) {
    var off = x - light.aside;
    return C.scale(C.expi(Math.PI * light.bend * x * x / lam),
      Math.pow(2 / (Math.PI * light.w * light.w), 0.25) * Math.exp(-off * off / (light.w * light.w)));
  }

  // A wave given at evenly spaced points { start, step, re, im }, a step m
  // further on, at the targets within `reach` (the Collins integral, §9).
  function collins(wave, m, lam, targets, reach) {
    var n = wave.re.length;
    var B = m[0][1];
    var turn = Math.PI / (lam * B);
    var inRe = new Float64Array(n);
    var inIm = new Float64Array(n);
    for (var p = 0; p < n; p++) {
      var x1 = wave.start + p * wave.step;
      var c = Math.cos(turn * m[0][0] * x1 * x1);
      var s = Math.sin(turn * m[0][0] * x1 * x1);
      inRe[p] = wave.re[p] * c - wave.im[p] * s;
      inIm[p] = wave.re[p] * s + wave.im[p] * c;
    }
    var front = C.scale(C.div(C.of(1), C.sqrt(C.of(0, lam * B))), wave.step);
    var out = { re: new Float64Array(targets.length), im: new Float64Array(targets.length) };
    for (var i = 0; i < targets.length; i++) {
      var x2 = targets[i];
      if (Math.abs(x2) > reach) continue;
      // e^(−2πi x₁x₂/λB) turns by the same angle from each point to the next.
      var re = Math.cos(-2 * turn * wave.start * x2);
      var im = Math.sin(-2 * turn * wave.start * x2);
      var byRe = Math.cos(-2 * turn * wave.step * x2);
      var byIm = Math.sin(-2 * turn * wave.step * x2);
      var sumRe = 0;
      var sumIm = 0;
      for (p = 0; p < n; p++) {
        sumRe += inRe[p] * re - inIm[p] * im;
        sumIm += inRe[p] * im + inIm[p] * re;
        var next = re * byRe - im * byIm;
        im = re * byIm + im * byRe;
        re = next;
      }
      var value = C.mul(C.mul(C.of(sumRe, sumIm), front), C.expi(turn * m[1][1] * x2 * x2));
      out.re[i] = value.re;
      out.im[i] = value.im;
    }
    return out;
  }

  // The wave from each of these stretches of the letter at the targets, one
  // axis: [{ re, im }]. All by the same way, so that where two boxes touch
  // their edges cancel.
  function waves(light, stretches, m, lam, targets) {
    var A = m[0][0];
    var B = m[0][1];
    var far = 0;
    var widest = 0;
    var narrowest = Infinity;
    stretches.forEach(function (one) {
      far = Math.max(far, Math.abs(one[0]), Math.abs(one[1]));
      widest = Math.max(widest, one[1] - one[0]);
      narrowest = Math.min(narrowest, one[1] - one[0]);
    });
    var onFace = A + B * light.bend;                // where the ray from x goes: onFace·x
    var reach = Math.abs(onFace) * far + 2 * SPREAD * lam * Math.abs(B) / narrowest;
    var farthest = targets.reduce(function (most, x) { return Math.max(most, Math.min(reach, Math.abs(x))); }, 0);
    // 4 points a turn of the fastest phase.
    var rate = B === 0 ? Infinity : Math.abs(light.bend + A / B) * far + farthest / Math.abs(B);
    if (4 * widest * rate / lam <= MAX_POINTS) {
      return stretches.map(function (one) {
        var n = Math.max(MIN_POINTS, Math.ceil(4 * (one[1] - one[0]) * rate / lam));
        var wave = { step: (one[1] - one[0]) / n, re: new Float64Array(n), im: new Float64Array(n) };
        wave.start = one[0] + wave.step / 2;
        for (var p = 0; p < n; p++) {
          var value = waveAt(light, lam, wave.start + p * wave.step);
          wave.re[p] = value.re;
          wave.im[p] = value.im;
        }
        return collins(wave, m, lam, targets, reach);
      });
    }
    // The letter's sharp shadow.
    var step = G.propagate(light.q, m);
    var inverse = C.div(C.of(1), step.q);
    var norm = Math.pow(2 / (Math.PI * light.w * light.w), 0.25);
    return stretches.map(function (one) {
      var out = { re: new Float64Array(targets.length), im: new Float64Array(targets.length) };
      targets.forEach(function (X, i) {
        var x = X / onFace;
        if (x < one[0] || x >= one[1]) return;
        var e = C.scale(inverse, Math.PI * X * X / lam);
        var moved = Math.exp((x * x - (x - light.aside) * (x - light.aside)) / (light.w * light.w));
        var value = C.scale(C.mul(step.factor, C.expi(e.re)), norm * Math.exp(-e.im) * moved);
        out.re[i] = value.re;
        out.im[i] = value.im;
      });
      return out;
    });
  }

  function laserField(hit, across, ups) {
    var ap = hit.aperture;
    var lam = hit.lam;
    var lights = { h: arriving(ap, lam, false), v: arriving(ap, lam, true) };
    var stretches = {
      h: ap.letter.map(function (box) { return box.across; }),
      v: ap.letter.map(function (box) { return box.up; })
    };
    var size = 1 / Math.sqrt(ap.share);
    var re = new Float64Array(across.length * ups.length);
    var im = new Float64Array(re.length);
    function add(row, column) {
      for (var j = 0; j < ups.length; j++) {
        var a = size * column.re[j];
        var b = size * column.im[j];
        if (!a && !b) continue;
        for (var i = 0; i < across.length; i++) {
          re[j * across.length + i] += a * row.re[i] - b * row.im[i];
          im[j * across.length + i] += a * row.im[i] + b * row.re[i];
        }
      }
    }

    var edge = strongest(ap.edges);
    var on = edge && onFromOpening(edge, lights, stretches, hit, across, ups);
    if (on) {
      on.forEach(function (one) { add(one.row, one.column); });
      return { re: re, im: im };
    }
    var rows = waves(lights.h, stretches.h, hit.abcd.h, lam, across);
    var columns = waves(lights.v, stretches.v, hit.abcd.v, lam, ups);
    rows.forEach(function (row, i) { add(row, columns[i]); });
    if (edge) {
      // The opening's sharp shadow: where the rays here went through it.
      var scaleH = (edge.h[0][0] + edge.h[0][1] * lights.h.bend) / (hit.abcd.h[0][0] + hit.abcd.h[0][1] * lights.h.bend);
      var scaleV = (edge.v[0][0] + edge.v[0][1] * lights.v.bend) / (hit.abcd.v[0][0] + hit.abcd.v[0][1] * lights.v.bend);
      ups.forEach(function (z, j) {
        across.forEach(function (x, i) {
          if (isInside(edge, x * scaleH, z * scaleV)) return;
          re[j * across.length + i] = 0;
          im[j * across.length + i] = 0;
        });
      });
    }
    return { re: re, im: im };
  }

  function isInside(edge, x, z) {
    if (!edge.boxes) return Math.pow((x - edge.centre) / edge.half, 2) + Math.pow(z / edge.up, 2) <= 1;
    return edge.boxes.some(function (box) {
      return x >= box.across[0] && x <= box.across[1] && z >= box.up[0] && z <= box.up[1];
    });
  }

  // The waves from a later opening on to the face, [{ row, column }], one
  // for each box of the letter and of the opening; null when that needs too
  // many points (the face is close behind it).
  function onFromOpening(edge, lights, stretches, hit, across, ups) {
    var lam = hit.lam;
    var boxes = boxesOf(edge, true);
    var h = leg(edge.h, hit.abcd.h, lights.h, stretches.h, boxes.map(function (box) { return [box.across]; }), lam, across);
    var v = h && leg(edge.v, hit.abcd.v, lights.v, stretches.v, boxes.map(function (box) { return box.ups; }), lam, ups);
    if (!v) return null;
    var all = [];
    stretches.h.forEach(function (one, r) {
      boxes.forEach(function (box, b) { all.push({ row: h[r][b], column: v[r][b] }); });
    });
    return all;
  }

  // One axis of that: answer[r][b] for the letter's stretch r through the
  // openings[b], a list of stretches each.
  function leg(before, whole, light, stretches, openings, lam, targets) {
    // From the opening to the face: whole · before⁻¹.
    var back = [[before[1][1], -before[0][1]], [-before[1][0], before[0][0]]];
    var m = G.multiply(whole, back);
    var from = Infinity;
    var to = -Infinity;
    openings.forEach(function (ranges) {
      ranges.forEach(function (range) { from = Math.min(from, range[0]); to = Math.max(to, range[1]); });
    });
    var far = Math.max(Math.abs(from), Math.abs(to));
    var letter = 0;
    stretches.forEach(function (one) { letter = Math.max(letter, Math.abs(one[0]), Math.abs(one[1])); });
    var farthest = targets.reduce(function (most, x) { return Math.max(most, Math.abs(x)); }, 0);
    var B1 = Math.abs(before[0][1]);
    var B2 = Math.abs(m[0][1]);
    if (B1 < 1e-6 || B2 < 1e-6) return null;
    // The wave there turns as the letter's farthest points make it.
    var rate = Math.abs(before[1][1] / before[0][1] + m[0][0] / m[0][1]) * far + letter / B1 + farthest / B2;
    var n = Math.max(MIN_POINTS, Math.ceil(4 * (to - from) * rate / lam));
    if (n > MAX_BY_OPENING) return null;
    var step = (to - from) / n;
    var points = [];
    for (var p = 0; p < n; p++) points.push(from + (p + 0.5) * step);
    return waves(light, stretches, before, lam, points).map(function (wave) {
      return openings.map(function (ranges) {
        var total = { re: new Float64Array(targets.length), im: new Float64Array(targets.length) };
        ranges.forEach(function (range) {
          var first = Math.round((range[0] - from) / step);
          var last = Math.round((range[1] - from) / step);
          if (last <= first) return;
          var part = collins({
            start: points[first], step: step, re: wave.re.subarray(first, last), im: wave.im.subarray(first, last)
          }, m, lam, targets, Infinity);
          for (var i = 0; i < targets.length; i++) {
            total.re[i] += part.re[i];
            total.im[i] += part.im[i];
          }
        });
        return total;
      });
    });
  }

  // ----- Both -----

  // Is the light one wave across the letter? A laser's is, and lamp light cut
  // down by a pinhole to one beam (M² ≈ 1); a laser rod's glow never.
  function isOneWave(hit) {
    return O.sources.spectrumOf(hit.sourceKind).kind === "line" ||
      (!/Glow$/.test(hit.sourceKind) && Math.max(hit.aperture.m2h, hit.aperture.m2v) < 1.5);
  }

  function field(hit, across, ups) {
    return (isOneWave(hit) ? laserField : lampField)(hit, across, ups);
  }

  // The light in the opening, added up point by point where the light
  // reaches, of all that came through the openings before it.
  function share(hit, opening) {
    var areas = opening.boxes || [{
      across: [opening.centre - opening.half, opening.centre + opening.half], up: [-opening.up, opening.up]
    }];
    var lit = { across: reachAlong(hit, false, SPREAD), up: reachAlong(hit, true, SPREAD) };
    var through = 0;
    var points = isOneWave(hit) ? SHARE_FINE : SHARE_POINTS;
    areas.forEach(function (area) {
      var wide = [Math.max(area.across[0], lit.across[0]), Math.min(area.across[1], lit.across[1])];
      var high = [Math.max(area.up[0], lit.up[0]), Math.min(area.up[1], lit.up[1])];
      if (!(wide[1] > wide[0] && high[1] > high[0])) return;
      var across = midpoints(wide, points);
      var ups = midpoints(high, points);
      var step = (wide[1] - wide[0]) / points;
      var light = field(hit, across, ups);
      var sum = 0;
      ups.forEach(function (z, j) {
        // A round hole's width at this height; a cell on its edge counts in part.
        var half = opening.boxes ? Infinity : opening.half * Math.sqrt(Math.max(0, 1 - z * z / (opening.up * opening.up)));
        across.forEach(function (x, i) {
          var open = Math.min(x + step / 2, opening.centre + half) - Math.max(x - step / 2, opening.centre - half);
          if (!(open > 0)) return;
          var n = j * across.length + i;
          sum += (light.re[n] * light.re[n] + light.im[n] * light.im[n]) * Math.min(1, open / step);
        });
      });
      through += sum * step * (high[1] - high[0]) / points;
    });
    var before = hit.aperture.edges.reduce(function (product, edge) { return product * edge.share; }, 1);
    return Math.min(1, through / before);
  }

  function midpoints(side, count) {
    var points = new Float64Array(count);
    for (var i = 0; i < count; i++) points[i] = side[0] + (side[1] - side[0]) * (i + 0.5) / count;
    return points;
  }

  // ----- Where the light falls -----

  // One axis: the stretch of the face the letter's light reaches; a laser's
  // as far as this many zeros of a stroke's pattern (2 show in a picture).
  function reachAlong(hit, up, zeros) {
    var ap = hit.aperture;
    var inStep = isOneWave(hit);
    var m = up ? hit.abcd.v : hit.abcd.h;
    var light = arriving(ap, hit.lam, up);
    var lo = Infinity;
    var hi = -Infinity;
    var narrowest = Infinity;
    ap.letter.forEach(function (box) {
      var side = up ? box.up : box.across;
      lo = Math.min(lo, side[0]);
      hi = Math.max(hi, side[1]);
      narrowest = Math.min(narrowest, side[1] - side[0]);
    });
    lo = Math.max(lo, light.aside - 3 * light.w);
    hi = Math.min(hi, light.aside + 3 * light.w);
    var onFace = m[0][0] + m[0][1] * light.bend;
    var blur = Math.abs(m[0][1]) * (inStep
      ? (zeros || 2) * hit.lam / Math.min(narrowest, 2 * light.w)
      : 1.5 * Math.hypot(light.spread, hit.lam / (Math.PI * SLIT_FIT * narrowest)));
    var from = Math.min(onFace * lo, onFace * hi) - blur;
    var to = Math.max(onFace * lo, onFace * hi) + blur;
    if (inStep) return [from, to];
    // No farther than the rays through each later opening go.
    ap.edges.forEach(function (edge) {
      var gate = up ? edge.v : edge.h;
      if (Math.abs(gate[0][1]) < 1e-6) return;
      var byOpening = m[0][1] / gate[0][1];
      var byLetter = m[0][0] - byOpening * gate[0][0];
      var open = [Infinity, -Infinity];
      boxesOf(edge, true).forEach(function (box) {
        (up ? box.ups : [box.across]).forEach(function (side) {
          open = [Math.min(open[0], side[0]), Math.max(open[1], side[1])];
        });
      });
      var more = 1.5 * openingBlur(edge, m, gate, hit.lam, up);
      var ends = [byLetter * lo, byLetter * hi];
      var others = [byOpening * open[0], byOpening * open[1]];
      from = Math.max(from, Math.min(ends[0], ends[1]) + Math.min(others[0], others[1]) - more);
      to = Math.min(to, Math.max(ends[0], ends[1]) + Math.max(others[0], others[1]) + more);
    });
    return [from, to];
  }

  O.slide = Object.freeze({
    field: function (params) {
      return field(params.hit, params.across, params.ups);
    },
    reach: function (params) {
      return { across: reachAlong(params.hit, false), up: reachAlong(params.hit, true) };
    },
    share: function (params) {
      return share(params.hit, params.opening);
    }
  });
})(this);
