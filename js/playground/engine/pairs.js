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

   TWO THAT MEET. When both photons can reach one detector (two mirrors send
   them onto one splitter), nobody can tell which of them clicked it: "the
   first here, the second there" and the other way round add as waves, not as
   chances. Equal photons that arrive together then leave a half-and-half
   splitter by the same side always (Hong, Ou and Mandel). The detectors'
   `meets` (detect.js) say what the ways have in common:

     A.ends({ counters, source })    → null where neither this nor what follows
                                       plays a part, else
       { once: { id: photons expected on it, of 2 },
         both: [{ ids: [id, id], chance }]   both click,
         same: { id: the chance that both photons end on this one } }

   A detector on which both end clicks once. draw uses this by itself.

   A SHORT AND A LONG WAY. The two are made at the same moment, but nobody
   knows which moment. So when each has a short and a long way to its
   detector, "both short" and "both long" cannot be told apart either, and add
   as waves: how often the two detectors click together goes up and down with
   either way's length, though the ways differ by far more than a photon's
   length and neither detector alone shows anything (Franson). Counted are all
   pairs, also those with one short and one long way, so at most half of the
   clicks come and go.

   Tests: tests/playground/pairs.test.js, two-photons.test.js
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

  // ----- Two that meet (the header) -----

  var LEAST = 1e-3;              // less than this does not show

  // The state's parts |hh⟩ and |vv⟩ in the beams' own bases.
  var STATE = [-Math.SQRT1_2, Math.SQRT1_2];

  function meetAt(counter, source) {
    return (counter.meets || []).filter(function (one) { return one.source === source; })[0] || null;
  }

  // The chance that one photon ends on each of two detectors, or, for one
  // detector given twice, 2 × the chance that both end there. A possibility:
  // one way to the first and one to the second, of different photons; any two
  // of them add as waves as far as their photons are in step.
  function chanceOfBoth(one, other) {
    var cases = [];
    one.ways.forEach(function (x, a) {
      other.ways.forEach(function (y, b) {
        if (x.photon !== y.photon) cases.push({ a: a, b: b, path: x.path - y.path });
      });
    });
    var sum = 0;
    cases.forEach(function (m) {
      cases.forEach(function (n) {
        var step = O.detect.inStepAfter({ kind: "pairSource", path: m.path - n.path });
        if (!(step > 1e-9)) return;
        var first = one.shared[m.a][n.a];
        var second = other.shared[m.b][n.b];
        for (var k = 0; k < 2; k++) {
          for (var l = 0; l < 2; l++) {
            sum += step * STATE[k] * STATE[l] * (first[k][l].re * second[k][l].re - first[k][l].im * second[k][l].im);
          }
        }
      });
    });
    return Math.max(0, sum);
  }

  // Has each photon ways of different length that belong together although
  // each photon's own do not (the header)? Taken by itself, a photon is in step
  // over g(own difference); as a pair, over g(the two differences' difference).
  function hasLongAndShort(seen) {
    var turns = [[], []];
    seen.forEach(function (one) {
      if (!one.meets) return;
      one.meets.ways.forEach(function (way, a) {
        one.meets.ways.forEach(function (other, b) {
          if (a !== b && way.photon === other.photon && most(one.meets.shared[a][b]) > LEAST) turns[way.photon].push(way.path - other.path);
        });
      });
    });
    function inStep(path) { return O.detect.inStepAfter({ kind: "pairSource", path: path }); }
    return turns[0].some(function (one) {
      return turns[1].some(function (other) { return Math.abs(inStep(one - other) - inStep(one) * inStep(other)) > LEAST; });
    });
  }

  function most(shared) {
    var found = 0;
    shared.forEach(function (row) {
      row.forEach(function (value) { found = Math.max(found, Math.hypot(value.re, value.im)); });
    });
    return found;
  }

  function ends(params) {
    check.params("OpticsEngine.pairs.ends", params, ["counters", "source"]);
    var source = params.source;
    var seen = Object.keys(params.counters).map(function (id) {
      var answers = [null, null];
      params.counters[id].pairs.forEach(function (one) {
        if (one.source === source && one.answer[0] > 0) answers[one.photon] = one.answer;
      });
      return { id: id, answers: answers, meets: meetAt(params.counters[id], source) };
    }).filter(function (one) { return one.answers[0] || one.answers[1]; });
    var meeting = seen.some(function (one) { return one.meets && one.answers[0] && one.answers[1]; });
    if (!meeting && !hasLongAndShort(seen)) return null;
    var found = { once: {}, both: [], same: {} };
    seen.forEach(function (one, i) {
      found.once[one.id] = (one.answers[0] ? one.answers[0][0] : 0) + (one.answers[1] ? one.answers[1][0] : 0);
      if (one.meets) found.same[one.id] = chanceOfBoth(one.meets, one.meets) / 2;
      else found.same[one.id] = one.answers[0] && one.answers[1] ? together({ one: one.answers[0], other: one.answers[1] }) : 0;
      seen.slice(i + 1).forEach(function (other) {
        var chanceHere = 0;
        if (one.meets && other.meets) {
          chanceHere = chanceOfBoth(one.meets, other.meets);
        } else {
          if (one.answers[0] && other.answers[1]) chanceHere += together({ one: one.answers[0], other: other.answers[1] });
          if (one.answers[1] && other.answers[0]) chanceHere += together({ one: one.answers[1], other: other.answers[0] });
        }
        found.both.push({ ids: [one.id, other.id], chance: chanceHere });
      });
    });
    return found;
  }

  // One pair's two ends, from ends(). Which photon is called the first has no
  // meaning where they meet: it is drawn by what each could do alone.
  function drawMet(found, counters, source, random) {
    var left = random[0];
    var ids = null;
    var alone = Object.assign({}, found.once);     // one of the two on it, the other lost
    var outcomes = found.both.slice();
    Object.keys(found.same).forEach(function (id) { outcomes.push({ ids: [id, id], chance: found.same[id] }); });
    outcomes.forEach(function (one) {
      one.ids.forEach(function (id) { alone[id] -= one.chance; });
    });
    Object.keys(alone).forEach(function (id) { outcomes.push({ ids: [id, null], chance: Math.max(0, alone[id]) }); });
    for (var i = 0; i < outcomes.length && !ids; i++) {
      left -= outcomes[i].chance;
      if (left < 0) ids = outcomes[i].ids;
    }
    ids = ids || [null, null];
    var straight = reach(counters, source, ids[0], 0) * reach(counters, source, ids[1], 1);
    var crossed = reach(counters, source, ids[1], 0) * reach(counters, source, ids[0], 1);
    if (random[4] * (straight + crossed) >= straight) ids = [ids[1], ids[0]];
    return ids.map(function (id, photon) {
      var end = { target: id, x: null, z: null, stokes: UNPOLARIZED.slice() };
      var entry = id === null ? null : counters[id].pairs.filter(function (one) { return one.source === source && one.photon === photon; })[0];
      if (entry && entry.places) {
        var place = placeOn(entry.places, UNPOLARIZED, random.slice(4 * photon, 4 * photon + 4));
        end.x = place.x;
        end.z = place.z;
      }
      return end;
    });
  }

  // How likely this photon alone ends on the detector (null: nowhere).
  function reach(counters, source, id, photon) {
    if (id === null) return 1;
    return counters[id].pairs.reduce(function (sum, one) {
      return sum + (one.source === source && one.photon === photon ? one.answer[0] : 0);
    }, 0);
  }

  function draw(params) {
    var where = "OpticsEngine.pairs.draw";
    check.params(where, params, ["counters", "source", "random"]);
    check.finiteArray(where, "random", params.random);
    for (var i = 0; i < 8; i++) check.between(where, "random[" + i + "]", params.random[i], 0, 1);
    var found = ends({ counters: params.counters, source: params.source });
    if (found) return drawMet(found, params.counters, params.source, params.random);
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
    ends: ends,
    draw: draw
  });
})(this);
