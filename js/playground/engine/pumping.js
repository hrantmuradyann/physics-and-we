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
       → { light, spot, gain, needs(gain), lasing(gain) }

   rod's lamp: the lamp's light absorbed in it, W. beams: the light that
   runs through it, [{ lam, power (W, going in), radius (1/e², m), back (true:
   it goes in at the back end) }].
   - light   the pump light it takes in (W), not yet pumped
   - spot    the 1/e² radius of its own beam (m): the whole rod's when a lamp
             pumps it; as thin as the pump's beam when a laser does, since
             only that channel amplifies
   - gain    of one pass, as an exponent (the light grows e^gain times),
             without any laser light
   - needs(gain)   how many times as much pump would give this gain; under
             1: it has more than that. Infinity when no pump can
   - lasing(gain)  the laser light it makes (W) while the light in it holds
             the gain at this value: 0 at the gain it has without any light,
             more the lower the gain. For a ruby that absorbs (its gain is
             below 0) it is below 0: the light it takes in
   tube({ current }) gives the same for the gas tube.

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

   Tests: tests/playground/pumping.test.js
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

  var SLICES = 40;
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
    var state = { medium: medium, length: length, lamp: lamp, beams: beams, whole: whole, thin: thin, spot: spot };
    var levels = medium.levels === 3 ? threeLevels(state) : fourLevels(state);
    return Object.assign({ light: lamp + fromBeams, spot: spot }, levels);
  }

  function threeLevels(state) {
    var medium = state.medium;
    var dz = state.length / SLICES;
    var perJoule = medium.eta * medium.lampLam / HC;
    // W·τ of the lamp: the same everywhere in the rod.
    var lampLifts = state.lamp * perJoule * medium.tau / (medium.ions * state.whole * state.length);
    var channel = state.whole;
    if (state.thin) channel = Math.PI * state.spot * state.spot;

    // The gain of one pass with `times` as much pump and the laser light s.
    function gainWith(times, s) {
      var up = [];
      var i;
      for (i = 0; i < SLICES; i++) up.push(0);
      var gain = 0;
      for (var round = 0; round < ROUNDS; round++) {
        var lifts = up.map(function () { return times * lampLifts; });
        state.beams.forEach(function (beam) {
          var power = times * beam.power;
          for (var k = 0; k < SLICES; k++) {
            var at = beam.back ? k : SLICES - 1 - k;
            var depth = beam.alpha * (1 - up[at]) * dz;
            var taken = power * -Math.expm1(-depth);
            lifts[at] += taken * beam.lifts * medium.tau / (medium.ions * Math.max(1e-9, 1 - up[at]) * beam.area * dz);
            power -= taken;
          }
        });
        var sum = 0;
        for (i = 0; i < SLICES; i++) {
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

    var gain = gainWith(1, 0);
    return {
      gain: Math.min(MOST_GAIN, gain),
      needs: function (wanted) {
        if (state.lamp === 0 && !state.beams.length) return Infinity;
        var rising = function (times) { return gainWith(times, 0); };
        var most = reaches(rising, wanted);
        return most === Infinity ? Infinity : solve(rising, wanted, most);
      },
      lasing: function (held) {
        if (gain * held <= 0 || Math.abs(held) >= Math.abs(gain)) return 0;
        // Laser light brings the gain towards 0: it takes ions down where
        // more than half are up, and lifts them where fewer are.
        var falling = function (s) { return -Math.abs(gainWith(1, s)); };
        var most = reaches(falling, -Math.abs(held));
        if (most === Infinity) return 0;
        var s = solve(falling, -Math.abs(held), most);
        return s / (2 * medium.tau) * channel * held / medium.sigma * HC / medium.lam;
      }
    };
  }

  function fourLevels(state) {
    var medium = state.medium;
    var lamped = state.lamp * medium.eta * medium.lampLam / HC;
    var lifted = lamped;
    var perArea = lamped / state.whole;
    state.beams.forEach(function (beam) {
      lifted += beam.takes * beam.lifts;
      perArea += beam.takes * beam.lifts / beam.area;
    });
    return simple(medium.sigma * medium.tau * perArea, lifted, medium);
  }

  // Four levels: the gain grows evenly with the pump, and every ion lifted
  // beyond what holds the gain gives a photon.
  function simple(gain, lifted, medium) {
    return {
      gain: Math.min(MOST_GAIN, gain),
      needs: function (wanted) { return gain > 0 ? wanted / gain : Infinity; },
      lasing: function (held) {
        return gain > held && held > 0 ? lifted * (1 - held / gain) * HC / medium.lam : 0;
      }
    };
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
    return Object.assign({ light: null, spot: medium.spot }, simple(gain, gain * area / (medium.sigma * medium.tau), medium));
  }

  O.pumping = Object.freeze({
    LAMP: LAMP,
    MOST_GAIN: MOST_GAIN,
    lampShare: lampShare,
    rod: rod,
    tube: tube
  });
})(this);
