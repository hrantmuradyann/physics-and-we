/* ============================================================================
   pairs.js — two photons that belong together (docs/playground-physics.md §16).

   PART OF THE OPTICS PLAYGROUND'S ENGINE. The entangled photon source sends
   two photons at once, one out of each end. Both always have the same
   direction of polarization in space, but which one is not settled until
   one of them is measured. Nothing here knows what stands on the table: the
   tracer and detect.js give, for each photon and each detector, the
   detector's `answer` [e0, e1, e2, e3], how its chance to click depends on
   the photon's polarization (e0 + e1·s1 + e2·s2 + e3·s3 for the Stokes
   vector [1, s1, s2, s3] in the beam's own basis, polar.js).

     var A = OpticsEngine.pairs;
     A.together({ one: answer, other: answer })    // the chance that both click
     A.partnerOf(answer)                           // the partner's Stokes vector
                                                   // once the first has been seen so
     A.draw({ counters, source, random })          // the ends of one pair

   THE STATE, in the two beams' own bases, is (−|hh⟩ + |vv⟩)/√2: the beams
   run opposite ways, so their h's point opposite ways on the table and the
   minus sign makes the two directions the same there. In Stokes numbers:
   s1 is the same for both, s2 (at 45°) the opposite, s3 (which way circular
   light turns, looking into its own beam) the same: SAME.

   draw: counters are the detectors' answers, { id: what detect.counter or
   detect.photonCamera gives }; random, eight numbers from 0 up to 1, as the
   engine has none of its own. The first photon's end is drawn by its own
   chances; then the partner has the polarization that goes with that end,
   and its end is drawn. → [{ target: a counter's id or null (lost), x, z
   (where on a camera, m; else null), stokes }, …], the photon from the
   front end first; stokes: the polarization its chances were drawn with.

   Each photon interferes only with itself: two that meet on one splitter
   are still drawn one by one (doc §16, Simplified).

   Tests: tests/playground/pairs.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;

  var SAME = Object.freeze([1, 1, -1, 1]);
  var UNPOLARIZED = Object.freeze([1, 0, 0, 0]);

  function chance(answer, stokes) {
    return answer[0] * stokes[0] + answer[1] * stokes[1] + answer[2] * stokes[2] + answer[3] * stokes[3];
  }

  function together(params) {
    check.params("OpticsEngine.pairs.together", params, ["one", "other"]);
    return Math.max(0, chance(params.one, turnedOver(params.other)));
  }

  function turnedOver(numbers) {
    return numbers.map(function (value, k) { return SAME[k] * value; });
  }

  function partnerOf(answer) {
    if (!(answer[0] > 0)) return UNPOLARIZED.slice();
    return turnedOver(answer).map(function (value) { return value / answer[0]; });
  }

  // One photon's end, of a photon with this polarization. entries:
  // [{ id, answer, places }]; random: four numbers.
  function endOf(entries, stokes, random) {
    var chances = entries.map(function (entry) { return Math.max(0, chance(entry.answer, stokes)); });
    var total = chances.reduce(function (sum, one) { return sum + one; }, 0);
    var left = random[0] * Math.max(1, total);
    for (var i = 0; i < entries.length; i++) {
      left -= chances[i];
      if (left < 0) {
        if (entries[i].places) return Object.assign({ target: entries[i].id }, placeOn(entries[i].places, stokes, random));
        return { target: entries[i].id, x: null, z: null, answer: entries[i].answer };
      }
    }
    // Lost: whatever none of them answers to.
    return {
      target: null, x: null, z: null,
      answer: UNPOLARIZED.map(function (one, k) {
        return entries.reduce(function (rest, entry) { return rest - entry.answer[k]; }, one);
      })
    };
  }

  // Where on a camera: the first cell whose sum is over a part of the whole,
  // drawn at random, as in detect.landing.
  function placeOn(places, stokes, random) {
    var count = places.nx * places.nz;
    function sumTo(n) {
      if (n < 0) return 0;
      return chance(places.sums.map(function (sums) { return sums[n]; }), stokes);
    }
    var wanted = random[1] * sumTo(count - 1);
    var low = 0;
    var high = count - 1;
    while (low < high) {
      var middle = Math.floor((low + high) / 2);
      if (sumTo(middle) > wanted) high = middle;
      else low = middle + 1;
    }
    var column = low % places.nx;
    var row = Math.floor(low / places.nx);
    return {
      x: places.xMin + (column + random[2]) * (places.xMax - places.xMin) / places.nx,
      z: places.zMin + (row + random[3]) * (places.zMax - places.zMin) / places.nz,
      answer: places.sums.map(function (sums) { return sums[low] - (low ? sums[low - 1] : 0); })
    };
  }

  function draw(params) {
    var where = "OpticsEngine.pairs.draw";
    check.params(where, params, ["counters", "source", "random"]);
    check.finiteArray(where, "random", params.random);
    for (var i = 0; i < 8; i++) check.between(where, "random[" + i + "]", params.random[i], 0, 1);
    var entries = [[], []];
    Object.keys(params.counters).forEach(function (id) {
      params.counters[id].pairs.forEach(function (one) {
        if (one.source === params.source) entries[one.photon].push({ id: id, answer: one.answer, places: one.places });
      });
    });
    var first = endOf(entries[0], UNPOLARIZED, params.random.slice(0, 4));
    var stokes = partnerOf(first.answer);
    var second = endOf(entries[1], stokes, params.random.slice(4, 8));
    return [
      { target: first.target, x: first.x, z: first.z, stokes: UNPOLARIZED.slice() },
      { target: second.target, x: second.x, z: second.z, stokes: stokes }
    ];
  }

  O.pairs = Object.freeze({
    SAME: SAME,
    chance: chance,
    together: together,
    partnerOf: partnerOf,
    draw: draw
  });
})(this);
