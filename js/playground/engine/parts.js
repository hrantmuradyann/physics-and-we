/* ============================================================================
   parts.js — the optics of every part, as surfaces in its own frame.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P4; docs/playground-physics.md
   §1, §4, §5, §11). Numbers only; the tracer (trace.js) makes them act.

     OpticsEngine.parts.build({ kind: "lens", settings: { focal: 0.1 } })
       → { kind, settings, faces: [...], emitter, rodLength, ... }

   THE PART'S FRAME. Seen from above, in m: u along the part's own axis,
   w across it (to the left of u), the origin at the optic's centre (its
   post). The tracer turns it by the part's angle on the table.
   - A source sends its light along +u from its front, at u = 0.
   - A transmitting part (lens, polarizer, iris, filter, prism, grating,
     cube) is used with its light going along +u (either way works).
   - A mirror or a plate splitter faces +u: its coated face is at u = 0,
     with the glass, or the mount, behind it. A one-way mirror lets light
     through along +u and reflects light that comes the other way.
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
       "calcite"   a coated face of the calcite crystal: upright light
                   refracts as in glass, level light in its own way
                   (calcite.js)
       "bare"      uncoated glass: Fresnel's transmitted beam and its ghost
                   (noLoss: the transmitted beam keeps all its power, for the
                   grating, whose measured efficiency includes that face)
       "split"     a coated splitter: reflH, reflV, transH, transV
       "mirror"    refl; from behind it is the mount
       "oneway"    thin, its axis theta: a one-way mirror (polar.oneWay)
       "polarizer" thin, tPass and tBlock at the wavelength, axis theta
       "waveplate" thin, its fast axis at theta, made for design, kind
       "aperture"  a hole (round: radius; slit: width × length) in an
                   opaque plate as wide as the face; outer: half of it from
                   its one outer edge to the other. open, for slits: each
                   one's [from, to] across the plate, one or two of them.
                   letter, for the slide: its boxes (LETTER)
       "filter"    thin absorbing glass: trans = 10^(−OD), or a colour
                   filter's, by its colour (filterAt), and its front
                   face's ghost
       "grating"   the grooved face: orders m with efficiencies
       "detector"  the beam ends here and is recorded (screen, meter, camera,
                   spectrometer, counter: the photon detector, photonCamera)
       "absorb"    the beam block: ends and is recorded
       "stop"      metal: the mount, a laser's housing (laserFront: its
                   output face, so light going back in is flagged), every
                   part's outline (body(): light passes a part only
                   through its holes; mirrorBack: a mirror's back plate)
     cylinder   an arc that is a cylinder's, not a sphere's: flat up and down
     bulge      a flat segment that is curved up and down (1/m, above 0 when
                it bulges out of the glass): a cylinder lying on its side
     inside, outside  the glass names on each side ("air" for none)
     clear      an optic's face: the radius of its clear opening (the
                glass, the mirror, the cage's window; cage: true for that
                window, on whichever side the light comes through; high: for
                the flat face of a block or a prism with no mount round it,
                half its height: that opening is a rectangle, clear half
                its width). A beam
                wider than it is cut to it (trace.js); light outside the
                whole part (build()'s reach) goes on past it

   Settings (DEFAULTS, every one checked): sources { on }, stageMirror
   { travel } (m), polarizer { theta }, halfWave/quarterWave { theta,
   design, size }, partMirror { refl, size } (refl: the share it reflects),
   oneWayMirror { theta, size }, lens { focal, flip, size } (the size at most
   lensMaxDiameter(focal)), cylinderLens { focal, curved, size } (curved:
   "across" bends the light in the table's plane, "up" up and down),
   tunable { on, lam } (m), infrared { on, power } (W), sugarTube { sugar, length } (g in 100 ml; 0.1
   or 0.2 m), faraday { design } (the wavelength it turns by 45°),
   doubler { theta } (its crystal's own axis, from h towards v), calcite
   { side } ("left" or "right": where the second beam goes, seen along the light),
   curvedMirror { focal, size } (f = R/2; below 0 it bulges), glassBlock
   { glass } ("nbk7" or "nsf11"), iris { diameter }, slit { shape, width,
   separation, diameter, size } (shape "slit", "double" or "pinhole";
   separation: of the double slit's two, middle to middle, their width at
   most slitMaxWidth(separation)), slide { size }, ball { diameter } (BALL:
   a steel ball on a clear plate that does nothing to the light), nd { od, size }, gasLamp { on, gas }
   (sources.js GASES), colourFilter { colour, size } (FILTERS), mirror and
   bsPlate { size }, screen
   { width, height } (its card, SCREEN_SIZES), ruby and ndYag { length }
   (media.js), heneTube { on, current } (A), flashlamp, pumpDiode and
   pumpGreen { on, power } (W: pumping.js LAMP, sources.js), dichroic
   { line, passes, size } (line: the laser it is made for, m, DICHROIC;
   passes: "pump" lets the pump's shorter waves through and reflects the
   laser's light, "laser" the other way round); the others have none. size: a round optic's diameter, its mount growing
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
    "hene", "green", "violet", "tunable", "infrared", "lamp", "gasLamp", "photonSource", "pairSource",
    "ruby", "ndYag", "heneTube",
    "flashlamp", "pumpDiode", "pumpGreen",
    "mirror", "stageMirror", "partMirror", "dichroic", "oneWayMirror", "curvedMirror", "bsPlate", "bsCube", "pbs",
    "polarizer", "halfWave", "quarterWave", "sugarTube", "faraday", "doubler", "calcite",
    "lens", "cylinderLens", "iris", "slit", "slide", "ball", "nd",
    "prism", "rightPrism", "glassBlock", "grating", "colourFilter",
    "screen", "meter", "camera", "spectrometer", "photonDetector", "photonCamera", "block"
  ]);

  var DEFAULTS = Object.freeze({
    hene: Object.freeze({ on: true }),
    green: Object.freeze({ on: true }),
    violet: Object.freeze({ on: true }),
    tunable: Object.freeze({ on: true, lam: O.sources.SOURCES.tunable.lam }),
    infrared: Object.freeze({ on: true, power: O.sources.SOURCES.infrared.power }),
    lamp: Object.freeze({ on: true }),
    gasLamp: Object.freeze({ on: true, gas: "hydrogen" }),
    photonSource: Object.freeze({ on: true }),
    pairSource: Object.freeze({ on: true }),
    stageMirror: Object.freeze({ travel: 0 }),
    mirror: Object.freeze({ size: INCH }),
    curvedMirror: Object.freeze({ focal: 0.1, size: INCH }),
    partMirror: Object.freeze({ refl: 0.8, size: INCH }),
    oneWayMirror: Object.freeze({ theta: Math.PI / 2, size: INCH }),
    bsPlate: Object.freeze({ size: INCH }),
    polarizer: Object.freeze({ theta: 0, size: INCH }),
    halfWave: Object.freeze({ theta: 0, design: 632.8 * nm, size: INCH }),
    quarterWave: Object.freeze({ theta: 0, design: 632.8 * nm, size: INCH }),
    sugarTube: Object.freeze({ sugar: 50, length: 0.2 }),
    faraday: Object.freeze({ design: 632.8 * nm }),
    doubler: Object.freeze({ theta: Math.PI / 2 }),
    calcite: Object.freeze({ side: "left" }),
    lens: Object.freeze({ focal: 0.1, flip: false, size: INCH }),
    cylinderLens: Object.freeze({ focal: 0.1, curved: "across", size: INCH }),
    glassBlock: Object.freeze({ glass: "nbk7" }),
    iris: Object.freeze({ diameter: 25 * mm }),
    slit: Object.freeze({ shape: "slit", width: 100e-6, separation: 250e-6, diameter: 50e-6, size: INCH }),
    slide: Object.freeze({ size: INCH }),
    ball: Object.freeze({ diameter: 3 * mm }),
    nd: Object.freeze({ od: 1, size: INCH }),
    colourFilter: Object.freeze({ colour: "red", size: INCH }),
    ruby: Object.freeze({ length: O.media.get("ruby").length.usual }),
    ndYag: Object.freeze({ length: O.media.get("ndYag").length.usual }),
    heneTube: Object.freeze({ on: false, current: O.media.get("heneTube").discharge.peak }),
    flashlamp: Object.freeze({ on: false, power: 100e3 }),
    pumpDiode: Object.freeze({ on: true, power: O.sources.SOURCES.pumpDiode.power }),
    pumpGreen: Object.freeze({ on: true, power: O.sources.SOURCES.pumpGreen.power }),
    dichroic: Object.freeze({ line: 1064 * nm, passes: "pump", size: INCH }),
    screen: Object.freeze({ width: 60 * mm, height: 75 * mm })
  });

  // The round optics' sizes (m, the optic's diameter), 1 inch by default:
  // the card's slider. Each mount grows with its optic, so the biggest
  // still stands on a post above the table (a rotation mount is the
  // widest for its optic). A lens is also no wider than lensMaxDiameter;
  // a narrower plate's mount would cut light crossing it at 45°.
  function sizes(max, min) {
    return Object.freeze({ min: min || 10 * mm, max: max });
  }
  var SIZES = Object.freeze({
    lens: sizes(100 * mm),
    cylinderLens: sizes(100 * mm),
    mirror: sizes(75 * mm),
    curvedMirror: sizes(75 * mm),
    partMirror: sizes(75 * mm, 15 * mm),
    dichroic: sizes(75 * mm, 15 * mm),
    oneWayMirror: sizes(75 * mm, 15 * mm),
    bsPlate: sizes(75 * mm, 15 * mm),
    nd: sizes(75 * mm),
    colourFilter: sizes(75 * mm),
    slit: sizes(75 * mm),
    slide: sizes(75 * mm),
    polarizer: sizes(50 * mm),
    halfWave: sizes(50 * mm),
    quarterWave: sizes(50 * mm)
  });

  // The slits (m): how wide one is, and how far apart the double slit's
  // two are, middle to middle. Metal must be left between them.
  var SLITS = Object.freeze({
    shapes: Object.freeze(["slit", "double", "pinhole"]),
    width: Object.freeze({ min: 5e-6, max: 500e-6 }),
    separation: Object.freeze({ min: 100e-6, max: 1 * mm })
  });
  // How big the small ball can be (m).
  var BALL = Object.freeze({ min: 1 * mm, max: 10 * mm });

  // The slide's letter (m): an F, 4 mm wide and 6 mm high, open in a black
  // plate. An F because it shows both flips: upside down and left to right.
  // Three boxes that touch: the upright, the upper arm and the middle one,
  // which goes through the plate's middle. across: along the plate's face,
  // so its light meets a readable F (+ is to the left along the light); up.
  function letterBox(from, to, low, high) {
    return Object.freeze({ across: Object.freeze([from * mm, to * mm]), up: Object.freeze([low * mm, high * mm]) });
  }
  var LETTER = Object.freeze([
    letterBox(0.8, 2, -3, 3), letterBox(-2, 0.8, 1.8, 3), letterBox(-1.2, 0.8, -0.6, 0.6)
  ]);

  // Rounded to 0.1 µm, so that the page's slider can say it exactly.
  function slitMaxWidth(separation) {
    return Math.min(SLITS.width.max, Math.round(0.8 * separation * 1e7) / 1e7);
  }

  // The viewing screen's card, as wide and as high as the visitor sets it
  // (the owner's wish, 2026-12-31). Its middle is at the beam's height,
  // 100 mm, so the highest still ends above its own base on the table.
  var SCREEN_SIZES = Object.freeze({
    width: Object.freeze({ min: 40 * mm, max: 500 * mm }),
    height: Object.freeze({ min: 40 * mm, max: 160 * mm })
  });

  // ----- The parts' numbers (doc §11) -----

  var MIRROR_R = 0.99;
  var PLATE = { glass: "fusedSilica", thickness: 5 * mm, reflV: 0.6, reflH: 0.4, ring: 16.5 * mm };
  // The partly reflecting mirror: the same plate, its coating alike for h
  // and v, reflecting the share the visitor sets: 10 % to 99 %, the most
  // for the HeNe tube, which gains only a few percent on each pass. (Light
  // from outside that goes to and fro between two such good ones: rounds.js.)
  var PART_REFL = { min: 0.1, max: 0.99 };
  // The dichroic mirror: the same plate, its coating made for one laser. One
  // kind reflects that laser's light, as a plain mirror does, and lets
  // through the pump's, all light of a shorter wavelength than `edge`: a
  // pump goes in through it. The other kind reflects the shorter waves and
  // lets the longer ones through: the laser comes out, the pump stays in.
  var DICHROIC = [
    { line: 694.3 * nm, edge: 620 * nm },      // ruby, pumped with green or violet
    { line: 1064 * nm, edge: 900 * nm }        // Nd:YAG, pumped at 808 nm
  ];
  // The one-way mirror's ring, open on both sides like the plate's.
  var ONE_WAY = { half: 3 * mm, ring: 16.5 * mm };
  var CUBE = { glass: "nbk7", side: INCH, refl: 0.47, trans: 0.47 };
  var PBS = { glass: "nsf1", side: INCH, transH: 0.95, reflH: 0.05, transV: 0.0009, reflV: 0.9991 };
  // ring: the mount's metal round the glass (16.5 mm round a Ø1" lens);
  // hold: half the ring's depth along the beam, more for a thick rim.
  var LENS = { glass: "nbk7", edge: 1.8 * mm, concaveCentre: 2 * mm, ring: 3.8 * mm, hold: 4 * mm };
  var PRISM = { glass: "nsf11", side: 25 * mm };
  // Polished glass standing free on a small round table, every side of it
  // clear: a block 40 mm deep (along u), 80 mm wide and 50 mm high, and a
  // right-angle prism with 25 mm legs, 25 mm high, held from above by a
  // clamp on a square bar (bar: its middle, outside the right angle, and
  // half its side).
  var BLOCK = { deep: 40 * mm, wide: 80 * mm, high: 50 * mm };
  var RIGHT_PRISM = { glass: "nbk7", leg: 25 * mm, high: 25 * mm, bar: { u: -18 * mm, w: 18 * mm, half: 2.5 * mm } };
  var GRATING = { glass: "b270", thickness: 3 * mm, half: 12.5 * mm, period: 1e-3 / 300, blaze: 550 * nm };
  var SLIT_LENGTH = 3 * mm;
  // The two metal rings that hold a laser rod by its ends: narrower on a
  // short crystal, so its middle stays open.
  var ROD_RING = { depth: 10 * mm, share: 0.3, half: 11 * mm };
  // The gas tube's glass, and the flashlamp from its cable to its far cap.
  var TUBE_HALF = 12.5 * mm;
  var FLASHLAMP = [
    { from: -37.5 * mm, to: 37.5 * mm, radius: 3.5 * mm },
    { from: -45.5 * mm, to: -37.5 * mm, radius: 6 * mm }, { from: 37.5 * mm, to: 45.5 * mm, radius: 6 * mm },
    { from: -65.5 * mm, to: -45.5 * mm, radius: 4.5 * mm }
  ];
  // A design wavelength must be one the maker offers.
  var DESIGNS = [405 * nm, 532 * nm, 632.8 * nm];
  var FARADAY_DESIGNS = [532 * nm, 632.8 * nm, 1064 * nm];
  // The sugar-water tube (doc §17): 1 or 2 dm long between its two
  // windows, which are coated, so they reflect nothing. open: the radius of
  // its inside, glass: of the tube, cap: of the metal cap at each end, which
  // reaches `over` along the tube and LIP past the window. index: what 1 g of
  // sugar in 100 ml adds to water's index.
  var SUGAR_TUBE = {
    lengths: [0.1, 0.2], mostSugar: 80, index: 1.43e-3,
    open: 10 * mm, glass: 12 * mm, cap: 15 * mm, over: 12 * mm
  };
  // The Faraday rotator (doc §17): a TGG crystal in the middle of a strong
  // ring magnet, whose field points along +u, the way its arrow does. The
  // crystal is as long as it must be to turn the design wavelength by 45°.
  var FARADAY = { field: 1.0, turn: Math.PI / 4, open: 5 * mm, half: 20 * mm, outer: 22 * mm };

  var PAIR_HALF = 35 * mm;      // the pair source, from its crystal to each end

  // The doubling crystal (doubling.js, doc §17): PPKTP, 2 × 2 mm, behind a
  // round opening of radius `open`, deep in the hole through a small oven.
  // oven, half: half the oven's length and width; hole: its hole's radius.
  var DOUBLER = { open: 1 * mm, hole: 5 * mm, oven: 9 * mm, half: 15 * mm };

  // A piece of calcite as it breaks (calcite.js, doc §17), lying so that its
  // optic axis is level: seen from above a leaning box, its sides 19.1° from
  // straight, towards the side where the second beam goes. That keeps both
  // beams inside. deep: from face to face, half: half a face's width.
  var CALCITE = { deep: 28 * mm, half: 12.5 * mm, high: 20 * mm, lean: 28 * mm * Math.tan(19.1 * Math.PI / 180) };

  // The sources' housings, piece by piece as their 3D models are, each a
  // round piece { from, to, radius } behind the output at u = 0. The first
  // piece has the output in its front.
  var HOLDER = [{ from: -18 * mm, to: -6 * mm, radius: 11.7 * mm }, { from: -16 * mm, to: -8 * mm, radius: 16.5 * mm }];
  function diodeModule(length) {
    return [{ from: -length, to: 0, radius: 5.5 * mm }].concat(HOLDER, { from: -length - 8 * mm, to: -length, radius: 3 * mm });
  }
  var HOUSINGS = {
    hene: [{ from: -300 * mm, to: 0, radius: 22.2 * mm }, { from: -315 * mm, to: -300 * mm, radius: 5 * mm }],
    green: diodeModule(72.8 * mm),
    violet: diodeModule(40 * mm),
    tunable: [{ from: -50 * mm, to: 0, radius: 8 * mm }].concat(HOLDER,
      { from: -60 * mm, to: -50 * mm, radius: 3.5 * mm }, { from: -68 * mm, to: -60 * mm, radius: 2.5 * mm }),
    infrared: [{ from: -140 * mm, to: 0, radius: 20 * mm }, { from: -155 * mm, to: -140 * mm, radius: 5 * mm }],
    pumpDiode: [{ from: -100 * mm, to: 0, radius: 16 * mm }, { from: -115 * mm, to: -100 * mm, radius: 5 * mm }],
    pumpGreen: [{ from: -160 * mm, to: 0, radius: 18 * mm }, { from: -175 * mm, to: -160 * mm, radius: 5 * mm }],
    lamp: [{ from: -97.6 * mm, to: 0, radius: 15.3 * mm }, { from: -105.6 * mm, to: -97.6 * mm, radius: 4.5 * mm }],
    // The gas lamp: the lens's tube, the square block the discharge tube
    // stands in, its cable's strain relief.
    gasLamp: [{ from: -60 * mm, to: 0, radius: 15.3 * mm }, { from: -92 * mm, to: -60 * mm, radius: 16 * mm },
      { from: -100 * mm, to: -92 * mm, radius: 4.5 * mm }],
    photonSource: [{ from: -30 * mm, to: 0, radius: 6 * mm }].concat(HOLDER,
      { from: -40 * mm, to: -30 * mm, radius: 3.5 * mm }, { from: -48 * mm, to: -40 * mm, radius: 2.5 * mm }),
    pairSource: [{ from: -PAIR_HALF, to: PAIR_HALF, radius: 14 * mm }]
  };
  // The photon detector's window: light whose middle lands outside it
  // stops on its housing (detect.js counts the share inside it).
  var COUNTER_WINDOW = 4 * mm;
  // The spectrometer's lens (detect.js SPECTROMETER counts the light in it).
  var SPECTROMETER_LENS = 5 * mm;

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
  // no wall at all (the optic's own face is there). A hole right through
  // from end to end has its own wall too, so light that enters at an angle
  // stops where it meets the metal inside. backOf, frontOf: extra fields
  // for the wall at u = from (a mirror's back, so the page can say so) and
  // at u = to (a laser's output).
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
    wall(point(spec.to, -h), point(spec.to, h), point(1, 0), spec.holeTo, spec.frontOf);
    wall(point(spec.from, h), point(spec.to, h), point(0, 1), spec.holeSides);
    wall(point(spec.from, -h), point(spec.to, -h), point(0, -1), spec.holeSides);
    if (spec.holeFrom > 0 && spec.holeFrom === spec.holeTo && spec.holeFrom < h && !spec.holeSides) {
      wall(point(spec.from, spec.holeFrom), point(spec.to, spec.holeFrom), point(0, -1), 0);
      wall(point(spec.from, -spec.holeFrom), point(spec.to, -spec.holeFrom), point(0, 1), 0);
    }
    return faces;
  }

  // The outlines of the parts' metal (m), from their 3D models: a kinematic
  // mount (its optic's face flush with the front plate at u = 0, a 2 mm
  // gap, the solid back plate), the plate splitter's thin ring, a rotation
  // mount, a ring mount, the cage cube (its walls 3 mm thick), and the
  // detectors' housings behind their faces (the light comes along +u).
  // part-checks.js compares each with its model.
  // Each reaches LIP past its optic's face, so a beam running exactly along
  // the face (a part turned 90° on the beam's line of holes) meets the side
  // walls inside them, never just at their ends.
  var LIP = 0.5 * mm;
  var KINEMATIC = { back: -19 * mm, gapFrom: -11 * mm, gapTo: -9 * mm, half: 19 * mm };
  var CAGE = { half: 20.5 * mm, hole: 15.5 * mm, wall: 3 * mm };

  // A thin element across the beam at u = 0, |w| ≤ half, in a mount to
  // outer. clear: an optic cuts a wider beam to its opening (an aperture
  // or a detector does its own sums).
  function thin(type, half, outer, extra, clear) {
    var face = Object.assign({}, extra, clear ? { clear: half } : {});
    return [segment(type, point(0, -half), point(0, half), point(-1, 0), face)].concat(mountAt(0, half, outer));
  }

  // A coated glass plate, its coating at u = 0 and the glass behind it, k
  // times its 1-inch size but always as thick, in a ring no deeper than the
  // glass, open on both sides, so light crosses it at 45° from any of the
  // four ways. The plate splitter, the partly reflecting mirror and the
  // dichroic one (edge { at, passes }: on one side of the wavelength `at` it
  // lets all light through whole, dichroicShare()).
  function coatedPlate(k, reflH, reflV, edge) {
    var r = k * INCH / 2;
    return [
      segment("split", point(0, -r), point(0, r), point(1, 0), {
        inside: PLATE.glass, outside: "air", clear: r,
        reflH: reflH, reflV: reflV, transH: 1 - reflH, transV: 1 - reflV, edge: edge || null
      }),
      segment("refract", point(-PLATE.thickness, -r), point(-PLATE.thickness, r), point(-1, 0),
        { inside: PLATE.glass, outside: "air", clear: r })
    ].concat(mountAt(-PLATE.thickness, r, k * PLATE.ring), body({
      from: -PLATE.thickness - LIP, to: LIP, half: k * PLATE.ring,
      holeFrom: r, holeTo: r, holeSides: 0
    }));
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

  // A laser's or a lamp's housing behind its output at u = 0.
  function housing(kind) {
    var isLaser = ["lamp", "gasLamp", "photonSource", "pairSource"].indexOf(kind) === -1;
    var faces = [];
    HOUSINGS[kind].forEach(function (piece, i) {
      faces = faces.concat(solid(piece.from, piece.to, piece.radius, i === 0 ? { laserFront: isLaser } : {}));
    });
    return faces;
  }

  // A closed piece of metal.
  function solid(from, to, half, frontOf) {
    return body({ from: from, to: to, half: half, holeFrom: 0, holeTo: 0, holeSides: 0, frontOf: frontOf });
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

  // A spherical mirror of focal length f = R/2 in the plain mirror's mount, k
  // times its 1-inch size: concave (f > 0) or convex. The middle of its face
  // is at u = 0. A concave one's rim stands out of the mount, a convex one's
  // lies deeper in it; the rim is ground glass, where light stops.
  function curvedMirror(settings) {
    var k = settings.size / INCH;
    var r = settings.size / 2;
    var radius = 2 * Math.abs(settings.focal);
    var concave = settings.focal > 0;
    var rimU = (concave ? 1 : -1) * (radius - Math.sqrt(radius * radius - r * r));
    return [{
      type: "mirror", shape: "arc", refl: MIRROR_R, clear: r,
      centre: point(concave ? radius : -radius, 0), radius: radius,
      vertex: point(0, 0), half: r,
      outward: concave ? -1 : 1
    },
      segment("stop", point(0, r), point(rimU, r), point(0, 1)),
      segment("stop", point(0, -r), point(rimU, -r), point(0, -1))
    ].concat(mirrorMount(0, k));
  }

  // The kinematic mount round a mirror whose face is at u, k times its
  // 1-inch size.
  function mirrorMount(u, k) {
    var r = k * INCH / 2;
    return mountAt(u, r, k * KINEMATIC.half).concat(body({
      from: u + k * KINEMATIC.gapTo, to: u + LIP, half: k * KINEMATIC.half, holeFrom: 0, holeTo: r, holeSides: 0
    }), body({
      from: u + k * KINEMATIC.back, to: u + k * KINEMATIC.gapFrom, half: k * KINEMATIC.half,
      holeFrom: 0, holeTo: 0, holeSides: 0, backOf: { mirrorBack: true }
    }));
  }

  // A plano-convex (f > 0) or plano-concave (f < 0) N-BK7 lens of the
  // set size, its curved face towards −u (flip: towards +u). The
  // centre is as thick as the edge plus the sag (convex), or 2 mm
  // (concave), centred on u = 0. Its metal: the ring, LENS.ring round the
  // glass's rim and deep enough to hide it (as in the 3D model, models.js);
  // a strong convex lens bulges out of it.
  // curved (the cylindrical lens, round like the other and in the same ring):
  // "across", its curve is a cylinder standing upright: the same seen from
  // above, flat up and down. "up", the cylinder lies on its side: seen from
  // above both faces are flat, as far apart as in its middle, where the
  // light is. Left out: a sphere.
  function lens(settings, curved) {
    var f = settings.focal;
    var radius = lensRadius(f);
    var a = settings.size / 2;
    var outer = a + LENS.ring;
    var sag = radius - Math.sqrt(radius * radius - a * a);
    var convex = f > 0;
    var centreThickness = convex ? LENS.edge + sag : LENS.concaveCentre;
    var vertexU = -centreThickness / 2;
    var flatU = centreThickness / 2;
    var rimU = convex ? sag / 2 : -sag / 2;            // the middle of its rim, in the ring
    var rim = convex ? LENS.edge : LENS.concaveCentre + sag;     // how long it is
    var hold = Math.max(LENS.hold, rim / 2 + LIP);
    // clear: the glass's radius; a beam wider than the glass is cut to it (trace.js).
    var glassy = { inside: LENS.glass, outside: "air", clear: a };
    var round = {
      type: "refract", shape: "arc",
      centre: point(convex ? vertexU + radius : vertexU - radius, 0),
      radius: radius,
      vertex: point(vertexU, 0),
      half: a,
      outward: convex ? 1 : -1,
      inside: LENS.glass, outside: "air",
      clear: a
    };
    var rims = [];
    if (curved === "across") round.cylinder = true;
    if (curved === "up") {
      round = segment("refract", point(vertexU, -a), point(vertexU, a), point(-1, 0),
        Object.assign({ bulge: (convex ? 1 : -1) / radius }, glassy));
      rims = [-a, a].map(function (w) {                 // its ground rim, where it stands out of the ring
        return segment("stop", point(vertexU, w), point(flatU, w), point(0, Math.sign(w)));
      });
    }
    var faces = [
      round,
      segment("refract", point(flatU, -a), point(flatU, a), point(1, 0), glassy)
    ].concat(rims, body({
      from: rimU - hold, to: rimU + hold, half: outer, holeFrom: a, holeTo: a, holeSides: 0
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

  // A piece of polished glass standing free, its corners seen from above in
  // order (counterclockwise) and its height: light goes in and out of every
  // side, uncoated.
  function standingGlass(glass, corners, high) {
    return corners.map(function (a, i) {
      var b = corners[(i + 1) % corners.length];
      var length = Math.hypot(b.u - a.u, b.w - a.w);
      return segment("bare", a, b, point((b.w - a.w) / length, (a.u - b.u) / length), {
        inside: glass, outside: "air", clear: length / 2, high: high / 2
      });
    });
  }

  // Light along +u goes in through one leg, turns to +w on the long face at
  // the part's middle, and comes out through the other leg.
  function rightPrism() {
    var h = RIGHT_PRISM.leg / 2;
    var bar = RIGHT_PRISM.bar;
    function corner(alongU, alongW) { return point(bar.u + alongU * bar.half, bar.w + alongW * bar.half); }
    return standingGlass(RIGHT_PRISM.glass, [point(-h, -h), point(h, h), point(-h, h)], RIGHT_PRISM.high).concat([
      segment("stop", corner(-1, -1), corner(1, -1), point(0, -1)),
      segment("stop", corner(1, -1), corner(1, 1), point(1, 0)),
      segment("stop", corner(1, 1), corner(-1, 1), point(0, 1)),
      segment("stop", corner(-1, 1), corner(-1, -1), point(-1, 0))
    ]);
  }

  // A laser rod (media.js) between the two rings that hold its ends. Its
  // ends are coated, so they reflect nothing; its side is ground, so light
  // that meets it, from inside or outside, stops there.
  function laserRod(kind, length) {
    var medium = O.media.get(kind);
    var end = length / 2;
    var r = medium.radius;
    var depth = Math.min(ROD_RING.depth, ROD_RING.share * length);
    function ring(from, to) {
      return body({ from: from, to: to, half: ROD_RING.half, holeFrom: r, holeTo: r, holeSides: 0 });
    }
    return rodEnds(medium, end).concat([
      segment("stop", point(-end, r), point(end, r), point(0, 1)),
      segment("stop", point(-end, -r), point(end, -r), point(0, -1))
    ], ring(end - depth, end + LIP), ring(-end - LIP, -end + depth));
  }

  // A medium's two ends, where light goes in and out.
  function rodEnds(medium, end) {
    return [[1, "front"], [-1, "back"]].map(function (one) {
      return segment("refract", point(one[0] * end, -medium.radius), point(one[0] * end, medium.radius), point(one[0], 0),
        { inside: medium.glass, outside: "air", clear: medium.radius, rodEnd: one[1] });
    });
  }

  // The gas tube: a window at each end of its thin bore, the glass round it.
  function gasTube() {
    var medium = O.media.get("heneTube");
    var end = medium.length.usual / 2;
    return rodEnds(medium, end).concat(body({
      from: -end - LIP, to: end + LIP, half: TUBE_HALF, holeFrom: medium.radius, holeTo: medium.radius, holeSides: 0
    }));
  }

  // The sugar-water tube: a window at each end, in a metal cap. Its side is
  // ground glass: light that meets it stops there.
  function sugarTube(s) {
    var t = SUGAR_TUBE;
    var end = s.length / 2;
    var filled = { inside: "water", outside: "air", clear: t.open };
    function side(w) { return segment("stop", point(-end, w), point(end, w), point(0, Math.sign(w))); }
    function cap(from, to) {
      return body({ from: from, to: to, half: t.cap, holeFrom: t.open, holeTo: t.open, holeSides: 0 });
    }
    return [
      segment("refract", point(-end, -t.open), point(-end, t.open), point(-1, 0), filled),
      segment("refract", point(end, -t.open), point(end, t.open), point(1, 0), filled),
      side(t.open), side(-t.open), side(t.glass), side(-t.glass)
    ].concat(cap(end - t.over, end + LIP), cap(-end - LIP, -end + t.over));
  }

  function faradayLength(design) {
    return FARADAY.turn / (FARADAY.field * Math.abs(O.polar.verdet(design)));
  }

  // The Faraday rotator: the crystal, coated, in the hole through its magnet.
  function faraday(s) {
    var end = faradayLength(s.design) / 2;
    var crystal = { inside: "tgg", outside: "air", clear: FARADAY.open };
    return [
      segment("refract", point(-end, -FARADAY.open), point(-end, FARADAY.open), point(-1, 0), crystal),
      segment("refract", point(end, -FARADAY.open), point(end, FARADAY.open), point(1, 0), crystal)
    ].concat(body({
      from: -FARADAY.half, to: FARADAY.half, half: FARADAY.outer, holeFrom: FARADAY.open, holeTo: FARADAY.open, holeSides: 0
    }));
  }

  // The doubling crystal: coated ends, in a holder that closes the hole
  // round it. Its sides are ground.
  function doubler() {
    var d = DOUBLER;
    var end = O.doubling.CRYSTAL.length / 2;
    var crystal = { inside: "ktpZ", outside: "air", clear: d.open };
    var faces = [];
    [-1, 1].forEach(function (side) {
      faces.push(
        segment("refract", point(side * end, -d.open), point(side * end, d.open), point(side, 0), crystal),
        segment("stop", point(side * end, d.open), point(side * end, d.hole), point(side, 0)),
        segment("stop", point(side * end, -d.open), point(side * end, -d.hole), point(side, 0)),
        segment("stop", point(-end, side * d.open), point(end, side * d.open), point(0, side))
      );
    });
    return faces.concat(body({ from: -d.oven, to: d.oven, half: d.half, holeFrom: d.hole, holeTo: d.hole, holeSides: 0 }));
  }

  // Its two polished faces are coated, its sides ground.
  function calcite(side) {
    var c = CALCITE;
    var way = side === "left" ? 1 : -1;
    function corner(end, edge) { return point(end * c.deep / 2, way * end * c.lean / 2 + edge * c.half); }
    var faces = [];
    [-1, 1].forEach(function (one) {
      faces.push(
        segment("calcite", corner(one, -1), corner(one, 1), point(one, 0), { clear: c.half, high: c.high / 2 }),
        segment("stop", corner(-1, one), corner(1, one), point(0, one))
      );
    });
    return faces;
  }

  // What is special about the inside of a part that light goes through, or
  // null (trace.js): moreIndex, added to its glass's index, and how far a
  // metre of it turns the polarization, rad from h towards v: turn(lam)
  // whichever way the light goes, or alongTurn(lam) for light along +u and
  // as far the other way for light that comes back; or doubles: the axis of
  // a doubling crystal (rad); or optic: the calcite's optic axis, on the far
  // side of the way straight through from the second beam.
  function fillingOf(kind, s) {
    if (kind === "sugarTube") {
      return {
        moreIndex: SUGAR_TUBE.index * s.sugar,
        turn: function (lam) { return O.polar.sugarTurn({ lam: lam, sugar: s.sugar }); }
      };
    }
    if (kind === "faraday") {
      return { moreIndex: 0, alongTurn: function (lam) { return O.polar.verdet(lam) * FARADAY.field; } };
    }
    if (kind === "doubler") return { moreIndex: 0, doubles: s.theta };
    if (kind === "calcite") {
      return { moreIndex: 0, optic: point(Math.cos(O.calcite.CUT), (s.side === "left" ? -1 : 1) * Math.sin(O.calcite.CUT)) };
    }
    return null;
  }

  // How far such a part turns the polarization of light that goes straight
  // through it along +u, rad from h towards v (the card says it). Light the
  // other way: the same for sugar, the opposite for the magnet.
  function turnThrough(params) {
    var where = "OpticsEngine.parts.turnThrough";
    check.params(where, params, ["kind", "settings", "lam"]);
    oneOf(where, "kind", params.kind, ["sugarTube", "faraday"]);
    var settings = readSettings(where, params.kind, params.settings);
    var filling = fillingOf(params.kind, settings);
    if (params.kind === "sugarTube") return filling.turn(params.lam) * settings.length;
    return filling.alongTurn(params.lam) * faradayLength(settings.design);
  }

  // The flashlamp: nothing goes through it.
  function flashlamp() {
    return FLASHLAMP.reduce(function (faces, piece) {
      return faces.concat(solid(piece.from, piece.to, piece.radius));
    }, []);
  }

  // The wavelength where the dichroic coating for this laser line changes
  // from one behaviour to the other, or null for a line none is made for.
  function edgeFor(line) {
    var made = DICHROIC.filter(function (one) { return one.line === line; })[0];
    return made ? made.edge : null;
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
    if (kind === "faraday") oneOf(where, "design", settings.design, FARADAY_DESIGNS);
    else if ("design" in defaults && DESIGNS.indexOf(settings.design) === -1) {
      check.fail(where, "design must be one of 405e-9, 532e-9, 632.8e-9 m, got " + check.describe(settings.design) + ".");
    }
    if (kind === "sugarTube") {
      check.between(where, "sugar", settings.sugar, 0, SUGAR_TUBE.mostSugar);
      oneOf(where, "length", settings.length, SUGAR_TUBE.lengths);
    }
    if (kind === "tunable") check.between(where, "lam", settings.lam, O.sources.SOURCES.tunable.lamMin, O.sources.SOURCES.tunable.lamMax);
    if (kind === "lens" || kind === "cylinderLens") check.between(where, "focal", Math.abs(settings.focal), 0.02, 1.0);
    if (kind === "curvedMirror") check.between(where, "focal", Math.abs(settings.focal), 0.05, 1.0);
    if (kind === "cylinderLens") oneOf(where, "curved", settings.curved, ["across", "up"]);
    if (kind === "calcite") oneOf(where, "side", settings.side, ["left", "right"]);
    if (kind === "glassBlock") oneOf(where, "glass", settings.glass, ["nbk7", "nsf11"]);
    if (kind === "lens") {
      if (typeof settings.flip !== "boolean") check.fail(where, "flip must be true or false.");
    }
    if (SIZES[kind]) {
      var widest = kind === "lens" || kind === "cylinderLens" ? lensMaxDiameter(settings.focal) : SIZES[kind].max;
      check.between(where, "size", settings.size, SIZES[kind].min, widest);
    }
    if (kind === "partMirror") check.between(where, "refl", settings.refl, PART_REFL.min, PART_REFL.max);
    if (kind === "iris") check.between(where, "diameter", settings.diameter, 1.4 * mm, 25 * mm);
    if (kind === "ball") check.between(where, "diameter", settings.diameter, BALL.min, BALL.max);
    if (kind === "slit") {
      if (SLITS.shapes.indexOf(settings.shape) === -1) {
        check.fail(where, "shape must be one of " + SLITS.shapes.join(", ") + ", got " + check.describe(settings.shape) + ".");
      }
      check.between(where, "separation", settings.separation, SLITS.separation.min, SLITS.separation.max);
      check.between(where, "width", settings.width, SLITS.width.min,
        settings.shape === "double" ? slitMaxWidth(settings.separation) : SLITS.width.max);
      check.between(where, "diameter", settings.diameter, 25e-6, 100e-6);
    }
    if (O.media.KINDS.indexOf(kind) !== -1 && "length" in defaults) {
      var lengths = O.media.get(kind).length;
      check.between(where, "length", settings.length, lengths.min, lengths.max);
    }
    if (kind === "heneTube") check.between(where, "current", settings.current, 0, O.media.get(kind).discharge.most);
    if ("power" in defaults) {
      var powers = kind === "flashlamp" ? O.pumping.LAMP : O.sources.SOURCES[kind];
      check.between(where, "power", settings.power, powers.min, powers.max);
    }
    if (kind === "dichroic" && !edgeFor(settings.line)) {
      check.fail(where, "line must be 694.3e-9 or 1064e-9 m, got " + check.describe(settings.line) + ".");
    }
    if (kind === "dichroic" && settings.passes !== "pump" && settings.passes !== "laser") {
      check.fail(where, "passes must be \"pump\" or \"laser\", got " + check.describe(settings.passes) + ".");
    }
    if (kind === "nd") check.between(where, "od", settings.od, 0.1, 4);
    if (kind === "gasLamp") oneOf(where, "gas", settings.gas, Object.keys(O.sources.GASES));
    if (kind === "colourFilter") oneOf(where, "colour", settings.colour, Object.keys(FILTERS));
    if (kind === "screen") {
      check.between(where, "width", settings.width, SCREEN_SIZES.width.min, SCREEN_SIZES.width.max);
      check.between(where, "height", settings.height, SCREEN_SIZES.height.min, SCREEN_SIZES.height.max);
    }
    return settings;
  }

  function oneOf(where, name, value, allowed) {
    if (allowed.indexOf(value) === -1) {
      check.fail(where, name + " must be one of " + allowed.join(", ") + ", got " + check.describe(value) + ".");
    }
  }

  function facesOf(kind, s) {
    // A round optic and its mount, k times its 1-inch size.
    var k = SIZES[kind] ? s.size / INCH : 1;
    var r = k * INCH / 2;
    switch (kind) {
      case "hene":
      case "green":
      case "violet":
      case "tunable":
      case "infrared":
      case "pumpDiode":
      case "pumpGreen":
      case "lamp":
      case "gasLamp":
      case "photonSource":
      case "pairSource":
        return housing(kind);
      case "mirror":
      case "stageMirror": {
        var u = kind === "stageMirror" ? -s.travel : 0;
        return [segment("mirror", point(u, -r), point(u, r), point(1, 0), { refl: MIRROR_R, clear: r })].concat(mirrorMount(u, k));
      }
      case "curvedMirror":
        return curvedMirror(s);
      case "bsPlate":
        return coatedPlate(k, PLATE.reflH, PLATE.reflV);
      case "partMirror":
        return coatedPlate(k, s.refl, s.refl);
      case "dichroic":
        return coatedPlate(k, MIRROR_R, MIRROR_R, { at: edgeFor(s.line), passes: s.passes });
      case "oneWayMirror":
        return thin("oneway", r, k * ONE_WAY.ring, { theta: s.theta }, true).concat(body({
          from: -ONE_WAY.half, to: ONE_WAY.half, half: k * ONE_WAY.ring, holeFrom: r, holeTo: r, holeSides: 0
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
      case "sugarTube":
        return sugarTube(s);
      case "faraday":
        return faraday(s);
      case "doubler":
        return doubler();
      case "calcite":
        return calcite(s.side);
      case "lens":
        return lens(s);
      case "cylinderLens":
        return lens(s, s.curved);
      case "iris":
        return thin("aperture", 12.5 * mm, 21.85 * mm, { hole: "round", radius: s.diameter / 2, outer: s.diameter / 2 }).concat(body({
          from: -3.3 * mm, to: 3.3 * mm, half: 21.85 * mm, holeFrom: 12.5 * mm, holeTo: 12.5 * mm, holeSides: 0
        }));
      case "slit":
        return thin("aperture", k * 11.5 * mm, k * 16.5 * mm, slitHole(s)).concat(ringMount(k * 11.5 * mm, k));
      case "slide":
        return thin("aperture", k * 11.5 * mm, k * 16.5 * mm, { hole: "letter", letter: LETTER, outer: 2 * mm })
          .concat(ringMount(k * 11.5 * mm, k));
      case "nd":
        return thin("filter", k * 11.5 * mm, k * 16.5 * mm, { trans: Math.pow(10, -s.od), glass: "nbk7" }, true)
          .concat(ringMount(k * 11.5 * mm, k));
      case "colourFilter":
        return thin("filter", k * 11.5 * mm, k * 16.5 * mm, { colour: s.colour, glass: "nbk7" }, true)
          .concat(ringMount(k * 11.5 * mm, k));
      case "prism":
        return prism().concat(cage());
      case "rightPrism":
        return rightPrism();
      case "glassBlock": {
        var deep = BLOCK.deep / 2;
        var wide = BLOCK.wide / 2;
        return standingGlass(s.glass, [point(-deep, -wide), point(deep, -wide), point(deep, wide), point(-deep, wide)], BLOCK.high);
      }
      case "grating": {
        var g = GRATING;
        var t = g.thickness / 2;
        return [
          segment("bare", point(-t, -g.half), point(-t, g.half), point(-1, 0), {
            inside: g.glass, outside: "air", clear: g.half
          }),
          segment("grating", point(t, -g.half), point(t, g.half), point(1, 0), {
            inside: g.glass, outside: "air", period: g.period, blaze: g.blaze, clear: g.half
          })
        ].concat(mountAt(-t, g.half, 17.5 * mm), mountAt(t, g.half, 17.5 * mm), body({
          from: -7 * mm, to: 4 * mm, half: 17.5 * mm, holeFrom: g.half, holeTo: g.half, holeSides: 0
        }));
      }
      case "ruby":
      case "ndYag":
        return laserRod(kind, s.length);
      case "heneTube":
        return gasTube();
      case "flashlamp":
        return flashlamp();
      case "screen":
        // The card's thin edges too, so light along it stops on them.
        return [segment("detector", point(0, -s.width / 2), point(0, s.width / 2), point(-1, 0), { detector: "screen" })].concat(body({
          from: -0.75 * mm, to: 0.75 * mm, half: s.width / 2, holeFrom: Infinity, holeTo: Infinity, holeSides: 0
        }));
      case "meter":
        // Its cable's strain relief behind it.
        return thin("detector", 4.75 * mm, 16.5 * mm, { detector: "meter" })
          .concat(housingBehind(12 * mm, 16.5 * mm, 4.75 * mm), solid(12 * mm, 18 * mm, 3 * mm));
      case "spectrometer":
        // A fibre's collimator: its lens in front, the fibre behind it.
        return thin("detector", SPECTROMETER_LENS, 11 * mm, { detector: "spectrometer" })
          .concat(housingBehind(25 * mm, 11 * mm, SPECTROMETER_LENS), solid(25 * mm, 34 * mm, 3.5 * mm), solid(34 * mm, 41 * mm, 2.5 * mm));
      case "camera":
        // The lens thread, an open tube, in front of the sensor.
        return thin("detector", 2.485 * mm, 20.9 * mm, { detector: "camera" }).concat(housingBehind(24 * mm, 20.9 * mm, 2.485 * mm), body({
          from: -6 * mm, to: 0, half: 14.5 * mm, holeFrom: 11.5 * mm, holeTo: 11.5 * mm, holeSides: 0
        }));
      case "photonDetector":
        // A narrow snout with the window in it, the housing behind it.
        return thin("detector", COUNTER_WINDOW, 9 * mm, { detector: "counter" })
          .concat(housingBehind(10 * mm, 9 * mm, COUNTER_WINDOW), solid(10 * mm, 40 * mm, 17 * mm));
      case "photonCamera":
        // A big cooled housing, the round window at the end of its short
        // tube. The square sensor is smaller than the window: detect.js
        // counts only the light that falls on it.
        return thin("detector", 14 * mm, 50 * mm, { detector: "photonCamera" }).concat(housingBehind(150 * mm, 50 * mm, 14 * mm), body({
          from: -12 * mm, to: 0, half: 20 * mm, holeFrom: 14 * mm, holeTo: 14 * mm, holeSides: 0
        }), solid(150 * mm, 168 * mm, 6 * mm));
      case "ball":
        return ballFaces(s.diameter / 2);
      case "block":
        return [segment("absorb", point(0, -20 * mm), point(0, 20 * mm), point(-1, 0), { detector: "block" })]
          .concat(housingBehind(12 * mm, 20 * mm, Infinity));
    }
    return [];
  }

  // A ball as seen from above: a ring of short walls. All that light meets of
  // the part (trace.js outlineOf: a disc from every side): the glass it is
  // glued to is thin, clear and coated, its clamp is below the light.
  var BALL_WALLS = 24;
  function ballFaces(radius) {
    function at(i) {
      var angle = 2 * Math.PI * i / BALL_WALLS;
      return point(radius * Math.cos(angle), radius * Math.sin(angle));
    }
    var walls = [];
    for (var i = 0; i < BALL_WALLS; i++) {
      var outward = 2 * Math.PI * (i + 0.5) / BALL_WALLS;
      walls.push(segment("stop", at(i), at(i + 1), point(Math.cos(outward), Math.sin(outward))));
    }
    return walls;
  }

  // The hole in the slit part's foil.
  function slitHole(s) {
    var half = s.width / 2;
    if (s.shape === "pinhole") return { hole: "round", radius: s.diameter / 2, outer: s.diameter / 2 };
    if (s.shape === "slit") return { hole: "slit", length: SLIT_LENGTH, outer: half, open: [[-half, half]] };
    var middle = s.separation / 2;
    return {
      hole: "slit", length: SLIT_LENGTH, outer: middle + half,
      open: [[-middle - half, -middle + half], [middle - half, middle + half]]
    };
  }

  // A rotation mount (polarizer, wave plates): its ring and the narrower
  // turning ring behind it, k times its 1-inch size.
  function rotationMount(k) {
    var hole = k * 11 * mm;
    return body({ from: k * -6 * mm, to: k * 6 * mm, half: k * 27 * mm, holeFrom: hole, holeTo: hole, holeSides: 0 })
      .concat(body({ from: k * 6 * mm, to: k * 12 * mm, half: k * 22 * mm, holeFrom: hole, holeTo: hole, holeSides: 0 }));
  }

  // A plain ring mount (slit, filter) round an opening of this radius, k
  // times its 1-inch size (1 if left out).
  function ringMount(opening, k) {
    var scale = k || 1;
    return body({ from: scale * -4 * mm, to: scale * 4 * mm, half: scale * 16.5 * mm, holeFrom: opening, holeTo: opening, holeSides: 0 });
  }

  // The cage cube round a cube or the prism: a window in each side. Its
  // walls from outside and from inside, where light the glass sends
  // sideways stops.
  function cage() {
    var out = CAGE.half;
    var inside = CAGE.half - CAGE.wall;
    var hole = CAGE.hole;
    var faces = [];
    [out, inside].forEach(function (half) {
      faces = faces.concat(body({ from: -half, to: half, half: half, holeFrom: hole, holeTo: hole, holeSides: hole }));
    });
    // The windows' own edges, as deep as the wall is thick.
    [-1, 1].forEach(function (side) {
      [-hole, hole].forEach(function (edge) {
        var facing = edge > 0 ? -1 : 1;
        faces.push(segment("stop", point(side * inside, edge), point(side * out, edge), point(0, facing)));
        faces.push(segment("stop", point(edge, side * inside), point(edge, side * out), point(facing, 0)));
      });
    });
    return faces;
  }

  // A detector's housing behind its face at u = 0 (the light comes along
  // +u): closed at the back and the sides; its front is the face's mount.
  function housingBehind(depth, half, opening) {
    return body({ from: -LIP, to: depth, half: half, holeFrom: opening, holeTo: 0, holeSides: 0 });
  }

  // The box round all of a part's faces, in its own frame: from u = from to
  // u = to, |w| ≤ reach.
  function extentOf(faces) {
    var extent = { reach: 0, from: Infinity, to: -Infinity };
    faces.forEach(function (face) {
      var points = face.shape === "arc" ? [face.vertex, point(face.vertex.u, face.half)] : [face.a, face.b];
      points.forEach(function (p) {
        extent.reach = Math.max(extent.reach, Math.abs(p.w));
        extent.from = Math.min(extent.from, p.u);
        extent.to = Math.max(extent.to, p.u);
      });
    });
    return extent;
  }

  // Parts whose metal is square, seen from the front: the mirrors' mounts, the
  // cage cubes, the grating's plate, the cameras. (Taken as round until
  // 2027-01-02, they let light through at their corners.)
  var SQUARE = ["mirror", "stageMirror", "curvedMirror", "bsCube", "pbs", "prism", "grating", "camera", "photonCamera"];
  var BLOCK_HIGH = 0.05;         // m: the beam block's plate, which is 40 mm wide
  var DOUBLER_HIGH = 0.038;      // the doubling crystal's oven, 30 mm wide

  function halfHeightOf(kind, settings, reach) {
    if (SQUARE.indexOf(kind) !== -1) return reach;
    if (kind === "block") return BLOCK_HIGH / 2;
    if (kind === "doubler") return DOUBLER_HIGH / 2;
    if (kind === "screen") return settings.height / 2;
    if (kind === "glassBlock") return BLOCK.high / 2;
    if (kind === "rightPrism") return RIGHT_PRISM.high / 2;
    if (kind === "calcite") return CALCITE.high / 2;
    return null;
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
    var extent = extentOf(faces);
    var halfHeight = halfHeightOf(params.kind, settings, extent.reach);
    return {
      kind: params.kind,
      settings: settings,
      faces: faces,
      // A source's light starts just in front of its output face.
      // The pair source has its middle at u = 0, and light from both ends.
      emitter: isSource && settings.on ? emitterOf(params.kind) : null,
      // How long a laser medium is (media.js), else null.
      rodLength: O.media.KINDS.indexOf(params.kind) === -1 ? null : settings.length || O.media.get(params.kind).length.usual,
      filling: fillingOf(params.kind, settings),
      // How far the part reaches across its axis (m): a beam wider than
      // that goes on past it (trace.js).
      reach: extent.reach,
      // Where the part begins and ends along its axis (m): a beam that
      // meets it at an angle sees its depth too, and a laser is long.
      from: extent.from,
      to: extent.to,
      // How far up and down it goes, for a rectangle (a square mount, the
      // screen's card, a block or a prism on its own); null for a round part,
      // which goes up as far as it reaches across.
      halfHeight: halfHeight,
      // How far up and down light gets through where it meets none of the
      // faces: a cage's round windows, or all of it beside a prism's glass.
      gapHeight: faces.some(function (face) { return face.cage; }) ? 0.9 * CAGE.hole : halfHeight || extent.reach,
      // What of it stands in a wide beam, its post too (outlines.js).
      solids: O.outlines.solidsOf({ kind: params.kind, settings: settings, up: halfHeight === null ? extent.reach : halfHeight }),
      // A ball looks the same from every side.
      ball: params.kind === "ball"
    };
  }

  function emitterOf(kind) {
    if (kind !== "pairSource") return { u: 1e-6, w: 0 };
    return { u: PAIR_HALF + 1e-6, w: 0, back: { u: -PAIR_HALF - 1e-6, w: 0 } };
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

  // The colour filters: absorbing glass, each with its best transmittance
  // (its two faces' reflections counted in it) and the wavelengths where it
  // falls to half of that, `from` and `to` (none: no edge on that side). As
  // the classic red, green and blue set: red from about 600 nm, green about
  // 500 to 570, blue up to about 490. The edges are smooth: 90 % to 10 %
  // over about 18 nm. Outside, BLOCKED still comes through (OD 4).
  // Infrared: the red glass lets it through, as real red glass does; the
  // green and the blue block it (real ones often need a second glass or a
  // coating for that: here it is part of the filter).
  var FILTERS = Object.freeze({
    red: Object.freeze({ most: 0.90, from: 600 * nm, to: null }),
    green: Object.freeze({ most: 0.75, from: 500 * nm, to: 570 * nm }),
    blue: Object.freeze({ most: 0.75, from: 380 * nm, to: 490 * nm })
  });
  var EDGE_STEEP = 4 * nm;
  var BLOCKED = 1e-4;

  // From 0 to 1 as x passes 0: the filter's smooth edge.
  function smoothStep(x) {
    return 1 / (1 + Math.exp(-x));
  }

  // A dichroic mirror's coating: how much of this colour it acts on as a
  // mirror (1: all of it, 0: it lets it through whole). It changes from one
  // to the other smoothly, half and half at the edge, like the filters do.
  function dichroicShare(edge, lam) {
    var share = smoothStep((lam - edge.at) / EDGE_STEEP);
    if (edge.passes === "laser") share = 1 - share;
    if (share < 1e-4) return 0;
    return share > 1 - 1e-4 ? 1 : share;
  }

  // The share of the light a colour filter lets through at this wavelength.
  function filterAt(colour, lam) {
    oneOf("OpticsEngine.parts.filterAt", "colour", colour, Object.keys(FILTERS));
    var filter = FILTERS[colour];
    var open = smoothStep((lam - filter.from) / EDGE_STEEP);
    if (filter.to !== null) open *= smoothStep((filter.to - lam) / EDGE_STEEP);
    return BLOCKED + (filter.most - BLOCKED) * open;
  }

  // The grating's first-order efficiency as the maker measured it; K(λ)
  // scales the scalar blaze curve sinc²(m − λ_B/λ) to it (doc §4).
  var GRATING_FIRST = { lam: [405, 532, 633], eta: [0.42, 0.74, 0.66] };

  function sinc(x) {
    return x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
  }

  function gratingEfficiency(lam, order) {
    // Past the maker's measurements K stays as it is at their end (the
    // first order itself held at 0.66 made light in the infrared).
    var ends = GRATING_FIRST.lam;
    var x = Math.min(Math.max(lam / nm, ends[0]), ends[ends.length - 1]);
    var k = between(ends, GRATING_FIRST.eta, x) / Math.pow(sinc(1 - GRATING.blaze / (x * nm)), 2);
    return k * Math.pow(sinc(order - GRATING.blaze / lam), 2);
  }

  O.parts = Object.freeze({
    KINDS: KINDS,
    DEFAULTS: DEFAULTS,
    build: build,
    SIZES: SIZES,
    SCREEN_SIZES: SCREEN_SIZES,
    SLITS: SLITS,
    BALL: BALL,
    LETTER: LETTER,
    slitMaxWidth: slitMaxWidth,
    PART_REFL: Object.freeze(PART_REFL),
    DICHROIC_LINES: Object.freeze(DICHROIC.map(function (one) { return one.line; })),
    lensMaxDiameter: lensMaxDiameter,
    polarizerAt: polarizerAt,
    FILTERS: FILTERS,
    filterAt: filterAt,
    dichroicShare: dichroicShare,
    gratingEfficiency: gratingEfficiency,
    faradayLength: faradayLength,
    turnThrough: turnThrough
  });
})(this);
