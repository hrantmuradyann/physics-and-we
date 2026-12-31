/* ============================================================================
   sources.js — the light sources (docs/playground-physics.md §6).

   The single-photon source (stage P10) sends one photon at a
   time, PHOTONS_A_SECOND of them, slowed down so each can be seen: its
   beam's power is that many photons' energy a second, so its light is far
   too weak to see on a screen or read on the meter. The photon detector
   (detect.counter) turns the share of it that reaches it into the chance
   that it clicks for each photon.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P4). What each source sends
   out, as the beams the tracer starts from:

     OpticsEngine.sources.beamsOf("hene")
       → [{ lam, power, w0h, w0v, m2h, m2v, J }]
     OpticsEngine.sources.beamsOf("pumpDiode", { power: 10 })

   The two pump lasers (PUMPS: the infrared one for Nd:YAG, the strong green
   one for ruby) are as strong as they are set, between `min` and `max` W.
   Their beams are ideal ones too, thin enough to pump a rod (pumping.js): a
   real 808 nm pump comes out of a fibre and spreads far more.

   one beam for a laser (its centre wavelength), 31 for the lamp (400–700 nm
   in 10 nm steps, weighted by Planck's law at 2796 K). Each starts at its
   waist, at the source's output. J is the coherency matrix (W) in the
   beam's own basis (h across, v up; polar.js).

   SOURCES also keeps each source's spectrum, for its coherence (detect.js):
   - "line": one perfect colour, always in step with itself. Every laser here
     is such an ideal one (the owner's wish, 2026-12-31: light must not get
     weaker just because it went some distance), so its interference is as
     strong however far its paths differ. Real lasers: doc §6;
   - "band": white light, which each of the lamp's samples stands for a slice
     of (`slice`, m). It stays in step for only about a thousandth of a
     millimetre.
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
      w0: 12 * mm, divergence: 2.0 * DEG,                // Ø24 mm, 2° half angle: M² = θπW/λ
      spectrum: Object.freeze({ kind: "band", slice: 10 * nm })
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
    return lams.map(function (lam, i) {
      var power = lamp.power * weights[i] / total;
      var m2 = lamp.divergence * Math.PI * lamp.w0 / lam;
      return {
        lam: lam, power: power,
        w0h: lamp.w0, w0v: lamp.w0, m2h: m2, m2v: m2,
        J: O.polar.coherency({ power: power, angle: 0, ratio: 1 })
      };
    });
  }

  // settings (optional): { power }, W, for a pump laser.
  function beamsOf(kind, settings) {
    if (KINDS.indexOf(kind) === -1) {
      check.fail("OpticsEngine.sources.beamsOf", "kind must be one of " + KINDS.join(", ") +
        ", got " + check.describe(kind) + ".");
    }
    var source = SOURCES[kind];
    if (kind === "lamp") return lampBeams(source);
    var power = source.power;
    if (PUMPS.indexOf(kind) !== -1 && settings && settings.power !== undefined) {
      power = check.between("OpticsEngine.sources.beamsOf", "power", settings.power, source.min, source.max);
    }
    return [{
      lam: source.lam, power: power,
      w0h: source.w0h, w0v: source.w0v, m2h: 1, m2v: 1,
      J: O.polar.coherency({ power: power, angle: source.angle, ratio: source.ratio })
    }];
  }

  O.sources = Object.freeze({
    KINDS: KINDS,
    PUMPS: PUMPS,
    SOURCES: SOURCES,
    spectrumOf: spectrumOf,
    beamsOf: beamsOf
  });
})(this);
