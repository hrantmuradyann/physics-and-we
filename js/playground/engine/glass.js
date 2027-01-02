/* ============================================================================
   glass.js — the refractive index of each glass the parts are made of.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P3; docs/playground-physics.md
   §2). Sellmeier formulas, n² = a + Σ B·λ²/(λ² − C) with λ in µm, and the
   group index n_g = n − λ·dn/dλ, which sets the group delay (coherence, §8).

     OpticsEngine.glass.index({ glass: "nbk7", lam: 632.8e-9 })        // 1.51509
     OpticsEngine.glass.groupIndex({ glass: "nbk7", lam: 632.8e-9 })   // 1.5368

   Glasses (glass.NAMES): nbk7 (lenses, cube, windows), nsf11 (prism), nsf1
   (polarizing cube), fusedSilica (plate splitter), quartzO and quartzE
   (wave plates: the ordinary and extraordinary indices), ruby (the laser
   rod: sapphire's ordinary index), yag (the Nd:YAG rod), gas (the helium-neon
   tube's, n = 1), water (20 °C), tgg (terbium gallium garnet, the Faraday
   rotator's crystal: one term through 1.98 at 633 nm and 1.95 at 1064 nm),
   ktpZ, ktpY (the doubling crystal, for light polarized along its z and y
   axes: Kato and Takaoka 2002, from 430 nm up),
   b270 (the grating's substrate: only a table is published, so it is a
   Cauchy fit n = A + B/λ² to it).

   Tests: tests/playground/glass.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;

  // Each glass: a, and its terms [B, C] (C in µm²).
  var SELLMEIER = {
    nbk7: { a: 1, terms: [[1.03961212, 0.00600069867], [0.231792344, 0.0200179144], [1.01046945, 103.560653]] },
    nsf11: { a: 1, terms: [[1.73759695, 0.013188707], [0.313747346, 0.0623068142], [1.89878101, 155.23629]] },
    nsf1: { a: 1, terms: [[1.60865158, 0.0119654879], [0.237725916, 0.0590589722], [1.51530653, 135.521676]] },
    fusedSilica: { a: 1, terms: [[0.6961663, 0.0684043 * 0.0684043], [0.4079426, 0.1162414 * 0.1162414], [0.8974794, 9.896161 * 9.896161]] },
    quartzO: { a: 1.28604141, terms: [[1.07044083, 1.00585997e-2], [1.10202242, 100]] },
    quartzE: { a: 1.28851804, terms: [[1.09509924, 1.02101864e-2], [1.15662475, 100]] },
    ruby: { a: 1, terms: [[1.4313493, 0.0726631 * 0.0726631], [0.65054713, 0.1193242 * 0.1193242], [5.3414021, 18.028251 * 18.028251]] },
    yag: { a: 1, terms: [[2.28200, 0.01185], [3.27644, 282.734]] },
    gas: { a: 1, terms: [] },
    water: { a: 1, terms: [[0.5684027565, 5.101829712e-3], [0.1726177391, 1.821153936e-2], [2.086189578e-2, 2.620722293e-2], [0.1130748688, 10.69792721]] },
    tgg: { a: 1, terms: [[2.74186, 0.024496]] },
    calciteO: { a: 1.73358749, terms: [[0.96464345, 1.94325203e-2], [1.82831454, 120]] },
    calciteE: { a: 1.35859695, terms: [[0.82427830, 1.06689543e-2], [0.14429128, 120]] },
    ktpZ: published(4.59423, [[0.06206, 0.04763], [110.80672, 86.12171]]),
    ktpY: published(3.45018, [[0.04341, 0.04597], [16.98825, 39.43799]])
  };

  // KTP's were published as n² = a + Σ B/(λ² − C), and B/(λ² − C) is
  // (B/C)·(λ²/(λ² − C) − 1).
  function published(a, terms) {
    return {
      a: terms.reduce(function (sum, term) { return sum - term[0] / term[1]; }, a),
      terms: terms.map(function (term) { return [term[0] / term[1], term[1]]; })
    };
  }

  // B270: the maker's table, fitted by least squares with n = A + B/λ².
  var B270_TABLE = [[0.4358, 1.5341], [0.5461, 1.5251], [0.5876, 1.5230], [0.6438, 1.5207]];
  var CAUCHY = (function () {
    var count = B270_TABLE.length;
    var sx = 0, sy = 0, sxx = 0, sxy = 0;
    B270_TABLE.forEach(function (row) {
      var x = 1 / (row[0] * row[0]);
      sx += x; sy += row[1]; sxx += x * x; sxy += x * row[1];
    });
    var b = (count * sxy - sx * sy) / (count * sxx - sx * sx);
    return { a: (sy - b * sx) / count, b: b };
  })();

  var NAMES = Object.freeze(Object.keys(SELLMEIER).concat(["b270"]));

  // The index and dn/dλ (per µm) at λ in µm.
  function indexAndSlope(name, um) {
    if (name === "b270") {
      return { n: CAUCHY.a + CAUCHY.b / (um * um), slope: -2 * CAUCHY.b / (um * um * um) };
    }
    var glass = SELLMEIER[name];
    var n2 = glass.a;
    var dn2 = 0;
    glass.terms.forEach(function (term) {
      var denominator = um * um - term[1];
      n2 += term[0] * um * um / denominator;
      dn2 += -2 * term[0] * term[1] * um / (denominator * denominator);
    });
    var n = Math.sqrt(n2);
    return { n: n, slope: dn2 / (2 * n) };
  }

  // The checks every function shares. Sellmeier fits hold from the near UV
  // to the near IR; outside that they are not to be trusted.
  function read(where, params) {
    check.params(where, params, ["glass", "lam"]);
    if (NAMES.indexOf(params.glass) === -1) {
      check.fail(where, "glass must be one of " + NAMES.join(", ") + ", got " + check.describe(params.glass) + ".");
    }
    var lam = check.between(where, "lam", params.lam, 300e-9, 2500e-9);
    return { name: params.glass, um: lam * 1e6 };
  }

  function index(params) {
    var input = read("OpticsEngine.glass.index", params);
    return indexAndSlope(input.name, input.um).n;
  }

  // n_g = n − λ·dn/dλ
  function groupIndex(params) {
    var input = read("OpticsEngine.glass.groupIndex", params);
    var found = indexAndSlope(input.name, input.um);
    return found.n - input.um * found.slope;
  }

  O.glass = Object.freeze({
    NAMES: NAMES,
    index: index,
    groupIndex: groupIndex
  });
})(this);
