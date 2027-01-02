/* ============================================================================
   outlines.js — WHAT OF A PART STANDS IN A WIDE BEAM (docs/playground-
   physics.md §9, "Shadows"; the owner, 2027-01-02: "if there is some part,
   light doesnt go through it ... this is fundamental law")

   The faces of parts.js are what a beam's middle meets. A beam is wider than
   its middle: the rest of it falls on the part's body, its clamps, its post
   and the foot it stands on, and behind each of them it is dark (trace.js
   pastPart). Here every part is made of a few simple solids, as its 3D model
   is (ui/models.js; tests/playground/shade-checks.js compares the two from all
   sides and with several lights):

   OpticsEngine.outlines.solidsOf({ kind, settings, up })
     up   how far the part's own outline goes up and down from the beam (m)
     →  { body, rest }, lists of solids; body null: one solid, the outline of
        all its faces (trace.js outlineOf)
   a solid, in the part's own frame (u along its axis, w to its left, heights
   beside the beam's; m):
     { shape: "box",  from, to, left, right, low, high }
     { shape: "tube", from, to, radius }          along the part's axis
     { shape: "disc", u, w, half, low, high }     standing: round from above

   OpticsEngine.outlines.seen({ solid, angle })
     the solid as light sees it that runs at `angle` to the part's axis:
     →  { centre, middle, round, up, rise, near, far }: a rectangle, or a tube
        with its round ends (gauss.js shareOnTube), centre to the light's left
        of the part's middle, rise above the beam; near, far: how deep it goes,
        along the light from the part's middle
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var mm = 1e-3;
  var INCH = 25.4;               // mm, as all sizes here

  function box(from, to, left, right, low, high) {
    return { shape: "box", from: from * mm, to: to * mm, left: left * mm, right: right * mm, low: low * mm, high: high * mm };
  }
  function tube(from, to, radius) {
    return { shape: "tube", from: from * mm, to: to * mm, radius: radius * mm };
  }
  function disc(u, w, half, low, high) {
    return { shape: "disc", u: u * mm, w: w * mm, half: half * mm, low: low * mm, high: high * mm };
  }

  // ----- The bodies that are more than one solid -----

  // A laser module in its ring mount, 12 mm behind its front.
  function module(body) { return [tube(-16, -8, 16.5), tube(-18, -6, 11.7)].concat(body); }

  // A laser rod between its two rings (the faces: parts.js laserRod).
  function rod(settings) {
    var end = settings.length / mm / 2;
    var ring = Math.min(10, 0.3 * 2 * end);
    return [tube(-end, ring - end, 11), tube(end - ring, end, 11), tube(-end, end, 3)];
  }

  var BODIES = {
    green: function () { return module([tube(-72.8, 0, 5.5), tube(-80.8, -72.8, 3)]); },
    violet: function () { return module([tube(-40, 0, 5.5), tube(-48, -40, 3)]); },
    tunable: function () { return module([tube(-50, 0.3, 8.3), tube(-68, -50, 3)]); },
    photonSource: function () { return module([tube(-30, 0, 6), tube(-48, -30, 3)]); },
    gasLamp: function () { return [tube(-60, 0, 15.8), box(-92, -60, -16, 16, -18, 18), tube(-100, -92, 4.5)]; },
    ruby: rod,
    ndYag: rod,
    sugarTube: function (settings) {
      var end = settings.length / mm / 2;
      return [tube(-end - 0.5, 12 - end, 15), tube(end - 12, end + 0.5, 15), tube(-end, end, 12)];
    },
    meter: function () { return [tube(-0.5, 12, 16.5), tube(12, 18, 3)]; },
    spectrometer: function () { return [tube(-0.5, 25, 11), tube(25, 41, 3.3)]; },
    photonDetector: function () { return [box(10, 40, -17, 17, -17, 17), tube(-0.5, 10, 9)]; },
    camera: function () { return [box(0, 24, -20.9, 20.9, -20.9, 20.9), tube(-6, 0, 14.5)]; },
    photonCamera: function () { return [box(0, 12, -50, 50, -50, 50), box(12, 150, -50, 50, -47, 47), tube(-12, 0, 20), tube(150, 168, 6)]; }
  };

  // ----- Posts, clamps and what else is on a part -----

  // Where its posts are along its axis; one at 0 where it is not here.
  var POSTS = {
    hene: [-60, -240], infrared: [-25, -115], pumpDiode: [-25, -75], pumpGreen: [-25, -135],
    green: [-12], violet: [-12], tunable: [-12], photonSource: [-12], lamp: [-50], gasLamp: [-22],
    heneTube: [-90, 90], ruby: [], ndYag: [], flashlamp: [], photonCamera: [],
    mirror: [-9.5], curvedMirror: [-9.5], stageMirror: [], partMirror: [-2.5], dichroic: [-2.5], bsPlate: [-2.5],
    screen: [7.8], spectrometer: [12.5], photonDetector: [25]
  };
  // These are bigger with their optic but no thicker, so their post stays.
  var SAME_DEPTH = ["partMirror", "dichroic", "bsPlate", "oneWayMirror"];

  // The two screws that turn a mirror's mount, behind it.
  var KNOBS = [box(-31, -19, 7.5, 18.5, 7.5, 18.5), box(-31, -19, -18.5, -7.5, -18.5, -7.5)];
  function cradle(from, to, half, low, high) { return box(from, to, -half, half, low, high); }
  // Where a mount's ring is held: wider than the post under a big one.
  var PLATE_FOOT = cradle(-5.5, 0.5, 6, -23, -15);
  var RING_FOOT = cradle(-4, 4, 6, -23, -15);
  var TURNING_FOOT = cradle(-6, 6, 7, -35, -25);

  var CLAMPS = {
    hene: [-60, -240].reduce(function (all, u) {
      return all.concat(cradle(u - 10, u + 10, 25, -34, -20), box(u - 10, u + 10, -25, -17, -22, -6), box(u - 10, u + 10, 17, 25, -22, -6));
    }, []),
    infrared: [cradle(-33, -17, 17, -30, -18), cradle(-123, -107, 17, -30, -18)],
    pumpDiode: [cradle(-33, -17, 17, -26, -14), cradle(-83, -67, 17, -26, -14)],
    pumpGreen: [cradle(-33, -17, 17, -28, -16), cradle(-143, -127, 17, -28, -16)],
    heneTube: [cradle(-97, -83, 12, -22.5, -10.5), cradle(83, 97, 12, -22.5, -10.5), disc(-144, 0, 3.5, -19.5, -11.5)],
    flashlamp: [disc(-41.5, 0, 4.5, -91, -5), disc(41.5, 0, 4.5, -91, -5), cradle(-55, 55, 11, -100, -91)],
    mirror: KNOBS,
    curvedMirror: KNOBS,
    faraday: [cradle(-20, 20, 10, 20, 25), cradle(-15, 15, 8, -28.5, -20)],
    grating: [cradle(4, 6, 17, -17, 17)],
    calcite: [disc(0, 0, 26, -16, -10), disc(0, 0, 12, -21, -15)],
    glassBlock: [disc(0, 0, 47, -31, -25), disc(0, 0, 12, -36, -30)],
    rightPrism: [disc(0, 0, 32, -18.5, -12.5), disc(0, 0, 12, -23.5, -18), box(-20.5, -15.5, 15.5, 20.5, -12.5, 37.5), box(-22.5, -0.5, 0.5, 22.5, 26, 31), disc(-5, 5, 4, 12.5, 38)],
    ball: [cradle(-7, 7, 28, -35, -25)],
    iris: [cradle(2.5, 5.5, 4.2, 20, 32), cradle(-3, 3, 6, -29, -21)],
    partMirror: [PLATE_FOOT],
    dichroic: [PLATE_FOOT],
    bsPlate: [PLATE_FOOT],
    oneWayMirror: [cradle(-2.8, 2.8, 6, -23, -15), cradle(-18, 18, 8, 16, 20)],
    polarizer: [TURNING_FOOT],
    halfWave: [TURNING_FOOT],
    quarterWave: [TURNING_FOOT],
    nd: [RING_FOOT],
    colourFilter: [RING_FOOT],
    slit: [RING_FOOT],
    slide: [RING_FOOT],
    meter: [cradle(6, 26, 8, -24, -12)],
    camera: [cradle(24, 44, 4, -14, -6)],
    pairSource: [disc(22, 0, 4, -25, -13)],
    photonDetector: [disc(25, 0, 9.5, 16, 40), cradle(40, 48, 3, -11, -5)],
    photonCamera: [disc(75, 0, 19, -90, -46), cradle(25, 125, 35, -100, -90)]
  };

  // These depend on how the part is set.
  var CLAMPS_SET = {
    ruby: rodLegs,
    ndYag: rodLegs,
    sugarTube: function (settings) {
      var at = settings.length / mm / 2 - 6;
      return [cradle(-at - 6, 6 - at, 8, -21.5, -13), cradle(at - 6, at + 6, 8, -21.5, -13)];
    },
    // The stage's table moves with the mirror, its base and its screw do not.
    stageMirror: function (settings) {
      var travel = -settings.travel / mm;          // against the axis (parts.js)
      return KNOBS.concat(disc(-9.5, 0, 6.3, -75, -18), cradle(-30.5, 30.5, 30.5, -87, -73)).map(function (one) { return moved(one, travel); })
        .concat(cradle(-30.5, 30.5, 30.5, -100, -87), cradle(-99, -30, 7.5, -95, -80));
    },
    screen: function (settings) {
      var hold = -Math.min(50, settings.height / mm / 2 - 8);
      return [cradle(0.7, 14.8, 15, hold - 6, hold + 6)];
    }
  };

  // The same solid, moved along the axis (mm).
  function moved(one, by) {
    if (one.shape === "disc") return Object.assign({}, one, { u: one.u + by * mm });
    return Object.assign({}, one, { from: one.from + by * mm, to: one.to + by * mm });
  }

  function rodLegs(settings) {
    var length = settings.length / mm;
    var at = length / 2 - Math.min(10, 0.3 * length) / 2;
    var foot = Math.max(40, length + 12) / 2;
    var legs = length > 35 ? [disc(-at, 0, 4.5, -91, -10), disc(at, 0, 4.5, -91, -10)]
      : [cradle(-length / 2, length / 2, 6, -18.5, -10), disc(0, 0, 4.5, -91, -14)];
    return legs.concat(cradle(-foot, foot, 11, -100, -91));
  }

  // A post with the holder it stands in, its thumbscrew (to the right of it)
  // and its base; up: how far the part above it goes down from the beam (mm).
  function post(u, up) {
    // Under a big part it has a shorter holder.
    var holder = -90.5 + Math.min(50, Math.max(2, 80 - up));
    return [
      disc(u, 0, 6.35, holder, -0.9 * up), disc(u, 0, 9.5, -91, holder),
      box(u - 5.5, u + 5.5, -25.5, -9, holder - 17.5, holder - 6.5), box(u - 37.5, u + 37.5, -12.7, 12.7, -100, -90.5)
    ];
  }

  // Where one solid of a body ends and a bigger one begins, it reaches a little
  // into that one: light seen from their sides never slips between the two.
  function joined(body) {
    function size(one) { return one.shape === "tube" ? one.radius : one.high; }
    return body.map(function (one) {
      var all = Object.assign({}, one);
      body.forEach(function (other) {
        if (size(other) <= size(one)) return;
        if (other.from === one.to) all.to += 1 * mm;
        if (other.to === one.from) all.from -= 1 * mm;
      });
      return all;
    });
  }

  function solidsOf(params) {
    var kind = params.kind;
    var settings = params.settings;
    var k = typeof settings.size === "number" ? settings.size / mm / INCH : 1;
    var deep = SAME_DEPTH.indexOf(kind) === -1 ? k : 1;
    var up = params.up / mm;
    var posts = POSTS[kind] || [0];
    if (kind === "ball") up = 34;              // its glass plate is clamped far below the light
    if (kind === "sugarTube") posts = [6 - settings.length / mm / 2, settings.length / mm / 2 - 6];
    var rest = CLAMPS_SET[kind] ? CLAMPS_SET[kind](settings) : (CLAMPS[kind] || []).map(function (one) { return grown(one, k, deep); });
    posts.forEach(function (u) { rest = rest.concat(post(deep * u, up)); });
    return { body: BODIES[kind] ? joined(BODIES[kind](settings)) : null, rest: rest };
  }

  // The same box k times bigger, and `deep` times along the axis.
  function grown(one, k, deep) {
    if (k === 1 || one.shape !== "box") return one;
    return {
      shape: "box", from: deep * one.from, to: deep * one.to, left: k * one.left, right: k * one.right,
      low: k * one.low, high: k * one.high
    };
  }

  // ----- As the light sees it -----

  function seen(params) {
    var one = params.solid;
    var c = Math.cos(params.angle);
    var s = Math.sin(params.angle);
    // Of a place (u, w): how far to the light's left, and how far along it.
    function left(u, w) { return w * c - u * s; }
    function along(u, w) { return u * c + w * s; }
    if (one.shape === "disc") {
      return {
        centre: left(one.u, one.w), middle: one.half, round: 0, up: (one.high - one.low) / 2, rise: (one.high + one.low) / 2,
        near: along(one.u, one.w) - one.half, far: along(one.u, one.w) + one.half
      };
    }
    if (one.shape === "tube") {
      var half = Math.abs(left(one.from, 0) - left(one.to, 0)) / 2;
      var ends = [along(one.from, 0), along(one.to, 0)];
      return {
        centre: (left(one.from, 0) + left(one.to, 0)) / 2, middle: half, round: one.radius * Math.abs(c), up: one.radius, rise: 0,
        near: Math.min(ends[0], ends[1]) - one.radius * Math.abs(s), far: Math.max(ends[0], ends[1]) + one.radius * Math.abs(s)
      };
    }
    var corners = [[one.from, one.left], [one.from, one.right], [one.to, one.left], [one.to, one.right]];
    var aside = corners.map(function (p) { return left(p[0], p[1]); });
    var deep = corners.map(function (p) { return along(p[0], p[1]); });
    var from = Math.min.apply(null, aside);
    var to = Math.max.apply(null, aside);
    return {
      centre: (from + to) / 2, middle: (to - from) / 2, round: 0, up: (one.high - one.low) / 2, rise: (one.high + one.low) / 2,
      near: Math.min.apply(null, deep), far: Math.max.apply(null, deep)
    };
  }

  O.outlines = Object.freeze({ solidsOf: solidsOf, seen: seen });
})(this);
