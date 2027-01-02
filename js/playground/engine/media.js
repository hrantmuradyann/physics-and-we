/* ============================================================================
   media.js — the laser media of the optics playground: what each rod or
   tube is made of, how big it is, what light it absorbs.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §14).
   The laser numbers (σ, τ, the line, the ions) are the laser lab's own
   (LaserEngine.media); here are the size of the part on the table and the
   colours that pump it. Numbers only; how pumping lifts the ions is in
   pumping.js.

     OpticsEngine.media.KINDS                  ["ruby", "ndYag", "heneTube"]
     OpticsEngine.media.get("ruby")            its row of the table (frozen)
     OpticsEngine.media.absorption({ kind: "ruby", lam: 532e-9 })
                                               1/m, the medium not pumped
     OpticsEngine.media.along({ kind, lam, gain, length })
       → { h, v }, 1/m: how fast light along the rod gets weaker (below 0:
       stronger) when one pass at the laser line grows e^gain times

   A row:
     levels      3 (ruby: more than half of its ions must be up before it
                 amplifies) or 4 (any ion up amplifies)
     lam         the laser line, m; lineWidth: its width, m
     sigma, tau  the line's cross section (m²), the upper level's life (s)
     ions        the active ions, 1/m³; null for four levels, where only a
                 small part of them is ever up
     glass       the medium's name in glass.js
     radius      of the rod or of the tube's bore, m
     length      { min, max, usual }, m: the card's slider; one length only
                 when min = max
     spot        1/e² radius of its beam, m, when all of the rod is pumped
     bands       the colours it absorbs, bell curves { at, width (σ), peak
                 (1/m) }; none for the gas: light does not pump it
     lineAbsorbs whether the unpumped medium absorbs its own line (three
                 levels: every ion is down in the laser's lower level)
     level       the gain for level light, as a share of the gain for upright
                 light. Ruby amplifies and absorbs its line mostly for light
                 polarized across its optic axis, which lies level here,
                 across the rod: level light gets about a tenth, an assumption
                 without a source (doc §15). The others
                 treat both the same
     eta         the share of the absorbed photons that leave an ion up
     lampLam     the colour that stands for the flashlamp's absorbed light, m
     discharge   the gas: { peak (A), gain (1/m), most (A) } of its current

   Tests: tests/playground/media.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var E = root.LaserEngine;
  var check = E.check;
  var nm = 1e-9;
  var mm = 1e-3;
  var LIGHT = 299792458;                // m/s, exact (SI)

  // Crystals from a thin disc to a rod as long as the flashlamp. The
  // continuous laser-pumped ruby lasers in the papers use 2.5 to 7 mm.
  var CRYSTAL = { min: 5 * mm, max: 75 * mm, usual: 75 * mm };

  function line(id) {
    var medium = E.media.get(id);
    return {
      levels: medium.scheme === "three-level" ? 3 : 4,
      lam: medium.lam,
      lineWidth: medium.lam * medium.lam * medium.dnu / LIGHT,
      sigma: medium.sigma, tau: medium.tau, ions: medium.N_t
    };
  }

  function lampPumped(id) {
    var bench = E.bench.configFor({ medium: id, pump: "flashlamp" });
    return { eta: bench.eta, lampLam: bench.pumpLam };
  }

  var TUBE = E.bench.configFor({ medium: "he-ne", pump: "discharge" });

  var TABLE = {
    // The two broad bands that make ruby red: their peaks are the published
    // ones (Cutler et al., 0.05 % chromium, as here), their widths read from
    // the same paper's figure.
    ruby: Object.assign(line("ruby"), lampPumped("ruby"), {
      glass: "ruby", radius: 3 * mm, length: CRYSTAL, spot: 1.5 * mm,
      lineAbsorbs: true, level: 0.1, discharge: null,
      bands: [
        { at: 420 * nm, width: 20 * nm, peak: 66.5 },
        { at: 553 * nm, width: 31 * nm, peak: 116.7 }
      ]
    }),
    // 808 nm: 7 per cm for 1 % neodymium (a published measurement). The
    // three other groups of lines, which give the crystal its pale lilac,
    // are only roughly as strong as this: an estimate.
    ndYag: Object.assign(line("nd-yag"), lampPumped("nd-yag"), {
      glass: "yag", radius: 3 * mm, length: CRYSTAL, spot: 1.5 * mm,
      lineAbsorbs: false, level: 1, discharge: null,
      bands: [
        { at: 530 * nm, width: 6 * nm, peak: 200 },
        { at: 585 * nm, width: 7 * nm, peak: 500 },
        { at: 750 * nm, width: 7 * nm, peak: 500 },
        { at: 808 * nm, width: 5 * nm, peak: 700 }
      ]
    }),
    // A helium-neon tube with a window at each end and no mirrors: the
    // gain of the lab's own tube, in a bore three beam radii wide.
    heneTube: Object.assign(line("he-ne"), {
      glass: "gas", radius: 1.2 * mm, length: { min: TUBE.l_g, max: TUBE.l_g, usual: TUBE.l_g }, spot: 0.4 * mm,
      lineAbsorbs: false, level: 1, bands: [], eta: null, lampLam: null,
      discharge: { peak: TUBE.currentPeak, gain: TUBE.gainPeak, most: 3 * TUBE.currentPeak }
    })
  };

  function freezeAll(value) {
    if (value && typeof value === "object") {
      Object.keys(value).forEach(function (key) { freezeAll(value[key]); });
      Object.freeze(value);
    }
    return value;
  }
  freezeAll(TABLE);

  var KINDS = Object.freeze(Object.keys(TABLE));

  function get(kind) {
    if (KINDS.indexOf(kind) === -1) {
      check.fail("OpticsEngine.media.get", "kind must be one of " + KINDS.join(", ") + ", got " + check.describe(kind) + ".");
    }
    return TABLE[kind];
  }

  // How strongly the medium works on this colour, as a share of its line's
  // middle.
  function onLine(medium, lam) {
    var off = 2 * (lam - medium.lam) / medium.lineWidth;
    return 1 / (1 + off * off);
  }

  function inBands(medium, lam) {
    return medium.bands.reduce(function (sum, band) {
      var off = (lam - band.at) / band.width;
      return sum + band.peak * Math.exp(-off * off / 2);
    }, 0);
  }

  // The gain of one pass with nothing up, and the most there can be with
  // every ion up (ruby only: the others start from 0 and have no such end).
  function unpumped(params) {
    var where = "OpticsEngine.media.unpumped";
    check.params(where, params, ["kind", "length"]);
    var medium = get(params.kind);
    return medium.lineAbsorbs ? -medium.sigma * medium.ions * check.positive(where, "length", params.length) : 0;
  }

  function absorption(params) {
    var where = "OpticsEngine.media.absorption";
    check.params(where, params, ["kind", "lam"]);
    var medium = get(params.kind);
    var lam = check.positive(where, "lam", params.lam);
    return inBands(medium, lam) + (medium.lineAbsorbs ? medium.sigma * medium.ions * onLine(medium, lam) : 0);
  }

  function along(params) {
    var where = "OpticsEngine.media.along";
    check.params(where, params, ["kind", "lam", "gain", "length"]);
    var medium = get(params.kind);
    var lam = check.positive(where, "lam", params.lam);
    var length = check.positive(where, "length", params.length);
    var line = -check.finite(where, "gain", params.gain) / length * onLine(medium, lam);
    // Only the ions that are down absorb the pump's colours. In the others
    // nearly all of them are down whatever the pump.
    var down = 1;
    if (medium.lineAbsorbs) {
      var least = unpumped({ kind: params.kind, length: length });
      down = Math.max(0, Math.min(1, (1 + params.gain / least) / 2));
    }
    var bands = inBands(medium, lam) * down;
    return { h: bands + medium.level * line, v: bands + line };
  }

  O.media = Object.freeze({ KINDS: KINDS, get: get, absorption: absorption, unpumped: unpumped, along: along, onLine: onLine });
})(this);
