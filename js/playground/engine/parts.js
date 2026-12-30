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
       "detector"  the beam ends here and is recorded (screen, meter, camera)
       "absorb"    the beam block: ends and is recorded
       "stop"      metal: the mount, a laser's housing (laserFront: its
                   output face, so light going back in is flagged)
     inside, outside  the glass names on each side ("air" for none)

   Settings (DEFAULTS, every one checked): sources { on }, stageMirror
   { travel } (m), polarizer { theta }, halfWave/quarterWave { theta,
   design }, lens { focal, flip }, iris { diameter }, slit { shape, width,
   diameter }, nd { od }; the others have none. Angles in rad, from h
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
    "hene", "green", "violet", "lamp",
    "mirror", "stageMirror", "bsPlate", "bsCube", "pbs",
    "polarizer", "halfWave", "quarterWave",
    "lens", "iris", "slit", "nd",
    "prism", "grating",
    "screen", "meter", "camera", "block"
  ]);

  var DEFAULTS = Object.freeze({
    hene: Object.freeze({ on: true }),
    green: Object.freeze({ on: true }),
    violet: Object.freeze({ on: true }),
    lamp: Object.freeze({ on: true }),
    stageMirror: Object.freeze({ travel: 0 }),
    polarizer: Object.freeze({ theta: 0 }),
    halfWave: Object.freeze({ theta: 0, design: 632.8 * nm }),
    quarterWave: Object.freeze({ theta: 0, design: 632.8 * nm }),
    lens: Object.freeze({ focal: 0.1, flip: false }),
    iris: Object.freeze({ diameter: 25 * mm }),
    slit: Object.freeze({ shape: "slit", width: 100e-6, diameter: 50e-6 }),
    nd: Object.freeze({ od: 1 })
  });

  // ----- The parts' numbers (doc §11) -----

  var MIRROR_R = 0.99;
  var PLATE = { glass: "fusedSilica", thickness: 5 * mm, reflV: 0.6, reflH: 0.4 };
  var CUBE = { glass: "nbk7", side: INCH, refl: 0.47, trans: 0.47 };
  var PBS = { glass: "nsf1", side: INCH, transH: 0.95, reflH: 0.05, transV: 0.0009, reflV: 0.9991 };
  var LENS = { glass: "nbk7", clear: INCH / 2, edge: 1.8 * mm, concaveCentre: 2 * mm, mount: 16.5 * mm };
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
    lamp: { length: 0.098, radius: 15.3 * mm }
  };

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

  // A thin element across the beam at u = 0, |w| ≤ half, in a mount to outer.
  function thin(type, half, outer, extra) {
    return [segment(type, point(0, -half), point(0, half), point(-1, 0), extra)].concat(mountAt(0, half, outer));
  }

  // A square block of glass, side s, centred, its four faces AR-coated.
  function glassSquare(glass, side) {
    var h = side / 2;
    var glassy = { inside: glass, outside: "air" };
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
      segment("stop", point(0, -r), point(0, r), point(1, 0), { laserFront: kind !== "lamp" }),
      segment("stop", point(back, -r), point(back, r), point(-1, 0)),
      segment("stop", point(back, r), point(0, r), point(0, 1)),
      segment("stop", point(back, -r), point(0, -r), point(0, -1))
    ];
  }

  // A plano-convex (f > 0) or plano-concave (f < 0) N-BK7 lens, its curved
  // face towards −u (flip: towards +u). R_s = |f|(n − 1) at 587.6 nm; the
  // centre is as thick as the edge plus the sag (convex), or 2 mm (concave).
  function lens(settings) {
    var nd = O.glass.index({ glass: LENS.glass, lam: 587.6 * nm });
    var f = settings.focal;
    var radius = Math.abs(f) * (nd - 1);
    var a = LENS.clear;
    var sag = radius - Math.sqrt(radius * radius - a * a);
    var convex = f > 0;
    var centreThickness = convex ? LENS.edge + sag : LENS.concaveCentre;
    var vertexU = -centreThickness / 2;
    var flatU = centreThickness / 2;
    var glassy = { inside: LENS.glass, outside: "air" };
    var curved = {
      type: "refract", shape: "arc",
      centre: point(convex ? vertexU + radius : vertexU - radius, 0),
      radius: radius,
      vertex: point(vertexU, 0),
      half: a,
      outward: convex ? 1 : -1,
      inside: LENS.glass, outside: "air"
    };
    var faces = [
      curved,
      segment("refract", point(flatU, -a), point(flatU, a), point(1, 0), glassy)
    ].concat(mountAt(0, a, LENS.mount));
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
    var glassy = { inside: PRISM.glass, outside: "air" };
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
    var r = INCH / 2;
    switch (kind) {
      case "hene":
      case "green":
      case "violet":
      case "lamp":
        return housing(kind);
      case "mirror":
      case "stageMirror": {
        var u = kind === "stageMirror" ? -s.travel : 0;
        return [segment("mirror", point(u, -r), point(u, r), point(1, 0), { refl: MIRROR_R })].concat(mountAt(u, r, 19 * mm));
      }
      case "bsPlate":
        return [
          segment("split", point(0, -r), point(0, r), point(1, 0), {
            inside: PLATE.glass, outside: "air",
            reflH: PLATE.reflH, reflV: PLATE.reflV, transH: 1 - PLATE.reflH, transV: 1 - PLATE.reflV
          }),
          segment("refract", point(-PLATE.thickness, -r), point(-PLATE.thickness, r), point(-1, 0),
            { inside: PLATE.glass, outside: "air" })
        ].concat(mountAt(0, r, 19 * mm), mountAt(-PLATE.thickness, r, 19 * mm));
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
        ]);
      }
      case "polarizer":
        return thin("polarizer", 11 * mm, 27 * mm, { theta: s.theta });
      case "halfWave":
      case "quarterWave":
        return thin("waveplate", 11 * mm, 27 * mm, {
          theta: s.theta, design: s.design, kind: kind === "halfWave" ? "half" : "quarter"
        });
      case "lens":
        return lens(s);
      case "iris":
        return thin("aperture", 12.5 * mm, 21.9 * mm, { hole: "round", radius: s.diameter / 2 });
      case "slit":
        return thin("aperture", 11.5 * mm, 16.5 * mm, s.shape === "slit"
          ? { hole: "slit", width: s.width, length: SLIT_LENGTH }
          : { hole: "round", radius: s.diameter / 2 });
      case "nd":
        return thin("filter", 11.5 * mm, 16.5 * mm, { trans: Math.pow(10, -s.od), glass: "nbk7" });
      case "prism":
        return prism();
      case "grating": {
        var g = GRATING;
        var t = g.thickness / 2;
        return [
          segment("bare", point(-t, -g.half), point(-t, g.half), point(-1, 0), { inside: g.glass, outside: "air", noLoss: true }),
          segment("grating", point(t, -g.half), point(t, g.half), point(1, 0), {
            inside: g.glass, outside: "air", period: g.period, blaze: g.blaze
          })
        ].concat(mountAt(-t, g.half, 17.5 * mm), mountAt(t, g.half, 17.5 * mm));
      }
      case "screen":
        return [segment("detector", point(0, -30 * mm), point(0, 30 * mm), point(-1, 0), { detector: "screen" })];
      case "meter":
        return thin("detector", 4.75 * mm, 16.5 * mm, { detector: "meter" });
      case "camera":
        return thin("detector", 2.485 * mm, 21 * mm, { detector: "camera" });
      case "block":
        return [segment("absorb", point(0, -20 * mm), point(0, 20 * mm), point(-1, 0), { detector: "block" })];
    }
    return [];
  }

  function build(params) {
    var where = "OpticsEngine.parts.build";
    check.params(where, params, ["kind", "settings"]);
    if (KINDS.indexOf(params.kind) === -1) {
      check.fail(where, "kind must be one of " + KINDS.join(", ") + ", got " + check.describe(params.kind) + ".");
    }
    var settings = readSettings(where, params.kind, params.settings);
    var isSource = O.sources.KINDS.indexOf(params.kind) !== -1;
    return {
      kind: params.kind,
      settings: settings,
      faces: facesOf(params.kind, settings),
      // A source's light starts just in front of its output face.
      emitter: isSource && settings.on ? { u: 1e-6, w: 0 } : null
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
    polarizerAt: polarizerAt,
    gratingEfficiency: gratingEfficiency
  });
})(this);
