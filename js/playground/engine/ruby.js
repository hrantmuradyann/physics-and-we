/* ============================================================================
   ruby.js — the ruby rod: light going through it, its gain, its laser pulse.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §14).
   The rod's laser physics is the laser lab's own: its numbers come from
   LaserEngine.media ("ruby") and its pulse from LaserEngine.bench (the
   three-level rate equations, docs/laser-physics.md §2.2, §4.1). Here are
   only the rod's size, its colour, and what the table's mirrors mean for it.

     OpticsEngine.ruby.ROD                     { length, radius, spot }, m
     OpticsEngine.ruby.LAM                     694.3 nm, its laser line
     OpticsEngine.ruby.LIFETIME, FLASH_TIME    how long an ion stays up, and the
                                               flash's time to its peak, s
     OpticsEngine.ruby.absorption({ lam })     1/m, the rod unpumped
     OpticsEngine.ruby.pass({ up })            how many times stronger 694.3 nm
                                               light leaves the rod than it came
                                               in, with this share of its ions up
     OpticsEngine.ruby.ends({ front, back })   { front, back }: the power each
                                               end sends out for 1 W made in all
     OpticsEngine.ruby.judge({ front, back, gap, energy })
                                               { loss, threshold, says }
     OpticsEngine.ruby.shoot({ front, back, gap, energy })
                                               the pulse: { times, powers, up,
                                               energy, peak, starts }

   front, back: the share of the light leaving that end that comes back into
   the rod as the same beam (trace.js finds them; 1 would be a perfect mirror
   right at the end). gap: how far the mirrors are from the rod's ends, both
   together (m, as light counts it). energy: the flash's (J).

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

  var ENERGY = Object.freeze({ min: 0, max: 1000 });   // J, the flash's slider
  var LEAST_RETURN = 1e-6;              // less than this back from an end is no mirror
  var DURATION = 2e-3;                  // s: how long a shot is followed
  var PIECES = 4000;                    // points of the pulse, 0.5 µs apart
  var MOST_STEPS = 5000;                // the solver's, in one piece
  var DARK = 1;                         // W: less than this is not lasing yet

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
    if (others.indexOf("gap") !== -1) check.atLeast(where, "gap", params.gap, 0);
    if (others.indexOf("energy") !== -1) check.between(where, "energy", params.energy, ENERGY.min, ENERGY.max);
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

  // The laser lab's ruby bench, with this rod and the table's mirrors. The
  // lab's light goes out through mirror 2, so that is the leakier end.
  function configOf(params) {
    var config = E.bench.configFor({ medium: "ruby", pump: "flashlamp" });
    config.l_g = ROD.length;
    config.aperture = ROD.radius;
    config.area = Math.PI * ROD.radius * ROD.radius;
    config.L = ROD.length + params.gap;
    config.refl1 = Math.max(params.front, params.back);
    config.refl2 = Math.min(params.front, params.back);
    config.flashEnergy = params.energy;
    return config;
  }

  // Will it lase? loss: the share of the light lost in one round trip;
  // threshold: the smallest flash that starts it (J), null if none can.
  // says: "open" (an end without a mirror), "loss" (more is lost than the
  // rod can ever make up for), "weak" (the flash is too weak) or "lases".
  function judge(params) {
    readEnds("OpticsEngine.ruby.judge", params, ["gap", "energy"]);
    var loss = 1 - params.front * params.back;
    if (!closed(params)) return { loss: loss, threshold: null, says: "open" };
    var threshold = E.bench.flashThreshold(configOf(params));
    if (threshold === null || threshold > ENERGY.max) return { loss: loss, threshold: null, says: "loss" };
    return { loss: loss, threshold: threshold, says: params.energy > threshold ? "lases" : "weak" };
  }

  // One flash, from the moment the lamp fires. times (s), powers (W, the
  // light made in all, the highest in each piece of time), up (the share of
  // the ions up); energy (J, all of the pulse's light), peak (W), starts (s,
  // when it begins to lase, null if it never does).
  function shoot(params) {
    readEnds("OpticsEngine.ruby.shoot", params, ["gap", "energy"]);
    var open = !closed(params);
    // Without two mirrors the rod is still pumped and glows: a cavity that
    // loses nearly everything never lases.
    var config = configOf(open ? { front: LEAST_RETURN, back: LEAST_RETURN, gap: params.gap, energy: params.energy } : params);
    var derived = E.bench.derive(config);
    var out2 = -Math.log(config.refl2);
    var all = config.refl2 < 1 ? (out2 - Math.log(config.refl1)) / out2 : 1;   // all the light over mirror 2's
    var sim = E.bench.fire({ sim: E.bench.start(config), config: config });
    var step = DURATION / PIECES;
    var found = { times: [], powers: [], up: [], energy: 0, peak: 0, starts: null };
    var before = 0;
    for (var i = 1; i <= PIECES; i++) {
      var next = E.bench.advance({ sim: sim, config: config, seconds: step, maxSteps: MOST_STEPS });
      sim = next.sim;
      var now = all * derived.powerPerPhoton * Math.exp(sim.lnPhi);
      var highest = all * next.peak.power;
      found.times.push(i * step);
      found.powers.push(highest);
      found.up.push((MEDIUM.N_t + sim.N) / (2 * MEDIUM.N_t));
      found.energy += step * (before + now) / 2;
      found.peak = Math.max(found.peak, highest);
      if (found.starts === null && highest > DARK) found.starts = i * step;
      before = now;
    }
    if (found.starts === null) {
      found.energy = 0;
      found.peak = 0;
    }
    return found;
  }

  O.ruby = Object.freeze({
    LAM: LAM,
    ROD: ROD,
    BANDS: BANDS,
    ENERGY: ENERGY,
    LEAST_RETURN: LEAST_RETURN,
    DURATION: DURATION,
    LIFETIME: MEDIUM.tau,
    FLASH_TIME: E.bench.configFor({ medium: "ruby", pump: "flashlamp" }).flashTime,
    absorption: absorption,
    pass: pass,
    ends: ends,
    judge: judge,
    shoot: shoot
  });
})(this);
