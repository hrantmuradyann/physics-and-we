/* ============================================================================
   trace.js — follows the light from every source through the parts.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P4; docs/playground-physics.md
   §1, §3, §7). One call traces a whole table:

     OpticsEngine.trace.run({
       parts: [{ id: "laser", kind: "hene", x: 0, y: 0, angle: 0 },
               { id: "card", kind: "screen", x: 0.5, y: 0, angle: 0 }],
       bounds: { xMin: -0.6, xMax: 0.6, yMin: -0.45, yMax: 0.45 }
     })
     → { segments, hits, flags }

   A ruby rod (ruby.js) is a laser only between mirrors, so its light is
   asked for:

     OpticsEngine.trace.cavity({ parts, bounds, id })
     → { front: { share, mirror }, back: { … }, missing }
     OpticsEngine.trace.run({ parts, bounds, rods: [{ id, front, back, glow }] })
     OpticsEngine.trace.lightOut({ segments, id })

   cavity follows a beam out of each end of the rod `id` (front: its +u end)
   and finds the share of it that comes back into that end as the same beam
   (doc §14); mirror: does anything there reflect at all. missing: null, "mirror" (an end with nothing that reflects) or
   "turned" (something does, but not back into the rod). rods adds the
   light each of these rods sends out of its ends to the sources': front and
   back its laser light (W, 0 when it does not lase), glow the red light it
   gives out by itself, out of each end (W; sourceKind "rubyGlow"); what comes
   back to it finishes "into-rod", as those powers count it already.
   lightOut: how much of its laser light leaves the cavity (W).

   The table frame: x along the table, y across it (m), seen from above;
   a part's angle (rad) turns its own u axis (parts.js) from x towards y.

   Each SEGMENT is one straight piece of light, from start to end:
     { source (the part's id), sample (the lamp's wavelength number, 0 for
       a laser), lam, start, end, dir, length, medium ("air" or a glass), n,
       power (W), qStart and qEnd { h, v } (the reduced beam parameters,
       gauss.js), m2 { h, v }, factor { h, v } (the amplitude factors so far,
       with the Gouy phase), jones (the path's Jones matrix so far), opl and
       group (the phase and group paths so far, m), parent (the segment it
       came from, −1 for a source), depth, aperture (the last hard aperture
       it passed, or null), sourceKind, J0 (the light its source sent out),
       swaps, shadows, lit (below), finish { kind, partId, share, outline } }
   finish.kind: "optic" (the light goes on as new segments), "stopped" (on
   metal: a mount, a housing), "into-rod" (the rod's own light back in it),
   "mirror-back" (on a mirror's back, its
   mount: the page says to turn the mirror round), "into-laser" (back into
   a laser's output),
   "detected" (a screen, meter or camera), "absorbed" (the beam block),
   "leaves" (off the table's bounds).
   finish.share: how much of the light fell on the part (less than 1 when
   some of it went on past), and finish.outline { centre, across, up }: the
   part as the beam sees it (its middle along h, half its width and its
   height, m), so the spot is drawn no bigger than the part; null for
   "leaves".

   SHADOWS. Light that goes on past a part is dark where the part stood:
   shadows is the list of those parts' outlines, in units of the beam's own
   radii (gauss.js), and lit the share of the whole Gaussian outside them
   (1 without any). What a hole, a lens or a detector in the shadow gets is
   counted without that light, so a part right behind another is dark.

   Each HIT is light arriving on a detector or the block, as it arrives:
     { partId, detector, segment, point, offset (from the face's middle, m,
       along the face), along (the face's direction, a unit vector),
       cosIncidence, lam, source, sourceKind, sample, J0, power, qh, qv, m2,
       factor, jones, opl, group, dir, aperture, abcd, mirrored, swaps,
       shadows, lit }
   mirrored: −1 when an odd number of mirrors since that aperture has
   turned the beam's left and right round, else 1; swaps: the same since
   the source.
   abcd { h, v }: the matrices from the last aperture to here (identity
   without one), for the diffraction of stage P5. aperture: { partId, hole,
   offset, centre (the hole's centre across the beam, along h), share,
   radius, width, length, qh, qv, wh, wv, fh, fv (the beam as it arrived) }.

   Limits (doc §7): at most 64 interactions on one path (flags.limited),
   2000 segments in all (flags.truncated); light below 10⁻⁶ of its
   source's power is not followed. flags.leavesTable and flags.intoLaser
   (the ids of the lasers hit) are for the page's safety note.

   What is simple on purpose:
   - Thin parts (polarizer, wave plates, filter, one-way mirror, apertures,
     detectors) are planes; a beam passes them where its central ray crosses.
   - An optic passes its whole beam if the central ray is inside its clear
     aperture, and stops it on the mount if not; the iris, slit and pinhole
     clip a beam (1 − e^(−2a²/w²) and the like), after which it goes on as
     the fitted Gaussian of doc §9, 1/w² + 1/w_fit². A beam wider than a
     part (the owner, 2026-12-31: "should work for everything"): the light
     outside the whole part (its reach, parts.js) goes on past it unchanged
     (a beam that skips the part's faces, `skip`), and an optic with a
     clear opening (a lens's glass, a mirror, a polarizer's window, a
     cage's window) acts only on the middle, cut to that opening as by a
     hole; what falls on the metal between stops. A part's outline is that
     of a tube round all of it (its reach, `from` and `to` in parts.js) as
     seen along the beam, so a mount met at an angle, or a laser from its
     side, is as wide as it really is. The screen's card is a rectangle
     instead, as wide and as high as it is set.
   - A grating's orders carry their efficiency but not the phase of the
     grooves; a ghost is reflected off a flat face.

   Tests: tests/playground/trace.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;
  var P = O.polar;
  var S = O.surfaces;
  var check = root.LaserEngine.check;

  var MAX_DEPTH = 64;
  var MAX_SEGMENTS = 2000;
  var MIN_SHARE = 1e-6;
  var CLIP = 1e-3;              // a part cuts a beam with more than this share outside its opening
  var NEAR_GRAZING = Math.PI / 2 - 1e-6;
  var IDENTITY = [[1, 0], [0, 1]];
  var REFLECTS = ["mirror", "split", "oneway"];

  // ----- Small helpers -----

  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function minus(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }

  // A beam parameter with a new radius and the same wavefront (in air).
  function narrowed(q, lam, m2, w) {
    var seen = G.describe({ q: q, lam: lam, m2: m2, n: 1 });
    var inverse = C.of(seen.curvature, m2 * lam / (Math.PI * w * w));
    return C.div(C.of(1), inverse);
  }

  function clamp(angle) {
    return Math.min(angle, NEAR_GRAZING);
  }

  // ----- The table -----

  function readParts(where, parts) {
    if (!Array.isArray(parts)) check.fail(where, "parts must be an array, got " + check.describe(parts) + ".");
    var seen = {};
    return parts.map(function (part, i) {
      var label = where + " (parts[" + i + "])";
      check.params(label, part, ["id", "kind", "x", "y", "angle", "settings"]);
      if (typeof part.id !== "string" || !part.id) check.fail(label, "id must be a non-empty string.");
      if (seen[part.id]) check.fail(label, "the id " + check.describe(part.id) + " is used twice.");
      seen[part.id] = true;
      var built = O.parts.build(part.settings === undefined
        ? { kind: part.kind }
        : { kind: part.kind, settings: part.settings });
      var angle = check.finite(label, "angle", part.angle);
      return {
        id: part.id,
        kind: part.kind,
        built: built,
        x: check.finite(label, "x", part.x),
        y: check.finite(label, "y", part.y),
        c: Math.cos(angle),
        s: Math.sin(angle)
      };
    });
  }

  function toWorld(place, p) {
    return { x: place.x + p.u * place.c - p.w * place.s, y: place.y + p.u * place.s + p.w * place.c };
  }

  function turnToWorld(place, v) {
    return { x: v.u * place.c - v.w * place.s, y: v.u * place.s + v.w * place.c };
  }

  // Every face of every part, in the table's frame.
  function placeFaces(placed) {
    var faces = [];
    placed.forEach(function (place) {
      var axis = { x: place.c, y: place.s };
      var across = { x: -place.s, y: place.c };
      place.built.faces.forEach(function (face) {
        var world = Object.assign({}, face, { part: place, axis: axis, across: across });
        if (face.shape === "arc") {
          world.centre = toWorld(place, face.centre);
          var vertex = toWorld(place, face.vertex);
          world.vertexDir = { x: (vertex.x - world.centre.x) / face.radius, y: (vertex.y - world.centre.y) / face.radius };
        } else {
          world.a = toWorld(place, face.a);
          world.b = toWorld(place, face.b);
          world.normal = turnToWorld(place, face.normal);
          world.mid = { x: (world.a.x + world.b.x) / 2, y: (world.a.y + world.b.y) / 2 };
          var length = Math.hypot(world.b.x - world.a.x, world.b.y - world.a.y);
          world.along = { x: (world.b.x - world.a.x) / length, y: (world.b.y - world.a.y) / length };
        }
        faces.push(world);
      });
    });
    return faces;
  }

  // The nearest face the ray origin + s·dir meets: { face, distance, point }.
  // skip: a part whose faces it passes (light going on past a lens).
  function nearest(faces, origin, dir, skip) {
    var best = null;
    faces.forEach(function (face) {
      if (skip && face.part.id === skip) return;
      var found = null;
      if (face.shape === "arc") {
        var hits = S.hitCircle(origin, dir, face.centre, face.radius);
        for (var i = 0; i < hits.length; i++) {
          var h = hits[i];
          var fromCentre = minus(h.point, face.centre);
          var w = dot(minus(h.point, { x: face.part.x, y: face.part.y }), face.across);
          if (dot(fromCentre, face.vertexDir) > 0 && Math.abs(w) <= face.half) {
            found = h;
            break;
          }
        }
      } else {
        found = S.hitSegment(origin, dir, face.a, face.b);
      }
      if (found && (!best || found.distance < best.distance)) {
        best = { face: face, distance: found.distance, point: found.point };
      }
    });
    return best;
  }

  // How far the ray goes before it leaves the bounds.
  function toEdge(bounds, origin, dir) {
    var far = Infinity;
    if (dir.x > 0) far = Math.min(far, (bounds.xMax - origin.x) / dir.x);
    if (dir.x < 0) far = Math.min(far, (bounds.xMin - origin.x) / dir.x);
    if (dir.y > 0) far = Math.min(far, (bounds.yMax - origin.y) / dir.y);
    if (dir.y < 0) far = Math.min(far, (bounds.yMin - origin.y) / dir.y);
    return Math.max(0, far);
  }

  function readBounds(where, bounds) {
    check.params(where + " (bounds)", bounds, ["xMin", "xMax", "yMin", "yMax"]);
    ["xMin", "xMax", "yMin", "yMax"].forEach(function (key) { check.finite(where, key, bounds[key]); });
    if (bounds.xMin >= bounds.xMax || bounds.yMin >= bounds.yMax) check.fail(where, "bounds must have min < max.");
    return bounds;
  }

  // ----- The light the table starts with -----

  // One beam leaving a part: beam as sources.js gives it, from the point
  // `origin` along `dir` (the table's frame).
  function startingBeam(place, beam, sample, sourcePower, origin, dir) {
    return {
      source: place.id, sourceKind: place.kind, sample: sample, lam: beam.lam, J0: beam.J, sourcePower: sourcePower,
      origin: origin, dir: dir, medium: "air",
      qh: G.fromWaist({ w0: beam.w0h, lam: beam.lam, m2: beam.m2h, distance: 0 }),
      qv: G.fromWaist({ w0: beam.w0v, lam: beam.lam, m2: beam.m2v, distance: 0 }),
      m2h: beam.m2h, m2v: beam.m2v,
      fh: C.of(1), fv: C.of(1),
      jones: C.identity(), opl: 0, group: 0,
      depth: 0, parent: -1, aperture: null, abcd: null, mirrored: 1, swaps: 1,
      shadows: [], lit: 1,
      came: place.id, skip: null
    };
  }

  // The beams every source sends out.
  function sourcesLight(placed) {
    var light = [];
    placed.forEach(function (place) {
      var emitter = place.built.emitter;
      if (!emitter) return;
      var beams = O.sources.beamsOf(place.kind);
      var total = 0;
      beams.forEach(function (b) { total += b.power; });
      beams.forEach(function (b, sample) {
        light.push(startingBeam(place, b, sample, total, toWorld(place, emitter), { x: place.c, y: place.s }));
      });
    });
    return light;
  }

  // The ruby rod's own light out of one of its ends: vertical, its waist
  // there (doc §14); its laser light, or its glow, which spreads a little. Each end's
  // light, and the glow, counts as a wavelength sample of its own, so they
  // are not added up as waves (the glow's two not next to each other: they
  // are not neighbouring colours, detect.js sliceWidth).
  var ROD_SAMPLES = { front: 0, back: 1, frontGlow: 3, backGlow: 5 };

  function rodLight(place, end, power, glows) {
    var side = end === "front" ? 1 : -1;
    var spot = glows ? O.ruby.GLOW.spot : O.ruby.ROD.spot;
    var m2 = glows ? Math.PI * spot * O.ruby.GLOW.spread / O.ruby.LAM : 1;
    var beam = {
      lam: O.ruby.LAM, w0h: spot, w0v: spot, m2h: m2, m2v: m2,
      J: [[C.of(0), C.of(0)], [C.of(0), C.of(power)]]
    };
    var origin = toWorld(place, { u: side * (O.ruby.ROD.length / 2 + 1e-6), w: 0 });
    var sample = ROD_SAMPLES[glows ? end + "Glow" : end];
    var light = startingBeam(place, beam, sample, power, origin, { x: side * place.c, y: side * place.s });
    if (glows) light.sourceKind = "rubyGlow";
    return light;
  }

  function rodAt(where, placed, id) {
    var rod = placed.filter(function (place) { return place.id === id && place.kind === "ruby"; })[0];
    if (!rod) check.fail(where, "id must be a ruby rod's on the table, got " + check.describe(id) + ".");
    return rod;
  }

  // ----- The run -----

  function run(params) {
    var where = "OpticsEngine.trace.run";
    check.params(where, params, ["parts", "bounds", "rods"]);
    var placed = readParts(where, params.parts);
    var bounds = readBounds(where, params.bounds);
    var light = sourcesLight(placed);
    (params.rods || []).forEach(function (one) {
      check.params(where + " (rods)", one, ["id", "front", "back", "glow"]);
      var rod = rodAt(where, placed, one.id);
      var glow = check.atLeast(where, "glow", one.glow, 0);
      ["front", "back"].forEach(function (end) {
        var power = check.atLeast(where, end, one[end], 0);
        if (power > 0) light.push(rodLight(rod, end, power, false));
        if (glow > 0) light.push(rodLight(rod, end, glow, true));
      });
    });
    var found = follow(placed, bounds, light);
    return { segments: found.segments, hits: found.hits, flags: found.flags };
  }

  function cavity(params) {
    var where = "OpticsEngine.trace.cavity";
    check.params(where, params, ["parts", "bounds", "id"]);
    var placed = readParts(where, params.parts);
    var bounds = readBounds(where, params.bounds);
    var rod = rodAt(where, placed, params.id);
    function lookOut(end) {
      var found = follow(placed, bounds, [rodLight(rod, end, 1, false)]);
      var share = 0;
      found.returned.forEach(function (one) {
        if (one.end !== end) return;          // round a ring of mirrors, into the other end
        share += one.share;
      });
      var mirror = found.segments.some(function (segment) {
        return placed.some(function (place) {
          return place.id === segment.finish.partId && place.built.faces.some(function (face) { return REFLECTS.indexOf(face.type) !== -1; });
        });
      });
      return { share: Math.min(1, share), mirror: mirror };
    }
    var front = lookOut("front");
    var back = lookOut("back");
    var missing = null;
    if (Math.min(front.share, back.share) < O.ruby.LEAST_RETURN) {
      var bare = [front, back].some(function (one) { return one.share < O.ruby.LEAST_RETURN && !one.mirror; });
      missing = bare ? "mirror" : "turned";
    }
    return { front: front, back: back, missing: missing };
  }

  // How much of the rod's light comes back into its end as the beam that
  // left it: its vertical part, times the overlap of the two beams (their
  // widths and wavefronts, how far apart they are, the angle between them).
  function comesBack(arrived, hit) {
    var lam = arrived.lam;
    var spot = O.ruby.ROD.spot;
    var range = Math.PI * spot * spot / lam;
    var offset = dot(minus(hit.point, hit.face.mid), hit.face.along);
    var slant = Math.asin(Math.min(1, Math.abs(dot(arrived.dir, hit.face.along))));
    var share = P.transform(arrived.jones, arrived.J0)[1][1].re;
    [arrived.qh, arrived.qv].forEach(function (q) {
      share *= 2 * Math.sqrt(range * -q.im) / Math.hypot(q.re, range - q.im);
    });
    var w = G.describe({ q: arrived.qh, lam: lam, m2: arrived.m2h, n: 1 }).w;
    var both = w * w + spot * spot;
    var tilt = Math.PI * slant * w * spot / lam;
    return share * Math.exp(-2 * (offset * offset + tilt * tilt) / both);
  }

  function lightOut(params) {
    var where = "OpticsEngine.trace.lightOut";
    check.params(where, params, ["segments", "id"]);
    var segments = params.segments;
    // Light ends on a screen or a mount, or leaves the table, but not what
    // went on past that part: a segment of its own.
    var wentOn = segments.map(function () { return 0; });
    segments.forEach(function (segment) {
      if (segment.parent >= 0) wentOn[segment.parent] += segment.power;
    });
    return segments.reduce(function (out, segment, i) {
      var goesOut = segment.source === params.id && segment.sourceKind === "ruby" &&
        segment.finish.kind !== "optic" && segment.finish.kind !== "into-rod";
      return goesOut ? out + segment.power - wentOn[i] : out;
    }, 0);
  }

  // Every beam in the list followed until it ends: { segments, hits, flags,
  // returned }, returned the rod's own light back at one of its ends,
  // [{ end, share }].
  function follow(placed, bounds, queue) {
    var faces = placeFaces(placed);

    var indexCache = {};
    function index(medium, lam) {
      if (medium === "air") return { n: 1, ng: 1, alpha: 0 };
      var key = medium + ":" + lam;
      if (!indexCache[key]) {
        indexCache[key] = {
          n: O.glass.index({ glass: medium, lam: lam }),
          ng: O.glass.groupIndex({ glass: medium, lam: lam }),
          alpha: medium === "ruby" ? O.ruby.absorption({ lam: lam }) : 0
        };
      }
      return indexCache[key];
    }

    var segments = [];
    var hits = [];
    var flags = { leavesTable: false, intoLaser: [], truncated: false, limited: false };
    var returned = [];

    while (queue.length) {
      if (segments.length >= MAX_SEGMENTS) {
        flags.truncated = true;
        break;
      }
      var beam = queue.shift();
      var hit = nearest(faces, beam.origin, beam.dir, beam.skip);
      var length = hit ? hit.distance : toEdge(bounds, beam.origin, beam.dir);
      var medium = index(beam.medium, beam.lam);
      var space = G.space({ length: length, n: medium.n });
      var stepH = G.propagate(beam.qh, space);
      var stepV = G.propagate(beam.qv, space);
      var end = hit ? hit.point : { x: beam.origin.x + length * beam.dir.x, y: beam.origin.y + length * beam.dir.y };
      var record = {
        source: beam.source, sourceKind: beam.sourceKind, sample: beam.sample, lam: beam.lam, J0: beam.J0,
        swaps: beam.swaps, shadows: beam.shadows, lit: beam.lit,
        start: beam.origin, end: end, dir: beam.dir, length: length,
        medium: beam.medium, n: medium.n,
        power: P.power(P.transform(beam.jones, beam.J0)),
        qStart: { h: beam.qh, v: beam.qv }, qEnd: { h: stepH.q, v: stepV.q },
        m2: { h: beam.m2h, v: beam.m2v },
        factor: { h: beam.fh, v: beam.fv },
        jones: beam.jones, opl: beam.opl, group: beam.group,
        parent: beam.parent, depth: beam.depth, aperture: beam.aperture,
        finish: { kind: "leaves", partId: null, share: 1, outline: null }
      };
      var index_ = segments.length;
      segments.push(record);
      if (!hit) {
        flags.leavesTable = true;
        continue;
      }
      // The light as it arrives on the face.
      var arrived = Object.assign({}, beam, {
        origin: hit.point,
        qh: stepH.q, qv: stepV.q,
        fh: C.mul(beam.fh, stepH.factor), fv: C.mul(beam.fv, stepV.factor),
        opl: beam.opl + medium.n * length,
        group: beam.group + medium.ng * length,
        abcd: beam.abcd ? { h: G.multiply(space, beam.abcd.h), v: G.multiply(space, beam.abcd.v) } : null,
        shadows: carried(beam.shadows, beam.qh, space),
        parent: index_,
        skip: null
      });
      // Coloured glass (the ruby) has absorbed some of it on the way.
      if (medium.alpha > 0) arrived.jones = C.matMul(scalar(Math.exp(-medium.alpha * length / 2)), beam.jones);
      record.finish = { kind: "optic", partId: hit.face.part.id, share: 1, outline: null };
      var children = interact(arrived, hit, record, hits, flags, index, returned);
      children.forEach(function (child) {
        child.depth = beam.depth + 1;
        if (child.depth > MAX_DEPTH) {
          flags.limited = true;
          return;
        }
        var power = P.power(P.transform(child.jones, child.J0));
        if (power < MIN_SHARE * child.sourcePower) return;
        queue.push(child);
      });
      if (!children.length && record.finish.kind === "optic") record.finish.kind = "stopped";
    }

    return { segments: segments, hits: hits, flags: flags, returned: returned };
  }

  // ----- What each face does -----

  // A new beam from the arrived one: a new direction, medium, beam
  // parameters (through the face's matrices) and Jones matrix.
  function onward(arrived, change) {
    var child = Object.assign({}, arrived, change);
    if (change.matrices) {
      var h = G.propagate(arrived.qh, change.matrices.h);
      var v = G.propagate(arrived.qv, change.matrices.v);
      child.qh = h.q;
      child.qv = v.q;
      child.fh = C.mul(arrived.fh, h.factor);
      child.fv = C.mul(arrived.fv, v.factor);
      child.shadows = carried(arrived.shadows, arrived.qh, change.matrices.h);
      if (arrived.abcd) {
        child.abcd = { h: G.multiply(change.matrices.h, arrived.abcd.h), v: G.multiply(change.matrices.v, arrived.abcd.v) };
      }
    }
    if (change.through) child.jones = C.matMul(change.through, arrived.jones);
    delete child.matrices;
    delete child.through;
    return child;
  }

  // A beam sent back by a face: its left and right change places.
  function reflected(arrived, normal, change) {
    return onward(arrived, Object.assign({
      dir: S.reflect(arrived.dir, normal),
      mirrored: -arrived.mirrored,
      swaps: -arrived.swaps,
      shadows: turnedRound(arrived.shadows)
    }, change));
  }

  // The shadows seen the other way round: left is right.
  function turnedRound(shadows) {
    return shadows.map(function (shadow) { return Object.assign({}, shadow, { centre: -shadow.centre }); });
  }

  // The shadows after a step with the matrix m: in units of the beam's
  // width they stay as they are, except that rays that have crossed the
  // axis (past a focus) have changed sides.
  function carried(shadows, q, m) {
    if (!shadows.length) return shadows;
    var inverse = C.div(C.of(1), q);
    return m[0][0] + m[0][1] * inverse.re < 0 ? turnedRound(shadows) : shadows;
  }

  function scalar(k) {
    return C.diag(C.of(k), C.of(k));
  }

  // A beam on a part's face: what the face does, and, for light coming
  // from elsewhere, the cut to its clear opening and the light that goes
  // on past the part. Every beam a part sends on knows it came from it.
  function interact(arrived, hit, record, hits, flags, index, returned) {
    var place = hit.face.part;
    var fresh = arrived.came !== place.id;
    var outline = outlineOf(arrived, place);
    record.finish.outline = { centre: outline.centre, across: outline.middle + outline.cos * outline.radius, up: outline.radius };
    var past = fresh ? pastPart(arrived, place, outline, record) : null;
    var onPart = arrived;
    var children = [];
    if (hit.face.rodEnd && arrived.source === place.id && arrived.medium === "air") {
      record.finish.kind = "into-rod";
      returned.push({ end: hit.face.rodEnd, share: comesBack(arrived, hit) });
    } else {
      if (fresh && hit.face.clear && arrived.medium === "air") onPart = throughOpening(arrived, hit.face);
      children = act(onPart, hit, record, hits, flags, index);
    }
    children.forEach(function (child) { child.came = place.id; });
    if (past) children.push(past);
    return children;
  }

  // A part as the beam sees it: a tube round all of it (gauss.shareOnTube),
  // a disc of its reach from the front and a rectangle from the side.
  // centre: where its middle is across the beam (along h); middle and cos:
  // the tube's half length · sin θ, and cos θ. A rectangular part (the
  // screen) is a rectangle from every side: no round ends, its own height.
  function outlineOf(arrived, place) {
    var half = (place.built.to - place.built.from) / 2;
    var axis = { x: place.c, y: place.s };
    var centre = across(arrived, toWorld(place, { u: (place.built.from + place.built.to) / 2, w: 0 }));
    var sin = Math.abs(arrived.dir.x * axis.y - arrived.dir.y * axis.x);
    var cos = Math.abs(dot(arrived.dir, axis));
    if (place.built.halfHeight !== null) {
      return { centre: centre, radius: place.built.halfHeight, middle: half * sin + place.built.reach * cos, cos: 0 };
    }
    return { centre: centre, radius: place.built.reach, middle: half * sin, cos: cos };
  }

  // The light outside a part's outline: it goes on past the part as it
  // came, with the part's shadow in it. null when all but CLIP of the beam
  // is on the part.
  function pastPart(arrived, place, outline, record) {
    var lam = arrived.lam;
    var wh = G.describe({ q: arrived.qh, lam: lam, m2: arrived.m2h, n: 1 }).w;
    var wv = G.describe({ q: arrived.qv, lam: lam, m2: arrived.m2v, n: 1 }).w;
    var onPart = G.shareOnTube(outline.radius, outline.middle, outline.cos, outline.centre, wh, wv, arrived.shadows);
    var outside = 1 - onPart / arrived.lit;
    if (outside < CLIP) return null;
    record.finish.share = 1 - outside;
    return onward(arrived, {
      through: scalar(Math.sqrt(outside)),
      shadows: arrived.shadows.concat({
        centre: outline.centre / wh, middle: outline.middle / wh,
        round: outline.cos * outline.radius / wh, up: outline.radius / wv
      }),
      lit: arrived.lit - onPart,
      skip: place.id
    });
  }

  // Where a point (a part's centre) is across the beam, along h = z × k.
  function across(arrived, point) {
    var toCentre = minus({ x: point.x, y: point.y }, arrived.origin);
    return arrived.dir.x * toCentre.y - arrived.dir.y * toCentre.x;
  }

  // The middle of a beam wider than an optic's clear opening: a disc of
  // radius `clear` round the part's centre, facing along the part's axis
  // (a cage's window: whichever side the light comes through). Seen along
  // the beam it is an ellipse, clear·cos θ wide and clear high, so the
  // share is that of a round hole with the beam's width and offset
  // stretched by 1/cos θ, and the beam goes on fitted to the ellipse (doc
  // §9); the detectors take it as a round hole of the same area. The beam
  // itself when all but CLIP of it is inside.
  function throughOpening(arrived, face) {
    var lam = arrived.lam;
    var cos = Math.abs(dot(arrived.dir, face.axis));
    if (face.cage) cos = Math.max(cos, Math.abs(dot(arrived.dir, face.across)));
    cos = Math.max(cos, 0.05);
    var wh = G.describe({ q: arrived.qh, lam: lam, m2: arrived.m2h, n: 1 }).w;
    var wv = G.describe({ q: arrived.qv, lam: lam, m2: arrived.m2v, n: 1 }).w;
    var centre = across(arrived, face.part);
    var share = G.shareInHole(face.clear, centre / cos, wh / cos, wv, arrived.shadows) / arrived.lit;
    if (share > 1 - CLIP) return arrived;
    return cutTo(arrived, share, wh, wv, 0.892 * face.clear * cos, 0.892 * face.clear, {
      partId: face.part.id, hole: "round", offset: centre, share: share,
      radius: face.clear * Math.sqrt(cos), width: null, length: null, centre: centre
    });
  }

  function act(arrived, hit, record, hits, flags, index) {
    var face = hit.face;
    var dir = arrived.dir;
    var lam = arrived.lam;
    var id = face.part.id;

    function finish(kind) {
      record.finish.kind = kind;
      return [];
    }

    function along() {
      return dot(minus(hit.point, face.mid), face.along);
    }

    // The part's axis angle as this beam sees it: θ going along +u, 180° − θ
    // coming from behind (h turns round with the beam; doc §0, G3).
    function seen(theta) {
      return dot(dir, face.axis) >= 0 ? theta : Math.PI - theta;
    }

    switch (face.type) {
      case "stop":
        if (face.laserFront && dot(dir, face.normal) < 0) {
          if (flags.intoLaser.indexOf(id) === -1) flags.intoLaser.push(id);
          return finish("into-laser");
        }
        return finish(face.mirrorBack ? "mirror-back" : "stopped");

      case "detector":
      case "absorb": {
        var normal = face.normal;
        hits.push({
          partId: id, detector: face.detector, segment: arrived.parent, point: hit.point,
          offset: along(), along: face.along, cosIncidence: Math.abs(dot(dir, normal)),
          lam: lam, source: arrived.source, sourceKind: arrived.sourceKind, sample: arrived.sample, J0: arrived.J0,
          power: P.power(P.transform(arrived.jones, arrived.J0)),
          qh: arrived.qh, qv: arrived.qv, m2: { h: arrived.m2h, v: arrived.m2v },
          factor: { h: arrived.fh, v: arrived.fv }, jones: arrived.jones,
          opl: arrived.opl, group: arrived.group, dir: dir,
          aperture: arrived.aperture, abcd: arrived.abcd || { h: IDENTITY, v: IDENTITY },
          mirrored: arrived.mirrored, swaps: arrived.swaps, shadows: arrived.shadows, lit: arrived.lit
        });
        return finish(face.type === "absorb" ? "absorbed" : "detected");
      }

      case "mirror":
        if (dot(dir, face.normal) >= 0) return finish("mirror-back");     // its back: the mount
        return [reflected(arrived, face.normal, { through: P.mirror(face.refl) })];

      case "oneway": {
        var fromBack = dot(dir, face.axis) >= 0;
        var way = P.oneWay({ theta: face.theta, fromBack: fromBack });
        return [fromBack ? onward(arrived, { through: way }) : reflected(arrived, face.normal, { through: way })];
      }

      case "polarizer": {
        var pz = O.parts.polarizerAt(lam);
        return [onward(arrived, { through: P.polarizer({ theta: seen(face.theta), tPass: pz.tPass, tBlock: pz.tBlock }) })];
      }

      case "waveplate":
        return [onward(arrived, {
          through: P.wavePlate({
            theta: seen(face.theta),
            retard: P.retardance({ lam: lam, design: face.design, kind: face.kind })
          })
        })];

      case "filter": {
        var front = Math.acos(Math.min(1, Math.abs(dot(dir, face.normal))));
        var ghost = S.fresnel({ n1: 1, n2: index(face.glass, lam).n, theta: front });
        return [
          onward(arrived, { through: scalar(Math.sqrt(face.trans)) }),
          reflected(arrived, face.normal, { through: C.diag(ghost.rh, ghost.rv) })
        ];
      }

      case "aperture":
        return aperture(arrived, face, along(), finish);

      case "grating":
        return grating(arrived, hit, face, index);

      default:
        return refractive(arrived, hit, face, index);
    }
  }

  // An iris, slit or pinhole: the share of the beam through it, and the
  // beam that goes on (doc §9).
  function aperture(arrived, face, offset, finish) {
    var lam = arrived.lam;
    var wh = G.describe({ q: arrived.qh, lam: lam, m2: arrived.m2h, n: 1 }).w;
    var wv = G.describe({ q: arrived.qv, lam: lam, m2: arrived.m2v, n: 1 }).w;
    // where the hole's centre is across the beam (along h)
    var centre = -offset * (dot(face.along, { x: -arrived.dir.y, y: arrived.dir.x }) >= 0 ? 1 : -1);
    var share;
    var fitH;
    var fitV;
    if (face.hole === "slit") {
      if (Math.abs(offset) > face.width / 2) return finish("stopped");
      share = G.shareInBox(face.width / 2, face.length / 2, centre, wh, wv, arrived.shadows) / arrived.lit;
      fitH = 0.505 * face.width;
      fitV = 0.505 * face.length;
    } else {
      if (Math.abs(offset) > face.radius) return finish("stopped");
      share = G.shareInHole(face.radius, centre, wh, wv, arrived.shadows) / arrived.lit;
      fitH = 0.892 * face.radius;
      fitV = fitH;
    }
    return [cutTo(arrived, share, wh, wv, fitH, fitV, {
      partId: face.part.id, hole: face.hole, offset: offset, share: share,
      radius: face.hole === "round" ? face.radius : null,
      width: face.hole === "slit" ? face.width : null,
      length: face.hole === "slit" ? face.length : null,
      centre: centre
    })];
  }

  // A beam cut by a hole: its share through, fitted to the hole's sizes
  // fitH, fitV across and up (doc §9), and the hole kept for the
  // diffraction behind it (detect.js), with the beam and amplitude
  // factors it had there.
  function cutTo(arrived, share, wh, wv, fitH, fitV, hole) {
    var lam = arrived.lam;
    var newH = 1 / Math.sqrt(1 / (wh * wh) + 1 / (fitH * fitH));
    var newV = 1 / Math.sqrt(1 / (wv * wv) + 1 / (fitV * fitV));
    var child = onward(arrived, { through: scalar(Math.sqrt(share)) });
    // The lamp's light (M² > 1) keeps its spread of angles through a hole:
    // the hole cuts its width, not its divergence, so its M² falls with
    // the width (a laser's M² stays 1, and the narrow beam spreads more).
    child.m2h = Math.max(1, arrived.m2h * newH / wh);
    child.m2v = Math.max(1, arrived.m2v * newV / wv);
    child.qh = narrowed(arrived.qh, lam, child.m2h, newH);
    child.qv = narrowed(arrived.qv, lam, child.m2v, newV);
    child.aperture = Object.assign({
      qh: arrived.qh, qv: arrived.qv, wh: wh, wv: wv, fh: arrived.fh, fv: arrived.fv
    }, hole);
    child.abcd = { h: IDENTITY, v: IDENTITY };
    // The hole's own edge decides what goes on: earlier shadows are only
    // counted in its share.
    child.mirrored = 1;
    child.shadows = [];
    child.lit = 1;
    return child;
  }

  // Glass: refraction (coated, bare or a splitter's coating), the ghost
  // or the split-off beam, and total internal reflection.
  function refractive(arrived, hit, face, index) {
    var dir = arrived.dir;
    var lam = arrived.lam;
    var normal;
    var curvature = 0;
    if (face.shape === "arc") {
      var radial = minus(hit.point, face.centre);
      normal = { x: face.outward * radial.x / face.radius, y: face.outward * radial.y / face.radius };
      curvature = (dot(minus(face.centre, hit.point), dir) > 0 ? 1 : -1) / face.radius;
    } else {
      normal = face.normal;
    }
    var entering = dot(dir, normal) < 0;
    var from = entering ? face.outside : face.inside;
    var to = entering ? face.inside : face.outside;
    var n1 = index(from, lam).n;
    var n2 = index(to, lam).n;
    var bent = S.refract(dir, normal, n1, n2);
    var theta = clamp(bent.theta);
    var fresnel = S.fresnel({ n1: n1, n2: n2, theta: theta });
    var children = [];
    var split = null;
    if (face.type === "split") {
      split = P.splitter({ reflH: face.reflH, reflV: face.reflV, transH: face.transH, transV: face.transV, n1: n1, n2: n2 });
    }

    if (!bent.tir) {
      var through = null;
      if (face.type === "bare") through = C.diag(fresnel.th, fresnel.tv);
      if (split) through = split.transmit;
      children.push(onward(arrived, {
        dir: bent.dir,
        medium: to,
        matrices: G.surface({ n1: n1, n2: n2, curvature: curvature, theta: theta, thetaOut: clamp(bent.thetaOut) }),
        through: through
      }));
    }

    var back = null;
    if (bent.tir || face.type === "bare") back = C.diag(fresnel.rh, fresnel.rv);
    else if (split) back = split.reflect;
    if (back) children.push(reflected(arrived, normal, { medium: from, through: back }));
    return children;
  }

  // The grooved face of the transmission grating: one beam per order m
  // that can leave, n2 sin θ_m = n1 sin θ + mλ/d along the face (doc §4).
  // The maker measured the efficiencies of the whole grating, with what its
  // flat face reflects already lost; that face takes its own share when the
  // light crosses it, so it is given back here.
  function grating(arrived, hit, face, index) {
    var dir = arrived.dir;
    var lam = arrived.lam;
    var normal = face.normal;
    var entering = dot(dir, normal) < 0;
    var from = entering ? face.outside : face.inside;
    var to = entering ? face.inside : face.outside;
    var n1 = index(from, lam).n;
    var n2 = index(to, lam).n;
    var onwardNormal = entering ? { x: -normal.x, y: -normal.y } : normal;
    var tangent = { x: -normal.y, y: normal.x };
    var sinIn = dot(dir, tangent);
    var theta = clamp(Math.acos(Math.min(1, Math.abs(dot(dir, normal)))));
    var glass = index(face.inside, lam).n;
    var passed = 1 - Math.pow((glass - 1) / (glass + 1), 2);
    var children = [];
    for (var m = -4; m <= 4; m++) {
      var sinOut = (n1 * sinIn + m * lam / face.period) / n2;
      if (Math.abs(sinOut) >= 1) continue;
      var efficiency = O.parts.gratingEfficiency(lam, m) / passed;
      if (efficiency < 1e-4) continue;
      var cosOut = Math.sqrt(1 - sinOut * sinOut);
      var child = onward(arrived, {
        dir: { x: cosOut * onwardNormal.x + sinOut * tangent.x, y: cosOut * onwardNormal.y + sinOut * tangent.y },
        medium: to,
        matrices: G.anamorphic({ theta: theta, thetaOut: clamp(Math.asin(Math.abs(sinOut))) }),
        through: scalar(Math.sqrt(efficiency))
      });
      child.order = m;
      children.push(child);
    }
    return children;
  }

  O.trace = Object.freeze({
    MAX_DEPTH: MAX_DEPTH,
    MAX_SEGMENTS: MAX_SEGMENTS,
    MIN_SHARE: MIN_SHARE,
    run: run,
    cavity: cavity,
    lightOut: lightOut
  });
})(this);
