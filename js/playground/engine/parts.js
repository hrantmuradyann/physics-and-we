/* ============================================================================
   parts.js — the optics of every part, as surfaces in its own frame.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P4; docs/playground-physics.md
   §1, §4, §5, §11). Numbers only; the tracer (trace.js) makes them act.

     OpticsEngine.parts.build({ kind: "lens", settings: { focal: 0.1 } })
       → { kind, settings, faces: [...], emitter }

   THE PART'S FRAME. Seen from above, in m: u along the part's own axis,
   w across it (to the left of u), the origin at the optic's centre (its
   post). The tracer turns it by the part's angle on the table.
   - A source sends its light along +u from its front, at u = 0.
   - A transmitting part (lens, polarizer, iris, filter, prism, grating,
     cube) is used with its light going along +u (either way works).
   - A mirror or a plate splitter faces +u: its coated face is at u = 0,
     with the glass, or the mount, behind it.
   - A detector's face is at u = 0 and takes light from either side.

   A FACE is a flat segment from a to b ({ u, w } points) or, for a lens, a
   circular arc (centre, radius, vertex: the arc is the part of the circle
   on the vertex's side, out to |w| ≤ half). Each face has:
     normal    for a segment, its outward normal { u, w } (towards the air
               for glass, towards the light for a mirror); for an arc,
               outward: +1 if the outward normal points away from the
               centre, −1 if towards it
     type      what it does to light:
       "refract"   AR-coated glass: refracts, reflects nothing
       "bare"      uncoated glass: Fresnel's transmitted beam and its ghost
                   (noLoss: the transmitted beam keeps all its power, for the
                   grating, whose measured efficiency includes that face)
       "split"     a coated splitter: reflH, reflV, transH, transV
       "mirror"    refl; from behind it is the mount
       "polarizer" thin, tPass and tBlock at the wavelength, axis theta
       "waveplate" thin, its fast axis at theta, made for design, kind
       "aperture"  a hole (round: radius; slit: width × length) in an
                   opaque plate as wide as the face
       "filter"    thin absorbing glass: trans = 10^(−OD), and its front
                   face's ghost
       "grating"   the grooved face: orders m with efficiencies
       "detector"  the beam ends here and is recorded (screen, meter, camera,
                   counter: the photon detector)
       "absorb"    the beam block: ends and is recorded
       "stop"      metal: the mount, a laser's housing (laserFront: its
                   output face, so light going back in is flagged), every
                   part's outline (body(): light passes a part only
                   through its holes; mirrorBack: a mirror's back plate)
     inside, outside  the glass names on each side ("air" for none)
     clear      an optic's face: the radius of its clear opening (the
                glass, the mirror, the cage's window; cage: true for that
                window, on whichever side the light comes through). A beam
                wider than it is cut to it (trace.js); light outside the
                whole part (build()'s reach) goes on past it

   Settings (DEFAULTS, every one checked): sources { on }, stageMirror
   { travel } (m), polarizer { theta }, halfWave/quarterWave { theta,
   design, size }, lens { focal, flip, size } (the size at most
   lensMaxDiameter(focal)), iris { diameter }, slit { shape, width,
   diameter, size }, nd { od, size }, mirror and bsPlate { size }; the
   others have none. size: a round optic's diameter, its mount growing
   with it (SIZES; the owner's wish, 2026-12-31). Angles in rad, from h
   towards v as read on the mount (doc §0).

   Tests: tests/playground/trace.test.js (the parts act through the tracer)
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;
  var nm = 1e-9;
  var mm = 1e-3;
  var INCH = 25.4 * mm;

  var KINDS = Object.freeze([
    "hene", "green", "violet", "lamp", "photonSource",
    "mirror", "stageMirror", "bsPlate", "bsCube", "pbs",
    "polarizer", "halfWave", "quarterWave",
    "lens", "iris", "slit", "nd",
    "prism", "grating",
    "screen", "meter", "camera", "photonDetector", "block"
  ]);

  var DEFAULTS = Object.freeze({
    hene: Object.freeze({ on: true }),
    green: Object.freeze({ on: true }),
    violet: Object.freeze({ on: true }),
    lamp: Object.freeze({ on: true }),
    photonSource: Object.freeze({ on: true }),
    stageMirror: Object.freeze({ travel: 0 }),
    mirror: Object.freeze({ size: INCH }),
    bsPlate: Object.freeze({ size: INCH }),
    polarizer: Object.freeze({ theta: 0, size: INCH }),
    halfWave: Object.freeze({ theta: 0, design: 632.8 * nm, size: INCH }),
    quarterWave: Object.freeze({ theta: 0, design: 632.8 * nm, size: INCH }),
    lens: Object.freeze({ focal: 0.1, flip: false, size: INCH }),
    iris: Object.freeze({ diameter: 25 * mm }),
    slit: Object.freeze({ shape: "slit", width: 100e-6, diameter: 50e-6, size: INCH }),
    nd: Object.freeze({ od: 1, size: INCH })
  });

  // The round optics' sizes (m, the optic's diameter), 1 inch by default:
  // the card's slider. Each mount grows with its optic, so the biggest
  // still stands on a post above the table (a rotation mount is the
  // widest for its optic). A lens is also no wider than lensMaxDiameter.
  function sizes(max) {
    return Object.freeze({ min: 10 * mm, max: max });
  }
  var SIZES = Object.freeze({
    lens: sizes(100 * mm),
    mirror: sizes(75 * mm),
    bsPlate: sizes(75 * mm),
    nd: sizes(75 * mm),
    slit: sizes(75 * mm),
    polarizer: sizes(50 * mm),
    halfWave: sizes(50 * mm),
    quarterWave: sizes(50 * mm)
  });

  // ----- The parts' numbers (doc §11) -----

  var MIRROR_R = 0.99;
  var PLATE = { glass: "fusedSilica", thickness: 5 * mm, reflV: 0.6, reflH: 0.4, ring: 16.5 * mm };
  var CUBE = { glass: "nbk7", side: INCH, refl: 0.47, trans: 0.47 };
  var PBS = { glass: "nsf1", side: INCH, transH: 0.95, reflH: 0.05, transV: 0.0009, reflV: 0.9991 };
  // ring: the mount's metal round the glass (16.5 mm round a Ø1" lens).
  var LENS = { glass: "nbk7", edge: 1.8 * mm, concaveCentre: 2 * mm, ring: 3.8 * mm };
  var PRISM = { glass: "nsf11", side: 25 * mm };
  var GRATING = { glass: "b270", thickness: 3 * mm, half: 12.5 * mm, period: 1e-3 / 300, blaze: 550 * nm };
  var SLIT_LENGTH = 3 * mm;
  // A design wavelength must be one the maker offers.
  var DESIGNS = [405 * nm, 532 * nm, 632.8 * nm];

  // The laser housings: length behind the output, and radius.
  var HOUSINGS = {
    hene: { length: 0.30, radius: 22.2 * mm },
    green: { length: 0.073, radius: 12.7 * mm },
    violet: { length: 0.04, radius: 12.7 * mm },
    lamp: { length: 0.098, radius: 15.3 * mm },
    photonSource: { length: 0.045, radius: 12.7 * mm }
  };
  // The photon detector's window: light whose middle lands outside it
  // stops on its housing (detect.js counts the share inside it).
  var COUNTER_WINDOW = 4 * mm;

  // ----- Faces -----

  function segment(type, a, b, normal, extra) {
    var face = { type: type, shape: "segment", a: a, b: b, normal: normal };
    return Object.assign(face, extra || {});
  }

  function point(u, w) {
    return { u: u, w: w };
  }

  // The mount beside a thin optic at u: metal from |w| = inner to outer.
  function mountAt(u, inner, outer) {
    return [
      segment("stop", point(u, inner), point(u, outer), point(-1, 0)),
      segment("stop", point(u, -inner), point(u, -outer), point(-1, 0))
    ];
  }

  // THE PART'S METAL, seen from above at the beam's height: a rectangle
  // from u = spec.from to u = spec.to, |w| ≤ spec.half, as the part's 3D
  // model is (js/playground/ui/models.js), so light can never pass through
  // a mount, a housing or a cage, whatever way it comes. Each wall is metal
  // but for a round hole in its middle where the light goes in and out:
  // holeFrom, holeTo (the ends, at u = from and to) and holeSides (the two
  // sides, at w = ±half), each a radius: 0 for a closed wall, Infinity for
  // no wall at all (the optic's own face is there). backOf: extra fields
  // for the wall at u = from (a mirror's back, so the page can say so).
  function body(spec) {
    var faces = [];
    function wall(a, b, normal, hole, extra) {
      var length = Math.hypot(b.u - a.u, b.w - a.w);
      if (hole >= length / 2) return;
      if (!(hole > 0)) {
        faces.push(segment("stop", a, b, normal, extra));
        return;
      }
      var cu = (a.u + b.u) / 2;
      var cw = (a.w + b.w) / 2;
      var du = (b.u - a.u) / length;
      var dw = (b.w - a.w) / length;
      faces.push(segment("stop", a, point(cu - du * hole, cw - dw * hole), normal, extra));
      faces.push(segment("stop", point(cu + du * hole, cw + dw * hole), b, normal, extra));
    }
    var h = spec.half;
    wall(point(spec.from, -h), point(spec.from, h), point(-1, 0), spec.holeFrom, spec.backOf);
    wall(point(spec.to, -h), point(spec.to, h), point(1, 0), spec.holeTo);
    wall(point(spec.from, h), point(spec.to, h), point(0, 1), spec.holeSides);
    wall(point(spec.from, -h), point(spec.to, -h), point(0, -1), spec.holeSides);
    return faces;
  }

  // The outlines of the parts' metal (m), from their 3D models: a kinematic
  // mount (its optic's face flush with the front plate at u = 0, the back
  // plate behind it), the plate splitter's thin ring, a rotation mount, a ring mount, the cage cube, and the
  // detectors' housings behind their faces (the light comes along +u).
  // Each reaches LIP past its optic's face, so a beam running exactly along
  // the face (a part turned 90° on the beam's line of holes) meets the side
  // walls inside them, never just at their ends.
  var LIP = 0.5 * mm;
  var KINEMATIC = { from: -19 * mm, to: LIP, half: 19 * mm };
  var CAGE = { half: 20.5 * mm, hole: 15.5 * mm };

  // A thin element across the beam at u = 0, |w| ≤ half, in a mount to
  // outer. clear: an optic cuts a wider beam to its opening (an aperture
  // or a detector does its own sums).
  function thin(type, half, outer, extra, clear) {
    var face = Object.assign({}, extra, clear ? { clear: half } : {});
    return [segment(type, point(0, -half), point(0, half), point(-1, 0), face)].concat(mountAt(0, half, outer));
  }

  // A square block of glass, side s, centred, its four faces AR-coated.
  function glassSquare(glass, side) {
    var h = side / 2;
    var glassy = { inside: glass, outside: "air", clear: CAGE.hole, cage: true };
    return [
      segment("refract", point(-h, -h), point(-h, h), point(-1, 0), glassy),
      segment("refract", point(h, -h), point(h, h), point(1, 0), glassy),
      segment("refract", point(-h, -h), point(h, -h), point(0, -1), glassy),
      segment("refract", point(-h, h), point(h, h), point(0, 1), glassy)
    ];
  }

  // A laser's or the lamp's housing behind its output (u from −length to 0).
  function housing(kind) {
    var size = HOUSINGS[kind];
    var r = size.radius;
    var back = -size.length;
    return [
      segment("stop", point(0, -r), point(0, r), point(1, 0), { laserFront: kind !== "lamp" && kind !== "photonSource" }),
      segment("stop", point(back, -r), point(back, r), point(-1, 0)),
      segment("stop", point(back, r), point(0, r), point(0, 1)),
      segment("stop", point(back, -r), point(0, -r), point(0, -1))
    ];
  }

  // The curved face's radius R_s = |f|(n − 1) at 587.6 nm.
  function lensRadius(focal) {
    return Math.abs(focal) * (O.glass.index({ glass: LENS.glass, lam: 587.6 * nm }) - 1);
  }

  // The widest lens of this focal length: its glass no wider than 0.99 of
  // its curved face's sphere (a short lens is nearly a half ball), and at
  // most LENS.maxDiameter.
  function lensMaxDiameter(focal) {
    check.between("OpticsEngine.parts.lensMaxDiameter", "focal", Math.abs(focal), 0.02, 1.0);
    return Math.min(SIZES.lens.max, 2 * 0.99 * lensRadius(focal));
  }

  // A plano-convex (f > 0) or plano-concave (f < 0) N-BK7 lens of the
  // set size, its curved face towards −u (flip: towards +u). The
  // centre is as thick as the edge plus the sag (convex), or 2 mm
  // (concave), centred on u = 0. Its metal: the ring, LENS.ring round the
  // glass's rim (where the 3D model holds it, models.js), and the outline
  // round the glass and the ring.
  function lens(settings) {
    var f = settings.focal;
    var radius = lensRadius(f);
    var a = settings.size / 2;
    var outer = a + LENS.ring;
    var sag = radius - Math.sqrt(radius * radius - a * a);
    var convex = f > 0;
    var centreThickness = convex ? LENS.edge + sag : LENS.concaveCentre;
    var vertexU = -centreThickness / 2;
    var flatU = centreThickness / 2;
    var front = convex ? vertexU : vertexU - sag;      // the glass's front end along u
    var rimU = convex ? sag / 2 : -sag / 2;            // the middle of its rim, in the ring
    // clear: the glass's radius; a beam wider than the glass is cut to it (trace.js).
    var glassy = { inside: LENS.glass, outside: "air", clear: a };
    var curved = {
      type: "refract", shape: "arc",
      centre: point(convex ? vertexU + radius : vertexU - radius, 0),
      radius: radius,
      vertex: point(vertexU, 0),
      half: a,
      outward: convex ? 1 : -1,
      inside: LENS.glass, outside: "air",
      clear: a
    };
    var faces = [
      curved,
      segment("refract", point(flatU, -a), point(flatU, a), point(1, 0), glassy)
    ].concat(mountAt(rimU, a, outer), body({
      from: Math.min(-4 * mm, front - LIP), to: Math.max(5 * mm, flatU + LIP),
      half: outer, holeFrom: a, holeTo: a, holeSides: 0
    }));
    if (settings.flip) faces = faces.map(mirrorFace);
    return faces;
  }

  // The same face seen with u turned round (u → −u).
  function mirrorFace(face) {
    var flipped = Object.assign({}, face);
    var turn = function (p) { return point(-p.u, p.w); };
    if (face.shape === "arc") {
      flipped.centre = turn(face.centre);
      flipped.vertex = turn(face.vertex);
    } else {
      flipped.a = turn(face.a);
      flipped.b = turn(face.b);
      flipped.normal = turn(face.normal);
    }
    return flipped;
  }

  // An equilateral prism standing on its base, the base along u, its apex at +w.
  function prism() {
    var s = PRISM.side;
    var h = s * Math.sqrt(3) / 2;
    var left = point(-s / 2, -h / 3);
    var right = point(s / 2, -h / 3);
    var apex = point(0, 2 * h / 3);
    var glassy = { inside: PRISM.glass, outside: "air", clear: CAGE.hole, cage: true };
    return [
      segment("bare", left, right, point(0, -1), glassy),
      segment("bare", left, apex, point(-Math.sqrt(3) / 2, 0.5), glassy),
      segment("bare", right, apex, point(Math.sqrt(3) / 2, 0.5), glassy)
    ];
  }

  // ----- Building a part -----

  function readSettings(where, kind, given) {
    var defaults = DEFAULTS[kind] || {};
    var settings = Object.assign({}, defaults);
    if (given !== undefined) {
      check.params(where, given, Object.keys(defaults));
      Object.assign(settings, given);
    }
    if ("on" in defaults && typeof settings.on !== "boolean") check.fail(where, "on must be true or false.");
    if (kind === "stageMirror") check.between(where, "travel", settings.travel, 0, 12.7 * mm);
    if ("theta" in defaults) check.finite(where, "theta", settings.theta);
    if ("design" in defaults && DESIGNS.indexOf(settings.design) === -1) {
      check.fail(where, "design must be one of 405e-9, 532e-9, 632.8e-9 m, got " + check.describe(settings.design) + ".");
    }
    if (kind === "lens") {
      check.between(where, "focal", Math.abs(settings.focal), 0.02, 1.0);
      if (typeof settings.flip !== "boolean") check.fail(where, "flip must be true or false.");
    }
    if (SIZES[kind]) {
      var widest = kind === "lens" ? lensMaxDiameter(settings.focal) : SIZES[kind].max;
      check.between(where, "size", settings.size, SIZES[kind].min, widest);
    }
    if (kind === "iris") check.between(where, "diameter", settings.diameter, 1.4 * mm, 25 * mm);
    if (kind === "slit") {
      if (settings.shape !== "slit" && settings.shape !== "pinhole") {
        check.fail(where, 'shape must be "slit" or "pinhole", got ' + check.describe(settings.shape) + ".");
      }
      check.between(where, "width", settings.width, 5e-6, 500e-6);
      check.between(where, "diameter", settings.diameter, 25e-6, 100e-6);
    }
    if (kind === "nd") check.between(where, "od", settings.od, 0.1, 4);
    return settings;
  }

  function facesOf(kind, s) {
    // A round optic and its mount, k times its 1-inch size.
    var k = SIZES[kind] ? s.size / INCH : 1;
    var r = k * INCH / 2;
    switch (kind) {
      case "hene":
      case "green":
      case "violet":
      case "lamp":
      case "photonSource":
        return housing(kind);
      case "mirror":
      case "stageMirror": {
        var u = kind === "stageMirror" ? -s.travel : 0;
        return [segment("mirror", point(u, -r), point(u, r), point(1, 0), { refl: MIRROR_R, clear: r })].concat(body({
          from: u + k * KINEMATIC.from, to: u + KINEMATIC.to, half: k * KINEMATIC.half,
          holeFrom: 0, holeTo: r, holeSides: 0, backOf: { mirrorBack: true }
        }));
      }
      case "bsPlate":
        return [
          segment("split", point(0, -r), point(0, r), point(1, 0), {
            inside: PLATE.glass, outside: "air", clear: r,
            reflH: PLATE.reflH, reflV: PLATE.reflV, transH: 1 - PLATE.reflH, transV: 1 - PLATE.reflV
          }),
          segment("refract", point(-PLATE.thickness, -r), point(-PLATE.thickness, r), point(-1, 0),
            { inside: PLATE.glass, outside: "air", clear: r })
        ].concat(mountAt(-PLATE.thickness, r, k * PLATE.ring), body({
          // A ring no deeper than the glass, open on both sides, so light
          // crosses it at 45° from any of the four ways. A wider plate is
          // no thicker.
          from: -PLATE.thickness - LIP, to: LIP, half: k * PLATE.ring,
          holeFrom: r, holeTo: r, holeSides: 0
        }));
      case "bsCube":
      case "pbs": {
        var spec = kind === "pbs" ? PBS : CUBE;
        var half = spec.side / 2;
        var split = kind === "pbs"
          ? { reflH: PBS.reflH, reflV: PBS.reflV, transH: PBS.transH, transV: PBS.transV }
          : { reflH: CUBE.refl, reflV: CUBE.refl, transH: CUBE.trans, transV: CUBE.trans };
        return glassSquare(spec.glass, spec.side).concat([
          segment("split", point(-half, -half), point(half, half), point(-Math.SQRT1_2, Math.SQRT1_2),
            Object.assign({ inside: spec.glass, outside: spec.glass }, split))
        ], cage());
      }
      case "polarizer":
        return thin("polarizer", k * 11 * mm, k * 27 * mm, { theta: s.theta }, true).concat(rotationMount(k));
      case "halfWave":
      case "quarterWave":
        return thin("waveplate", k * 11 * mm, k * 27 * mm, {
          theta: s.theta, design: s.design, kind: kind === "halfWave" ? "half" : "quarter"
        }, true).concat(rotationMount(k));
      case "lens":
        return lens(s);
      case "iris":
        return thin("aperture", 12.5 * mm, 21.9 * mm, { hole: "round", radius: s.diameter / 2 }).concat(body({
          from: -3.3 * mm, to: 3.3 * mm, half: 21.85 * mm, holeFrom: 12.5 * mm, holeTo: 12.5 * mm, holeSides: 0
        }));
      case "slit":
        return thin("aperture", k * 11.5 * mm, k * 16.5 * mm, s.shape === "slit"
          ? { hole: "slit", width: s.width, length: SLIT_LENGTH }
          : { hole: "round", radius: s.diameter / 2 }).concat(ringMount(k * 11.5 * mm, k));
      case "nd":
        return thin("filter", k * 11.5 * mm, k * 16.5 * mm, { trans: Math.pow(10, -s.od), glass: "nbk7" }, true)
          .concat(ringMount(k * 11.5 * mm, k));
      case "prism":
        return prism().concat(cage());
      case "grating": {
        var g = GRATING;
        var t = g.thickness / 2;
        return [
          segment("bare", point(-t, -g.half), point(-t, g.half), point(-1, 0), {
            inside: g.glass, outside: "air", noLoss: true, clear: g.half
          }),
          segment("grating", point(t, -g.half), point(t, g.half), point(1, 0), {
            inside: g.glass, outside: "air", period: g.period, blaze: g.blaze, clear: g.half
          })
        ].concat(mountAt(-t, g.half, 17.5 * mm), mountAt(t, g.half, 17.5 * mm), body({
          from: -7 * mm, to: 4 * mm, half: 17.5 * mm, holeFrom: g.half, holeTo: g.half, holeSides: 0
        }));
      }
      case "screen":
        // The card's thin edges too, so light along it stops on them.
        return [segment("detector", point(0, -30 * mm), point(0, 30 * mm), point(-1, 0), { detector: "screen" })].concat(body({
          from: -0.75 * mm, to: 0.75 * mm, half: 30 * mm, holeFrom: Infinity, holeTo: Infinity, holeSides: 0
        }));
      case "meter":
        return thin("detector", 4.75 * mm, 16.5 * mm, { detector: "meter" }).concat(housingBehind(12 * mm, 16.5 * mm, 4.75 * mm));
      case "camera":
        return thin("detector", 2.485 * mm, 21 * mm, { detector: "camera" }).concat(housingBehind(24 * mm, 20.9 * mm, 2.485 * mm));
      case "photonDetector":
        return thin("detector", COUNTER_WINDOW, 15 * mm, { detector: "counter" }).concat(housingBehind(40 * mm, 17 * mm, COUNTER_WINDOW));
      case "block":
        return [segment("absorb", point(0, -20 * mm), point(0, 20 * mm), point(-1, 0), { detector: "block" })]
          .concat(housingBehind(12 * mm, 20 * mm, Infinity));
    }
    return [];
  }

  // A rotation mount (polarizer, wave plates): its ring and turning ring,
  // k times its 1-inch size.
  function rotationMount(k) {
    return body({ from: k * -6 * mm, to: k * 12 * mm, half: k * 27 * mm, holeFrom: k * 11 * mm, holeTo: k * 11 * mm, holeSides: 0 });
  }

  // A plain ring mount (slit, filter) round an opening of this radius, k
  // times its 1-inch size (1 if left out).
  function ringMount(opening, k) {
    var scale = k || 1;
    return body({ from: scale * -4 * mm, to: scale * 5 * mm, half: scale * 16.5 * mm, holeFrom: opening, holeTo: opening, holeSides: 0 });
  }

  // The cage cube round a cube or the prism: a window in each side.
  function cage() {
    return body({ from: -CAGE.half, to: CAGE.half, half: CAGE.half, holeFrom: CAGE.hole, holeTo: CAGE.hole, holeSides: CAGE.hole });
  }

  // A detector's housing behind its face at u = 0 (the light comes along
  // +u): closed at the back and the sides; its front is the face's mount.
  function housingBehind(depth, half, opening) {
    return body({ from: -LIP, to: depth, half: half, holeFrom: opening, holeTo: 0, holeSides: 0 });
  }

  function reachOf(faces) {
    var reach = 0;
    faces.forEach(function (face) {
      if (face.shape === "arc") reach = Math.max(reach, face.half);
      else reach = Math.max(reach, Math.abs(face.a.w), Math.abs(face.b.w));
    });
    return reach;
  }

  function build(params) {
    var where = "OpticsEngine.parts.build";
    check.params(where, params, ["kind", "settings"]);
    if (KINDS.indexOf(params.kind) === -1) {
      check.fail(where, "kind must be one of " + KINDS.join(", ") + ", got " + check.describe(params.kind) + ".");
    }
    var settings = readSettings(where, params.kind, params.settings);
    var isSource = O.sources.KINDS.indexOf(params.kind) !== -1;
    var faces = facesOf(params.kind, settings);
    return {
      kind: params.kind,
      settings: settings,
      faces: faces,
      // A source's light starts just in front of its output face.
      emitter: isSource && settings.on ? { u: 1e-6, w: 0 } : null,
      // How far the part reaches across its axis (m): a beam wider than
      // that goes on past it (trace.js).
      reach: reachOf(faces),
      // A source's housing is a long tube, and a beam can meet it from the
      // side: its length behind its output face (m). 0 for the other parts.
      tube: isSource ? HOUSINGS[params.kind].length : 0
    };
  }

  // The polarizer's pass transmittance and extinction ratio (doc §5), read
  // linearly between the maker's points, held at the ends.
  var POLARIZER = {
    lam: [400, 450, 500, 550, 600, 650, 700],
    tPass: [0.45, 0.80, 0.855, 0.825, 0.79, 0.795, 0.84],
    ratio: [250, 1200, 6500, 17500, 17500, 18000, 18500]
  };

  function between(xs, ys, x) {
    if (x <= xs[0]) return ys[0];
    for (var i = 1; i < xs.length; i++) {
      if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    }
    return ys[ys.length - 1];
  }

  function polarizerAt(lam) {
    var x = lam / nm;
    var tPass = between(POLARIZER.lam, POLARIZER.tPass, x);
    return { tPass: tPass, tBlock: tPass / between(POLARIZER.lam, POLARIZER.ratio, x) };
  }

  // The grating's first-order efficiency as the maker measured it; K(λ)
  // scales the scalar blaze curve sinc²(m − λ_B/λ) to it (doc §4).
  var GRATING_FIRST = { lam: [405, 532, 633], eta: [0.42, 0.74, 0.66] };

  function sinc(x) {
    return x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
  }

  function gratingEfficiency(lam, order) {
    var x = lam / nm;
    var first = between(GRATING_FIRST.lam, GRATING_FIRST.eta, x);
    var k = first / Math.pow(sinc(1 - GRATING.blaze / lam), 2);
    return k * Math.pow(sinc(order - GRATING.blaze / lam), 2);
  }

  O.parts = Object.freeze({
    KINDS: KINDS,
    DEFAULTS: DEFAULTS,
    build: build,
    SIZES: SIZES,
    lensMaxDiameter: lensMaxDiameter,
    polarizerAt: polarizerAt,
    gratingEfficiency: gratingEfficiency
  });
})(this);
