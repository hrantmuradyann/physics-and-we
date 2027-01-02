/* ============================================================================
   photons.js — single photons sent at the same moment by several sources
   (docs/playground-physics.md §16).

   PART OF THE OPTICS PLAYGROUND'S ENGINE. Two photons that are alike in
   everything cannot be told apart, wherever they come from. So where the
   light of two single-photon sources comes together, "this one here, that one
   there" and the other way round add as waves, not as chances: on a
   half-and-half splitter the two leave by the same side, as a pair's do
   (pairs.js). Nothing here knows what stands on the table: detect.js gives,
   for each detector, each source's chance and what every two sources' light
   has in common there (`several`).

     var A = OpticsEngine.photons;
     A.together({ counters, sources })
       → { groups: [{ sources, outcomes: [{ ends, chance }] }],
           both: [{ ids: [id, id], chance }], clicks: { id: chance } }
     A.draw({ group, counters, random: [r1, r2] })   → an end for each of its sources

   counters: { id: what detect.counter or detect.photonCamera gives }, sources:
   the ids of those that send a photon at this moment. groups: the sources
   whose photons can meet; each group ends by itself. ends: where its photons
   are caught, a detector's id for each of them or null (lost), in no order,
   as nobody can tell which is which. both: the chance that two detectors
   click; clicks: that this one does, at least once. draw gives each source a
   photon's end, only so that it can be drawn on its way.

   HOW. For a detector D let M_D[a][b] = ∫_D E_a E_b*, for one photon of each
   source: the chance on the diagonal, what the two have in common beside it.
   Lost light is a detector too, M = 1 − Σ M_D. Then
     P(n₁ photons on D₁, n₂ on D₂, …) = Σ_σ Σ M_D(1)[1][σ1]·M_D(2)[2][σ2]·…
   over every exchange σ of the photons, and every way to put them on the
   detectors so that each gets its number. (The chance for photons in separate
   beams, a permanent; with two photons: M_A[1][1]M_B[2][2] + M_B[1][1]M_A[2][2]
   + 2 Re M_A[1][2]M_B[2][1].)

   Each photon is about 300 m long (one perfect colour): longer than any two
   ways on the table differ, and much shorter than the time to the next.

   More than MOST photons that all meet: the first MOST do, the others end
   each by itself.

   Tests: tests/playground/several-photons.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var check = root.LaserEngine.check;

  var MOST = 4;
  var LEAST = 1e-6;              // less than this in common: they do not meet

  // ----- Who meets whom -----

  function size(matrix) {
    return Math.max(C.abs(matrix[0][0]), C.abs(matrix[0][1]), C.abs(matrix[1][0]), C.abs(matrix[1][1]));
  }

  function haveInCommon(counters, one, other) {
    return Object.keys(counters).some(function (id) {
      var several = counters[id].several;
      if (!several) return false;
      var a = several.sources.indexOf(one);
      var b = several.sources.indexOf(other);
      return a !== -1 && b !== -1 && size(several.common[a][b]) > LEAST;
    });
  }

  function groupsOf(counters, sources) {
    var left = sources.slice();
    var groups = [];
    while (left.length) {
      var group = [left.shift()];
      // group grows while it is gone through: those that meet one of its own join it.
      for (var i = 0; i < group.length; i++) {
        left = left.filter(function (other) {
          if (group.length >= MOST || !haveInCommon(counters, group[i], other)) return true;
          group.push(other);
          return false;
        });
      }
      groups.push(group);
    }
    return groups;
  }

  // ----- Where a group's photons end -----

  function chanceOn(counter, source) {
    return counter.chances.reduce(function (sum, one) { return sum + (one.source === source ? one.chance : 0); }, 0);
  }

  // M_D of the group for photons sent polarized along `ways` (0 level, 1 upright).
  function matrixOf(counter, group, ways) {
    var several = counter.several;
    return group.map(function (one, i) {
      var a = several ? several.sources.indexOf(one) : -1;
      return group.map(function (other, j) {
        if (i === j) return C.of(a === -1 ? chanceOn(counter, one) : several.answers[a][ways[i]]);
        var b = several ? several.sources.indexOf(other) : -1;
        return a === -1 || b === -1 ? C.of(0) : several.common[a][b][ways[i]][ways[j]];
      });
    });
  }

  function ordersOf(count) {
    if (count === 0) return [[]];
    var orders = [];
    ordersOf(count - 1).forEach(function (order) {
      for (var at = 0; at < count; at++) orders.push(order.slice(0, at).concat([count - 1], order.slice(at)));
    });
    return orders;
  }

  // A source's photons are polarized level, all but one in a thousand: each
  // mixture of the two counts by itself. [{ ways: [0 or 1, …], share }]
  function mixturesOf(counters, group) {
    return group.reduce(function (mixtures, source) {
      var parts = partsOf(counters, source);
      var next = [];
      mixtures.forEach(function (one) {
        parts.forEach(function (share, way) {
          if (share > 0) next.push({ ways: one.ways.concat([way]), share: one.share * share });
        });
      });
      return next;
    }, [{ ways: [], share: 1 }]);
  }

  function partsOf(counters, source) {
    var found = [1, 0];
    Object.keys(counters).forEach(function (id) {
      var several = counters[id].several;
      var a = several ? several.sources.indexOf(source) : -1;
      if (a !== -1) found = several.parts[a];
    });
    return found;
  }

  function outcomesOf(counters, group) {
    var ids = Object.keys(counters).filter(function (id) {
      return group.some(function (source) { return chanceOn(counters[id], source) > 0; });
    });
    var chances = {};
    if (group.length === 1) {
      var lost = 1;
      ids.forEach(function (id) {
        chances[JSON.stringify([id])] = chanceOn(counters[id], group[0]);
        lost -= chanceOn(counters[id], group[0]);
      });
      chances[JSON.stringify([null])] = lost;
    } else {
      var orders = ordersOf(group.length);
      mixturesOf(counters, group).forEach(function (mixture) {
        var places = ids.map(function (id) { return { id: id, matrix: matrixOf(counters[id], group, mixture.ways) }; });
        places.push({ id: null, matrix: restOf(places, group.length) });
        orders.forEach(function (order) {
          putOn(places, order, 0, C.of(mixture.share), [], chances);
        });
      });
    }
    return Object.keys(chances).map(function (key) { return { ends: JSON.parse(key), chance: Math.max(0, chances[key]) }; })
      .filter(function (one) { return one.chance > 0; });
  }

  // What no detector catches: 1 − Σ M_D.
  function restOf(places, count) {
    var rest = [];
    for (var i = 0; i < count; i++) {
      rest.push([]);
      for (var j = 0; j < count; j++) {
        rest[i].push(places.reduce(function (sum, place) {
          return C.add(sum, C.scale(place.matrix[i][j], -1));
        }, C.of(i === j ? 1 : 0)));
      }
    }
    return rest;
  }

  // Photon `photon` and those after it on every place in turn.
  function putOn(places, order, photon, product, ends, chances) {
    if (photon === order.length) {
      var key = JSON.stringify(ends.slice().sort(byName));
      chances[key] = (chances[key] || 0) + product.re;
      return;
    }
    places.forEach(function (place) {
      var next = C.mul(product, place.matrix[photon][order[photon]]);
      if (C.abs(next) > 1e-15) putOn(places, order, photon + 1, next, ends.concat([place.id]), chances);
    });
  }

  // Any fixed order, the lost ones last.
  function byName(a, b) {
    if (a === b) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a < b ? -1 : 1;
  }

  // ----- All of them -----

  function together(params) {
    var where = "OpticsEngine.photons.together";
    check.params(where, params, ["counters", "sources"]);
    if (!Array.isArray(params.sources)) check.fail(where, "sources must be an array, got " + check.describe(params.sources) + ".");
    var counters = params.counters;
    var groups = groupsOf(counters, params.sources).map(function (group) {
      return { sources: group, outcomes: outcomesOf(counters, group) };
    });
    // That none of these detectors gets a photon: in no group.
    function none(ids) {
      return groups.reduce(function (product, group) {
        return product * group.outcomes.reduce(function (sum, one) {
          return sum + (ids.some(function (id) { return one.ends.indexOf(id) !== -1; }) ? 0 : one.chance);
        }, 0);
      }, 1);
    }
    var reached = Object.keys(counters).filter(function (id) { return none([id]) < 1 - LEAST; });
    var clicks = {};
    var both = [];
    reached.forEach(function (id, i) {
      clicks[id] = 1 - none([id]);
      reached.slice(i + 1).forEach(function (other) {
        both.push({ ids: [id, other], chance: Math.max(0, 1 - none([id]) - none([other]) + none([id, other])) });
      });
    });
    return { groups: groups, both: both, clicks: clicks };
  }

  function draw(params) {
    var where = "OpticsEngine.photons.draw";
    check.params(where, params, ["group", "counters", "random"]);
    check.finiteArray(where, "random", params.random);
    for (var i = 0; i < 2; i++) check.between(where, "random[" + i + "]", params.random[i], 0, 1);
    var ends = pick(params.group.outcomes, function (one) { return one.chance; }, params.random[0]).ends;
    // Which photon is which has no meaning: by what each could do alone.
    var orders = ordersOf(ends.length);
    return pick(orders.map(function (order) {
      return order.map(function (k) { return ends[k]; });
    }), function (given) {
      return given.reduce(function (product, id, photon) {
        return product * (id === null ? 1 : chanceOn(params.counters[id], params.group.sources[photon]));
      }, 1);
    }, params.random[1]);
  }

  // One of the items, each as likely as its weight.
  function pick(items, weightOf, random) {
    var total = items.reduce(function (sum, item) { return sum + weightOf(item); }, 0);
    var left = random * total;
    for (var i = 0; i < items.length; i++) {
      left -= weightOf(items[i]);
      if (left < 0) return items[i];
    }
    return items[items.length - 1];
  }

  O.photons = Object.freeze({
    MOST: MOST,
    together: together,
    draw: draw
  });
})(this);
