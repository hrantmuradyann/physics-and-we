/* ============================================================================
   pumping.js — how a laser medium is pumped: by a flashlamp standing beside
   it, by a laser beam going through it, or by a current through its gas; the
   gain that gives, and the laser light it can make.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §14).
   Everything is steady: the lamp stays on (the owner's wish), so as many
   ions are lifted every second as fall back.

     OpticsEngine.pumping.lampShare({ lamp: { x, y, angle }, rod: { x, y, angle, length } })
       → the share of the lamp's electrical power this rod absorbs
     OpticsEngine.pumping.rod({ kind, length, lamp, beams })
     OpticsEngine.pumping.tube({ current })
       → { light, spot, gain, needs(gain), lasing(gain), holds({ h, v }), glow(gain) }

   rod's lamp: the lamp's light absorbed in it, W. beams: the light that
   runs through it, [{ lam, power (W, going in), radius (1/e², m), back (true:
   it goes in at the back end) }].
   - light   the pump light it takes in (W); null for the tube
   - spot    the 1/e² radius of its own beam (m): the whole rod's when a lamp
             pumps it; as thin as the pump's beam when a laser does, since
             only that channel amplifies
   - gain    of one pass, as an exponent (the light grows e^gain times),
             without any laser light. A ruby pumped too little absorbs: its
             gain is below 0
   - needs(gain)    how many times as much pump would give this gain; under
             1: it has more than that. Infinity when no pump can
   - lasing(gain)   the light it adds (W) while the laser light in it holds
             the gain at this value: 0 at the gain it has without any, more
             the lower the gain. Below 0 for a ruby that absorbs: the light
             it takes in
   - holds({ h, v })  the gain with this much laser light coming into its
             ends in all (W; level and upright)
   - glow(gain)     the light out of each end without a laser, W (GLOW)

   Three levels (ruby). A share u of the ions is up; with W·τ ions lifted per
   ion that is down in one life τ, and s the laser light's strength,
     u = (Wτ + s/2)/(1 + Wτ + s),   gain = σN·∫(2u − 1) dz.
   The pump's beam weakens along the rod, and less where many ions are up
   already (they do not absorb it), so u is worked out slice by slice. The
   part of the rod the pump does not reach absorbs the laser's light: that is
   why a laser-pumped ruby must be short.

   Four levels (Nd:YAG, HeNe). gain = στR/A for R ions lifted a second in the
   area A, held at the mirrors' loss while it lases; every ion lifted beyond
   that gives one photon.

   Tests: tests/playground/media.test.js, rods.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var E = root.LaserEngine;
  var check = E.check;
  var mm = 1e-3;
  var HC = E.constants.h * E.constants.c;

  // The lamp is a tube as long as the longest rod. SHARE: what a full rod
  // takes in of its electrical power with the lamp in the next row of holes,
  // the laser lab's own number.
  var LAMP = Object.freeze({
    length: 75 * mm, nearest: 25 * mm,
    share: E.bench.configFor({ medium: "ruby", pump: "flashlamp" }).flashShare,
    min: 1e3, max: 200e3                      // W, its slider
  });
  var LAMP_POINTS = 15;

  // The thinnest channel a pump's beam is taken to make.
  var LEAST_SPOT = 0.03 * mm;
  // The most one pass can grow light without a laser: past about e⁶ the
  // rod's own red or infrared light, growing on its way, uses up the ions.
  var MOST_GAIN = 6;

  // An ion that is up falls by itself too, and sends its light any way it
  // likes: the glow. Only the part that runs almost straight along the rod
  // is followed on the table, as wide as the laser's beam (the owner's wish,
  // 2026-12-31: a mirror more or less must not turn a thin beam into a wide
  // cone). spread: its half angle outside, rad.
  var GLOW = Object.freeze({ spread: 2e-3 });

  var SLICES = 40;
  // Laser light in the rod, from very strong to none, as threeLevels' s.
  var STRENGTHS = [1e6, 1e4, 1e3, 300, 100, 50, 30, 20, 14, 10, 7, 5, 4, 3, 2.3, 1.7, 1.3, 1, 0.7, 0.5, 0.35, 0.2, 0.1, 0.05, 0];
  var ROUNDS = 60;                            // at most this often are the slices worked out again
  var HALVINGS = 50;

  // ----- The flashlamp beside a rod -----

  function pointOn(place, along) {
    return { x: place.x + along * Math.cos(place.angle), y: place.y + along * Math.sin(place.angle) };
  }

  // Each bit of the lamp sends light all round, most of it straight out from
  // its side; each bit of the rod takes in what falls on its side. So two
  // bits a distance d apart count sin θ₁·sin θ₂/d², θ from each one's axis.
  // Near, long and parallel is best; far away, turned or shifted is less.
  function meets(lamp, rod) {
    var sum = 0;
    for (var i = 0; i < LAMP_POINTS; i++) {
      var a = pointOn(lamp, LAMP.length * ((i + 0.5) / LAMP_POINTS - 0.5));
      for (var j = 0; j < LAMP_POINTS; j++) {
        var b = pointOn(rod, rod.length * ((j + 0.5) / LAMP_POINTS - 0.5));
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var d2 = Math.max(dx * dx + dy * dy, 1e-6);
        var fromLamp = Math.abs(dx * Math.sin(lamp.angle) - dy * Math.cos(lamp.angle));
        var ontoRod = Math.abs(dx * Math.sin(rod.angle) - dy * Math.cos(rod.angle));
        sum += fromLamp * ontoRod / (d2 * d2);
      }
    }
    return sum * rod.length / (LAMP_POINTS * LAMP_POINTS);
  }

  var BESIDE = meets({ x: 0, y: LAMP.nearest, angle: 0 }, { x: 0, y: 0, angle: 0, length: LAMP.length });

  function lampShare(params) {
    var where = "OpticsEngine.pumping.lampShare";
    check.params(where, params, ["lamp", "rod"]);
    ["x", "y", "angle"].forEach(function (key) {
      check.finite(where, "lamp." + key, params.lamp[key]);
      check.finite(where, "rod." + key, params.rod[key]);
    });
    check.positive(where, "rod.length", params.rod.length);
    return LAMP.share * Math.min(1, meets(params.lamp, params.rod) / BESIDE);
  }

  // ----- The ions -----

  function readBeams(where, beams) {
    if (!Array.isArray(beams)) check.fail(where, "beams must be a list.");
    beams.forEach(function (beam) {
      check.params(where + " (beams)", beam, ["lam", "power", "radius", "back"]);
      check.positive(where, "lam", beam.lam);
      check.atLeast(where, "power", beam.power, 0);
      check.positive(where, "radius", beam.radius);
      if (typeof beam.back !== "boolean") check.fail(where, "back must be true or false.");
    });
    return beams;
  }

  // The x where rising(x) reaches `target`, between 0 and `most`.
  function solve(rising, target, most) {
    var low = 0;
    var high = most;
    for (var i = 0; i < HALVINGS; i++) {
      var middle = (low + high) / 2;
      if (rising(middle) < target) low = middle;
      else high = middle;
    }
    return (low + high) / 2;
  }

  // The first power of two for which rising(x) is at least target, or Infinity.
  function reaches(rising, target) {
    for (var x = 1; x < 1e9; x *= 2) {
      if (rising(x) >= target) return x;
    }
    return Infinity;
  }

  function rod(params) {
    var where = "OpticsEngine.pumping.rod";
    check.params(where, params, ["kind", "length", "lamp", "beams"]);
    var medium = O.media.get(params.kind);
    if (medium.discharge) check.fail(where, "a gas tube is pumped by its current: use tube().");
    var length = check.between(where, "length", params.length, medium.length.min, medium.length.max);
    var lamp = check.atLeast(where, "lamp", params.lamp, 0);
    var beams = readBeams(where, params.beams).map(function (beam) {
      var alpha = O.media.absorption({ kind: params.kind, lam: beam.lam });
      return {
        back: beam.back, power: beam.power, radius: beam.radius, alpha: alpha,
        takes: beam.power * (1 - Math.exp(-alpha * length)),
        lifts: medium.eta * beam.lam / HC           // ions lifted by 1 J of it absorbed
      };
    });
    var fromBeams = 0;
    var widths = 0;
    beams.forEach(function (beam) {
      fromBeams += beam.takes;
      widths += beam.takes * beam.radius;
    });
    // The rod's beam: as thin as the pump's, or the whole rod's.
    var thin = fromBeams > lamp;
    var spot = thin ? Math.min(medium.spot, Math.max(LEAST_SPOT, widths / fromBeams)) : medium.spot;
    var whole = Math.PI * medium.radius * medium.radius;
    beams.forEach(function (beam) {
      beam.area = Math.PI * (beam.radius * beam.radius + spot * spot) / 2;
    });
    var state = {
      medium: medium, kind: params.kind, length: length, lamp: lamp, beams: beams, spot: spot,
      whole: whole, channel: thin ? Math.PI * spot * spot : whole
    };
    return medium.levels === 3 ? threeLevels(state, lamp + fromBeams) : fourLevels(state, lamp + fromBeams);
  }

  // What every medium answers. found: { gain (without laser light), needs,
  // lasing, falling(gain): the light all its ions give that fall by
  // themselves, W }.
  function answer(medium, light, spot, channel, found) {
    var top = found.gain > 0 ? Math.min(MOST_GAIN, found.gain) : found.gain;

    function holds(crossing) {
      // The light it adds falls to 0 as the gain comes near `top`; the light
      // the crossing beams would take grows with it: one balance, halved in.
      var low = 0;                          // of `top`
      var high = 1;
      for (var i = 0; i < 40; i++) {
        var share = (low + high) / 2;
        var gain = share * top;
        var taken = Math.expm1(medium.level * gain) * crossing.h + Math.expm1(gain) * crossing.v;
        if (Math.abs(found.lasing(gain)) > Math.abs(taken)) low = share;
        else high = share;
      }
      return high * top;
    }

    // What is followed of the glow is the part of it that runs almost
    // straight along the rod and comes out of an end, as wide as the laser's
    // beam: the share of all directions in GLOW's cone (n times narrower
    // inside), of the beam's width, grown on its way.
    var cone = GLOW.spread / O.glass.index({ glass: medium.glass, lam: medium.lam });
    var aimed = cone * cone / 4 * Math.min(1, Math.PI * spot * spot / channel);
    function glow(gain) {
      return found.falling(gain) * aimed * (Math.abs(gain) < 1e-6 ? 1 : Math.expm1(gain) / gain);
    }

    return { light: light, spot: spot, gain: top, needs: found.needs, lasing: found.lasing, holds: holds, glow: glow };
  }

  function threeLevels(state, light) {
    var medium = state.medium;
    // A lamp pumps the rod evenly: one slice is enough.
    var slices = state.beams.length ? SLICES : 1;
    var dz = state.length / slices;
    var perJoule = medium.eta * medium.lampLam / HC;
    // W·τ of the lamp: the same everywhere in the rod.
    var lampLifts = state.lamp * perJoule * medium.tau / (medium.ions * state.whole * state.length);
    var strongest = medium.sigma * medium.ions * state.length;       // the gain with every ion up

    // The gain of one pass with `times` as much pump and the laser light s.
    function gainWith(times, s) {
      var up = [];
      var i;
      for (i = 0; i < slices; i++) up.push(0);
      var gain = 0;
      for (var round = 0; round < ROUNDS; round++) {
        var lifts = up.map(function () { return times * lampLifts; });
        state.beams.forEach(function (beam) {
          var power = times * beam.power;
          for (var k = 0; k < slices; k++) {
            var at = beam.back ? k : slices - 1 - k;
            var depth = beam.alpha * (1 - up[at]) * dz;
            var taken = power * -Math.expm1(-depth);
            lifts[at] += taken * beam.lifts * medium.tau / (medium.ions * Math.max(1e-9, 1 - up[at]) * beam.area * dz);
            power -= taken;
          }
        });
        var sum = 0;
        for (i = 0; i < slices; i++) {
          up[i] = (lifts[i] + s / 2) / (1 + lifts[i] + s);
          sum += 2 * up[i] - 1;
        }
        var next = medium.sigma * medium.ions * dz * sum;
        var settled = Math.abs(next - gain) < 1e-10;
        gain = next;
        if (settled) break;
      }
      return gain;
    }

    // The light added at each gain that laser light can hold: a list from
    // strong light (gain near 0) to none. Between two of its places the one
    // goes evenly with the other (exactly so in an evenly pumped rod).
    var held = null;
    function listed() {
      if (held) return held;
      held = STRENGTHS.map(function (s) {
        var gain = gainWith(1, s);
        return { gain: gain, light: s / (2 * medium.tau) * state.channel * gain / medium.sigma * HC / medium.lam };
      });
      return held;
    }

    var gain = gainWith(1, 0);
    return answer(medium, light, state.spot, state.channel, {
      gain: gain,
      needs: function (wanted) {
        if (state.lamp === 0 && !state.beams.length) return Infinity;
        var rising = function (times) { return gainWith(times, 0); };
        var most = reaches(rising, wanted);
        return most === Infinity ? Infinity : solve(rising, wanted, most);
      },
      lasing: function (at) {
        if (gain * at <= 0 || Math.abs(at) >= Math.abs(gain)) return 0;
        // The two gains in the list that `at` lies between, halving the
        // list: this is asked many thousand times for one table.
        var list = listed();
        var low = 0;
        var high = list.length - 1;
        if (Math.abs(list[high].gain) < Math.abs(at)) return 0;
        while (high - low > 1) {
          var middle = Math.floor((low + high) / 2);
          if (Math.abs(list[middle].gain) < Math.abs(at)) low = middle;
          else high = middle;
        }
        var share = (at - list[low].gain) / (list[high].gain - list[low].gain);
        return list[low].light + Math.max(0, share) * (list[high].light - list[low].light);
      },
      // Every ion that is up falls once in its 3 ms, each giving a photon.
      falling: function (at) {
        if (light === 0) return 0;
        var up = (1 + at / strongest) / 2;
        return up * medium.ions * state.channel * state.length / medium.tau * HC / medium.lam;
      }
    });
  }

  function fourLevels(state, light) {
    var medium = state.medium;
    var lifted = state.lamp * medium.eta * medium.lampLam / HC;
    var perArea = lifted / state.whole;
    state.beams.forEach(function (beam) {
      lifted += beam.takes * beam.lifts;
      perArea += beam.takes * beam.lifts / beam.area;
    });
    return even(medium, light, state.spot, state.channel, medium.sigma * medium.tau * perArea, lifted);
  }

  // Four levels: the gain grows evenly with the pump, and every ion lifted
  // beyond what holds the gain gives a photon to the laser light.
  function even(medium, light, spot, channel, gain, lifted) {
    var each = HC / medium.lam;
    return answer(medium, light, spot, channel, {
      gain: gain,
      needs: function (wanted) { return gain > 0 ? wanted / gain : Infinity; },
      lasing: function (at) { return gain > at && at > 0 ? lifted * (1 - at / gain) * each : 0; },
      falling: function (at) { return gain > 0 ? lifted * Math.min(1, at / gain) * each : 0; }
    });
  }

  // The helium-neon tube: its gain rises with the current, is best at a few
  // milliamperes, and falls again (the laser lab's law).
  function tube(params) {
    var where = "OpticsEngine.pumping.tube";
    check.params(where, params, ["current"]);
    var medium = O.media.get("heneTube");
    var current = check.between(where, "current", params.current, 0, medium.discharge.most);
    var perMetre = E.pumps.dischargeGain({
      law: "optimum", current: current, currentPeak: medium.discharge.peak, gainPeak: medium.discharge.gain
    });
    var gain = Math.max(0, perMetre * medium.length.usual);
    var area = Math.PI * medium.spot * medium.spot;
    return even(medium, null, medium.spot, area, gain, gain * area / (medium.sigma * medium.tau));
  }

  O.pumping = Object.freeze({
    LAMP: LAMP,
    GLOW: GLOW,
    MOST_GAIN: MOST_GAIN,
    lampShare: lampShare,
    rod: rod,
    tube: tube
  });
})(this);
