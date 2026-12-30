/* ============================================================================
   sources.js — the five light sources (docs/playground-physics.md §6).

   The fifth, the single-photon source (stage P10), sends one photon at a
   time, PHOTONS_A_SECOND of them, slowed down so each can be seen: its
   beam's power is that many photons' energy a second, so its light is far
   too weak to see on a screen or read on the meter. The photon detector
   (detect.counter) turns the share of it that reaches it into the chance
   that it clicks for each photon.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P4). What each source sends
   out, as the beams the tracer starts from:

     OpticsEngine.sources.beamsOf("hene")
       → [{ lam, power, w0h, w0v, m2h, m2v, J }]

   one beam for a laser (its centre wavelength), 31 for the lamp (400–700 nm
   in 10 nm steps, weighted by Planck's law at 2796 K). Each starts at its
   waist, at the source's output. J is the coherency matrix (W) in the
   beam's own basis (h across, v up; polar.js).

   SOURCES also keeps each source's spectrum, for the coherence of stage P5:
   a laser's lines, its modes `spacing` apart (Hz) with their power weights,
   each `width` wide (a Gaussian's full width at half height, Hz), and the
   lamp's band, which each of its samples stands for a slice of (`slice`,
   m): its light stays in step for only about a thousandth of a millimetre. The green and violet lasers' modes
   are those measured on two pointers of the same types (arXiv:2611.26878;
   doc §6); their divergence and polarization are assumptions.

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
  var PHOTONS_A_SECOND = 2;
  // Five modes, the middle ones strongest (binomial weights): the contrast
  // comes back in sharp peaks, as in the measurement.
  var FIVE_MODES = Object.freeze([1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16]);

  var SOURCES = Object.freeze({
    hene: Object.freeze({
      lam: 632.8 * nm, power: 5.0e-3,
      w0h: 0.405 * mm, w0v: 0.405 * mm,
      angle: 90 * DEG, ratio: 500,                       // vertical, 500:1
      spectrum: Object.freeze({ kind: "lines", spacing: 435e6, width: 0, weights: Object.freeze([0.25, 0.5, 0.25]) })
    }),
    green: Object.freeze({
      lam: 532 * nm, power: 4.5e-3,
      w0h: 1.75 * mm, w0v: 1.75 * mm,                    // Ø3.5 mm
      angle: 90 * DEG, ratio: 100,
      spectrum: Object.freeze({ kind: "lines", spacing: 50.1e9, width: 1.07e9, weights: FIVE_MODES })
    }),
    violet: Object.freeze({
      lam: 405 * nm, power: 4.5e-3,
      w0h: 0.9 * mm, w0v: 1.9 * mm,                      // 1.8 × 3.8 mm, the long axis up
      angle: 0, ratio: 100,                              // along the short axis, h
      spectrum: Object.freeze({ kind: "lines", spacing: 198.7e9, width: 13.2e9, weights: FIVE_MODES })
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
      // One line 1 GHz wide, about a quantum dot's: half contrast at 13 cm.
      spectrum: Object.freeze({ kind: "lines", spacing: 0, width: 1e9, weights: Object.freeze([1]) })
    })
  });

  var KINDS = Object.freeze(Object.keys(SOURCES));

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

  function beamsOf(kind) {
    if (KINDS.indexOf(kind) === -1) {
      check.fail("OpticsEngine.sources.beamsOf", "kind must be one of " + KINDS.join(", ") +
        ", got " + check.describe(kind) + ".");
    }
    var source = SOURCES[kind];
    if (kind === "lamp") return lampBeams(source);
    return [{
      lam: source.lam, power: source.power,
      w0h: source.w0h, w0v: source.w0v, m2h: 1, m2v: 1,
      J: O.polar.coherency({ power: source.power, angle: source.angle, ratio: source.ratio })
    }];
  }

  O.sources = Object.freeze({
    KINDS: KINDS,
    SOURCES: SOURCES,
    beamsOf: beamsOf
  });
})(this);
