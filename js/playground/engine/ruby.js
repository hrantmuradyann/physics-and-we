/* ============================================================================
   ruby.js — the ruby rod: light going through it, its gain, the red light it
   gives out by itself, its laser light.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §14).
   The rod's numbers are the laser lab's own (LaserEngine.media, "ruby", and
   the lamp of its ruby bench), and so is its physics: the three-level rate
   equations (docs/laser-physics.md §2.2, §4.1), here with a lamp that stays
   on, so they stand still.

     OpticsEngine.ruby.ROD                     { length, radius }, m
     OpticsEngine.ruby.LAM, LINE_WIDTH         its laser line: 694.3 nm, and
                                               how wide it is (m)
     OpticsEngine.ruby.POWER                   { min, max }, the lamp's, W
     OpticsEngine.ruby.absorption({ lam, up }) { h, v }, 1/m
     OpticsEngine.ruby.pass({ up })            { h, v }: how many times stronger
                                               694.3 nm light leaves the rod
     OpticsEngine.ruby.upWith({ power, light }), lampFor({ up })
                                               the share of the ions up that a
                                               lamp and the light hold, and the
                                               lamp for a share
     OpticsEngine.ruby.glow({ up }), GLOW      the red light out of each end
                                               without a laser (W), and its
                                               { spot, spread, slice }

   What the table's mirrors make of it is lasers.js. up: the share of the
   rod's ions that are up, 0 to 1. h, v: light polarized level and upright.

   Tests: tests/playground/ruby.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var E = root.LaserEngine;
  var check = E.check;
  var nm = 1e-9;
  var mm = 1e-3;
  var LIGHT = 299792458;                // m/s, exact (SI)

  var MEDIUM = E.media.get("ruby");
  var LAM = MEDIUM.lam;

  // A common small ruby rod.
  var ROD = Object.freeze({ length: 75 * mm, radius: 3 * mm });

  // The two broad bands that make ruby red, as bell curves: their peaks
  // are the published ones (Cutler et al., 0.05 % chromium, as here), their
  // widths read from the same paper's figure. at, width (σ): m; peak: 1/m.
  var BANDS = Object.freeze([
    Object.freeze({ at: 420 * nm, width: 20 * nm, peak: 66.5 }),
    Object.freeze({ at: 553 * nm, width: 31 * nm, peak: 116.7 })
  ]);
  // The laser line itself, 0.53 nm wide: every ion is down in an unpumped
  // rod, so it absorbs its own light.
  var LINE_WIDTH = LAM * LAM * MEDIUM.dnu / LIGHT;
  var LINE_PEAK = MEDIUM.sigma * MEDIUM.N_t;
  // Ruby amplifies and absorbs its red line mostly for light polarized
  // across its optic axis. The axis lies level, across the rod, so that is
  // vertical light; level light gets a tenth, an assumption (doc §15).
  var ALONG_AXIS = 0.1;

  // The lamp, as on the laser lab's ruby bench: of its electrical power the
  // rod absorbs `share`, as green light, and `eta` of the photons absorbed
  // leave an ion up.
  var BENCH = E.bench.configFor({ medium: "ruby", pump: "flashlamp" });
  var LAMP = Object.freeze({ share: BENCH.flashShare, lam: BENCH.pumpLam, eta: BENCH.eta });
  // An ion that is up falls by itself too, and sends its red light any way it
  // likes: the glow. What is followed on the table is only the part that runs
  // almost straight along the rod and comes out of an end, as wide there as
  // the laser's beam (the owner's wish, 2026-12-31: a mirror more or less must
  // not turn a thin beam into a wide cone). spot: its 1/e² radius at the end,
  // m; spread: its half angle outside, rad; slice: the line's width, m. The
  // rest, nearly all of it, goes out all round and is not followed.
  var GLOW = Object.freeze({ spot: 1.5 * mm, spread: 2e-3, slice: LINE_WIDTH });
  // Inside the rod that cone is n times narrower. AIMED: the share of the red
  // light made that is in it and in the beam's width, for each end.
  var CONE = GLOW.spread / O.glass.index({ glass: "ruby", lam: LAM });
  var AIMED = CONE * CONE / 4 * (GLOW.spot * GLOW.spot) / (ROD.radius * ROD.radius);
  var POWER = Object.freeze({ min: 10e3, max: 200e3 });   // W, the lamp's slider
  var IONS = MEDIUM.N_t * Math.PI * ROD.radius * ROD.radius * ROD.length;
  var PLANCK = E.constants.h;
  // W: all the ions up falling once in their 3 ms, each giving a photon.
  var FULL_LIGHT = IONS / MEDIUM.tau * PLANCK * LIGHT / LAM;

  // Light along the rod with this share of its ions up (0 if not given): how
  // much of it is absorbed per metre, below 0 when the rod makes it stronger,
  // for each polarization. Its own line: e^(σ·ΔN·l), ΔN = N₂ − N₁ =
  // (2·up − 1)·N_t, so with under half of the ions up the rod absorbs it,
  // with over half it amplifies. The broad bands: only the ions that are down.
  function absorption(params) {
    var where = "OpticsEngine.ruby.absorption";
    check.params(where, params, ["lam", "up"]);
    var lam = check.positive(where, "lam", params.lam);
    var up = params.up === undefined ? 0 : check.between(where, "up", params.up, 0, 1);
    var offLine = 2 * (lam - LAM) / LINE_WIDTH;
    var line = LINE_PEAK * (1 - 2 * up) / (1 + offLine * offLine);
    var bands = 0;
    BANDS.forEach(function (band) {
      var off = (lam - band.at) / band.width;
      bands += band.peak * Math.exp(-off * off / 2) * (1 - up);
    });
    return { h: bands + ALONG_AXIS * line, v: bands + line };
  }

  // How many times stronger light at `lam` leaves the rod than it came in.
  function pass(params) {
    var where = "OpticsEngine.ruby.pass";
    check.params(where, params, ["up", "lam"]);
    var found = absorption({ lam: params.lam === undefined ? LAM : params.lam, up: params.up });
    return { h: Math.exp(-found.h * ROD.length), v: Math.exp(-found.v * ROD.length) };
  }

  // How often the lamp lifts each ion that is down, times the 3 ms it then
  // stays up: 1 would hold half of them up.
  function lifts(power) {
    var photons = power * LAMP.share * LAMP.eta * LAMP.lam / (PLANCK * LIGHT);
    return photons / IONS * MEDIUM.tau;
  }

  // The share of the ions up with a lamp of this power (W, 0 when it is off)
  // that stays on, and red light coming into the rod at its two ends, light =
  // { h, v } W in all. Every ion lifted comes down again: by itself, or for
  // each photon that light gains. (Where the rod absorbs the light instead,
  // the light lifts ions too.)
  function upWith(params) {
    var where = "OpticsEngine.ruby.upWith";
    check.params(where, params, ["power", "light"]);
    var lifted = lifts(check.between(where, "power", params.power, 0, POWER.max));
    var light = params.light;
    var low = 0;
    var high = 1;
    // More up, fewer lifted and more coming down: one balance, halved in.
    for (var i = 0; i < 40; i++) {
      var up = (low + high) / 2;
      var gain = Math.exp(LINE_PEAK * (2 * up - 1) * ROD.length);
      var gainH = Math.pow(gain, ALONG_AXIS);
      var down = up + ((gain - 1) * light.v + (gainH - 1) * light.h) / FULL_LIGHT;
      if (lifted * (1 - up) > down) low = up;
      else high = up;
    }
    return (low + high) / 2;
  }

  // The lamp (W) that holds this share of the ions up without any light.
  function lampFor(params) {
    var where = "OpticsEngine.ruby.lampFor";
    check.params(where, params, ["up"]);
    var up = check.between(where, "up", params.up, 0, 1);
    return up < 1 ? up / (1 - up) / lifts(1) : Infinity;
  }

  // The glow out of each end (W), with this share of the ions up: the ions'
  // red light, the share of it followed (AIMED), grown (or absorbed) on its
  // way along the rod.
  function glow(params) {
    var where = "OpticsEngine.ruby.glow";
    check.params(where, params, ["up"]);
    var up = check.between(where, "up", params.up, 0, 1);
    var growth = LINE_PEAK * (2 * up - 1) * ROD.length;
    var grown = Math.abs(growth) < 1e-6 ? 1 : (Math.exp(growth) - 1) / growth;
    return FULL_LIGHT * up * AIMED * grown;
  }

  O.ruby = Object.freeze({
    LAM: LAM,
    LINE_WIDTH: LINE_WIDTH,
    ROD: ROD,
    BANDS: BANDS,
    POWER: POWER,
    GLOW: GLOW,
    FULL_LIGHT: FULL_LIGHT,
    absorption: absorption,
    pass: pass,
    upWith: upWith,
    lampFor: lampFor,
    glow: glow
  });
})(this);
