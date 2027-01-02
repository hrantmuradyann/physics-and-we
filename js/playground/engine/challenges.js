/* ============================================================================
   challenges.js — the challenges: the table each one starts with, and
   whether the light on the table now does what it asks for.

   PART OF THE OPTICS PLAYGROUND'S ENGINE. Numbers only; the words (name,
   goal, hint) are in data/playground.json, under challenges.items, with the
   same ids.

     OpticsEngine.challenges.LIST   [{ id, parts: [{ id, kind, x, y, angle, settings }] }]
     OpticsEngine.challenges.byId("corner")
     OpticsEngine.challenges.done({ id, segments, light, hits, rods }) → true or false
       segments, hits: trace.run's answer for the table
       light:          detect.beams's, [{ index, power, J }]
       rods:           rods.light's, by part id

   THE RULE (the owner's): done() looks at the light only, never at which
   parts stand on the table or where. Whatever really makes that light is
   right, also ways nobody here thought of. So each goal is a sentence about
   light that arrives on a detector, and a way round it is either a true
   answer or made impossible by the sentence:
   - all the light that counts on a detector is from one source (oneSource):
     two lasers side by side are not one beam split in two;
   - "how much" is a share of what that source sends out, so a stronger
     laser gives no advantage;
   - where the light has been is read from its own way back to the source
     (wayOf), and how it left the source from that way's first piece.

   The only parts a goal knows are the two polarizers its table starts with
   ("first" and "second", goal `crossed`): the light must have gone through
   both, and out of them swinging crossways, so moving one aside or turning
   it does not help.

   The goals' limits leave room for a hand on a mouse: 5° for a direction or
   a polarization, 5 % between two meters.

   Tests: tests/playground/challenges.test.js (for each goal different
   answers, near misses and cheats)
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;
  var PITCH = 0.025;
  var DEG = Math.PI / 180;
  var nm = 1e-9;

  function hole(i) {
    return (i + 0.5) * PITCH;
  }

  function part(id, kind, x, y, angle, settings) {
    var made = { id: id, kind: kind, x: x, y: y, angle: (angle || 0) * DEG };
    if (settings) made.settings = settings;
    return made;
  }

  var AXIS = hole(0);

  // ----- The light on a detector -----

  // The whole way of a piece of light, from its source to here.
  function wayOf(segments, index) {
    var way = [];
    for (var i = index; i !== -1; i = segments[i].parent) way.unshift(segments[i]);
    return way;
  }

  // What a source sends out: its first pieces of light.
  function sentBy(segments, source) {
    return segments.filter(function (segment) { return segment.parent === -1 && segment.source === source; });
  }

  function powerOf(list) {
    return list.reduce(function (sum, one) { return sum + one.power; }, 0);
  }

  // Each detector with light on it: { id, detector, source, sent (W, what
  // that source sends out), hits, light: [{ power, J, segment, way }], power }.
  // Only detectors lit by one source: 99 % of the light there or more.
  function lit(seen) {
    var byPart = {};
    seen.hits.forEach(function (hit) {
      if (!hit.detector) return;
      if (!byPart[hit.partId]) byPart[hit.partId] = { id: hit.partId, detector: hit.detector, hits: [], light: [] };
      byPart[hit.partId].hits.push(hit);
    });
    seen.light.forEach(function (beam) {
      var segment = seen.segments[beam.index];
      var at = byPart[segment.finish.partId];
      if (!at || segment.finish.kind !== "detected") return;
      at.light.push({
        power: beam.power * segment.finish.share, J: beam.J, segment: segment, way: wayOf(seen.segments, beam.index)
      });
    });
    return Object.keys(byPart).map(function (id) { return oneSource(byPart[id], seen.segments); })
      .filter(function (at) { return at !== null; });
  }

  function oneSource(at, segments) {
    var strongest = at.light.slice().sort(function (a, b) { return b.power - a.power; })[0];
    if (!strongest) return null;
    var source = strongest.segment.source;
    var own = at.light.filter(function (one) { return one.segment.source === source; });
    if (powerOf(own) < 0.99 * powerOf(at.light)) return null;
    at.source = source;
    at.sent = powerOf(sentBy(segments, source));
    at.power = powerOf(own);
    return at;
  }

  // The same detector with only some of its light.
  function onlyLight(at, keep) {
    var light = at.light.filter(keep);
    return Object.assign({}, at, { light: light, power: powerOf(light) });
  }

  // The power meter's own reading, 0 when the light is too weak for it.
  function reading(at) {
    var answer = O.detect.meter({ hits: at.hits });
    return answer.underRange ? 0 : answer.power;
  }

  // The angle between two directions, 0 to 180°.
  function turnBetween(a, b) {
    return Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))) / DEG;
  }

  function shapeOf(q, segment, axis) {
    return O.gauss.describe({ q: q, lam: segment.lam, m2: segment.m2[axis], n: segment.n });
  }

  // ----- The goals: each takes the lit detectors and says true or false -----

  // On a power meter: a third or more of the source's light, running square
  // (85° to 95°) to the way it left the source. Turning the source turns
  // the way it leaves, so that is no help.
  function corner(detectors) {
    return detectors.some(function (at) {
      if (at.detector !== "meter") return false;
      var turned = onlyLight(at, function (one) {
        return Math.abs(turnBetween(one.way[0].dir, one.segment.dir) - 90) <= 5;
      });
      return turned.power >= 0.99 * at.power && reading(at) >= at.sent / 3;
    });
  }

  // On a power meter: a twentieth or more of the source's light, having gone
  // through "first" and "second", straight-polarized behind each, and the
  // second way crossways to the first (85° to 95°).
  function crossed(detectors) {
    return detectors.some(function (at) {
      if (at.detector !== "meter") return false;
      return onlyLight(at, wentThroughBoth).power >= at.sent / 20 && reading(at) >= at.sent / 20;
    });
  }

  function wentThroughBoth(one) {
    var behind = { first: null, second: null };
    one.way.forEach(function (segment, i) {
      var through = i > 0 ? one.way[i - 1].finish.partId : null;
      if (through === "first" || through === "second") behind[through] = segment;
    });
    if (!behind.first || !behind.second) return false;
    var a = O.polar.named(O.polar.transform(behind.first.jones, behind.first.J0));
    var b = O.polar.named(O.polar.transform(behind.second.jones, behind.second.J0));
    if (a.shape !== "linear" || b.shape !== "linear") return false;
    var between = Math.abs(a.azimuth - b.azimuth) / DEG % 180;
    return Math.abs(between - 90) <= 5;
  }

  // On any detector: one beam with half or more of the source's light, 2.5
  // to 3.5 times as wide as it left the source, across and up, and still
  // parallel: its waves bend less than a sphere 5 m in radius, so over the
  // next metre it grows or shrinks by a fifth at most. Light that is wide
  // only because it has run far does not count: it must be 1.5 times wider
  // than it would be there by itself.
  function wider(detectors) {
    return detectors.some(function (at) {
      return at.light.some(function (one) {
        if (one.power < at.sent / 2) return false;
        return ["h", "v"].every(function (axis) {
          var start = shapeOf(one.way[0].qStart[axis], one.way[0], axis);
          var here = shapeOf(one.segment.qEnd[axis], one.segment, axis);
          var far = one.way.reduce(function (sum, segment) { return sum + segment.length; }, 0);
          var alone = start.w0 * Math.hypot(1, (start.z + far) / start.zR);
          return here.w >= 2.5 * start.w && here.w <= 3.5 * start.w && here.w >= 1.5 * alone &&
            Math.abs(here.curvature) <= 0.2;
        });
      });
    });
  }

  // On two power meters: light of one source, the readings within 5 % of
  // each other, a fifth or more of the source's light on each.
  function halves(detectors) {
    var meters = detectors.filter(function (at) { return at.detector === "meter"; }).map(function (at) {
      return { source: at.source, share: reading(at) / at.sent };
    }).filter(function (meter) { return meter.share >= 0.2; });
    return meters.some(function (a, i) {
      return meters.slice(i + 1).some(function (b) {
        return a.source === b.source && Math.abs(a.share - b.share) <= 0.05 * Math.max(a.share, b.share);
      });
    });
  }

  // On any detector: a fifth or more of the source's light, circular as the
  // card names it (polar.named: within 5° of the perfect circle), and not
  // mixed with light that is not polarized.
  function circle(detectors) {
    return detectors.some(function (at) {
      var all = O.polar.named(O.polar.sum(at.light.map(function (one) { return one.J; })));
      return at.power >= at.sent / 5 && all.shape === "circular" && !all.partly &&
        at.light.every(function (one) { return one.power < 0.05 * at.power || O.polar.named(one.J).shape === "circular"; });
    });
  }

  // On a screen: light of a source that sends out blue, green and red (a
  // twentieth or more of each), 90 % of what arrives from 495 to 575 nm
  // (the lamp's light comes in steps of 10 nm, and green glass ends at
  // about 570), and not a mere trace: a hundred-thousandth of what the source
  // sends, or more (a slit in a prism's spectrum lets about six through).
  function green(detectors, seen) {
    return detectors.some(function (at) {
      if (at.detector !== "screen" || at.power < 1e-5 * at.sent) return false;
      var sent = sentBy(seen.segments, at.source).map(function (segment) { return { power: segment.power, lam: segment.lam }; });
      var white = [[400, 500], [500, 600], [600, 701]].every(function (band) {
        return inColours(sent, band[0], band[1]) >= at.sent / 20;
      });
      var arrived = at.light.map(function (one) { return { power: one.power, lam: one.segment.lam }; });
      return white && inColours(arrived, 495, 575) >= 0.9 * at.power;
    });
  }

  function inColours(list, from, to) {
    return powerOf(list.filter(function (one) { return one.lam >= from * nm && one.lam < to * nm; }));
  }

  // On a screen or a camera: along the middle of the picture at least three
  // bright places with a dark one (less than half as bright as both) in each
  // gap, made by waves meeting. Three separate spots look the same along
  // the line, so either all the light comes as one beam (which has dark
  // places only where its own waves cancel, as behind two slits), or two
  // beams that lie over each other and can cancel at least half (meeting).
  function stripes(detectors) {
    return detectors.some(function (at) {
      if (at.detector !== "screen" && at.detector !== "camera") return false;
      if (at.power < 1e-3 * at.sent) return false;
      var strongest = Math.max.apply(null, at.light.map(function (one) { return one.power; }));
      var met = O.detect.meeting({ hits: at.hits });
      var waves = (at.hits.length === 1 || strongest >= 0.99 * at.power) || (met !== null && met.contrast >= 0.5);
      return waves && brightPlaces(alongMiddle(at)) >= 3;
    });
  }

  // How bright the middle line of the picture is, place by place.
  var FACE = {
    screen: { xMin: -0.25, xMax: 0.25, zMin: -0.08, zMax: 0.08 },
    camera: { xMin: -2.5e-3, xMax: 2.5e-3, zMin: -1.8e-3, zMax: 1.8e-3 }
  };
  var POINTS = 400;

  function alongMiddle(at) {
    var frame = O.detect.closeUp({ hits: at.hits, within: FACE[at.detector] });
    var picture = O.detect.image({
      hits: at.hits,
      grid: { xMin: frame.xMin, xMax: frame.xMax, nx: POINTS, zMin: -5e-6, zMax: 5e-6, nz: 1 }
    });
    var line = [];
    for (var i = 0; i < POINTS; i++) {
      line.push(picture.layers.reduce(function (sum, layer) { return sum + layer.irradiance[i]; }, 0));
    }
    return line;
  }

  // The bright places of a line: each at least a tenth as bright as the
  // brightest, with less than half its light between it and the next.
  function brightPlaces(line) {
    var most = Math.max.apply(null, line);
    var count = 0;
    var top = 0;            // the brightest since the last dark place
    var low = 0;            // the darkest since the last bright one
    var rising = true;
    line.forEach(function (value) {
      if (rising) {
        top = Math.max(top, value);
        if (top >= 0.1 * most && value < 0.5 * top) {
          count += 1;
          low = value;
          rising = false;
        }
        return;
      }
      low = Math.min(low, value);
      if (value >= 0.1 * most && value > 2 * low) {
        top = value;
        rising = true;
      }
    });
    return count;
  }

  // On a power meter: the light of a laser medium on the table that lases
  // (rods.light's word), not its glow: more than half of what
  // the meter reads.
  function laser(detectors, seen) {
    return detectors.some(function (at) {
      var rod = seen.rods[at.source];
      if (at.detector !== "meter" || !rod || rod.says !== "lases") return false;
      var beam = onlyLight(at, function (one) { return one.segment.sourceKind === rod.kind; });
      return reading(at) > 0 && beam.power >= 0.5 * at.power;
    });
  }

  var GOALS = {
    corner: corner, crossed: crossed, wider: wider, halves: halves,
    circle: circle, green: green, stripes: stripes, laser: laser
  };

  // ----- The tables they start with -----

  // Everything on the holes, with room between for the missing parts. None
  // of them does its challenge as it stands.
  var LIST = [
    { id: "corner", parts: [
      part("laser", "hene", hole(-14), AXIS),
      part("meter", "meter", hole(2), hole(9), 90)
    ] },
    { id: "halves", parts: [
      part("laser", "hene", hole(-14), AXIS),
      part("meter", "meter", hole(10), AXIS),
      part("meter2", "meter", hole(0), hole(9), 90)
    ] },
    { id: "green", parts: [
      part("lamp", "lamp", hole(-14), AXIS),
      part("card", "screen", hole(10), AXIS, 0, { width: 0.1 })
    ] },
    { id: "crossed", parts: [
      part("laser", "hene", hole(-14), AXIS),
      part("first", "polarizer", hole(-6), AXIS, 0, { theta: 90 * DEG }),
      part("second", "polarizer", hole(4), AXIS, 0, { theta: 0 }),
      part("meter", "meter", hole(11), AXIS)
    ] },
    { id: "circle", parts: [
      part("laser", "hene", hole(-14), AXIS),
      part("card", "screen", hole(10), AXIS)
    ] },
    { id: "wider", parts: [
      part("laser", "hene", hole(-14), AXIS),
      part("card", "screen", hole(14), AXIS)
    ] },
    { id: "stripes", parts: [
      part("laser", "green", hole(-17), AXIS),
      part("card", "screen", hole(17), AXIS)
    ] },
    { id: "laser", parts: [
      part("tube", "heneTube", hole(0), AXIS, 0, { on: true }),
      part("meter", "meter", hole(17), AXIS)
    ] }
  ];

  function byId(id) {
    return LIST.filter(function (challenge) { return challenge.id === id; })[0] || null;
  }

  function done(params) {
    var where = "OpticsEngine.challenges.done";
    check.params(where, params, ["id", "segments", "light", "hits", "rods"]);
    if (!byId(params.id)) check.fail(where, "there is no challenge " + check.describe(params.id) + ".");
    return GOALS[params.id](lit(params), params);
  }

  O.challenges = Object.freeze({ LIST: LIST, byId: byId, done: done });
})(this);
