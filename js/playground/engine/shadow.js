/* ============================================================================
   shadow.js — the light behind a part that stands in a wider beam
   (docs/playground-physics.md §9, "Shadows").

   PART OF THE OPTICS PLAYGROUND'S ENGINE. A part's shadow is not simply its
   outline: light is a wave, so the edge has fringes beside it, some light gets
   into the dark, and in the middle behind a round part, where the light from
   all round its edge arrives in step, there is a bright dot (Poisson's spot).
   Nothing here knows of these; they follow from the waves that the part lets
   past. Behind a part in lamp light the shadow is only blurred, the more the
   farther away.

   A SHADOW of a beam (trace.js) is a part's outline in units of the beam's own
   1/e² radii, { centre, middle, round, up, rise } (gauss.js; rise: how far its
   middle is above the beam's, for a post or a clamp), and `from`, what the
   waves need to know of the place where it stood (castBy; all in m):
     { lam, m2, w, q (each { h, v }; q as of a beam with M² = 1),
       outline: the same four, before: the outlines of the shadows in which it
       already stood, h, v: the matrices from there to here, mirrored }

     var A = OpticsEngine.shadow;
     A.isSoft({ shadows, w })                  w: { h, v }, the beam's radii here
     A.isAtEdge({ shadows, w, waves, tube or box })   does share() differ from
                                               the plain shadow's?
     A.behind({ shadows, w, waves, across, ups, cell })
       → { re, im }: by what the beam's field is to be multiplied at each place
         (row by row; across, ups: m from the beam's middle, cell: { across, up },
         how big a piece each place stands for, over which the brightness is
         averaged, 0 for a point); waves: is the light in step across the beam?
     A.darkness({ shadow, w, waves, edge })    how dark it is in there, 0 to 1,
                                               for the drawing (ui/light.js)
     A.share({ shadows, w, waves, tube or box })
       → the share of the whole Gaussian's light in an opening
         (tube: { a, middle, cos, offset } as gauss.shareOnTube,
          box: { half, halfUp, offset, offsetUp } as gauss.shareInBox)

   HOW, for light in step. What is missing behind a part is the light that
   fell on it (Babinet), so the field is the whole beam's less the Collins
   integral (doc §9) over the outline. With the Fresnel number N = a²M/(λB)
   (a the outline's half width, B the way, M how much bigger the shadow is):
     - up to N = NEAR the integral itself, added up row by row (`missing`);
     - above, where it would take too many points, what it becomes for a big
       N (`atEdges`): the plain shadow, and a wave from the nearest place of
       the edge (the Fresnel integral of a straight edge), for a round part also
       from the farthest one, and near the middle from all round it.
   Several parts behind one another: the factors of each, multiplied; of a part
   that stands in a shadow only what is outside that shadow counts.

   For a lamp's light, each place is lit from all the angles of its spread: the
   light here came through a Gaussian patch of the part's plane, and what
   counts is the share of that patch beside the outline.

   Tests: tests/playground/shadow.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;

  var NEAR = 12;                 // Fresnel number up to which the integral is added up
  var MOST_POINTS = 1400;        // across or up the outline, for that
  var POINTS_A_FRINGE = 8;
  var FAR_OUT = 3.5;             // the beam's light within 3.5 w counts
  var FRINGES = 6;               // light this many Fresnel widths from an edge is as it was
  var SHARP = 400;               // an edge this many Fresnel widths from the middle throws a plain shadow
  var SOFT = 0.03;               // less blur than this share of the beam's radius: a plain shadow for the shares
  var CENTRE = 8;                // v up to which waves from all round the edge count
  var ROUND = 32;                // places round it, for those
  var PIECES = 8;                // a cell in the middle of a round shadow, cut in so many across and up
  var BIG = 1.5;                 // factors from here on are of places the beam itself hardly lights (behindBoth)
  var TOO_FAR = 250;             // (the distance from the beam's middle over w)², darkFarOut
  var DARK_PLACES = 6;           // places across a shadow and up, for how dark it is
  var IN_OPENING = 48;           // places across an opening (share)
  var LAMP_IN_OPENING = 24;      // the same for a lamp's light, whose shadows are smooth

  // Is light of this M² one wave across the beam? The lamp's (M² > 1) is not:
  // it is the sum of many independent beams, and its fitted Gaussian is what
  // it looks like. Nor is a rod's or a gas tube's glow, however little of it
  // a narrow bore leaves.
  function inStep(kind, m2) {
    return O.sources.spectrumOf(kind).kind === "line" || (!/Glow$/.test(kind) && m2 < 1.5);
  }

  // gauss.shareInSlit from a table, as it is needed so often here: the share
  // of a beam's light between −half and half, its middle at `offset`, w its
  // radius (good to 10⁻⁶).
  var TABLE_STEP = 1 / 256;
  var TABLE_END = 3;
  var table = [];
  for (var t = 0; t <= TABLE_END / TABLE_STEP + 1; t++) table.push(G.shareInSlit(t * TABLE_STEP, 0, 1) / 2);

  function lightUpTo(x) {
    var at = Math.abs(x) / TABLE_STEP;
    var n = Math.floor(at);
    var share = n >= table.length - 1 ? 0.5 : table[n] + (table[n + 1] - table[n]) * (at - n);
    return x < 0 ? -share : share;
  }

  function shareInSlit(half, offset, w) {
    return lightUpTo((offset + half) / w) - lightUpTo((offset - half) / w);
  }

  // ----- The outline -----

  // Half as wide as the outline is at the height z, or −1 above and below it.
  function halfAt(outline, z) {
    var t = (z - (outline.rise || 0)) / outline.up;
    if (Math.abs(t) >= 1) return -1;
    return outline.middle + outline.round * Math.sqrt(1 - t * t);
  }

  function isInside(outline, x, z) {
    return Math.abs(x - outline.centre) < halfAt(outline, z);
  }

  // A new shadow's `from`, for a part whose outline (m, along h and up) the
  // beam `arrived` (trace.js) has just met. The outline stands `deeper` (m)
  // than the place where the light met the part: a ball is widest in its
  // middle. w: the beam's radii at the outline.
  function castBy(arrived, outline, w, deeper) {
    var back = [[1, -deeper], [0, 1]];
    function narrow(q, m2, radius) {
      var bend = G.describe({ q: q, lam: arrived.lam, m2: m2, n: 1 }).curvature;
      return C.div(C.of(1), C.of(bend, arrived.lam / (Math.PI * radius * radius)));
    }
    return {
      lam: arrived.lam, m2: { h: arrived.m2h, v: arrived.m2v }, w: { h: w.h, v: w.v },
      q: {
        h: narrow(C.add(arrived.qh, C.of(deeper)), arrived.m2h, w.h),
        v: narrow(C.add(arrived.qv, C.of(deeper)), arrived.m2v, w.v)
      },
      outline: outline,
      before: arrived.shadows.map(function (shadow) {
        return {
          centre: shadow.centre * w.h, middle: shadow.middle * w.h, round: shadow.round * w.h, up: shadow.up * w.v,
          rise: (shadow.rise || 0) * w.v
        };
      }),
      h: back, v: back, mirrored: 1
    };
  }

  // One axis of a shadow here: how much bigger it is than the part (M, below 0:
  // upside down), and how many Fresnel widths there are in 1 m of the part's
  // plane (a width: √(λB/2M)).
  function axis(from, which) {
    var m = from[which];
    var bend = C.div(C.of(1), from.q[which]).re;
    var M = m[0][0] + m[0][1] * bend;
    return { M: M, B: m[0][1], perMetre: Math.sqrt(2 * Math.abs(M) / (from.lam * Math.max(1e-12, Math.abs(m[0][1])))) };
  }

  // How much a lamp's shadow is blurred here: the radius of the patch it came
  // through, in units of the beam's.
  function blurOf(from, which, w) {
    var angle = from.m2[which] * from.lam / (Math.PI * from.w[which]);
    return Math.min(1, Math.abs(from[which][0][1]) * angle / w[which]);
  }

  // Is the edge of this opening (share's tube or box) in a shadow, or in the
  // fringes round it? If all of them fall in the opening, or none does, they
  // only move light about inside it or outside it: its share is the plain one.
  function isAtEdge(params) {
    var tube = params.tube;
    var box = params.box;
    var w = params.w;
    return params.shadows.some(function (shadow) {
      function room(which, radius) {
        if (!params.waves) return 1.5 * blurOf(shadow.from, which, w) * radius;
        var one = axis(shadow.from, which);
        return FRINGES * Math.abs(one.M) / one.perMetre;
      }
      var aside = Math.abs(shadow.centre * w.h - (tube || box).offset);
      var wide = (shadow.middle + shadow.round) * w.h + room("h", w.h);
      var high = shadow.up * w.v + room("v", w.v);
      var offsetUp = Math.abs((shadow.rise || 0) * w.v - (tube ? 0 : box.offsetUp));
      var half = tube ? tube.middle + tube.cos * tube.a : box.half;
      var halfUp = tube ? tube.a : box.halfUp;
      if (aside > wide + half || offsetUp > high + halfUp) return false;
      if (offsetUp + high >= halfUp) return true;
      if (tube) half = tube.middle + tube.cos * Math.sqrt(tube.a * tube.a - high * high);
      return aside + wide >= half;
    });
  }

  function isSoft(params) {
    return params.shadows.some(function (shadow) {
      var from = shadow.from;
      return ["h", "v"].some(function (which) {
        if (!params.waves) return blurOf(from, which, params.w) > SOFT;
        return 1 / (axis(from, which).perMetre * from.w[which]) > SOFT;
      });
    });
  }

  // ----- Light in step -----

  // As much of the outline as the beam lights: { left, right, low, high } (m).
  function litPart(from) {
    var outline = from.outline;
    return {
      left: Math.max(outline.centre - outline.middle - outline.round, -FAR_OUT * from.w.h),
      right: Math.min(outline.centre + outline.middle + outline.round, FAR_OUT * from.w.h),
      low: Math.max((outline.rise || 0) - outline.up, -FAR_OUT * from.w.v),
      high: Math.min((outline.rise || 0) + outline.up, FAR_OUT * from.w.v)
    };
  }

  // The Collins integral over the outline as a share of the whole beam's
  // field, at every place: 1 less it is the factor. null: too many points.
  function missing(from, xs, zs) {
    var part = litPart(from);
    var left = part.left;
    var right = part.right;
    var low = part.low;
    var high = part.high;
    if (!(right > left) || !(high > low)) return { re: new Float64Array(xs.length * zs.length), im: new Float64Array(xs.length * zs.length) };
    var h = axis(from, "h");
    var v = axis(from, "v");
    // How far from the shadow's middle the part still changes the light.
    var reachH = reachOf(h, left, right, from.lam);
    var reachV = reachOf(v, low, high, from.lam);
    var nh = pointsFor(h, left, right, from.lam, Math.min(reachH, farthest(xs)));
    var nv = pointsFor(v, low, high, from.lam, Math.min(reachV, farthest(zs)));
    if (nh > MOST_POINTS || nv > MOST_POINTS) return null;

    var k = 2 * Math.PI / from.lam;
    var dx = (right - left) / nh;
    var dz = (high - low) / nv;
    // upTo[i][n]: the integral across, for the place xs[i], up to the n-th point.
    var columns = xs.map(function (x) { return kernelOf(from, "h", h, x, reachH, left, dx, nh, k); });
    var nx = xs.length;
    var re = new Float64Array(nx * zs.length);
    var im = new Float64Array(nx * zs.length);
    var heights = zs.map(function (z) { return kernelOf(from, "v", v, z, reachV, low, dz, nv, k); });
    var rowRe = new Float64Array(nx);
    var rowIm = new Float64Array(nx);
    for (var n = 0; n < nv; n++) {
      var z1 = low + (n + 0.5) * dz;
      var stretches = litStretches(from, z1);
      if (!stretches.length) continue;
      for (var i = 0; i < nx; i++) {
        rowRe[i] = 0;
        rowIm[i] = 0;
        if (!columns[i]) continue;
        for (var s = 0; s < stretches.length; s++) {
          addBetween(columns[i], (stretches[s][0] - left) / dx, (stretches[s][1] - left) / dx, nh, rowRe, rowIm, i);
        }
      }
      for (var j = 0; j < zs.length; j++) {
        if (!heights[j]) continue;
        var a = heights[j].re[n + 1] - heights[j].re[n];
        var b = heights[j].im[n + 1] - heights[j].im[n];
        for (i = 0; i < nx; i++) {
          re[j * nx + i] += a * rowRe[i] - b * rowIm[i];
          im[j * nx + i] += a * rowIm[i] + b * rowRe[i];
        }
      }
    }
    return { re: re, im: im };
  }

  function farthest(places) {
    return places.reduce(function (most, x) { return Math.max(most, Math.abs(x)); }, 0);
  }

  function reachOf(one, lo, hi, lam) {
    return Math.abs(one.M) * Math.max(Math.abs(lo), Math.abs(hi)) + 24 * lam * Math.abs(one.B) / (hi - lo) + 8 * Math.abs(one.M) / one.perMetre;
  }

  function pointsFor(one, lo, hi, lam, reach) {
    var far = Math.max(Math.abs(lo), Math.abs(hi));
    return Math.max(64, Math.ceil(POINTS_A_FRINGE * (hi - lo) * (Math.abs(one.M) * far + reach) / (lam * Math.abs(one.B))));
  }

  // The integral along one axis to the place x2, divided by the whole beam's
  // field there, added up point by point. null: out of reach.
  function kernelOf(from, which, one, x2, reach, lo, step, count, k) {
    if (Math.abs(x2) > reach) return null;
    var fade = Math.min(1, 4 * (1 - Math.abs(x2) / reach));      // no sudden end
    var m = from[which];
    var q1 = C.div(C.of(1), from.q[which]);
    var whole = G.propagate(from.q[which], m);
    var q2 = C.div(C.of(1), whole.q);
    var front = C.div(C.of(fade * step), C.mul(C.sqrt(C.of(0, from.lam * m[0][1])), whole.factor));
    var B = m[0][1];
    // The phase at x1 (rad), and how the beam fades there and here.
    var re = new Float64Array(count + 1);
    var im = new Float64Array(count + 1);
    for (var n = 0; n < count; n++) {
      var x1 = lo + (n + 0.5) * step;
      var phase = 0.5 * k * ((q1.re + m[0][0] / B) * x1 * x1 - 2 * x1 * x2 / B + (m[1][1] / B - q2.re) * x2 * x2);
      var size = Math.exp(0.5 * k * (q2.im * x2 * x2 - q1.im * x1 * x1));
      var c = size * Math.cos(phase);
      var s = size * Math.sin(phase);
      re[n + 1] = re[n] + front.re * c - front.im * s;
      im[n + 1] = im[n] + front.re * s + front.im * c;
    }
    return { re: re, im: im };
  }

  // Adds the sum between two places of it, in points (not whole ones).
  function addBetween(sums, lo, hi, count, toRe, toIm, i) {
    function at(list, x) {
      if (x <= 0) return 0;
      if (x >= count) return list[count];
      var n = Math.floor(x);
      return list[n] + (list[n + 1] - list[n]) * (x - n);
    }
    toRe[i] += at(sums.re, hi) - at(sums.re, lo);
    toIm[i] += at(sums.im, hi) - at(sums.im, lo);
  }

  // The stretches of the outline at the height z that were lit: outside the
  // shadows the part stood in.
  function litStretches(from, z) {
    var half = halfAt(from.outline, z);
    if (half < 0) return [];
    var stretches = [[from.outline.centre - half, from.outline.centre + half]];
    from.before.forEach(function (dark) {
      var wide = halfAt(dark, z);
      if (wide < 0) return;
      var next = [];
      stretches.forEach(function (one) {
        if (dark.centre - wide > one[0]) next.push([one[0], Math.min(one[1], dark.centre - wide)]);
        if (dark.centre + wide < one[1]) next.push([Math.max(one[0], dark.centre + wide), one[1]]);
      });
      stretches = next.filter(function (one) { return one[1] > one[0]; });
    });
    return stretches;
  }

  // ----- The same for a big Fresnel number -----

  // The wave that comes round a straight edge w Fresnel widths away into its
  // shadow, as a share of the light beside it: (1/√2)e^(−iπ/4) ∫_w^∞ e^(iπt²/2) dt
  // (Abramowitz & Stegun 7.3.32, 7.3.33: good to 0.2 %).
  function roundEdge(w) {
    var f = (1 + 0.926 * w) / (2 + 1.792 * w + 3.104 * w * w);
    var g = 1 / (2 + 4.142 * w + 3.492 * w * w + 6.67 * w * w * w);
    var phase = Math.PI * w * w / 2 - Math.PI / 4;
    return C.scale(C.mul(C.of(g, f), C.expi(phase)), Math.SQRT1_2);
  }

  // A wave averaged over a cell across which its phase turns by 2u.
  function averaged(u) {
    return Math.abs(u) < 1e-6 ? 1 : Math.sin(u) / u;
  }

  // The factor at one place, its brightness averaged over the cell there.
  // All lengths in Fresnel widths of the part's plane: x, z, the outline
  // (`seen`) and the cell; w: the beam's radii.
  function atEdges(seen, x, z, cell, w) {
    if (!seen.isRound) return besideEdges(seen, x, z, cell, w);
    var aside = x - seen.centre;
    var rho = Math.hypot(aside, z);
    var a = seen.up;
    if (Math.PI * a * rho < CENTRE || rho < 1.5 * Math.max(cell.x, cell.z)) {
      return inPieces(function (px, pz) { return edgesOfDisc(seen, px, pz, { x: 0, z: 0 }, w); }, x, z, cell);
    }
    return edgesOfDisc(seen, x, z, cell, w);
  }

  // The mean brightness of a cell from PIECES × PIECES places in it.
  function inPieces(at, x, z, cell) {
    var middle = at(x, z);
    if (!(cell.x > 0) && !(cell.z > 0)) return middle;
    var sum = 0;
    for (var i = 0; i < PIECES; i++) {
      for (var j = 0; j < PIECES; j++) {
        sum += C.abs2(at(x + ((i + 0.5) / PIECES - 0.5) * cell.x, z + ((j + 0.5) / PIECES - 0.5) * cell.z));
      }
    }
    return withBrightness(middle, sum / (PIECES * PIECES));
  }

  function withBrightness(value, brightness) {
    var size = C.abs(value);
    return size > 1e-9 ? C.scale(value, Math.sqrt(brightness) / size) : C.of(Math.sqrt(brightness));
  }

  // Behind a round part of radius a: u = πa², v = πaρ, r = ρ/a.
  function edgesOfDisc(seen, x, z, cell, w) {
    var a = seen.up;
    var aside = x - seen.centre;
    var rho = Math.hypot(aside, z);
    var toX = rho > 1e-12 ? aside / rho : 1;
    var toZ = rho > 1e-12 ? z / rho : 0;
    var r = rho / a;
    var v = Math.PI * a * rho;
    var lit = rho > a ? 1 : 0;
    // How strong the beam is at a place of the edge, beside what it is here.
    function beamAt(edgeX, edgeZ) {
      var ex = seen.centre + edgeX;
      var ez = edgeZ;
      return Math.exp(Math.min(300, (x * x - ex * ex) / (w.h * w.h) + (z * z - ez * ez) / (w.v * w.v)));
    }
    if (v < CENTRE && !lit) return roundTheEdge(a, r, aside, z, beamAt);
    var near = C.scale(roundEdge(Math.abs(rho - a)), (lit ? -1 : 1) / Math.sqrt(r));
    var far = C.scale(C.expi(Math.PI * (rho + a) * (rho + a) / 2 - Math.PI / 4), 1 / (Math.sqrt(2 * Math.PI * v) * (1 + r)));
    near = C.scale(near, beamAt(a * toX, a * toZ));
    far = C.scale(far, beamAt(-a * toX, -a * toZ));
    // How fast each wave's phase turns away from the middle.
    var slopeNear = Math.PI * (rho - a);
    var slopeFar = Math.PI * (rho + a);
    function mean(slope) {
      return averaged(slope * toX * cell.x / 2) * averaged(slope * toZ * cell.z / 2);
    }
    return joined(lit, near, far, mean(slopeNear), mean(slopeFar), mean(slopeFar - slopeNear));
  }

  // The same near the middle of the shadow, where waves from all round the edge
  // meet: their sum, place by place (the boundary wave of Maggi and
  // Rubinowicz; in the very middle all are in step).
  function roundTheEdge(a, r, aside, z, beamAt) {
    var sum = C.of(0);
    for (var i = 0; i < ROUND; i++) {
      var angle = 2 * Math.PI * i / ROUND;
      var ex = a * Math.cos(angle);
      var ez = a * Math.sin(angle);
      var along = (aside * ex + z * ez) / (a * a);
      var square = (ex - aside) * (ex - aside) + (ez - z) * (ez - z);
      var size = beamAt(ex, ez) * (1 - along) / (1 + r * r - 2 * along) / ROUND;
      sum = C.add(sum, C.scale(C.expi(Math.PI * square / 2), size));
    }
    return sum;
  }

  // The plain shadow (0 or 1) and the two waves, their fringes with one
  // another as strong as a cell still shows them.
  function joined(lit, near, far, meanNear, meanFar, meanBoth) {
    var sum = C.add(C.of(lit), C.add(C.scale(near, meanNear), C.scale(far, meanFar)));
    var brightness = lit + C.abs2(near) + C.abs2(far) + 2 * lit * (near.re * meanNear + far.re * meanFar) +
      2 * (near.re * far.re + near.im * far.im) * meanBoth;
    return withBrightness(sum, Math.max(0, brightness));
  }

  // Behind any other part: a rectangle's four straight edges, or only the
  // nearest place of a rounder outline.
  function besideEdges(seen, x, z, cell, w) {
    if (seen.isBox) {
      var acrossIt = between(x, seen.centre, seen.middle + seen.round, cell.x, w.h);
      var upIt = between(z, seen.rise, seen.up, cell.z, w.v);
      return C.sub(C.of(1), C.mul(acrossIt, upIt));
    }
    var aside = Math.abs(x - seen.centre);
    var inside = aside < halfAt(seen, z);
    var distance;
    var toX = 0;
    var toZ = 1;
    if (aside <= seen.middle) {
      distance = Math.abs(Math.abs(z) - seen.up);
    } else {
      var px = (aside - seen.middle) / seen.round;
      var pz = z / seen.up;
      var g = Math.max(1e-6, Math.hypot(px, pz));
      var steep = Math.hypot(px / seen.round, pz / seen.up) / g;
      toX = px / seen.round / g / steep;
      toZ = pz / seen.up / g / steep;
      distance = Math.abs(g - 1) / steep;
    }
    var outwards = inside ? 1 : -1;
    var edgeX = aside + outwards * distance * toX;
    var edgeZ = Math.abs(z) + outwards * distance * toZ;
    var nearX = seen.centre + (x < seen.centre ? -edgeX : edgeX);
    var near = C.scale(roundEdge(distance), outwards * stronger(x, nearX, w.h) * stronger(z, edgeZ, w.v));
    var mean = averaged(Math.PI * distance * toX * cell.x / 2) * averaged(Math.PI * distance * toZ * cell.z / 2);
    return joined(inside ? 0 : 1, near, C.of(0), mean, 1, 1);
  }

  // The light that fell less than half from `centre`, here at x: 1 inside, 0
  // outside, and the waves of the two edges. w: the beam's radius.
  function between(x, centre, half, cell, w) {
    function fromLeft(edge) {
      var d = x - edge;
      var wave = C.scale(roundEdge(Math.abs(d)), averaged(Math.PI * d * cell / 2) * stronger(x, edge, w));
      return d > 0 ? C.sub(C.of(1), wave) : wave;
    }
    return C.sub(fromLeft(centre - half), fromLeft(centre + half));
  }

  // A beam's field at the place `there` over that at x, along one axis.
  function stronger(x, there, w) {
    return Math.exp(Math.min(300, (x * x - there * there) / (w * w)));
  }

  // ----- One shadow's factor at every place -----

  // The factor of a part that none of the light fell on.
  function nothingMissing(count) {
    return { re: new Float64Array(count).fill(1), im: new Float64Array(count) };
  }

  function wavesBehind(from, across, ups, cell, here) {
    var xs = across.map(function (x) { return x * from.mirrored; });
    var h = axis(from, "h");
    var v = axis(from, "v");
    var outline = from.outline;
    // N = a²M/(λB) = (a in Fresnel widths)²/2, a the half of it that is lit: a
    // thin beam at the edge of a big mount knows nothing of the rest.
    var part = litPart(from);
    if (!(part.right > part.left) || !(part.high > part.low)) return nothingMissing(across.length * ups.length);
    var least = Math.min((part.right - part.left) / 2 * h.perMetre, (part.high - part.low) / 2 * v.perMetre);
    if (least * least / 2 < NEAR) {
      var exact = integralBehind(from, xs, ups, cell, h, v, here);
      if (exact) return exact;
    }
    // Places and outline in Fresnel widths of the part's plane.
    var toH = h.perMetre / h.M;
    var toV = v.perMetre / v.M;
    var seen = {
      centre: outline.centre * h.perMetre, middle: outline.middle * h.perMetre,
      round: outline.round * h.perMetre, up: outline.up * v.perMetre,
      rise: (outline.rise || 0) * v.perMetre
    };
    seen.isRound = seen.middle < 0.02 * seen.up && Math.abs(seen.round / seen.up - 1) < 0.02;
    seen.isBox = seen.round < 0.2 * seen.middle;
    var w = { h: from.w.h * h.perMetre, v: from.w.v * v.perMetre };
    var size = { x: Math.abs(cell.across * toH), z: Math.abs(cell.up * toV) };
    var sharp = !(seen.up < SHARP) || !isFinite(seen.up) || h.B === 0;
    var flipped = h.M / h.B < 0;          // light that runs together: the waves' phases the other way
    var re = new Float64Array(xs.length * ups.length);
    var im = new Float64Array(re.length);
    for (var j = 0; j < ups.length; j++) {
      for (var i = 0; i < xs.length; i++) {
        var n = j * xs.length + i;
        if (sharp) {
          re[n] = isInside(outline, xs[i] / h.M, ups[j] / v.M) ? 0 : 1;
          continue;
        }
        var value = atEdges(seen, xs[i] * toH, ups[j] * toV, size, w);
        re[n] = value.re;
        im[n] = flipped ? -value.im : value.im;
      }
    }
    return { re: re, im: im };
  }

  // The same by the integral. Where its rings are finer than the cells, near
  // the shadow's middle, each cell is cut in pieces.
  function integralBehind(from, xs, ups, cell, h, v, here) {
    var all = missing(from, xs, ups);
    if (!all) return null;
    for (var n = 0; n < all.re.length; n++) {
      all.re[n] = 1 - all.re[n];
      all.im[n] = -all.im[n];
    }
    var outline = from.outline;
    var fineH = from.lam * Math.abs(h.B) / (8 * (outline.middle + outline.round));
    var fineV = from.lam * Math.abs(v.B) / (8 * outline.up);
    var cuts = Math.min(PIECES, Math.ceil(Math.max(cell.across / fineH, cell.up / fineV)));
    if (!(cuts > 1) || cell.rough) return all;
    var columns = inReach(xs, outline.centre * h.M, 1.2 * (outline.middle + outline.round) * Math.abs(h.M) + 2 * cell.across);
    var rows = inReach(ups, (outline.rise || 0) * v.M, 1.2 * outline.up * Math.abs(v.M) + 2 * cell.up);
    if (!columns.length || !rows.length) return all;
    var fine = missing(from, cutUp(columns.map(function (i) { return xs[i]; }), cell.across, cuts), cutUp(rows.map(function (j) { return ups[j]; }), cell.up, cuts));
    if (!fine) return all;
    var wide = columns.length * cuts;
    // How much brighter the beam itself is at each piece than in its cell's middle.
    function brighter(places, size, w) {
      var all = [];
      places.forEach(function (x) {
        cutUp([x], size, cuts).forEach(function (piece) { all.push(Math.exp(2 * (x * x - piece * piece) / (w * w))); });
      });
      return all;
    }
    var ofColumn = brighter(columns.map(function (i) { return xs[i]; }), cell.across, here.h);
    var ofRow = brighter(rows.map(function (j) { return ups[j]; }), cell.up, here.v);
    rows.forEach(function (j, b) {
      columns.forEach(function (i, a) {
        var sum = 0;
        for (var p = 0; p < cuts; p++) {
          for (var q = 0; q < cuts; q++) {
            var at = (b * cuts + p) * wide + a * cuts + q;
            sum += (Math.pow(1 - fine.re[at], 2) + Math.pow(fine.im[at], 2)) * ofRow[b * cuts + p] * ofColumn[a * cuts + q];
          }
        }
        var n = j * xs.length + i;
        var value = withBrightness(C.of(all.re[n], all.im[n]), sum / (cuts * cuts));
        all.re[n] = value.re;
        all.im[n] = value.im;
      });
    });
    return all;
  }

  function inReach(places, middle, reach) {
    var found = [];
    places.forEach(function (x, i) { if (Math.abs(x - middle) < reach) found.push(i); });
    return found;
  }

  function cutUp(places, size, cuts) {
    var fine = [];
    places.forEach(function (x) {
      for (var i = 0; i < cuts; i++) fine.push(x + ((i + 0.5) / cuts - 0.5) * size);
    });
    return fine;
  }

  // ----- A lamp's light -----

  // The patch of the part's plane the light here came through is a Gaussian
  // `blur` as wide as the beam there, its middle where the place itself is, a
  // little nearer to the beam's middle. What of it is beside the outline?
  function lampBehind(from, across, ups, w, cell) {
    var h = axis(from, "h");
    var v = axis(from, "v");
    var blurH = Math.max(1e-3, blurOf(from, "h", w));
    var blurV = Math.max(1e-3, blurOf(from, "v", w));
    var placeH = (h.M < 0 ? -1 : 1) * from.mirrored * Math.sqrt(1 - blurH * blurH) * from.w.h / w.h;
    var placeV = (v.M < 0 ? -1 : 1) * Math.sqrt(1 - blurV * blurV) * from.w.v / w.v;
    var outline = from.outline;
    // The light of a whole cell came through a patch wider by the cell (a
    // Gaussian as spread out as both together).
    var patch = {
      h: Math.hypot(blurH * from.w.h, cell.across * placeH / Math.sqrt(3)),
      v: Math.hypot(blurV * from.w.v, cell.up * placeV / Math.sqrt(3))
    };
    var rows = Math.round(Math.min(240, Math.max(16, 4 * outline.up / patch.v)));
    var size = new Float64Array(across.length * ups.length);
    for (var n = 0; n < rows; n++) {
      var z = (outline.rise || 0) + outline.up * ((2 * n + 1) / rows - 1);
      var half = halfAt(outline, z);
      var tall = outline.up / rows;
      var inRow = across.map(function (x) { return shareInSlit(half, outline.centre - x * placeH, patch.h); });
      for (var j = 0; j < ups.length; j++) {
        var up = shareInSlit(tall, z - ups[j] * placeV, patch.v);
        if (up < 1e-9) continue;
        for (var i = 0; i < across.length; i++) size[j * across.length + i] += up * inRow[i];
      }
    }
    for (n = 0; n < size.length; n++) size[n] = Math.sqrt(Math.max(0, 1 - size[n]));
    return { re: size, im: new Float64Array(size.length) };
  }

  // ----- All of a beam's shadows -----

  // The lamp's 31 colours throw the same shadow: the last one is kept.
  var last = { key: "", found: null };

  function keyOf(params) {
    var numbers = [params.w.h, params.w.v, params.cell.across, params.cell.up, params.across.length, params.ups.length,
      params.across[0], params.across[params.across.length - 1], params.ups[0], params.ups[params.ups.length - 1]];
    params.shadows.forEach(function (shadow) {
      var from = shadow.from;
      var outline = from.outline;
      numbers.push(outline.centre, outline.middle, outline.round, outline.up, outline.rise || 0, from.mirrored);
      ["h", "v"].forEach(function (which) {
        numbers.push(from.w[which], from[which][0][1], axis(from, which).M, from.m2[which] * from.lam);
      });
    });
    return numbers.map(function (value) { return value.toPrecision(8); }).join(" ");
  }

  // Behind two parts: both factors. But far outside the beam, where it has
  // hardly any light of its own, each is big: what the two parts' edges throw
  // there, measured in the beam's light. Those two lights add up.
  function behindBoth(one, other) {
    var product = C.mul(one, other);
    var outside = Math.min(1, Math.min(C.abs(one), C.abs(other)) / BIG - 1);
    if (!(outside > 0)) return product;
    var sum = C.sub(C.add(one, other), C.of(1));
    return C.add(C.scale(product, 1 - outside), C.scale(sum, outside));
  }

  // So far out that the beam's own light is too little for the computer's
  // numbers, the factor is too big for them: nothing is there.
  function darkFarOut(all, params) {
    var w = params.w;
    params.ups.forEach(function (z, j) {
      params.across.forEach(function (x, i) {
        if (x * x / (w.h * w.h) + z * z / (w.v * w.v) < TOO_FAR) return;
        var n = j * params.across.length + i;
        all.re[n] = 0;
        all.im[n] = 0;
      });
    });
  }

  function behind(params) {
    var key = params.waves ? "" : keyOf(params);
    if (key && key === last.key) return last.found;
    var all = null;
    params.shadows.forEach(function (shadow) {
      var one = params.waves ? wavesBehind(shadow.from, params.across, params.ups, params.cell, params.w)
        : lampBehind(shadow.from, params.across, params.ups, params.w, params.cell);
      if (!all) {
        all = one;
        return;
      }
      for (var n = 0; n < one.re.length; n++) {
        var both = behindBoth(C.of(all.re[n], all.im[n]), C.of(one.re[n], one.im[n]));
        all.re[n] = both.re;
        all.im[n] = both.im;
      }
    });
    if (params.waves) darkFarOut(all, params);
    if (key) last = { key: key, found: all };
    return all;
  }

  function share(params) {
    var w = params.w;
    var tube = params.tube;
    var box = params.box;
    var halfH = tube ? tube.middle + tube.cos * tube.a : box.half;
    var halfV = tube ? tube.a : box.halfUp;
    var offset = (tube || box).offset;
    var offsetUp = box && box.offsetUp || 0;
    var from = Math.max(offset - halfH, -3 * w.h);
    var to = Math.min(offset + halfH, 3 * w.h);
    var low = Math.max(offsetUp - halfV, -3 * w.v);
    var high = Math.min(offsetUp + halfV, 3 * w.v);
    if (!(to > from) || !(high > low)) return 0;
    var places = params.waves ? IN_OPENING : LAMP_IN_OPENING;
    // rough: rings finer than these cells are only a little light in the dark.
    var cell = { across: (to - from) / places, up: (high - low) / places, rough: true };
    var across = [];
    var ups = [];
    for (var i = 0; i < places; i++) {
      across.push(from + (i + 0.5) * cell.across);
      ups.push(low + (i + 0.5) * cell.up);
    }
    var factor = behind({ shadows: params.shadows, w: w, waves: params.waves, across: across, ups: ups, cell: cell });
    var columns = across.map(function (x) { return shareInSlit(cell.across / 2, x, w.h); });
    var sum = 0;
    ups.forEach(function (z, j) {
      var row = shareInSlit(cell.up / 2, z, w.v);
      // How wide the opening is in this row.
      var half = halfH;
      if (tube) half = tube.middle + tube.cos * Math.sqrt(Math.max(0, tube.a * tube.a - z * z));
      across.forEach(function (x, n) {
        // The cells at its edge count as far as they are in it.
        var inIt = Math.min(1, Math.max(0, (half - Math.abs(x - offset)) / cell.across + 0.5));
        var at = j * places + n;
        sum += row * columns[n] * inIt * (factor.re[at] * factor.re[at] + factor.im[at] * factor.im[at]);
      });
    });
    return Math.min(1, sum);
  }

  // How dark one shadow is, from 0 (as bright as without it) to 1: what is
  // missing of the light in the part of it that is within `edge` of the beam's
  // middle (in the beam's radii). Close behind a part it is 1; far behind, a
  // lamp's shadow fills with light.
  function darkness(params) {
    var shadow = params.shadow;
    var w = params.w;
    var half = shadow.middle + shadow.round;
    var from = Math.max(shadow.centre - half, -params.edge);
    var to = Math.min(shadow.centre + half, params.edge);
    var low = Math.max((shadow.rise || 0) - shadow.up, -params.edge);
    var high = Math.min((shadow.rise || 0) + shadow.up, params.edge);
    if (!(to > from) || !(high > low)) return 0;
    var across = [];
    var ups = [];
    for (var i = 0; i < DARK_PLACES; i++) {
      across.push((from + (i + 0.5) * (to - from) / DARK_PLACES) * w.h);
      ups.push((low + (i + 0.5) * (high - low) / DARK_PLACES) * w.v);
    }
    var factor = behind({ shadows: [shadow], w: w, waves: params.waves, across: across, ups: ups, cell: { across: 0, up: 0 } });
    var all = 0;
    var left = 0;
    ups.forEach(function (z, j) {
      across.forEach(function (x, n) {
        if (!isInside(shadow, x / w.h, z / w.v)) return;
        var at = j * DARK_PLACES + n;
        var beam = Math.exp(-2 * (x * x / (w.h * w.h) + z * z / (w.v * w.v)));
        all += beam;
        left += beam * (factor.re[at] * factor.re[at] + factor.im[at] * factor.im[at]);
      });
    });
    return all > 0 ? Math.min(1, Math.max(0, 1 - left / all)) : 1;
  }

  O.shadow = Object.freeze({
    inStep: inStep,
    castBy: castBy,
    isSoft: isSoft,
    isAtEdge: isAtEdge,
    behind: behind,
    share: share,
    darkness: darkness
  });
})(this);
