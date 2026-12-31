/* ============================================================================
   ruby.js — the ruby rod: light going through it, its gain, the red light it
   gives out by itself, its laser light.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §14).
   The rod's numbers are the laser lab's own (LaserEngine.media, "ruby", and
   the lamp of its ruby bench), and so is its physics: the three-level rate
   equations (docs/laser-physics.md §2.2, §4.1), here with a lamp that stays
   on, so they stand still. Here are only the rod's size, its colour, and
   what the table's mirrors mean for it.

     OpticsEngine.ruby.ROD                     { length, radius, spot }, m
     OpticsEngine.ruby.LAM                     694.3 nm, its laser line
     OpticsEngine.ruby.POWER                   { min, max }, the lamp's, W
     OpticsEngine.ruby.absorption({ lam })     1/m, the rod unpumped
     OpticsEngine.ruby.pass({ up })            how many times stronger 694.3 nm
                                               light leaves the rod than it came
                                               in, with this share of its ions up
     OpticsEngine.ruby.ends({ front, back })   { front, back }: the power each
                                               end sends out for 1 W made in all
     OpticsEngine.ruby.judge({ front, back, power })
                                               { loss, threshold, says, up, made,
                                               glow }
     OpticsEngine.ruby.GLOW                    { spot, spread, slice }: the red
                                               light out of an end when it does
                                               not lase

   front, back: the share of the light leaving that end that comes back into
   the rod as the same beam (trace.js finds them; 1 would be a perfect mirror
   right at the end). power: the electrical power the lamp takes (W).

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

  // A common small ruby rod, and the 1/e² radius of its beam: half the
  // rod's radius, so all but 0.03 % of the light is inside the rod.
  var ROD = Object.freeze({ length: 75 * mm, radius: 3 * mm, spot: 1.5 * mm });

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
  var GLOW = Object.freeze({ spot: ROD.spot, spread: 2e-3, slice: LINE_WIDTH });
  // Inside the rod that cone is n times narrower. AIMED: the share of the red
  // light made that is in it and in the beam's width, for each end.
  var CONE = GLOW.spread / O.glass.index({ glass: "ruby", lam: LAM });
  var AIMED = CONE * CONE / 4 * (GLOW.spot * GLOW.spot) / (ROD.radius * ROD.radius);
  var POWER = Object.freeze({ min: 10e3, max: 200e3 });   // W, the lamp's slider
  var IONS = MEDIUM.N_t * Math.PI * ROD.radius * ROD.radius * ROD.length;
  var PLANCK = E.constants.h;
  var LEAST_RETURN = 1e-6;              // less than this back from an end is no mirror

  function absorption(params) {
    var where = "OpticsEngine.ruby.absorption";
    check.params(where, params, ["lam"]);
    var lam = check.positive(where, "lam", params.lam);
    var offLine = 2 * (lam - LAM) / LINE_WIDTH;
    var sum = LINE_PEAK / (1 + offLine * offLine);
    BANDS.forEach(function (band) {
      var off = (lam - band.at) / band.width;
      sum += band.peak * Math.exp(-off * off / 2);
    });
    return sum;
  }

  // e^(σ·ΔN·l), ΔN = N₂ − N₁ = (2·up − 1)·N_t: under half of the ions up
  // the rod absorbs, over half it amplifies.
  function pass(params) {
    var where = "OpticsEngine.ruby.pass";
    check.params(where, params, ["up"]);
    var up = check.between(where, "up", params.up, 0, 1);
    return Math.exp(LINE_PEAK * (2 * up - 1) * ROD.length);
  }

  function readEnds(where, params, others) {
    check.params(where, params, ["front", "back"].concat(others));
    check.between(where, "front", params.front, 0, 1);
    check.between(where, "back", params.back, 0, 1);
  }

  function closed(params) {
    return params.front >= LEAST_RETURN && params.back >= LEAST_RETURN;
  }

  // The power that leaves each end, for 1 W made in the rod in all. In a
  // steady laser one pass makes up for the loss, so the light grows by
  // 1/√(front·back) each way: out of the back comes √(front/back) times
  // what comes out of the front. What does not come back is the 1 W.
  function ends(params) {
    readEnds("OpticsEngine.ruby.ends", params, []);
    if (!closed(params)) return { front: 0, back: 0 };
    var ratio = Math.sqrt(params.front / params.back);
    var front = 1 / ((1 - params.front) + (1 - params.back) * ratio);
    return { front: front, back: front * ratio };
  }

  // How often the lamp lifts each ion that is down, times the 3 ms it then
  // stays up: 1 would hold half of them up.
  function lifts(power) {
    var photons = power * LAMP.share * LAMP.eta * LAMP.lam / (PLANCK * LIGHT);
    return photons / IONS * MEDIUM.tau;
  }

  // The glow out of each end (W), with this share of the ions up: the ions'
  // red light, the share of it followed (AIMED), grown (or absorbed) on its
  // way along the rod.
  function glowOf(up) {
    var red = IONS * up / MEDIUM.tau * PLANCK * LIGHT / LAM;
    var growth = LINE_PEAK * (2 * up - 1) * ROD.length;
    var grown = Math.abs(growth) < 1e-6 ? 1 : (Math.exp(growth) - 1) / growth;
    return red * AIMED * grown;
  }

  // The lamp stays on, so every ion lifted comes down again: by itself, or
  // by laser light. Will it lase? loss: the share of the light lost in one
  // round trip; threshold: the weakest lamp that starts it (W), null if none
  // here can. says: "open" (an end without a mirror), "loss" (more is lost
  // than the rod can make up for), "weak" (the lamp is too weak) or "lases".
  // up: the share of the ions up; made: the laser light made in all (W);
  // glow: the red light out of each end that is there without a laser too (W).
  function judge(params) {
    var where = "OpticsEngine.ruby.judge";
    readEnds(where, params, ["power"]);
    var lifted = lifts(check.between(where, "power", params.power, POWER.min, POWER.max));
    var loss = 1 - params.front * params.back;
    // Without laser light: as many lifted as fall back by themselves.
    var alone = lifted / (1 + lifted);
    var found = { loss: loss, threshold: null, says: "open", up: alone, made: 0, glow: glowOf(alone) };
    if (!closed(params)) return found;
    // One pass must grow the light by 1/√(front·back): this share up.
    var needed = (1 + Math.log(1 / Math.sqrt(params.front * params.back)) / (LINE_PEAK * ROD.length)) / 2;
    var threshold = needed < 1 ? needed / (1 - needed) / lifts(1) : Infinity;
    found.says = "loss";
    if (threshold > POWER.max) return found;
    found.threshold = threshold;
    found.says = "weak";
    if (params.power <= threshold) return found;
    // Laser light holds the share there: every ion lifted beyond those that
    // fall by themselves gives one photon to it.
    found.says = "lases";
    found.up = needed;
    found.glow = glowOf(needed);
    found.made = IONS / MEDIUM.tau * (lifted * (1 - needed) - needed) * PLANCK * LIGHT / LAM;
    return found;
  }

  O.ruby = Object.freeze({
    LAM: LAM,
    ROD: ROD,
    BANDS: BANDS,
    POWER: POWER,
    GLOW: GLOW,
    LEAST_RETURN: LEAST_RETURN,
    absorption: absorption,
    pass: pass,
    ends: ends,
    judge: judge
  });
})(this);
