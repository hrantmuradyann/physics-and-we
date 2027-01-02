/* ============================================================================
   trace.js — follows the light from every source through the parts.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P4; docs/playground-physics.md
   §1, §3, §7). One call traces a whole table:

     OpticsEngine.trace.run({
       parts: [{ id: "laser", kind: "hene", x: 0, y: 0, angle: 0 },
               { id: "card", kind: "screen", x: 0.5, y: 0, angle: 0 }],
       bounds: { xMin: -0.6, xMax: 0.6, yMin: -0.45, yMax: 0.45 }
     })
     → { segments, hits, flags, crystals }

   A rod or tube with a laser medium (media.js) is a laser only if the table
   sends its light back into it. lasers.js works that out; its answer goes in
   here:

     OpticsEngine.trace.run({ parts, bounds, rods: [{ id, gain, spot, glow, front, back }] })

   gain: light of the laser's colour through the rod grows e^gain times
   (below 0: gets weaker; a rod not in the list is not pumped); glow: the
   light it gives out by itself, out of each end (W; from a spot of this 1/e²
   radius; sourceKind "rubyGlow", "ndYagGlow", ...); front and back: its laser
   light out of that end, null or { power, x, angle, wh, wv, bendH, bendV, J,
   lam } (sourceKind "ruby", "ndYag", ...; what comes back to a rod of the
   same medium finishes "into-rod", as those powers count it already).

     OpticsEngine.trace.lightOut({ segments, id })  its laser light that ends
                                 anywhere but in a rod, W
     OpticsEngine.trace.open({ parts, bounds })     the table as lasers.js
                                 explores it (below, at open)

   The table frame: x along the table, y across it (m), seen from above;
   a part's angle (rad) turns its own u axis (parts.js) from x towards y.

   Each SEGMENT is one straight piece of light, from start to end:
     { source (the part's id, for light made in a doubling crystal the
       crystal's), sample (the lamp's wavelength number, 0 for a laser; 0 or
       1 for the two photons of a pair), lam, start, end, dir, length,
       medium ("air" or a glass), n,
       power (W), qStart and qEnd { h, v } (the reduced beam parameters,
       gauss.js), m2 { h, v }, factor { h, v } (the amplitude factors so far,
       with the Gouy phase), jones (the path's Jones matrix so far), opl and
       group (the phase and group paths so far, m), parent (the segment it
       came from, −1 for light that begins there), depth, rounds (true: part of
       light that goes round and round), aperture (the last hard aperture
       it passed, or null), sourceKind, J0 (the light its source sent out),
       swaps, shadows, lit (below), parted (pieceOf), face, finish { kind, partId, share, outline, face, spot } }
   face, finish.face: the normal { x, y } of the face the light starts from
   and lands on, null where there is none (the drawing ends its beams there).
   spot: as much of `outline` as that face is.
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

   DOUBLING. In a doubling crystal (doubling.js) a laser beam leaves some of
   its power as a new beam of half the wavelength, which begins where the
   beam comes in (sourceKind "doubler", parent −1) and ends with it. How much
   depends on the beam's own power, so each beam counts by itself: two beams
   of one laser that meet in the crystal do not help each other, and the
   green of two beams, or of light there and back, is added as power, not as
   waves. The answer's crystals: { id: { along, made } }, the light polarized
   along each crystal's axis that went through it and the green made of it, W.

   Each HIT is light arriving on a detector or the block, as it arrives:
     { partId, detector, segment, point, offset (from the face's middle, m,
       along the face), along (the face's direction, a unit vector),
       cosIncidence, lam, source, sourceKind, sample, J0, power, qh, qv, m2,
       factor, jones, opl, group, dir, aperture, abcd, mirrored, swaps,
       shadows, lit, rounds }
   mirrored: −1 when an odd number of mirrors since that aperture has
   turned the beam's left and right round, else 1; swaps: the same since
   the source.
   abcd { h, v }: the matrices from the last aperture to here (identity
   without one), for the diffraction of stage P5. aperture: { partId, hole,
   offset, centre (the hole's centre across the beam, along h), share,
   radius, length, open (a slit's, or each of two slits', [from, to] across
   the beam), aside (where the arriving light's middle is across it: not 0
   when only the light beside that middle falls on the hole), letter (a
   slide's boxes across the beam, [{ across, up }], else null), qh, qv, wh, wv,
   m2h, m2v, fh, fv (the beam as it arrived, q as of a beam with M² = 1),
   fitted { qh, qv, m2h, m2v } (the beam that goes on), edges (later openings
   that cut less of the light than this hole, after a slide all of them:
   { h, v (the matrices to there), centre, half, up, share, boxes (of a slit
   or a slide) }) }.

   Limits (doc §7): at most 64 interactions on one path (flags.limited),
   2000 segments in all (flags.truncated); light below 10⁻⁶ of its
   source's power is not followed. flags.leavesTable and flags.intoLaser
   (the ids of the lasers hit) are for the page's safety note.

   ROUND AND ROUND. Light between two partly reflecting mirrors makes many
   more rounds than that, and all of them count. When a beam comes back to
   the face it left, the same way, rounds.js adds up all its rounds to come
   and gives a few beams that stand for them; each is followed for one round
   (`lap`). So such a segment's power alone means little: detect.js adds them
   up as waves. Where rounds.js cannot do it (a curved mirror, a lens or a
   wave plate between the mirrors) laser light is followed for up to 512
   interactions, and fades out before that if it is still strong (goDeeper).
   lasers.js works out a laser's own light another way, so none of this is
   used for it (options.ends), nor for a round through a pumped rod.

   BESIDE THE MIDDLE. A beam is more than its central ray. The ray finds the
   parts straight ahead; a part that stands in the beam beside it, or whose
   opening does while the ray falls on its metal, still gets the light that
   falls on it: a detector the beam as it is, an optic the piece of it on its
   opening, a beam of its own from there (partBeside, meetBeside). Where a
   wide beam meets a part, rays across it (windowsOf) find the stretches that
   get through its optic, each by one way: so a cube turned by 30° sends a
   wide beam off in three directions, and its cage stops the rest, as for the
   thin beams the wide one is made of. laser-checks.js compares the two for
   every part.

   What is simple on purpose:
   - Thin parts (polarizer, wave plates, filter, one-way mirror, apertures,
     detectors) are planes; a beam passes them where its central ray crosses.
   - A beam that is cut, by a hole or by the edge of an optic's opening,
     goes on as the fitted Gaussian of doc §9, 1/w² + 1/w_fit². Behind two
     slits it is one Gaussian round both: as wide as they are apart, and
     spreading as the light of one slit does (doc §16); behind a slide one
     round its letter, the same way. Behind several holes
     the detectors show the pattern of one: of the last slit or pinhole,
     or of the hole that cut the light most when only the edge of an iris, a
     lens or a mirror came after it (cutTo); a slide's picture stays
     whatever comes after it (slide.js). The light
     outside the whole part goes on past it unchanged (the owner,
     2026-12-31: "should work for everything"; a beam that skips the part's
     faces, `skip`); what falls on the metal between stops. A part's outline
     is that of a tube round all of its walls as seen along the beam, so a
     mount met at an angle, or a laser from its side, is as wide as it really
     is. The screen's card is a rectangle instead, as wide and as high as it
     is set.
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
  var MAX_DEEP = 512;           // the same for light going round where rounds.js cannot add it up
  var CUT_OFF = 0.01;           // more amplitude than this left at MAX_DEEP fades out before it (goDeeper)
  var MAX_SEGMENTS = 2000;
  var MIN_SHARE = 1e-6;
  var FAINT = 1e-7;             // the same for light between two mirrors, whose many rounds add up
  var NO_GAP = 0.5e-3;          // m: a narrower gap in a part is only the slant of a spreading beam's rays
  var BEFORE_FACE = 1e-7;       // how far before a face light is parted (m)
  var CLIP = 1e-3;              // a part cuts a beam with more than this share outside its opening
  var DIM = 3e-3;               // of the light in the beam's middle: at 1.7 w, the edge of the beam as it is drawn
  var RAYS = 24;                // the rays across a wide beam that find a part's windows
  var WIDE_HOLE = 0.5e-3;       // m: the radius from which a later hole counts as an edge only (cutTo)
  var NEAR_GRAZING = Math.PI / 2 - 1e-6;
  var IDENTITY = [[1, 0], [0, 1]];
  var FAN = 4;                  // open()'s search: 9 beams, 2° apart
  var FAN_STEP = 2 * Math.PI / 180;
  var BESIDE = 0.02;            // m: how far beside a pencil its notes look (besideNoted)
  var BESIDE_STEP = 0.5e-3;     // and how finely: nothing on the table is thinner
  var LEAST_MADE = 1e-9;        // W: less green light than this is not followed
  var REFLECTS = ["mirror", "split", "oneway"];
  var MOST_SHADOWS = 40;        // in one beam, the biggest: light going round past a part would gather one each time

  // ----- Small helpers -----

  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function minus(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }

  // The beam parameter of a beam of radius w with a wavefront of this bend.
  function beamWith(w, bend, lam, m2) {
    return C.div(C.of(1), C.of(bend, m2 * lam / (Math.PI * w * w)));
  }

  // A beam parameter with a new radius and the same wavefront (in air).
  function narrowed(q, lam, m2, w) {
    return beamWith(w, G.describe({ q: q, lam: lam, m2: m2, n: 1 }).curvature, lam, m2);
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
        // no face is further from its middle
        size: 1.001 * Math.hypot(built.reach, Math.max(Math.abs(built.from), Math.abs(built.to))),
        x: check.finite(label, "x", part.x),
        y: check.finite(label, "y", part.y),
        c: Math.cos(angle),
        s: Math.sin(angle),
        medium: built.rodLength === null ? null : O.media.get(part.kind)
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
  // skip: the parts whose faces it passes (light going on past a lens).
  // The engine's busiest loop: it only works out distances, and the point
  // once at the end.
  function nearest(faces, origin, dir, skip) {
    var best = null;
    var least = Infinity;
    var part = null;
    var missed = false;
    for (var i = 0; i < faces.length; i++) {
      var face = faces[i];
      if (face.part !== part) {
        // The faces of a part follow each other: one look says whether the
        // ray comes near it at all.
        part = face.part;
        missed = skip.indexOf(part.id) !== -1 ||
          Math.abs(dir.x * (part.y - origin.y) - dir.y * (part.x - origin.x)) > part.size;
      }
      if (missed) continue;
      var distance = face.shape === "arc" ? toArc(face, origin, dir) : S.toSegment(origin, dir, face.a, face.b);
      if (distance < least) {
        least = distance;
        best = face;
      }
    }
    if (!best) return null;
    return { face: best, distance: least, point: { x: origin.x + least * dir.x, y: origin.y + least * dir.y } };
  }

  // How far the ray goes to a lens's or a mirror's curved face, Infinity if it misses.
  function toArc(face, origin, dir) {
    var hits = S.hitCircle(origin, dir, face.centre, face.radius);
    for (var i = 0; i < hits.length; i++) {
      var point = hits[i].point;
      var w = dot(minus(point, { x: face.part.x, y: face.part.y }), face.across);
      if (dot(minus(point, face.centre), face.vertexDir) > 0 && Math.abs(w) <= face.half) return hits[i].distance;
    }
    return Infinity;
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
      came: place.id, skip: [], aimed: null, before: null, aside: 0, cutShare: null, whole: null, launch: null, cuts: null,
      last: null, left: null, lap: null, faint: false, rounds: false, deep: false, fades: false
    };
  }

  // The beams every source sends out.
  function sourcesLight(placed) {
    var light = [];
    placed.forEach(function (place) {
      var emitter = place.built.emitter;
      if (!emitter) return;
      var beams = O.sources.beamsOf(place.kind, place.built.settings);
      var total = 0;
      beams.forEach(function (b) { total += b.power; });
      beams.forEach(function (b, sample) {
        var side = b.end === "back" ? -1 : 1;
        light.push(startingBeam(place, b, sample, total, toWorld(place, side < 0 ? emitter.back : emitter), { x: side * place.c, y: side * place.s }));
      });
    });
    return light;
  }

  // The end of a rod that its light leaves by, and the frame there: along
  // (the way out) and h across it.
  function endOf(place, end) {
    var side = end === "front" ? 1 : -1;
    var along = { x: side * place.c, y: side * place.s };
    return {
      middle: toWorld(place, { u: side * (place.built.rodLength / 2 + 1e-6), w: 0 }),
      along: along, h: { x: -along.y, y: along.x }
    };
  }

  // Light out of a rod's end, `x` beside its middle and at `angle` to it.
  function fromEnd(place, end, x, angle, beam, sample, kind) {
    var at = endOf(place, end);
    var c = Math.cos(angle);
    var s = Math.sin(angle);
    var light = startingBeam(place, beam, sample, O.polar.power(beam.J),
      { x: at.middle.x + x * at.h.x, y: at.middle.y + x * at.h.y },
      { x: c * at.along.x + s * at.h.x, y: c * at.along.y + s * at.h.y });
    light.sourceKind = kind;
    return light;
  }

  // A rod's own light out of one of its ends (doc §14): its laser
  // light, a beam as lasers.js gives it, and its glow, which spreads a
  // little. Each
  // end's light, and the glow, counts as a wavelength sample of its own, so
  // they are not added up as waves (the glow's two not next to each other:
  // they are not neighbouring colours, detect.js sliceWidth).
  var ROD_SAMPLES = { front: 0, back: 1, frontGlow: 3, backGlow: 5 };

  function laserLight(place, end, beam) {
    var light = fromEnd(place, end, beam.x, beam.angle, {
      lam: beam.lam, w0h: beam.wh, w0v: beam.wv, m2h: 1, m2v: 1, J: beam.J
    }, ROD_SAMPLES[end], place.kind);
    light.qh = beamWith(beam.wh, beam.bendH, beam.lam, 1);
    light.qv = beamWith(beam.wv, beam.bendV, beam.lam, 1);
    return light;
  }

  function glowLight(place, end, power, spot) {
    var J = [[C.of(0), C.of(0)], [C.of(0), C.of(power)]];
    return fromEnd(place, end, 0, 0, glowBeam(place, spot, O.pumping.GLOW.spread, J), ROD_SAMPLES[end + "Glow"], place.kind + "Glow");
  }

  // The rod's light from a spot of this 1/e² radius that spreads by this
  // angle, or by more: light cannot spread less than its waves make it.
  function glowBeam(place, spot, spread, J) {
    var lam = place.medium.lam;
    var m2 = Math.max(1, Math.PI * spot * spread / lam);
    return { lam: lam, w0h: spot, w0v: spot, m2h: m2, m2v: m2, J: J };
  }

  function rodAt(where, placed, id) {
    var rod = placed.filter(function (place) { return place.id === id && place.medium; })[0];
    if (!rod) check.fail(where, "id must be a laser medium's on the table, got " + check.describe(id) + ".");
    return rod;
  }

  // ----- The run -----

  function run(params) {
    var where = "OpticsEngine.trace.run";
    check.params(where, params, ["parts", "bounds", "rods"]);
    var placed = readParts(where, params.parts);
    var bounds = readBounds(where, params.bounds);
    var light = sourcesLight(placed);
    var gains = {};
    (params.rods || []).forEach(function (one) {
      check.params(where + " (rods)", one, ["id", "gain", "spot", "glow", "front", "back"]);
      var rod = rodAt(where, placed, one.id);
      gains[one.id] = check.finite(where, "gain", one.gain);
      var glow = check.atLeast(where, "glow", one.glow, 0);
      var spot = check.positive(where, "spot", one.spot);
      ["front", "back"].forEach(function (end) {
        if (one[end]) light.push(laserLight(rod, end, one[end]));
        if (glow > 0) light.push(glowLight(rod, end, glow, spot));
      });
    });
    var found = follow(placed, bounds, light, { gains: gains });
    return { segments: found.segments, hits: found.hits, flags: found.flags, crystals: found.crystals };
  }

  // The table as lasers.js explores it, from the rods with a laser medium:
  //   rods                those on it, [{ id, kind, length }]
  //   search(id, end)     every way out of that end that comes to the end of
  //                       a rod of the same medium, found by the rod's own
  //                       glow: how the ray
  //                       must leave, [{ x, angle, path }], and `mirror`, does
  //                       anything there reflect at all
  //   pencil(id, end, launch, shares)
  //                       that ray followed, and where it comes to a rod:
  //                       [{ id, end, x, angle, swaps, h, v, cuts, jones,
  //                       opl, path }]
  // x: beside the middle of the rod's end (m); angle: to the rod's axis
  // (rad); both seen the way the light goes, x along h. h, v: the matrices
  // (gauss.js) from the one end to the other; swaps: −1 when the mirrors on
  // the way have changed left and right; cuts: the openings on the way
  // (noted), path: a name for the way it took; shares: what doubling
  // crystals take on the way (follow), left out: nothing.
  function open(params) {
    var where = "OpticsEngine.trace.open";
    check.params(where, params, ["parts", "bounds"]);
    var placed = readParts(where, params.parts);
    var bounds = readBounds(where, params.bounds);

    function start(light, launch) {
      return Object.assign(light, { whole: { h: IDENTITY, v: IDENTITY }, launch: launch, path: "" });
    }

    function search(id, end) {
      var rod = rodAt(where, placed, id);
      var launches = [];
      var mirror = false;
      // A fan of beams, in every direction that light can run along the rod
      // in from end to end.
      for (var step = -FAN; step <= FAN; step++) {
        var angle = step * FAN_STEP;
        var light = start(fromEnd(rod, end, 0, angle, glowBeam(rod, rod.medium.radius, FAN_STEP, C.identity()), 0, rod.kind + "Glow"), { x: 0, angle: angle });
        var found = follow(placed, bounds, [light], { ends: rod.kind });
        found.arrivals.forEach(function (one) {
          launches.push({ x: one.beam.launch.x, angle: one.beam.launch.angle, path: one.beam.path, fan: step });
          // Some of it was stopped on the way: where the middle is in that
          // shadow, light beside it may still get through.
          if (!one.beam.shadows.length) return;
          [-0.75, -0.4, 0.4, 0.75].forEach(function (part) {
            launches.push({ x: part * rod.medium.radius, angle: one.beam.launch.angle, path: one.beam.path + " " + part, fan: step });
          });
        });
        mirror = mirror || found.segments.some(meetsMirror);
      }
      return { launches: launches, mirror: mirror };
    }

    function meetsMirror(segment) {
      return placed.some(function (place) {
        return place.id === segment.finish.partId && place.built.faces.some(function (face) { return REFLECTS.indexOf(face.type) !== -1; });
      });
    }

    function pencil(id, end, launch, shares) {
      var from = rodAt(where, placed, id);
      var light = start(fromEnd(from, end, launch.x, launch.angle, {
        lam: from.medium.lam, w0h: 1e-3, w0v: 1e-3, m2h: 1, m2v: 1, J: C.identity()
      }, 0, from.kind), launch);
      light.cuts = [];
      return follow(placed, bounds, [light], { ends: from.kind, pencil: true, placed: placed, shares: shares }).arrivals.map(function (one) {
        var rod = one.face.part;
        var enters = one.face.rodEnd;
        // The way in is the way out of the rod's other end.
        var at = endOf(rod, enters === "front" ? "back" : "front");
        return {
          id: rod.id, end: enters,
          x: dot(minus(one.beam.origin, one.face.mid), at.h),
          angle: Math.asin(Math.max(-1, Math.min(1, dot(one.beam.dir, at.h)))),
          swaps: one.beam.swaps, h: one.beam.whole.h, v: one.beam.whole.v,
          cuts: one.beam.cuts, jones: one.beam.jones, opl: one.beam.opl, path: one.beam.path
        };
      });
    }

    return {
      rods: placed.filter(function (place) { return place.medium; }).map(function (place) {
        return { id: place.id, kind: place.kind, length: place.built.rodLength };
      }),
      search: search,
      pencil: pencil
    };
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
    var own = segments.filter(function (segment) {
      return segment.source === params.id && O.media.KINDS.indexOf(segment.sourceKind) !== -1;
    });
    function ends(segment) { return segment.finish.kind !== "optic" && segment.finish.kind !== "into-rod"; }
    // Rounds between two mirrors stand for one another (rounds.js): only
    // added up as waves are they the light that is there.
    if (own.some(function (segment) { return segment.rounds; })) {
      return O.detect.beams({ segments: own }).reduce(function (out, one) {
        var finish = own[one.index].finish;
        return ends(own[one.index]) ? out + one.power * finish.share : out;
      }, 0);
    }
    return segments.reduce(function (out, segment, i) {
      return own.indexOf(segment) !== -1 && ends(segment) ? out + segment.power - wentOn[i] : out;
    }, 0);
  }

  // Every beam in the list followed until it ends: { segments, hits, flags,
  // arrivals }, arrivals the rods' own light at the end of a rod, [{ beam,
  // face }]. options:
  //   gains   { a rod's id: its gain }; one that is left out is not pumped
  //   ends    a medium's kind: light stops at every rod of it (open)
  //   shares  { a doubling crystal's id: the share of the light along its axis
  //           that turns green }; without it the crystals work it out from
  //           each beam's power
  //   pencil  true: only the beams' central rays, whole through everything
  //           they meet, with each opening on the way noted (open)
  function follow(placed, bounds, queue, options) {
    var faces = placeFaces(placed);
    var pencil = !!options.pencil;

    var indexCache = {};
    // The rods by id: how light along each gets weaker or stronger.
    var rods = {};
    placed.forEach(function (place) {
      if (!place.medium) return;
      var gain = options.gains && options.gains[place.id];
      if (gain === undefined) gain = O.media.unpumped({ kind: place.kind, length: place.built.rodLength });
      rods[place.id] = { kind: place.kind, length: place.built.rodLength, gain: gain };
    });

    // The parts whose inside turns the polarization, by id.
    var turners = {};
    placed.forEach(function (place) {
      if (place.built.filling) turners[place.id] = place;
    });

    // partId: the part it is in (each rod has a gain of its own, each tube
    // of sugar water its own sugar). dir: the light's way, which counts for
    // the calcite's extraordinary ray.
    function index(medium, lam, partId, dir) {
      if (medium === "air") return { n: 1, ng: 1, alpha: null };
      var rod = rods[partId];
      var turner = turners[partId];
      if (medium === "calciteE") {
        var ray = O.calcite.along({ lam: lam, dir: dir, axis: turnToWorld(turner, turner.built.filling.optic) });
        return { n: ray.n, ng: ray.ng, h: ray.h, v: ray.v, alpha: null };
      }
      var key = medium + ":" + lam + (rod || turner ? ":" + partId : "");
      if (!indexCache[key]) {
        var more = turner ? turner.built.filling.moreIndex : 0;
        indexCache[key] = {
          n: O.glass.index({ glass: medium, lam: lam }) + more,
          ng: O.glass.groupIndex({ glass: medium, lam: lam }) + more,
          alpha: rod ? O.media.along({ kind: rod.kind, lam: lam, gain: rod.gain, length: rod.length }) : null
        };
      }
      return indexCache[key];
    }

    // How far a beam's polarization has turned after this way inside a part,
    // rad from h towards v, both as the beam itself sees them. Sugar turns
    // light the same way round wherever it goes. A magnet's turn belongs to
    // its field: light with the field and light against it see it from
    // opposite sides, and only the way along the field counts.
    function turned(beam, length) {
      var place = turners[beam.came];
      if (!place || beam.medium === "air") return 0;
      var filling = place.built.filling;
      if (!filling.turn && !filling.alongTurn) return 0;
      if (filling.turn) return filling.turn(beam.lam) * length;
      return filling.alongTurn(beam.lam) * length * dot(beam.dir, { x: place.c, y: place.s });
    }

    // A beam that has gone this way through a doubling crystal: what it does
    // to the beam's polarization, and the green beam it leaves (or null).
    var made = 0;
    function doubled(beam, length) {
      var place = turners[beam.came];
      if (!place || beam.medium === "air" || place.built.filling.doubles === undefined) return null;
      var along = dot(beam.dir, { x: place.c, y: place.s });
      var theta = along >= 0 ? place.built.filling.doubles : Math.PI - place.built.filling.doubles;
      var c = Math.cos(theta);
      var s = Math.sin(theta);
      var J = P.transform(beam.jones, beam.J0);
      var power = Math.max(0, c * c * J[0][0].re + s * s * J[1][1].re + 2 * c * s * J[0][1].re);
      var share = 0;
      if (options.shares) share = options.shares[place.id] || 0;
      else if (!options.ends) {
        share = O.doubling.share({
          lam: beam.lam, power: power / beam.lit, length: length, angle: Math.acos(Math.min(1, Math.abs(along))),
          qh: beam.qh, qv: beam.qv, m2h: beam.m2h, m2v: beam.m2v
        });
        if (share > 0) crystals[place.id].along += power;
        if (share * power < LEAST_MADE) share = 0;
      }
      // Light along the axis falls behind light across it, as in a thick
      // wave plate.
      var through = C.matMul(C.rotation(theta), C.matMul(
        C.diag(C.scale(C.expi(O.doubling.retardance({ lam: beam.lam, length: length })), Math.sqrt(1 - share)), C.of(1)), C.rotation(-theta)));
      if (options.shares || share === 0) return { through: through, green: null };
      crystals[place.id].made += share * power;
      // Green light has twice the infrared's phase: the same way in m. Each
      // green beam counts as a colour of its own, never the next one's
      // neighbour (as a rod's light does).
      var green = Object.assign({}, beam, {
        source: place.id, sourceKind: "doubler", sample: 2 * made, lam: beam.lam / 2, sourcePower: share * power,
        J0: [[C.of(share * power * c * c), C.of(share * power * c * s)], [C.of(share * power * c * s), C.of(share * power * s * s)]],
        jones: C.identity(), fh: C.of(1), fv: C.of(1), parent: -1,
        aperture: null, abcd: null, mirrored: 1, swaps: 1, shadows: [], lit: 1, whole: null, launch: null
      });
      made += 1;
      return { through: through, green: green };
    }

    var crystals = {};
    placed.forEach(function (place) {
      if (place.kind === "doubler") crystals[place.id] = { along: 0, made: 0 };
    });
    var segments = [];
    var hits = [];
    var flags = { leavesTable: false, intoLaser: [], truncated: false, limited: false };
    var arrivals = [];

    // A beam that leaves a face: does it go round and round (rounds.js)? Then
    // all its rounds are added up, and the few beams that stand for them are
    // followed for one round each. Is this child still to be followed itself?
    function roundAndRound(child, beam, left) {
      // The piece of a beam on an optic beside its middle (throughWindows)
      // has not been through that optic yet.
      if (child.aimed) return true;
      child.last = beam;
      child.left = left;
      if (beam.lap) {
        var way = beam.lap[0];
        var onIt = left === way.face && child.medium === way.medium && !child.skip.length && dot(child.dir, way.dir) > 1 - 1e-9;
        child.lap = onIt && beam.lap.length > 1 ? beam.lap.slice(1) : null;
        // Its round is done: the next one has a beam of its own.
        return !(onIt && beam.lap.length === 1);
      }
      var round = O.rounds.find(child);
      if (!round) return true;
      var laser = O.sources.spectrumOf(child.sourceKind).kind === "line";
      // A round through a laser medium or a crystal depends on its power.
      var steady = round.every(function (one) { return one.medium === "air" || !turners[one.came] && !rods[one.came]; });
      var all = steady ? O.rounds.follow({
        round: round,
        index: function (one) { return index(one.medium, one.lam, one.came, one.dir); },
        inStep: function (path) { return laser ? null : O.detect.stepAfter(child.sourceKind, path, child.lam); }
      }) : null;
      if (!all) {
        if (laser && steady) goDeeper(child, round, beam.depth + 1);
        return true;
      }
      (all.goesOn ? all.beams.concat(all.goesOn) : all.beams).forEach(function (one) {
        one.depth = beam.depth + 1;
        one.faint = true;
        one.rounds = true;
        queue.push(one);
      });
      return false;
    }

    // Laser light that goes round where rounds.js cannot add it up (a curved
    // mirror, a wave plate between the mirrors) is followed for more rounds
    // than other light. If too much would still be left at the end, the
    // rounds fade out evenly, the n-th of N at 1 − n/N of its amplitude.
    // Broken off at once, they could send out more light than came in; faded
    // like this they do not (Fejér's way of ending such a sum; doc §7).
    function goDeeper(child, round, depth) {
      var steps = round.length - 1;
      child.rounds = true;
      if (!child.deep) {
        var size = Math.sqrt(powerOf(child) / powerOf(round[0]));
        // Gone long before the end, or never.
        if (size > 0.9999 || Math.pow(size, (MAX_DEPTH - depth) / steps) < CUT_OFF) return;
        child.deep = true;
        child.fades = Math.pow(size, (MAX_DEEP - depth) / steps) > CUT_OFF;
      }
      if (!child.fades) return;
      var left = Math.floor((MAX_DEEP - depth) / steps);
      child.jones = C.matScale(child.jones, C.of(left / (left + 1)));
    }

    while (queue.length) {
      if (segments.length >= MAX_SEGMENTS) {
        flags.truncated = true;
        break;
      }
      var beam = queue.shift();
      var hit = nearest(faces, beam.origin, beam.dir, beam.skip);
      var length = hit ? hit.distance : toEdge(bounds, beam.origin, beam.dir);
      // A part beside the beam's middle, before that: its light ends there.
      var beside = pencil ? null : partBeside(beam, placed, hit, length);
      // Just before the next face: light that started on it would miss it.
      if (beside) length = Math.min(Math.max(0, length - BEFORE_FACE), beside.drawnTo);
      var medium = index(beam.medium, beam.lam, beam.came, beam.dir);
      // The calcite's extraordinary ray spreads in its own way on each axis.
      var spaceH = G.space({ length: length, n: medium.h || medium.n });
      var spaceV = G.space({ length: length, n: medium.v || medium.n });
      var stepH = G.propagate(beam.qh, spaceH);
      var stepV = G.propagate(beam.qv, spaceV);
      var end = hit && !beside ? hit.point : { x: beam.origin.x + length * beam.dir.x, y: beam.origin.y + length * beam.dir.y };
      var record = {
        source: beam.source, sourceKind: beam.sourceKind, sample: beam.sample, lam: beam.lam, J0: beam.J0,
        swaps: beam.swaps, shadows: beam.shadows, lit: beam.lit, parted: beam.parted || [],
        start: beam.origin, end: end, dir: beam.dir, length: length,
        medium: beam.medium, n: medium.n,
        power: P.power(P.transform(beam.jones, beam.J0)),
        qStart: { h: beam.qh, v: beam.qv }, qEnd: { h: stepH.q, v: stepV.q },
        m2: { h: beam.m2h, v: beam.m2v },
        factor: { h: beam.fh, v: beam.fv },
        jones: beam.jones, opl: beam.opl, group: beam.group,
        parent: beam.parent, depth: beam.depth, rounds: beam.rounds, aperture: beam.aperture,
        face: beam.face || null,
        finish: { kind: "leaves", partId: null, share: 1, outline: null, face: null, spot: null }
      };
      var index_ = segments.length;
      segments.push(record);
      if (!hit && !beside) {
        flags.leavesTable = true;
        continue;
      }
      // The light as it arrives on the face.
      var arrived = Object.assign({}, beam, {
        origin: end,
        qh: stepH.q, qv: stepV.q,
        fh: C.mul(beam.fh, stepH.factor), fv: C.mul(beam.fv, stepV.factor),
        opl: beam.opl + medium.n * length,
        group: beam.group + medium.ng * length,
        abcd: beam.abcd ? { h: G.multiply(spaceH, beam.abcd.h), v: G.multiply(spaceV, beam.abcd.v) } : null,
        whole: beam.whole ? { h: G.multiply(spaceH, beam.whole.h), v: G.multiply(spaceV, beam.whole.v) } : null,
        shadows: carried(beam.shadows, { h: beam.qh, v: beam.qv }, spaceH, spaceV),
        pieceLength: length, parent: index_
      });
      // A rod has absorbed some of it on the way, or made it stronger.
      if (medium.alpha) {
        arrived.jones = C.matMul(C.diag(C.of(Math.exp(-medium.alpha.h * length / 2)), C.of(Math.exp(-medium.alpha.v * length / 2))), beam.jones);
      }
      var turn = turned(beam, length);
      if (turn) arrived.jones = C.matMul(C.rotation(turn), beam.jones);
      var crystal = doubled(beam, length);
      if (crystal) {
        arrived.jones = C.matMul(crystal.through, beam.jones);
        if (crystal.green) queue.push(crystal.green);
      }
      record.finish = { kind: "optic", partId: (beside ? beside.place : hit.face.part).id, share: 1, outline: null, spot: null,
        face: hit && !beside ? normalAt(hit.face, hit.point) : null };
      var left = hit && !beside ? hit.face : null;
      if (!pencil && !beside && middleOnMetal(arrived, hit)) beside = { place: hit.face.part };
      var children = beside
        ? meetBeside(arrived, beside.place, record, hits, flags, index)
        : interact(arrived, hit, record, hits, flags, index, options, arrivals);
      children.forEach(function (child, number) {
        child.depth = beam.depth + 1;
        // A piece of light beside the beam's middle begins elsewhere.
        child.face = Math.hypot(child.origin.x - end.x, child.origin.y - end.y) < 1e-9 ? record.finish.face : null;
        if (child.whole) child.path = beam.path + "/" + record.finish.partId + "." + number;
        var goesOn = options.ends || roundAndRound(child, beam, left);
        // What leaves with the first round belongs to it.
        if (!goesOn || child.rounds && !beam.rounds) {
          children.forEach(function (one) {
            one.rounds = true;
            one.faint = one.faint || !goesOn || child.deep;
          });
        }
        if (!goesOn) return;
        if (child.depth > (child.deep ? MAX_DEEP : MAX_DEPTH)) {
          flags.limited = true;
          return;
        }
        var power = powerOf(child);
        if (power < (child.faint ? FAINT : MIN_SHARE) * child.sourcePower) return;
        queue.push(child);
      });
      if (!children.length && record.finish.kind === "optic") record.finish.kind = "stopped";
    }

    return { segments: segments, hits: hits, flags: flags, arrivals: arrivals, crystals: crystals };
  }

  // ----- What each face does -----

  // A new beam from the arrived one: a new direction, medium, beam
  // parameters (through the face's matrices) and Jones matrix.
  function onward(arrived, change) {
    var child = Object.assign({}, arrived, { skip: [], aimed: null }, change);
    if (change.matrices) {
      var h = G.propagate(arrived.qh, change.matrices.h);
      var v = G.propagate(arrived.qv, change.matrices.v);
      child.qh = h.q;
      child.qv = v.q;
      child.fh = C.mul(arrived.fh, h.factor);
      child.fv = C.mul(arrived.fv, v.factor);
      child.shadows = carried(child.shadows, { h: arrived.qh, v: arrived.qv }, change.matrices.h, change.matrices.v);
      if (arrived.abcd) {
        child.abcd = { h: G.multiply(change.matrices.h, arrived.abcd.h), v: G.multiply(change.matrices.v, arrived.abcd.v) };
      }
      if (arrived.whole) {
        child.whole = { h: G.multiply(change.matrices.h, arrived.whole.h), v: G.multiply(change.matrices.v, arrived.whole.v) };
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
      shadows: arrived.shadows.map(mirroredShadow)
    }, change));
  }

  // A shadow seen in a mirror: left is right.
  function mirroredShadow(shadow) {
    return Object.assign({}, shadow, {
      centre: -shadow.centre, from: Object.assign({}, shadow.from, { mirrored: -shadow.from.mirrored })
    });
  }

  // The shadows after a step with the matrices h across and v up: in units of
  // the beam's width they stay as they are, except that rays that have crossed
  // the axis (past a focus) have changed sides. Their waves go on (shadow.js).
  function carried(shadows, q, h, v) {
    if (!shadows.length) return shadows;
    function side(m, one) { return m[0][0] + m[0][1] * C.div(C.of(1), one).re < 0 ? -1 : 1; }
    return shadows.map(function (shadow) {
      return Object.assign({}, shadow, {
        centre: side(h, q.h) * shadow.centre, rise: side(v, q.v) * shadow.rise,
        from: Object.assign({}, shadow.from, { h: G.multiply(h, shadow.from.h), v: G.multiply(v, shadow.from.v) })
      });
    });
  }

  // The same for a segment of the trace, z (m) from its start: what is drawn
  // (ui/light.js) has its shadows too.
  function shadowsAlong(params) {
    var segment = params.segment;
    var space = [[1, params.z / segment.n], [0, 1]];
    return carried(segment.shadows, segment.qStart, space, space);
  }

  // The light behind a part whose outline (m, across the beam and up, `deeper`
  // than where the light met it) takes `onPart` of the whole Gaussian, wh and
  // wv its radii there: { shadows, lit }. Of too many shadows the one that
  // takes the least light the others leave is forgotten, whichever part it is
  // of: never just the newest, or the last of many parts would let light through.
  function inShadowOf(arrived, outline, wh, wv, onPart, deeper) {
    var shadows = arrived.shadows.concat(Object.assign(inUnits(outline, wh, wv), {
      from: O.shadow.castBy(arrived, outline, { h: wh, v: wv }, deeper)
    }));
    var lit = arrived.lit - onPart;
    if (shadows.length > MOST_SHADOWS) {
      var alone = shadows.map(function (one) {
        return G.shareInShadow(one, wh, wv, shadows.filter(function (other) { return other !== one; }));
      });
      var least = alone.indexOf(Math.min.apply(null, alone));
      shadows.splice(least, 1);
      lit += alone[least];
    }
    return { shadows: shadows, lit: lit };
  }

  // The share of the whole Gaussian's light that is in an opening: a tube seen
  // from its side or end, or a rectangle (gauss.shareOnTube, shareInBox),
  // without what is in shadow. A shadow's edge is not sharp (shadow.js).
  function onTube(arrived, a, middle, cos, offset, wh, wv) {
    var soft = softShadows(arrived, wh, wv, { tube: { a: a, middle: middle, cos: cos, offset: offset } });
    if (soft) return O.shadow.share(soft);
    return G.shareOnTube(a, middle, cos, offset, wh, wv, arrived.shadows);
  }

  function inBox(arrived, half, halfUp, offset, wh, wv, offsetUp) {
    var soft = softShadows(arrived, wh, wv, { box: { half: half, halfUp: halfUp, offset: offset, offsetUp: offsetUp || 0 } });
    if (soft) return O.shadow.share(soft);
    return G.shareInBox(half, halfUp, offset, wh, wv, arrived.shadows, offsetUp);
  }

  // What shadow.share needs for this opening ({ tube } or { box }), or null
  // where the plain shadow does.
  function softShadows(arrived, wh, wv, opening) {
    if (!arrived.shadows.length) return null;
    var found = {
      shadows: arrived.shadows, w: { h: wh, v: wv },
      waves: O.shadow.inStep(arrived.sourceKind, Math.max(arrived.m2h, arrived.m2v))
    };
    if (!O.shadow.isSoft(found)) return null;
    Object.assign(found, opening);
    return O.shadow.isAtEdge(found) ? found : null;
  }

  function powerOf(beam) {
    return P.power(P.transform(beam.jones, beam.J0));
  }

  function scalar(k) {
    return C.diag(C.of(k), C.of(k));
  }

  // A beam on a part's face: what the face does, and, for light coming
  // from elsewhere, the cut to its clear opening and the light that goes
  // on past the part. Every beam a part sends on knows it came from it.
  function interact(arrived, hit, record, hits, flags, index, options, arrivals) {
    var place = hit.face.part;
    // Light aimed at this part (meetBeside) is what fell on it already.
    // So is a round between two mirrors on its way (rounds.js).
    var onLap = arrived.lap && arrived.lap[0].face === hit.face;
    var fresh = arrived.came !== place.id && arrived.aimed !== place.id && !onLap;
    var outline = outlineOf(arrived, place);
    record.finish.outline = { centre: outline.centre, across: outline.middle + outline.cos * outline.radius, up: outline.radius };
    record.finish.spot = spotOn(arrived, hit.face, record.finish.outline);
    var parted = null;
    var children = [];
    if (hit.face.rodEnd && arrived.medium === "air" && (options.ends || arrived.sourceKind) === place.kind) {
      record.finish.kind = "into-rod";
      arrivals.push({ beam: arrived, face: hit.face });
    } else if (options.pencil) {
      children = act(noted(besideNoted(arrived, hit, options.placed), hit), hit, record, hits, flags, index);
      children.forEach(function (child) { child.left = hit.face; });
    } else if (fresh && arrived.medium === "air" && (hit.face.clear || hit.face.type === "aperture")) {
      parted = throughWindows(arrived, place, index);
      children = parted.beside;
      if (parted.middle) children = children.concat(act(parted.middle, hit, record, hits, flags, index));
    } else {
      children = act(arrived, hit, record, hits, flags, index);
    }
    children.forEach(function (child) { child.came = place.id; });
    if (parted) {
      children.forEach(function (child) { if (parted.beside.indexOf(child) === -1) pieceOf(child, arrived, "middle"); });
      children = children.concat(parted.gaps);
    }
    var past = fresh && !options.pencil ? pastPart(arrived, place, outline, record, parted ? parted.taken : 0) : null;
    if (past) children.push(past);
    return children;
  }

  // A part has cut the arrived light into pieces beside one another: through
  // its opening, past it, through a gap. Each remembers which piece it is:
  // two of them never have light in the same place (detect.js, litByBoth).
  function pieceOf(child, arrived, name) {
    child.parted = (arrived.parted || []).concat(arrived.parent + ":" + name);
    return child;
  }

  // As much of the part's outline as the face is where the light lands: its
  // spot is no bigger (a slanting one showed in the air beside a thick part).
  function spotOn(arrived, face, outline) {
    if (face.shape === "arc") return outline;
    var ends = endsAcross(arrived, face);
    return { centre: (ends.from + ends.to) / 2, across: (ends.to - ends.from) / 2, up: Math.min(outline.up, face.high || face.clear || outline.up) };
  }

  // A part as the beam sees it (gauss.shareOnTube): from the front a disc of
  // its reach, from its side a rectangle as long as its walls are, seen along
  // the beam. centre: where its middle is across the beam (along h); middle
  // and cos: the straight part's half length, and how round its two ends are.
  // A rectangular part (the screen) is a rectangle from every side: no round
  // ends, its own height. A ball is a disc from every side.
  function outlineOf(arrived, place) {
    if (place.built.ball) return { centre: across(arrived, place), radius: place.built.reach, middle: 0, cos: 1 };
    var from = Infinity;
    var to = -Infinity;
    cornersOf(place).forEach(function (corner) {
      var aside = across(arrived, corner);
      from = Math.min(from, aside);
      to = Math.max(to, aside);
    });
    var half = (to - from) / 2;
    var centre = (to + from) / 2;
    if (place.built.halfHeight !== null) {
      return { centre: centre, radius: place.built.halfHeight, middle: half, cos: 0 };
    }
    var cos = Math.min(Math.abs(arrived.dir.x * place.c + arrived.dir.y * place.s), half / place.built.reach);
    return { centre: centre, radius: place.built.reach, middle: half - cos * place.built.reach, cos: cos };
  }

  // The ends of all of a part's walls and flat faces, on the table; for a
  // curved face its middle, and the edges of its opening (a disc
  // round the part's middle).
  function cornersOf(place) {
    if (!place.corners) {
      place.corners = [];
      facesAt(place).forEach(function (face) {
        if (face.shape === "arc") {
          place.corners.push(toWorld(place, face.vertex), toWorld(place, { u: 0, w: face.half }), toWorld(place, { u: 0, w: -face.half }));
        } else {
          place.corners.push(face.a, face.b);
        }
      });
    }
    return place.corners;
  }

  // The light outside a part's outline: it goes on past the part as it
  // came, with the part's shadow in it. null when all but CLIP of the beam
  // is on the part. taken: the share of it that gets through the part.
  function pastPart(arrived, place, outline, record, taken) {
    var lam = arrived.lam;
    // A ball is widest in its middle, any other part where the light meets it.
    var deeper = place.built.ball ? dot(minus(toWorld(place, { u: 0, w: 0 }), arrived.origin), arrived.dir) : 0;
    var wh = radiusAfter(arrived.qh, deeper, lam, arrived.m2h);
    var wv = radiusAfter(arrived.qv, deeper, lam, arrived.m2v);
    // All of it well inside the outline: nothing goes past. (Of a part made of
    // several solids, some may go between them.)
    var room = Math.min(outline.radius, outline.middle + outline.cos * outline.radius) - Math.abs(outline.centre);
    if (!place.built.solids.body && room > 2.8 * Math.max(wh, wv)) return null;
    var fallsOn = solidsInLight(arrived, place, outline, { h: wh, v: wv }, deeper);
    var outside = 1 - fallsOn.reduce(function (sum, one) { return sum + one.share; }, 0) / arrived.lit;
    // (The shares are added up each in its own way: never more than all.)
    outside = Math.min(outside, 1 - taken);
    if (outside < CLIP) return null;
    record.finish.share = 1 - outside;
    var change = { through: scalar(Math.sqrt(outside)), skip: arrived.skip.concat(place.id) };
    fallsOn.forEach(function (one) {
      var before = change.shadows ? Object.assign({}, arrived, { shadows: change.shadows, lit: change.lit }) : arrived;
      Object.assign(change, inShadowOf(before, one.outline, one.w.h, one.w.v, one.share, one.deeper));
    });
    return pieceOf(onward(arrived, change), arrived, "past");
  }

  // The part's solids (outlines.js) that some of the light falls on: [{ outline,
  // w, deeper, share }]: as the light sees each, the beam's radii there, how
  // deep it stands behind the place where the light met the part, and the
  // share of the whole Gaussian's light on it, outside the others and earlier
  // shadows. The first is the part's own outline, or its body's solids.
  function solidsInLight(arrived, place, outline, w, deeper) {
    var shadows = arrived.shadows;
    var found = [];
    function add(seen, there, depth, share) {
      // Too little to matter; but the body itself always counts.
      if (tooLittle(share, seen, there.h, there.v) && (found.length || place.built.solids.body)) return;
      shadows = shadows.concat(inUnits(seen, there.h, there.v));
      found.push({ outline: seen, w: there, deeper: depth, share: share });
    }
    var solids = place.built.solids.rest;
    if (place.built.solids.body) {
      solids = place.built.solids.body.concat(solids);
    } else {
      add({ centre: outline.centre, middle: outline.middle, round: outline.cos * outline.radius, up: outline.radius, rise: 0 }, w, deeper,
        onTube(arrived, outline.radius, outline.middle, outline.cos, outline.centre, w.h, w.v));
    }
    var toPart = minus({ x: place.x, y: place.y }, arrived.origin);
    var depth = dot(toPart, arrived.dir);
    var aside = across(arrived, place);
    var angle = Math.atan2(arrived.dir.y, arrived.dir.x) - Math.atan2(place.s, place.c);
    solids.forEach(function (solid) {
      var seen = O.outlines.seen({ solid: solid, angle: angle });
      seen.centre += aside;
      // The light falls on its near end, unless it narrows on its way. But
      // one above or below the light's middle shows its whole depth: as the
      // light spreads, its far end is less far from the middle.
      var ends = [seen.near, seen.far].map(function (one) {
        return { at: depth + one, h: radiusAfter(arrived.qh, depth + one, arrived.lam, arrived.m2h), v: radiusAfter(arrived.qv, depth + one, arrived.lam, arrived.m2v) };
      }).sort(function (a, b) { return a.h * a.v - b.h * b.v; });
      var there = ends[0];
      var k = ends[0].v / ends[1].v;
      var top = Math.max(seen.rise + seen.up, k * (seen.rise + seen.up));
      var bottom = Math.min(seen.rise - seen.up, k * (seen.rise - seen.up));
      if (seen.rise) Object.assign(seen, { rise: (top + bottom) / 2, up: (top - bottom) / 2 });
      // Far above or below the light: most beams are narrow.
      if (Math.abs(seen.rise) - seen.up > 2 * there.v) return;
      add(seen, there, there.at, G.shareInShadow(inUnits(seen, there.h, there.v), there.h, there.v, shadows));
    });
    return found;
  }

  // Is this share of a beam, on an outline this big (m), too little to matter?
  // A small part in a very wide beam takes little of it, but where the light
  // is bright it gets its light and leaves its shadow like any other.
  function tooLittle(share, outline, wh, wv) {
    var fills = 8 * (outline.middle + outline.round) * outline.up / (Math.PI * wh * wv);
    return share < CLIP && share < DIM * fills;
  }

  // An outline (m) in units of the beam's own radii, as a shadow has it.
  function inUnits(outline, wh, wv) {
    return {
      centre: outline.centre / wh, middle: outline.middle / wh, round: outline.round / wh,
      up: outline.up / wv, rise: outline.rise / wv
    };
  }

  // ----- Light beside its middle -----
  //
  // A beam is more than its central ray: a part that stands in a wide beam
  // gets its light wherever it stands in it. The central ray finds what is
  // straight ahead (nearest); these find what is beside it.

  // The first part that stands in the beam's light but not in the way of
  // its central ray, nearer than `length`: { place, starts, drawnTo } or null;
  // drawnTo: how far it is to the part's corner nearest to the ray.
  function partBeside(beam, placed, hit, length) {
    if (beam.medium !== "air") return null;
    var first = null;
    placed.forEach(function (place) {
      if (place.id === beam.came || beam.skip.indexOf(place.id) !== -1) return;
      if (hit && hit.face.part === place) return;
      var middle = toWorld(place, { u: (place.built.from + place.built.to) / 2, w: 0 });
      var distance = dot(minus(middle, beam.origin), beam.dir);
      if (distance <= 0) return;
      var outline = outlineOf(beam, place);
      var half = outline.middle + outline.cos * outline.radius;
      // The nearest of it to the light's start.
      var along = Math.abs(dot(beam.dir, { x: place.c, y: place.s }));
      var deep = along * (place.built.to - place.built.from) / 2 + Math.sqrt(Math.max(0, 1 - along * along)) * place.built.reach;
      var starts = Math.max(0, distance - deep);
      if (starts >= length || (first && starts >= first.starts)) return;
      var wh = radiusAfter(beam.qh, distance, beam.lam, beam.m2h);
      if (Math.abs(outline.centre) - half > 1.6 * wh) return;      // under 10⁻³ of it
      var wv = radiusAfter(beam.qv, distance, beam.lam, beam.m2v);
      var space = [[1, distance], [0, 1]];
      var there = Object.assign({}, beam, { shadows: carried(beam.shadows, { h: beam.qh, v: beam.qv }, space, space) });
      var share = onTube(there, outline.radius, outline.middle, outline.cos, outline.centre, wh, wv) / beam.lit;
      if (tooLittle(share, { middle: outline.middle, round: outline.cos * outline.radius, up: outline.radius }, wh, wv)) return;
      // Nearly all of it goes through a gap in the part: all of it does.
      if (Math.abs(outline.centre) < half && goesBetween(beam, place, 1.5 * wh)) return;
      first = { place: place, starts: starts };
    });
    if (first) first.drawnTo = nearestCorner(beam, first.place);
    return first;
  }

  // The 1/e² radius of a beam in air this much further on (gauss.js, without
  // its checks: it is asked for every part of the table).
  function radiusAfter(q, distance, lam, m2) {
    var re = q.re + distance;
    return Math.sqrt(m2 * lam / Math.PI * (re * re + q.im * q.im) / Math.abs(q.im));
  }

  // Do all rays up to this far beside the beam's middle miss the part? (Two
  // rays at the ends are not enough: in a wide beam both went outside the
  // mirror's mount while the middle went through the slot in it.)
  function goesBetween(beam, place, aside) {
    return raysAcross(beam, place, aside).every(function (found) { return !found; });
  }

  // What ten rays side by side, as far as `aside` from the beam's middle,
  // meet of one part: each { face, … } as from nearest, or null.
  function raysAcross(beam, place, aside) {
    return [1, 0.8, 0.6, 0.4, 0.2, -0.2, -0.4, -0.6, -0.8, -1].map(function (part) {
      var by = part * aside;
      var start = { x: beam.origin.x - by * beam.dir.y, y: beam.origin.y + by * beam.dir.x };
      return nearest(facesAt(place), start, beam.dir, []);
    });
  }

  // How far along the beam the corner of a part's outline is that comes
  // nearest to the beam's middle.
  function nearestCorner(beam, place) {
    var best = null;
    cornersOf(place).forEach(function (corner) {
      var aside = Math.abs(across(beam, corner));
      var distance = dot(minus(corner, beam.origin), beam.dir);
      if (!best || aside < best.aside - 1e-6 || (aside < best.aside + 1e-6 && distance < best.distance)) {
        best = { aside: aside, distance: distance };
      }
    });
    return Math.max(0, best.distance);
  }

  // Does the beam's middle fall on a part's metal, while some of its light
  // beside the middle meets the part's optic or detector, or a gap in it?
  function middleOnMetal(arrived, hit) {
    var face = hit.face;
    if (face.type !== "stop" || face.mirrorBack || face.laserFront || arrived.medium !== "air") return false;
    if (arrived.came === face.part.id || arrived.aimed === face.part.id) return false;
    // (From before the part: its metal is not flat.)
    var back = 2 * (face.part.built.reach + face.part.built.to - face.part.built.from);
    var before = Object.assign({}, arrived, { origin: {
      x: arrived.origin.x - back * arrived.dir.x, y: arrived.origin.y - back * arrived.dir.y
    } });
    return !raysAcross(before, face.part, 1.5 * widthsOf(arrived).h).every(function (found) {
      return found && found.face.type === "stop";
    });
  }

  // The beam's 1/e² radii here, across (h) and up (v), and the bend of its
  // wavefront across.
  function widthsOf(arrived) {
    var h = G.describe({ q: arrived.qh, lam: arrived.lam, m2: arrived.m2h, n: 1 });
    var v = G.describe({ q: arrived.qv, lam: arrived.lam, m2: arrived.m2v, n: 1 });
    return { h: h.w, v: v.w, bend: h.curvature };
  }

  function facesAt(place) {
    if (!place.placed) place.placed = placeFaces([place]);
    return place.placed;
  }

  // The part's detector, if the light meets it before the part's metal.
  function detectorSeen(arrived, own) {
    var seen = null;
    own.forEach(function (face) {
      if (face.type !== "detector" && face.type !== "absorb") return;
      if (Math.abs(dot(arrived.dir, face.normal)) < 0.05) return;
      var start = { x: face.mid.x - arrived.dir.x, y: face.mid.y - arrived.dir.y };
      var first = nearest(own, start, arrived.dir, []);
      if (first && first.face === face) seen = face;
    });
    return seen;
  }

  // The light on a part beside the beam's middle, and the rest, which goes on
  // past it. A detector takes the beam as it is, its middle beside the
  // detector. An optic takes the piece of it that falls on its opening, a
  // beam of its own from there: its middle where that light's middle is,
  // going the way the light goes there.
  function meetBeside(arrived, place, record, hits, flags, index) {
    var outline = outlineOf(arrived, place);
    record.finish.outline = { centre: outline.centre, across: outline.middle + outline.cos * outline.radius, up: outline.radius };
    var own = facesAt(place);
    var children = [];
    function goingPast(taken) {
      var past = pastPart(arrived, place, outline, record, taken);
      if (past) children.push(past);
    }
    var wh = G.describe({ q: arrived.qh, lam: arrived.lam, m2: arrived.m2h, n: 1 }).w;
    var flat = detectorSeen(arrived, own);
    if (flat) {
      var distance = dot(minus(flat.mid, arrived.origin), flat.normal) / dot(arrived.dir, flat.normal);
      if (distance > -place.built.reach) {
        var space = [[1, distance], [0, 1]];
        var stepH = G.propagate(arrived.qh, space);
        var stepV = G.propagate(arrived.qv, space);
        var there = { x: arrived.origin.x + distance * arrived.dir.x, y: arrived.origin.y + distance * arrived.dir.y };
        act(Object.assign({}, arrived, {
          origin: there, qh: stepH.q, qv: stepV.q,
          fh: C.mul(arrived.fh, stepH.factor), fv: C.mul(arrived.fv, stepV.factor),
          opl: arrived.opl + distance, group: arrived.group + distance,
          abcd: arrived.abcd ? { h: G.multiply(space, arrived.abcd.h), v: G.multiply(space, arrived.abcd.v) } : null,
          shadows: carried(arrived.shadows, { h: arrived.qh, v: arrived.qv }, space, space)
        }), { face: flat, point: there }, record, hits, flags, index);
        goingPast(0);
        return children;
      }
    }
    var parted = throughWindows(arrived, place, index);
    goingPast(parted.taken);
    if (!parted.beside.length) record.finish.kind = "stopped";
    return children.concat(parted.gaps, parted.beside);
  }

  // The light of a beam on a part's optic, cut to where it gets through:
  //   middle   the light round the beam's middle, a beam that goes on along
  //            the same central ray (the beam itself when none of it is cut)
  //   beside   its other pieces, beams of their own that begin just before
  //            the part
  //   taken    the share of the beam's light in all of these
  //   gaps     its light that meets nothing there, through a gap in the part
  //            (between a cage's windows, beside a prism's glass)
  function throughWindows(arrived, place, index) {
    var w = widthsOf(arrived);
    var middle = null;
    var beside = [];
    var gaps = [];
    var taken = 0;
    var windows = windowsOf(arrived, place, w, index);
    windows.forEach(function (one) { one.share = one.face ? shareIn(arrived, place, one, w) : 0; });
    // In the last sliver of a beam, most of it in other parts' shadows, the
    // shares are only roughly right: together never more than what arrived.
    var all = windows.reduce(function (sum, one) { return sum + one.share; }, 0);
    windows.forEach(function (one) {
      if (!one.face) {
        // A gap in the part: its light goes on by itself, as wide as the gap.
        var tall = place.built.gapHeight;
        var open = inBox(arrived, (one.to - one.from) / 2, tall, (one.from + one.to) / 2, w.h, w.v) / arrived.lit;
        if (open < CLIP || one.to - one.from < NO_GAP) return;
        var slip = piece(arrived, G.part(one.from, one.to, w.h), open, tall, w.h);
        slip.skip = arrived.skip.concat(place.id);
        gaps.push(pieceOf(slip, arrived, "gap" + gaps.length));
        taken += open;
        return;
      }
      var share = one.share / Math.max(1, all);
      // (A small hole in wide light passes very little, but all there is.)
      if (share < (one.face.type === "aperture" ? MIN_SHARE : CLIP * Math.min(1, all))) return;
      taken += share;
      var round = one.from < 0 && one.to > 0 && Math.abs(one.from + one.to) < 0.5 * (one.to - one.from);
      if (one.face.type === "aperture" && one.whole && one.from < 0 && one.to > 0) {
        middle = arrived;              // aperture() cuts it
        return;
      }
      if (round && one.face.high) {
        middle = share > 1 - CLIP ? arrived : cutTo(arrived, share, w.h, w.v, 0.505 * (one.to - one.from), 0.505 * 2 * one.face.high, {
          partId: place.id, hole: "slit", offset: (one.from + one.to) / 2, share: share,
          radius: null, width: one.to - one.from, length: 2 * one.face.high, centre: (one.from + one.to) / 2
        });
        return;
      }
      if (round && one.face.type !== "aperture") {
        middle = share > 1 - CLIP ? arrived : cutTo(arrived, share, w.h, w.v, 0.892 * (one.to - one.from) / 2, 0.892 * one.face.clear, {
          partId: place.id, hole: "round", offset: (one.from + one.to) / 2, share: share,
          radius: Math.sqrt(one.face.clear * (one.to - one.from) / 2), length: null, centre: (one.from + one.to) / 2
        });
        return;
      }
      var up = one.face.hole === "slit" ? one.face.length / 2 : one.face.high || one.face.clear || one.face.radius;
      if (one.face.letter) up = one.face.letter.reduce(function (most, box) { return Math.max(most, -box.up[0], box.up[1]); }, 0);
      var inside = one.face.open ? inSlits(openAcross(arrived, one.face), 0, w.h)
        : one.face.letter ? inLetter(letterAcross(arrived, one.face), 0, w.h, w.v)
          : G.part(one.from, one.to, w.h);
      var light = beforePart(piece(arrived, inside, share, up, w.h), place);
      light.aimed = place.id;
      light.before = { qh: arrived.qh, qv: arrived.qv, m2h: arrived.m2h, m2v: arrived.m2v };
      light.aside = -inside.middle;
      light.cutShare = share;
      beside.push(pieceOf(light, arrived, "beside" + beside.length));
    });
    return { middle: middle, beside: beside, gaps: gaps, taken: Math.min(1, taken) };
  }

  // The windows of a part for light that comes this way: [{ from, to, face }],
  // the stretches across the beam (m, beside its middle, along h) where the
  // rays get through the part's optic, all by the same way; face: the one it meets first, null for a gap, where it meets
  // nothing at all. Found with rays across the beam.
  function windowsOf(arrived, place, w, index) {
    var own = facesAt(place);
    var h = { x: -arrived.dir.y, y: arrived.dir.x };

    // The way a ray `x` beside the middle takes through the part, as text,
    // and the face it meets first; null: metal.
    function wayAt(x) {
      var angle = Math.atan(x * w.bend);
      var ray = beforePart({
        origin: { x: arrived.origin.x + x * h.x, y: arrived.origin.y + x * h.y },
        dir: {
          x: Math.cos(angle) * arrived.dir.x + Math.sin(angle) * h.x,
          y: Math.cos(angle) * arrived.dir.y + Math.sin(angle) * h.y
        }
      }, place);
      var first = nearest(own, ray.origin, ray.dir, []);
      if (!first) return { face: null, name: "gap" };
      var way = wayThrough(own, ray.origin, ray.dir, "air", arrived.lam, index, 0);
      return way.out ? { face: first.face, name: way.name } : null;
    }
    function same(a, b) { return a ? !!b && a.name === b.name : !b; }

    // Where the way changes between two rays.
    function edge(x1, way1, x2) {
      for (var i = 0; i < 5; i++) {
        var x = (x1 + x2) / 2;
        if (same(wayAt(x), way1)) x1 = x;
        else x2 = x;
      }
      return (x1 + x2) / 2;
    }

    var narrow = 1.6 * w.h;
    var middle = wayAt(0);
    // One window, cut to its opening's edges where it comes to them.
    function windowOf(from, to, face, near) {
      if (!face) return { from: from, to: to, face: null, whole: false };
      if (face.high) {
        var ends = endsAcross(arrived, face);
        if (Math.abs(from - ends.from) < near) from = ends.from;
        if (Math.abs(to - ends.to) < near) to = ends.to;
        return { from: from, to: to, face: face, whole: false };
      }
      var size = (face.clear || face.outer) * Math.max(0.05, cosOn(arrived, face));
      var centre = across(arrived, face.type === "aperture" ? face.mid : place);
      if (Math.abs(from - (centre - size)) < near) from = centre - size;
      if (Math.abs(to - (centre + size)) < near) to = centre + size;
      return { from: from, to: to, face: face, whole: from <= centre - size + NO_GAP && to >= centre + size - NO_GAP };
    }
    if (middle && middle.face && same(wayAt(-narrow), middle) && same(wayAt(narrow), middle)) {
      return [windowOf(0, 0, middle.face, Infinity)];
    }
    var outline = outlineOf(arrived, place);
    var half = outline.middle + outline.cos * outline.radius;
    var low = Math.max(outline.centre - half, -2.2 * w.h);
    var high = Math.min(outline.centre + half, 2.2 * w.h);
    var places = [];
    for (var i = 0; i <= RAYS; i++) places.push(low + (high - low) * i / RAYS);
    own.forEach(function (face) {                 // a slit is narrower than the steps
      if (face.type === "aperture") places.push(across(arrived, face.mid));
    });
    places.sort(function (a, b) { return a - b; });

    var near = (high - low) / RAYS / 16;    // how closely an edge is found
    var windows = [];
    var from = low;
    var way = wayAt(low);
    for (i = 1; i < places.length; i++) {
      var next = wayAt(places[i]);
      if (same(way, next)) continue;
      var here = edge(places[i - 1], way, places[i]);
      if (way) windows.push(windowOf(from, here, way.face, near));
      from = here;
      way = next;
    }
    if (way) windows.push(windowOf(from, high, way.face, near));
    return windows;
  }

  // How much of this colour a splitter's coating acts on, 0 to 1. A dichroic
  // one lets the waves on one side of its edge through: the pump's shorter
  // ones, or the laser's longer ones (parts.js DICHROIC).
  function splitShare(face, lam) {
    if (face.type !== "split") return 0;
    return face.edge ? O.parts.dichroicShare(face.edge, lam) : 1;
  }

  // One ray through a part: { name, out }. name: the faces it meets, as text;
  // out: does any of it get out again? (After a bare face some always may:
  // its reflections, which are not followed here.)
  function wayThrough(own, origin, dir, medium, lam, index, depth) {
    var hit = depth < 10 ? nearest(own, origin, dir, []) : null;
    if (!hit) return { name: "out", out: true };
    var face = hit.face;
    var metal = { name: "metal", out: false };
    function on(newDir, newMedium) {
      var rest = wayThrough(own, hit.point, newDir, newMedium, lam, index, depth + 1);
      return { name: own.indexOf(face) + ">" + rest.name, out: rest.out || face.type === "bare" };
    }
    if (face.type === "stop" || face.type === "detector" || face.type === "absorb") return metal;
    if (face.type === "mirror") {
      var facing = normalAt(face, hit.point);
      return dot(dir, facing) < 0 ? on(S.reflect(dir, facing), medium) : metal;
    }
    if (face.type === "oneway") return on(dot(dir, face.axis) >= 0 ? dir : S.reflect(dir, face.normal), medium);
    if (face.type === "aperture") {
      return Math.abs(dot(minus(hit.point, face.mid), face.along)) < face.outer ? on(dir, medium) : metal;
    }
    if (face.type === "calcite") {
      var ways = calciteWays(face, dir, medium, lam, index);
      if (!ways.length) return metal;
      var rest = ways.map(function (one) { return on(one.dir, one.medium); });
      return {
        name: "(" + rest.map(function (one) { return one.name; }).join("|") + ")",
        out: rest.some(function (one) { return one.out; })
      };
    }
    if (face.inside === undefined) return on(dir, medium);
    var normal = normalAt(face, hit.point);
    var entering = dot(dir, normal) < 0;
    var bent = S.refract(dir, normal, index(entering ? face.outside : face.inside, lam, face.part.id).n, index(entering ? face.inside : face.outside, lam, face.part.id).n);
    if (bent.tir) return on(S.reflect(dir, normal), medium);
    var through = on(bent.dir, entering ? face.inside : face.outside);
    if (!splitShare(face, lam)) return through;
    var back = on(S.reflect(dir, normal), medium);
    return { name: "(" + through.name + "|" + back.name + ")", out: through.out || back.out };
  }

  // Where the two edges of a flat face are across the beam, along h.
  function endsAcross(arrived, face) {
    var a = across(arrived, face.a);
    var b = across(arrived, face.b);
    return { from: Math.min(a, b), to: Math.max(a, b) };
  }

  // How squarely light falls on the opening of a part with this face (a
  // cage's window: whichever side it comes through).
  function cosOn(arrived, face) {
    var cos = Math.abs(dot(arrived.dir, face.axis));
    return face.cage ? Math.max(cos, Math.abs(dot(arrived.dir, face.across))) : cos;
  }

  // The share of a beam's light in one of the part's windows: its opening is
  // round (or a slit), so the light is counted strip by strip.
  function shareIn(arrived, place, one, w) {
    var face = one.face;
    var cos = Math.max(0.05, cosOn(arrived, face));
    var centre = across(arrived, place);
    if (face.hole === "slit") return shareInSlits(arrived, openAcross(arrived, face), face.length, w.h, w.v);
    if (face.high) {
      return inBox(arrived, (one.to - one.from) / 2, face.high, (one.from + one.to) / 2, w.h, w.v) / arrived.lit;
    }
    if (face.letter) return shareInLetter(arrived, letterAcross(arrived, face), w.h, w.v);
    var size = face.clear || face.radius;
    var whole = onTube(arrived, size, 0, cos, centre, w.h, w.v) / arrived.lit;
    var from = Math.max(one.from, centre - size * cos);
    var to = Math.min(one.to, centre + size * cos);
    if (to <= from) return 0;
    if (to - from > 1.98 * size * cos) return whole;
    var all = G.shareInHole(size, centre / cos, w.h / cos, w.v, []);
    if (all < 1e-9) return 0;
    var sum = 0;
    var STRIPS = 24;
    for (var i = 0; i < STRIPS; i++) {
      var x = from + (to - from) * (i + 0.5) / STRIPS;
      var up = size * Math.sqrt(Math.max(0, 1 - Math.pow((x - centre) / (size * cos), 2)));
      sum += Math.sqrt(2 / Math.PI) / w.h * Math.exp(-2 * x * x / (w.h * w.h)) * (to - from) / STRIPS * G.part(-up, up, w.v).share;
    }
    return Math.min(1, sum / all) * whole;
  }

  // A slit part's openings across a beam, [[from, to], …] (m beside its
  // middle, along h): narrower when it meets them at an angle.
  function openAcross(arrived, face) {
    var cos = Math.abs(dot(arrived.dir, face.normal));
    var centre = across(arrived, face.mid);
    return face.open.map(function (slit) { return [centre + cos * slit[0], centre + cos * slit[1]]; });
  }

  // The share of a beam's light in these slits, each as long as the others.
  function shareInSlits(arrived, open, length, wh, wv) {
    return open.reduce(function (sum, slit) {
      return sum + inBox(arrived, (slit[1] - slit[0]) / 2, length / 2, (slit[0] + slit[1]) / 2, wh, wv);
    }, 0) / arrived.lit;
  }

  // A slide's letter across a beam, its boxes as openAcross gives slits: from
  // behind the plate its left and right have changed sides.
  function letterAcross(arrived, face) {
    var side = dot(face.along, { x: -arrived.dir.y, y: arrived.dir.x });      // cos, with its sign
    var centre = across(arrived, face.mid);
    return face.letter.map(function (box) {
      var ends = [centre + side * box.across[0], centre + side * box.across[1]];
      return { across: side < 0 ? ends.reverse() : ends, up: box.up };
    });
  }

  function shareInLetter(arrived, letter, wh, wv) {
    return letter.reduce(function (sum, box) {
      return sum + inBox(arrived, (box.across[1] - box.across[0]) / 2, (box.up[1] - box.up[0]) / 2,
        (box.across[0] + box.across[1]) / 2, wh, wv, (box.up[0] + box.up[1]) / 2);
    }, 0) / arrived.lit;
  }

  // The light in the letter, of a beam with its middle at `aside`: middle,
  // across; h and v, its radius (twice its standard deviation) round its own
  // middle across and round the beam's height; round, across but round
  // x = 0; finer { h, v }, the mean of 1/r² over its boxes, r the Gaussian
  // that fits one (doc §9): what the strokes' edges add to its spread.
  function inLetter(letter, aside, wh, wv) {
    var sum = { share: 0, x: 0, xx: 0, zz: 0, h: 0, v: 0 };
    letter.forEach(function (box) {
      var x = G.part(box.across[0] - aside, box.across[1] - aside, wh);
      var z = G.part(box.up[0], box.up[1], wv);
      var share = x.share * z.share;
      var middle = x.middle + aside;
      sum.share += share;
      sum.x += share * middle;
      sum.xx += share * (x.w * x.w / 4 + middle * middle);
      sum.zz += share * (z.w * z.w / 4 + z.middle * z.middle);
      sum.h += share / Math.pow(0.505 * (box.across[1] - box.across[0]), 2);
      sum.v += share / Math.pow(0.505 * (box.up[1] - box.up[0]), 2);
    });
    var middle = sum.x / sum.share;
    return {
      middle: middle, w: 2 * Math.sqrt(Math.max(1e-16, sum.xx / sum.share - middle * middle)),
      round: 2 * Math.sqrt(sum.xx / sum.share), v: 2 * Math.sqrt(sum.zz / sum.share),
      finer: { h: sum.h / sum.share, v: sum.v / sum.share }
    };
  }

  // Is the letter open in the plate's middle row, where the rays run?
  function openInRow(face, along) {
    if (!face.letter) return Math.abs(along) < face.outer;
    return face.letter.some(function (box) {
      return box.up[0] < 0 && box.up[1] > 0 && along >= box.across[0] && along <= box.across[1];
    });
  }

  // The light in all of these slits together, of a beam of radius w with its
  // middle at `aside`, like gauss.part: its share, its middle and its radius
  // (twice its standard deviation). spread: the radius only the distance of
  // the slits from x = 0 gives it, 0 for one slit.
  function inSlits(open, aside, w) {
    var pieces = open.map(function (slit) { return G.part(slit[0] - aside, slit[1] - aside, w); });
    var share = 0;
    var middle = 0;
    pieces.forEach(function (one) {
      share += one.share;
      middle += one.share * (one.middle + aside);
    });
    middle /= share;
    var around = 0;
    var spread = 0;
    pieces.forEach(function (one, i) {
      around += one.share / share * (one.w * one.w / 4 + Math.pow(one.middle + aside - middle, 2));
      if (open.length > 1) spread += one.share / share * Math.pow((open[i][0] + open[i][1]) / 2, 2);
    });
    return { share: share, middle: middle, w: 2 * Math.sqrt(around), spread: 2 * Math.sqrt(spread) };
  }

  // A ray, or a beam, taken back along its way to just before the part.
  function beforePart(light, place) {
    var middle = toWorld(place, { u: (place.built.from + place.built.to) / 2, w: 0 });
    var by = dot(minus(middle, light.origin), light.dir) - 1e-3 - Math.hypot(place.built.reach, (place.built.to - place.built.from) / 2);
    var origin = { x: light.origin.x + by * light.dir.x, y: light.origin.y + by * light.dir.y };
    if (!light.qh) return { origin: origin, dir: light.dir };
    var step = [[1, by], [0, 1]];
    return onward(light, { matrices: { h: step, v: step }, origin: origin, opl: light.opl + by, group: light.group + by });
  }

  // The piece `lit` (gauss.part) of a beam as a beam of its own, with this
  // share of its power; up: half its height.
  function piece(arrived, lit, share, up, wh) {
    var lam = arrived.lam;
    var h = { x: -arrived.dir.y, y: arrived.dir.x };
    var bend = G.describe({ q: arrived.qh, lam: lam, m2: arrived.m2h, n: 1 }).curvature;
    var angle = Math.atan(lit.middle * bend);
    var wv = G.describe({ q: arrived.qv, lam: lam, m2: arrived.m2v, n: 1 }).w;
    var newV = G.part(-up, up, wv).w;
    var m2h = Math.max(1, arrived.m2h * lit.w / wh);
    var m2v = Math.max(1, arrived.m2v * newV / wv);
    var child = onward(arrived, {
      through: scalar(Math.sqrt(share)),
      origin: { x: arrived.origin.x + lit.middle * h.x, y: arrived.origin.y + lit.middle * h.y },
      dir: {
        x: Math.cos(angle) * arrived.dir.x + Math.sin(angle) * h.x,
        y: Math.cos(angle) * arrived.dir.y + Math.sin(angle) * h.y
      },
      opl: arrived.opl + lit.middle * lit.middle * bend / 2,
      group: arrived.group + lit.middle * lit.middle * bend / 2,
      m2h: m2h, m2v: m2v,
      aperture: null, abcd: null, shadows: [], lit: 1
    });
    child.qh = narrowed(arrived.qh, lam, m2h, lit.w);
    child.qv = narrowed(arrived.qv, lam, m2v, newV);
    if (arrived.whole) child.launch = launchOf(arrived, lit.middle, angle);
    return child;
  }

  // How the ray `off` beside the beam's middle and `turned` from it left the
  // rod: the beam's own way there, taken backwards.
  function launchOf(arrived, off, turned) {
    var m = arrived.whole.h;
    var x = arrived.swaps * off;
    var t = arrived.swaps * turned;
    return {
      x: arrived.launch.x + m[1][1] * x - m[0][1] * t,
      angle: arrived.launch.angle - m[1][0] * x + m[0][0] * t
    };
  }

  // A pencil's note of an opening it goes through: how it got there from the
  // rod (whole), and where the opening's edges are across it.
  function noted(arrived, hit) {
    var face = hit.face;
    var up = arrived.medium === "air" && face.clear || face.type === "aperture" && face.outer;
    if (!up) return arrived;
    var cos = Math.max(0.05, Math.abs(dot(arrived.dir, face.axis)));
    if (face.cage) cos = Math.max(cos, Math.abs(dot(arrived.dir, face.across)));
    var centre = across(arrived, face.part) * arrived.swaps;
    // The metal between two slits.
    var bar = face.open && face.open.length > 1 ? [centre + face.open[0][1] * cos, centre + face.open[1][0] * cos] : null;
    var half = up * cos;
    if (face.high) {
      var ends = endsAcross(arrived, face);
      centre = (ends.from + ends.to) / 2 * arrived.swaps;
      half = (ends.to - ends.from) / 2;
      up = face.high;
    }
    var cut = {
      h: arrived.whole.h, v: arrived.whole.v,
      from: centre - half, to: centre + half,
      up: face.hole === "slit" ? face.length / 2 : up, bar: bar
    };
    if (face.letter) Object.assign(cut, roundRay(arrived, face, dot(minus(hit.point, face.mid), face.along)));
    return Object.assign({}, arrived, { cuts: arrived.cuts.concat(cut) });
  }

  // The opening of a slide's letter round a thin beam at `along`: how far it
  // is open to both sides in the middle row, and up and down at that place.
  function roundRay(arrived, face, along) {
    var from = Infinity;
    var to = -Infinity;
    var up = 0;
    letterAcross(arrived, face).forEach(function (box, i) {
      if (!(box.up[0] < 0 && box.up[1] > 0)) return;
      from = Math.min(from, box.across[0] * arrived.swaps, box.across[1] * arrived.swaps);
      to = Math.max(to, box.across[0] * arrived.swaps, box.across[1] * arrived.swaps);
      var own = face.letter[i];
      if (along >= own.across[0] && along <= own.across[1]) up = Math.max(up, Math.min(-own.up[0], own.up[1]));
    });
    return { from: from, to: to, up: up };
  }

  // A pencil's note of what stands beside it on the piece of its way that
  // ends here: a beam block pushed in from the side, the corner of a cage, a
  // lens's edge. For each part, how far light running beside the pencil gets
  // before something of that part is in its way: a cut with an edge on that
  // side only (the other edge is BESIDE away). Glass in the way counts too:
  // light that goes through it goes another way.
  // arrived.left: the face this piece began on.
  function besideNoted(arrived, hit, placed) {
    var dir = arrived.dir;
    var side = { x: -dir.y, y: dir.x };
    var length = arrived.pieceLength;
    var begins = { x: arrived.origin.x - length * dir.x, y: arrived.origin.y - length * dir.y };
    var left = arrived.left;
    var cuts = [];

    function distanceTo(face, origin) {
      return face.shape === "arc" ? toArc(face, origin, dir) : S.toSegment(origin, dir, face.a, face.b);
    }

    // Where light `aside` from the pencil meets this part between the two
    // faces: the distance along the pencil, or null.
    function met(place, aside) {
      var back = 0.05;
      var origin = { x: begins.x + aside * side.x - back * dir.x, y: begins.y + aside * side.y - back * dir.y };
      var from = left ? distanceTo(left, origin) : back;
      if (!(from < back + length)) from = back;
      var to = distanceTo(hit.face, origin);
      if (to === Infinity) to = back + length;
      var first = Infinity;
      facesAt(place).forEach(function (face) {
        var start = { x: origin.x + (from + 1e-5) * dir.x, y: origin.y + (from + 1e-5) * dir.y };
        first = Math.min(first, from + 1e-5 + distanceTo(face, start));
      });
      return first < to - 1e-5 ? first - back : null;
    }

    placed.forEach(function (place) {
      if (arrived.medium !== "air" && place !== hit.face.part) return;
      // A rod's own rings are its edge, which the light is cut to anyway.
      if (place.medium && (place === hit.face.part || !left)) return;
      var centre = { x: place.x - begins.x, y: place.y - begins.y };
      if (Math.abs(dot(centre, side)) > place.size + BESIDE) return;
      if (dot(centre, dir) < -place.size || dot(centre, dir) > length + place.size) return;
      [1, -1].forEach(function (sign) {
        var free = 0;
        var blocked = null;
        for (var aside = BESIDE_STEP; aside <= BESIDE && blocked === null; aside += BESIDE_STEP) {
          if (met(place, sign * aside) === null) free = aside;
          else blocked = aside;
        }
        if (blocked === null) return;
        for (var i = 0; i < 12; i++) {
          var half = (free + blocked) / 2;
          if (met(place, sign * half) === null) free = half;
          else blocked = half;
        }
        // From the end of this piece back to where the thing stands (inside
        // glass, a few mm at most: its end will do).
        var at = arrived.medium === "air" ? Math.max(0, met(place, sign * blocked)) : length;
        var step = [[1, at - length], [0, 1]];
        var right = sign * arrived.swaps > 0;
        cuts.push({
          h: G.multiply(step, arrived.whole.h), v: G.multiply(step, arrived.whole.v),
          from: right ? -BESIDE : -blocked, to: right ? blocked : BESIDE,
          up: BESIDE, bar: null, oneSided: true
        });
      });
    });
    return cuts.length ? Object.assign({}, arrived, { cuts: arrived.cuts.concat(cuts) }) : arrived;
  }

  // Where a point (a part's centre) is across the beam, along h = z × k.
  function across(arrived, point) {
    var toCentre = minus({ x: point.x, y: point.y }, arrived.origin);
    return arrived.dir.x * toCentre.y - arrived.dir.y * toCentre.x;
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
          mirrored: arrived.mirrored, swaps: arrived.swaps, shadows: arrived.shadows, lit: arrived.lit,
          rounds: arrived.rounds
        });
        return finish(face.type === "absorb" ? "absorbed" : "detected");
      }

      case "mirror": {
        var facing = normalAt(face, hit.point);
        if (dot(dir, facing) >= 0) return finish("mirror-back");     // its back: the mount
        var sent = { through: P.mirror(face.refl) };
        if (face.shape === "arc") {
          sent.matrices = G.mirror({ curvature: -face.outward / face.radius, theta: clamp(Math.acos(Math.min(1, -dot(dir, facing)))) });
        }
        return [reflected(arrived, facing, sent)];
      }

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
        var through = face.colour
          ? throughColour(O.parts.filterAt(face.colour, lam), index(face.glass, lam).n, ghost)
          : scalar(Math.sqrt(face.trans));
        return [
          onward(arrived, { through: through }),
          reflected(arrived, face.normal, { through: C.diag(ghost.rh, ghost.rv) })
        ];
      }

      case "aperture":
        // A pencil goes through whole: its cut is noted already.
        if (arrived.cuts) return openInRow(face, along()) ? [onward(arrived, {})] : finish("stopped");
        return aperture(arrived, face, along(), finish);

      case "calcite":
        return calciteWays(face, dir, arrived.medium, lam, index).map(function (one) {
          return onward(arrived, {
            dir: one.dir, medium: one.medium, through: one.through,
            matrices: G.anamorphic({ theta: clamp(one.theta), thetaOut: clamp(one.thetaOut) })
          });
        });

      case "grating":
        return grating(arrived, hit, face, index);

      default:
        return refractive(arrived, hit, face, index);
    }
  }

  // Where light goes at a face of the calcite (calcite.js), and the part of
  // it that goes there: coming in, its upright part as the ordinary ray and
  // its level part as the extraordinary one; each goes out by itself. None:
  // the light cannot get out.
  function calciteWays(face, dir, medium, lam, index) {
    var optic = turnToWorld(face.part, face.part.built.filling.optic);
    var ways = [];
    if (medium !== "calciteE") {
      var n = index("calciteO", lam, face.part.id).n;
      var entering = medium === "air";
      var bent = S.refract(dir, face.normal, entering ? 1 : n, entering ? n : 1);
      if (!bent.tir) {
        ways.push({
          dir: bent.dir, medium: entering ? "calciteO" : "air", theta: bent.theta, thetaOut: bent.thetaOut,
          through: entering ? C.diag(C.of(0), C.of(1)) : null
        });
      }
    }
    if (medium !== "calciteO") {
      var given = { lam: lam, dir: dir, normal: face.normal, axis: optic };
      var extra = medium === "air" ? O.calcite.enter(given) : O.calcite.leave(given);
      if (extra) {
        ways.push(Object.assign(extra, {
          medium: medium === "air" ? "calciteE" : "air",
          through: medium === "air" ? C.diag(C.of(1), C.of(0)) : null
        }));
      }
    }
    return ways;
  }

  // Through a colour filter: `trans` of the light head on, its two faces'
  // reflections counted in it. At an angle the faces reflect more (ghost:
  // their fresnel there), so less goes through.
  function throughColour(trans, n, ghost) {
    var headOn = S.fresnel({ n1: 1, n2: n, theta: 0 });
    return C.diag(C.of(Math.sqrt(trans) * ghost.transH / headOn.transH), C.of(Math.sqrt(trans) * ghost.transV / headOn.transV));
  }

  // An iris, one slit or two, a pinhole or a slide: the share of the beam through it,
  // and the beam that goes on (doc §9). Light falling between two slits goes
  // on too: what is beside its middle goes through them.
  function aperture(arrived, face, offset, finish) {
    var lam = arrived.lam;
    var wh = G.describe({ q: arrived.qh, lam: lam, m2: arrived.m2h, n: 1 }).w;
    var wv = G.describe({ q: arrived.qv, lam: lam, m2: arrived.m2v, n: 1 }).w;
    // Seen at an angle the hole is narrower across the beam; where its centre
    // is there (along h).
    var cos = Math.abs(dot(arrived.dir, face.normal));
    var centre = -offset * cos * (dot(face.along, { x: -arrived.dir.y, y: arrived.dir.x }) >= 0 ? 1 : -1);
    var open = face.open ? openAcross(arrived, face) : null;
    var letter = face.letter ? letterAcross(arrived, face) : null;
    var aside = 0;
    var share;                    // of the light here that gets through
    var cutShare;                 // and of the whole beam's
    if (arrived.aimed === face.part.id) {
      // Light beside its beam's middle, already only what falls on the hole
      // (meetBeside): as wide as the whole beam was, its own middle on the
      // hole, the whole beam's `aside` from there.
      share = 1;
      cutShare = arrived.cutShare;
      aside = arrived.aside;
      Object.assign(arrived, arrived.before);
      wh = G.describe({ q: arrived.qh, lam: lam, m2: arrived.m2h, n: 1 }).w;
      wv = G.describe({ q: arrived.qv, lam: lam, m2: arrived.m2v, n: 1 }).w;
    } else {
      if (Math.abs(offset) > face.outer) return finish("stopped");
      share = open ? shareInSlits(arrived, open, face.length, wh, wv)
        : letter ? shareInLetter(arrived, letter, wh, wv)
        : onTube(arrived, face.radius, 0, cos, centre, wh, wv) / arrived.lit;
      // A slide's light is no Gaussian: what of its picture falls in the hole.
      if (arrived.aperture && arrived.aperture.letter && !arrived.shadows.length) {
        var here = Object.assign({ m2: { h: arrived.m2h, v: arrived.m2v } }, arrived);
        share = O.slide.share({ hit: here, opening: openingOf(arrived, {
          radius: face.radius, length: face.length, open: open, letter: letter, centre: centre
        }, face.radius * cos, face.radius) });
      }
      if (!(share > 0)) return finish("stopped");
      // All of it goes through: the pattern of an earlier hole stays.
      if (share > 1 - CLIP && arrived.aperture) return [onward(arrived, {})];
      cutShare = share;
    }
    return [cutTo(arrived, share, wh, wv,
      open ? 0.505 * (open[0][1] - open[0][0]) : 0.892 * face.radius * cos,
      open ? 0.505 * face.length : 0.892 * face.radius, {
        partId: face.part.id, hole: face.hole, offset: offset, share: cutShare,
        radius: open ? null : face.radius,
        length: open ? face.length : null,
        open: open, letter: letter, aside: aside, centre: centre
      })];
  }

  // A beam cut by a hole: its share through, fitted to the hole's sizes
  // fitH, fitV across and up (doc §9), and the hole kept for the
  // diffraction behind it (detect.js), with the beam and amplitude
  // factors it had there. Two slits (hole.open; fitH: of one of them) send on
  // one beam round both, its second moments theirs: near them as wide as they
  // are apart, far away as wide as the light of one slit. So its M² is more
  // than 1, though a laser's light is still in step across it.
  function cutTo(arrived, share, wh, wv, fitH, fitV, hole) {
    var lam = arrived.lam;
    var older = arrived.aperture;
    var newH = 1 / Math.sqrt(1 / (wh * wh) + 1 / (fitH * fitH));
    var newV = 1 / Math.sqrt(1 / (wv * wv) + 1 / (fitV * fitV));
    var wide = !hole.open && !hole.letter && (hole.radius === null || hole.radius > WIDE_HOLE);
    if (wide && O.sources.spectrumOf(arrived.sourceKind).kind !== "line") {
      // A lamp's light is not one wave, so a wide opening only takes its edge
      // away: behind it the middle is as bright as before. (The Gaussian that
      // fits a laser's light there is up to 2.5 times brighter.)
      var wider = Math.sqrt(share * wh * wv / (newH * newV));
      newH = Math.min(wh, newH * wider);
      newV = Math.min(wv, newV * wider);
    }
    var child = onward(arrived, { through: scalar(Math.sqrt(share)) });
    // The lamp's light (M² > 1) keeps its spread of angles through a hole:
    // the hole cuts its width, not its divergence, so its M² falls with
    // the width (a laser's M² stays 1, and the narrow beam spreads more).
    child.m2h = Math.max(1, arrived.m2h * newH / wh);
    child.m2v = Math.max(1, arrived.m2v * newV / wv);
    if (hole.open && hole.open.length > 1) {
      var spread = inSlits(hole.open, hole.aside, wh).spread;
      var both = Math.sqrt(newH * newH + spread * spread);
      child.m2h *= both / newH;
      newH = both;
    }
    if (hole.letter) {
      // One beam round the letter, as wide as its light is; it spreads as it
      // did before, and as the light of the letter's strokes does.
      var inside = inLetter(hole.letter, hole.aside, wh, wv);
      newH = inside.round;
      newV = inside.v;
      child.m2h = Math.max(1, newH * Math.sqrt(Math.pow(arrived.m2h / wh, 2) + inside.finer.h));
      child.m2v = Math.max(1, newV * Math.sqrt(Math.pow(arrived.m2v / wv, 2) + inside.finer.v));
    }
    child.qh = narrowed(arrived.qh, lam, child.m2h, newH);
    child.qv = narrowed(arrived.qv, lam, child.m2v, newV);
    // Behind a small hole its own edge decides what goes on: earlier shadows
    // are only counted in its share. A wide one leaves them in the light.
    child.shadows = [];
    child.lit = 1;
    if (wide && arrived.shadows.length) Object.assign(child, shadowsThrough(arrived, wh, wv, newH, newV));
    if (older && (older.letter || older.share < share && hole.radius > WIDE_HOLE)) {
      // An earlier hole made the light what it is; this one only cuts off
      // its edge, as a sharp shadow. (A slide's light: slide.js, whatever
      // this one is.)
      child.aperture = Object.assign({}, older, {
        edges: older.edges.concat(Object.assign(openingOf(arrived, hole, fitH / 0.892, fitV / 0.892), { share: share }))
      });
      return child;
    }
    child.aperture = Object.assign({
      qh: narrowed(arrived.qh, lam, 1, wh), qv: narrowed(arrived.qv, lam, 1, wv), wh: wh, wv: wv,
      m2h: arrived.m2h, m2v: arrived.m2v, fh: arrived.fh, fv: arrived.fv,
      fitted: { qh: child.qh, qv: child.qv, m2h: child.m2h, m2v: child.m2v }, edges: [], open: null, letter: null, aside: 0
    }, hole);
    child.abcd = { h: IDENTITY, v: IDENTITY };
    child.mirrored = 1;
    return child;
  }

  // The same shadows in the narrower beam newH, newV behind a wide hole:
  // { shadows, lit }.
  function shadowsThrough(arrived, wh, wv, newH, newV) {
    var lit = 1;
    var shadows = [];
    arrived.shadows.forEach(function (shadow) {
      var now = Object.assign({}, shadow, {
        centre: shadow.centre * wh / newH, middle: shadow.middle * wh / newH,
        round: shadow.round * wh / newH, up: shadow.up * wv / newV, rise: shadow.rise * wv / newV
      });
      // What falls in this one and in none before it.
      lit -= G.shareInShadow(now, newH, newV, shadows);
      shadows.push(now);
    });
    var all = { box: { half: 3 * newH, halfUp: 3 * newV, offset: 0, offsetUp: 0 } };
    var soft = softShadows(Object.assign({}, arrived, { shadows: shadows }), newH, newV, all);
    if (soft) lit = O.shadow.share(soft);
    return { shadows: shadows, lit: Math.max(1e-6, lit) };
  }

  // A hole as one of aperture.edges, half wide and up high from its middle.
  function openingOf(arrived, hole, half, up) {
    return {
      h: arrived.abcd.h, v: arrived.abcd.v, centre: hole.centre * arrived.mirrored,
      half: half, up: up, boxes: boxesOf(hole, arrived.mirrored)
    };
  }

  // The boxes of a slit, two, a slide or a rectangle of glass, in the left and right of the hole
  // before it; null for a round hole.
  function boxesOf(hole, mirrored) {
    var open = hole.open || hole.width && [[hole.centre - hole.width / 2, hole.centre + hole.width / 2]];
    var boxes = hole.letter || open && open.map(function (slit) {
      return { across: slit, up: [-hole.length / 2, hole.length / 2] };
    });
    return boxes ? boxes.map(function (box) {
      var ends = [box.across[0] * mirrored, box.across[1] * mirrored];
      return { across: mirrored < 0 ? ends.reverse() : ends, up: box.up };
    }) : null;
  }

  function normalAt(face, point) {
    if (face.shape !== "arc") return face.normal;
    var radial = minus(point, face.centre);
    return { x: face.outward * radial.x / face.radius, y: face.outward * radial.y / face.radius };
  }

  // Glass: refraction (coated, bare or a splitter's coating), the ghost
  // or the split-off beam, and total internal reflection.
  function refractive(arrived, hit, face, index) {
    var dir = arrived.dir;
    var lam = arrived.lam;
    var normal = normalAt(face, hit.point);
    var curvature = 0;
    if (face.shape === "arc") curvature = (dot(minus(face.centre, hit.point), dir) > 0 ? 1 : -1) / face.radius;
    var entering = dot(dir, normal) < 0;
    var from = entering ? face.outside : face.inside;
    var to = entering ? face.inside : face.outside;
    var n1 = index(from, lam, face.part.id).n;
    var n2 = index(to, lam, face.part.id).n;
    var bent = S.refract(dir, normal, n1, n2);
    var theta = clamp(bent.theta);
    var fresnel = S.fresnel({ n1: n1, n2: n2, theta: theta });
    var children = [];
    var split = null;
    // A dichroic mirror's coating lets some colours through whole.
    var share = splitShare(face, lam);
    if (share > 0) {
      split = P.splitter({
        reflH: share * face.reflH, reflV: share * face.reflV,
        transH: 1 - share * (1 - face.transH), transV: 1 - share * (1 - face.transV), n1: n1, n2: n2
      });
    }

    // Up and down: a sphere's curve is the same, an upright cylinder has
    // none, a cylinder on its side has only that one.
    var upright = curvature;
    if (face.cylinder) upright = 0;
    if (face.bulge) upright = (entering ? 1 : -1) * face.bulge;

    if (!bent.tir) {
      var out = clamp(bent.thetaOut);
      var through = null;
      if (face.type === "bare") through = C.diag(fresnel.th, fresnel.tv);
      if (split) through = split.transmit;
      children.push(onward(arrived, {
        dir: bent.dir,
        medium: to,
        matrices: {
          h: G.surface({ n1: n1, n2: n2, curvature: curvature, theta: theta, thetaOut: out }).h,
          v: G.surface({ n1: n1, n2: n2, curvature: upright, theta: theta, thetaOut: out }).v
        },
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
    var n1 = index(from, lam, face.part.id).n;
    var n2 = index(to, lam, face.part.id).n;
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
    open: open,
    lightOut: lightOut,
    shadowsAlong: shadowsAlong
  });
})(this);
