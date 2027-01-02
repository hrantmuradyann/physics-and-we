/* ============================================================================
   sources.js — the light sources (docs/playground-physics.md §6).

   The single-photon source (stage P10) sends one photon at a
   time, PHOTONS_A_SECOND of them, slowed down so each can be seen: its
   beam's power is that many photons' energy a second, so its light is far
   too weak to see on a screen or read on the meter. The photon detector
   (detect.counter) turns the share of it that reaches it into the chance
   that it clicks for each photon.

   The entangled photon source (pairSource, doc §16) sends two such photons
   at once, one out of each end: beam 0 from its front, beam 1 (end: "back")
   from its back, each unpolarized on its own; what they have in common is
   pairs.js's.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P4). What each source sends
   out, as the beams the tracer starts from:

     OpticsEngine.sources.beamsOf("hene")
       → [{ lam, power, w0h, w0v, m2h, m2v, J }]   (end: "back" on a pair's second)
     OpticsEngine.sources.beamsOf("pumpDiode", { power: 10 })

   The two pump lasers (PUMPS: the infrared one for Nd:YAG, the strong green
   one for ruby) are as strong as they are set, between `min` and `max` W.
   Their beams are ideal ones too, thin enough to pump a rod (pumping.js): a
   real 808 nm pump comes out of a fibre and spreads far more.

   one beam for a laser (its centre wavelength), 31 for the lamp (400–700 nm
   in 10 nm steps, weighted by Planck's law at 2796 K), one for each line of
   the gas lamp's gas (settings { gas }; GASES, doc §17). The laser of any
   colour (tunable) has the colour it is set to (settings { lam }). Each starts at its
   waist, at the source's output. J is the coherency matrix (W) in the
   beam's own basis (h across, v up; polar.js).

   SOURCES also keeps each source's spectrum, for its coherence (detect.js):
   - "line": one perfect colour, always in step with itself. Every laser here
     is such an ideal one (the owner's wish, 2026-12-31: light must not get
     weaker just because it went some distance), so its interference is as
     strong however far its paths differ. Real lasers: doc §6;
   - "band": white light, which each of the lamp's samples stands for a slice
     of (`slice`, m). It stays in step for only about a thousandth of a
     millimetre;
   - "lines": the gas lamp's, each of its samples one sharp line `slice` wide
     (m): in step for about a centimetre, and nothing between the lines.
   spectrumOf(kind) gives it, for the laser media's own light (media.js) too:
   "ruby" the rod's laser light, an ideal laser like the others, "rubyGlow"
   the light it gives out by itself, as wide as its line (in step for about
   a millimetre), and so for "ndYag" and "heneTube".
   The green and violet lasers' divergence and polarization are assumptions.

   Tests: tests/playground/trace.test.js (the beams), detect.test.js (the
   spectra's coherence)
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;
  var nm = 1e-9;
  var mm = 1e-3;
  var DEG = Math.PI / 180;
  var PLANCK = 6.62607015e-34;          // J·s, exact (SI)
  var LIGHT = 299792458;                // m/s, exact (SI)
  var PHOTONS_A_SECOND = 2;             // to begin with: the visitor may change it (page.js), the chances stay
  var ONE_COLOUR = Object.freeze({ kind: "line" });
  // A photon of a pair is a short wave, in step with itself over about a
  // tenth of a millimetre (4 nm wide, a usual value behind a filter). Two that
  // are to meet on a splitter must arrive together to that (pairs.js).
  var PAIR_COLOUR = Object.freeze({ kind: "line", slice: 4 * nm });

  // ----- The gas lamp's gases (doc §17) -----
  // The strong visible lines of each gas, 400 to 700 nm: [wavelength in air
  // (nm), strength]. From the NIST Handbook of Basic Atomic Spectroscopic
  // Data (its "strong lines" tables; lines closer than 0.05 nm added up).
  // Those strengths are rough, and made with other lamps: for neon two are
  // lowered by hand, 540.1 nm (200 in the table) and 692.9 nm (1000), which
  // are weak in a real glow tube.
  var GASES = Object.freeze({
    hydrogen: linesOf([[656.28, 300], [486.13, 100], [434.05, 30], [410.17, 15]]),
    helium: linesOf([
      [402.62, 55], [447.15, 225], [471.31, 34], [492.19, 20], [501.57, 100], [587.56, 870], [667.82, 200]
    ]),
    neon: linesOf([
      [540.06, 20], [585.25, 200], [588.19, 100], [594.48, 50], [603.00, 100], [607.43, 100], [609.62, 30],
      [614.31, 100], [616.36, 100], [621.73, 100], [626.65, 100], [633.44, 100], [638.30, 100], [640.22, 200],
      [650.65, 150], [659.90, 100], [667.83, 50], [692.95, 100]
    ]),
    sodium: linesOf([[589.00, 1000], [589.59, 500]]),
    mercury: linesOf([[404.66, 400], [435.83, 1000], [546.07, 500], [576.96, 50], [579.07, 60]])
  });

  function linesOf(pairs) {
    return Object.freeze(pairs.map(function (pair) {
      return Object.freeze({ lam: pair[0] * nm, strength: pair[1] });
    }));
  }

  var SOURCES = Object.freeze({
    hene: Object.freeze({
      lam: 632.8 * nm, power: 5.0e-3,
      w0h: 0.405 * mm, w0v: 0.405 * mm,
      angle: 90 * DEG, ratio: 500,                       // vertical, 500:1
      spectrum: ONE_COLOUR
    }),
    green: Object.freeze({
      lam: 532 * nm, power: 4.5e-3,
      w0h: 1.75 * mm, w0v: 1.75 * mm,                    // Ø3.5 mm
      angle: 90 * DEG, ratio: 100,
      spectrum: ONE_COLOUR
    }),
    violet: Object.freeze({
      lam: 405 * nm, power: 4.5e-3,
      w0h: 0.9 * mm, w0v: 1.9 * mm,                      // 1.8 × 3.8 mm, the long axis up
      angle: 0, ratio: 100,                              // along the short axis, h
      spectrum: ONE_COLOUR
    }),
    // A laser of any colour: a white (supercontinuum) laser behind a filter
    // that lets one chosen colour out. A real one's line is a few nanometres
    // wide; here it is as perfect as the other lasers'. Its power, the same
    // for every colour, and its beam are assumptions.
    tunable: Object.freeze({
      lam: 580e-9, lamMin: 400e-9, lamMax: 700e-9, power: 3.0e-3,
      w0h: 0.5 * mm, w0v: 0.5 * mm,
      angle: 90 * DEG, ratio: 500,
      spectrum: ONE_COLOUR
    }),
    // A continuous Nd:YAG laser, as on many lab tables: one like it gives up to
    // 2 W in one clean beam. Its beam's width is an assumption.
    infrared: Object.freeze({
      lam: 1064 * nm, power: 1, min: 0.1, max: 2,
      w0h: 0.5 * mm, w0v: 0.5 * mm,
      angle: 90 * DEG, ratio: 300,
      spectrum: ONE_COLOUR
    }),
    // The pump lasers. 808 nm is the strongest colour Nd:YAG absorbs; 20 W
    // from one such module, and 18 W from a green laser, can be bought.
    pumpDiode: Object.freeze({
      lam: 808 * nm, power: 20, min: 1, max: 30,
      w0h: 0.5 * mm, w0v: 0.5 * mm,
      angle: 90 * DEG, ratio: 100,
      spectrum: ONE_COLOUR
    }),
    pumpGreen: Object.freeze({
      lam: 532 * nm, power: 15, min: 1, max: 18,
      w0h: 0.2 * mm, w0v: 0.2 * mm,
      angle: 90 * DEG, ratio: 100,
      spectrum: ONE_COLOUR
    }),
    lamp: Object.freeze({
      lamFrom: 400 * nm, lamTo: 700 * nm, samples: 31,
      temperature: 2796, power: 4.3e-3,                  // 7.2 % of 60 mW falls in 400–700 nm
      // Its light fills the collimator's lens, Ø24 mm, and no more: to the eye
      // a Gaussian ends at 1.7 of its 1/e² radius (light.js SEEN), and 99.7 % of
      // it is inside the lens. 2° half angle: M² = θπw0/λ.
      w0: 7 * mm, divergence: 2.0 * DEG,
      spectrum: Object.freeze({ kind: "band", slice: 10 * nm })
    }),
    // A discharge tube behind the same collimating lens. Its power is an
    // assumption: weaker than the white lamp, as such tubes are. Each line
    // 0.01 nm wide, hydrogen's at 656 nm when the gas is warm; the heavier
    // gases' are a few times narrower.
    gasLamp: Object.freeze({
      power: 2e-3, w0: 7 * mm, divergence: 2.0 * DEG,
      spectrum: Object.freeze({ kind: "lines", slice: 0.01 * nm })
    }),
    // An ideal single-photon source behind a fibre collimator: one photon
    // at a time, horizontal (an assumption: the BB84 setup's half-wave
    // plates set each photon's polarization from there), at the HeNe's
    // wavelength, so the kit's red wave plates fit it.
    photonSource: Object.freeze({
      lam: 632.8 * nm, photons: true, rate: PHOTONS_A_SECOND,
      power: PHOTONS_A_SECOND * PLANCK * LIGHT / (632.8 * nm),
      w0h: 0.5 * mm, w0v: 0.5 * mm,
      angle: 0, ratio: 1000,                             // horizontal, 1000:1
      spectrum: ONE_COLOUR
    }),
    // Two photons at a time. power: of one of its two beams. The same beam
    // and colour as the single-photon source's (real pairs: mostly 810 nm).
    pairSource: Object.freeze({
      lam: 632.8 * nm, photons: true, pairs: true, rate: PHOTONS_A_SECOND,
      power: PHOTONS_A_SECOND * PLANCK * LIGHT / (632.8 * nm),
      w0h: 0.5 * mm, w0v: 0.5 * mm,
      angle: 0, ratio: 1,
      spectrum: PAIR_COLOUR
    })
  });

  var KINDS = Object.freeze(Object.keys(SOURCES));
  var PUMPS = Object.freeze(["pumpDiode", "pumpGreen"]);
  var GLOWS = {};
  O.media.KINDS.forEach(function (kind) {
    GLOWS[kind + "Glow"] = Object.freeze({ kind: "band", slice: O.media.get(kind).lineWidth });
  });

  function spectrumOf(kind) {
    if (O.media.KINDS.indexOf(kind) !== -1) return ONE_COLOUR;
    if (GLOWS[kind]) return GLOWS[kind];
    if (kind === "doubler") return ONE_COLOUR;      // the green of a laser (trace.js)
    return SOURCES[kind].spectrum;
  }

  // Planck's law, up to a constant factor: λ⁻⁵/(e^(hc/λkT) − 1).
  function planck(lam, temperature) {
    var second = 1.438776877e-2;          // hc/k, m·K
    return Math.pow(lam, -5) / (Math.exp(second / (lam * temperature)) - 1);
  }

  function lampBeams(lamp) {
    var lams = [];
    var weights = [];
    var total = 0;
    for (var i = 0; i < lamp.samples; i++) {
      var lam = lamp.lamFrom + (lamp.lamTo - lamp.lamFrom) * i / (lamp.samples - 1);
      var weight = planck(lam, lamp.temperature);
      lams.push(lam);
      weights.push(weight);
      total += weight;
    }
    return lams.map(function (lam, i) { return lampBeam(lamp, lam, lamp.power * weights[i] / total); });
  }

  // One colour of a lamp behind its lens: unpolarized, spreading by the
  // lamp's divergence.
  function lampBeam(lamp, lam, power) {
    var m2 = lamp.divergence * Math.PI * lamp.w0 / lam;
    return {
      lam: lam, power: power,
      w0h: lamp.w0, w0v: lamp.w0, m2h: m2, m2v: m2,
      J: O.polar.coherency({ power: power, angle: 0, ratio: 1 })
    };
  }

  // The gas lamp: one beam for each line of its gas.
  function gasBeams(lamp, gas) {
    if (!Object.prototype.hasOwnProperty.call(GASES, gas)) {
      check.fail("OpticsEngine.sources.beamsOf", "gas must be one of " + Object.keys(GASES).join(", ") +
        ", got " + check.describe(gas) + ".");
    }
    var total = GASES[gas].reduce(function (sum, line) { return sum + line.strength; }, 0);
    return GASES[gas].map(function (line) { return lampBeam(lamp, line.lam, lamp.power * line.strength / total); });
  }

  // settings (optional): { power }, W, for a pump laser and the infrared one; { gas } for the gas
  // lamp; { lam }, m, for the laser of any colour.
  function beamsOf(kind, settings) {
    if (KINDS.indexOf(kind) === -1) {
      check.fail("OpticsEngine.sources.beamsOf", "kind must be one of " + KINDS.join(", ") +
        ", got " + check.describe(kind) + ".");
    }
    var source = SOURCES[kind];
    if (kind === "lamp") return lampBeams(source);
    if (kind === "gasLamp") return gasBeams(source, settings && settings.gas !== undefined ? settings.gas : "hydrogen");
    var power = source.power;
    if (source.max !== undefined && settings && settings.power !== undefined) {
      power = check.between("OpticsEngine.sources.beamsOf", "power", settings.power, source.min, source.max);
    }
    var lam = source.lam;
    if (kind === "tunable" && settings && settings.lam !== undefined) {
      lam = check.between("OpticsEngine.sources.beamsOf", "lam", settings.lam, source.lamMin, source.lamMax);
    }
    var beam = {
      lam: lam, power: power,
      w0h: source.w0h, w0v: source.w0v, m2h: 1, m2v: 1,
      J: O.polar.coherency({ power: power, angle: source.angle, ratio: source.ratio })
    };
    return source.pairs ? [beam, Object.assign({ end: "back" }, beam)] : [beam];
  }

  O.sources = Object.freeze({
    KINDS: KINDS,
    PUMPS: PUMPS,
    SOURCES: SOURCES,
    GASES: GASES,
    spectrumOf: spectrumOf,
    beamsOf: beamsOf
  });
})(this);
