/* ============================================================================
   lasers.js — do the rods on the table make a laser? For any table.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §15).
   It does not look for "the right" setup. It asks what a real table asks:
   does light that left a rod come back into one and grow more on its way
   round than it loses? So two mirrors, a folded path, a ring, a lens or a
   polarizer in between, a mirror turned a little, two rods in a row: all are
   the same question. A rod here is any laser medium (media.js): a ruby rod,
   an Nd:YAG rod, a helium-neon tube.

     var loops = OpticsEngine.lasers.loops({ parts: parts, bounds: bounds });
     var lit = OpticsEngine.lasers.light({ loops: loops, pumped: { ruby: ... } });
       → { rods: { ruby: { says, gain, glow, made, needs, loss, front, back } } }
     OpticsEngine.trace.run({ parts: parts, bounds: bounds, rods: lit.forTrace })

   1. loops: where light can go round (it does not depend on the pumps).
      - Light is sent out of the rod's ends in every direction that light can
        run along the rod in, and finds every way back into a rod of the same
        medium (trace.open). A way: which end it leaves, which end it comes to, and
        what it does to a ray and to the polarization.
      - Of the ways that close into a loop, the one that keeps most of the
        light is taken for each end of a rod.
      - The light goes round it as a wave (waves.js) until its shape settles:
        what is then left after one round is the loop's own loss, with the
        mirrors turned as they are and the rod's edges as they are.
   2. light: how strong it gets. pumped: what pumps each rod, as pumping.js
      answers (rods.js finds it), with `most`: how many times as strong that
      pump could be made. The rods of one medium share the light: each keeps
      as much gain as its pump and the light that crosses it allow (holds),
      and the light grows until it is in balance.

   For each rod:
     says       "open" (no light comes back to it), "loss" (more is lost than
                its pump at its strongest makes up for), "weak" (the pump is too
                weak), "lases", or "amplifies" (another rod's laser light goes
                through it once and leaves it stronger). A rod that nothing
                pumps: "open" or "loss"
     bare       with "open": does an end have nothing that reflects at all
     gain       of one pass, with the laser's light in it (e^gain times)
     glow       the light out of each end that is there without a laser, W
     made       the laser light it makes, W
     needs      how many times as strong its pump must at least be to make it
                lase; null if no pump does
     loss       the share of the light lost in one round
     front, back  the beam out of that end, null without one:
                { power, x, angle, wh, wv, bendH, bendV, J, lam }

     OpticsEngine.lasers.withCrystals({ loops, shares })
                                 the loops with doubling crystals in them that
                                 take these shares of the light (rods.js)

   An unpumped ruby in the light's way absorbs it, and lets more through as
   the light lifts its ions: that comes out of the same balance.

   What is simple on purpose:
   - the rod's round edge is a square of the same area, so the wave across
     and the wave up can be followed apart (every tilt is level, doc §0);
   - one shape of the light per rod's end, the one that loses least; the rod
     amplifies it evenly, and does not bend it as it gets warm. A rod that a
     thin pump beam pumps amplifies only that channel, and its beam is as
     thin (pumping.js, spot); in a real one the pump's warmth bends the light
     back into the channel, so its loss is reckoned as the whole rod's;
   - where several ways bring the light back at once (a splitter with two
     mirrors), the laser picks the colour within its line that suits them.

   Tests: tests/playground/lasers.test.js, laser-checks.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;
  var M = O.media;
  var check = root.LaserEngine.check;

  var FAINT = 1e-5;                   // a way that keeps less of the light's power than this is no way back
  var ENOUGH = 10;                    // rays in one direction that find no new way: the rest will not either
  var MOST_LOOPS = 12;                // the best of them are looked at closely
  var ROUNDS = 40;                    // times round a loop, for its rays
  var TURN = 8;                       // rounds of its waves at a time
  var MOST_TURNS = 12;
  var MOST_KEPT = Math.sqrt(0.999);   // of the light's amplitude, by any mirrors in one way from rod to rod
  var DOUBLINGS = 30;                 // light followed for 2^30 steps, about a second
  var NO_LIGHT = 1e-6;                // of all the light the rods could make: less is no laser beam

  // ----- A rod's numbers -----

  // half: half the side of the square rod; inside: its length as the light's
  // spreading sees it; narrowest: no beam has a smaller width times spread.
  function numbersOf(rod) {
    var medium = M.get(rod.kind);
    return {
      id: rod.id, kind: rod.kind, length: rod.length, medium: medium, lam: medium.lam,
      half: medium.radius * Math.sqrt(Math.PI) / 2,
      inside: rod.length / O.glass.index({ glass: medium.glass, lam: medium.lam }),
      narrowest: medium.lam / (4 * Math.PI)
    };
  }

  // How many times stronger light leaves a rod with this gain.
  function grown(rod, gain) {
    return { h: Math.exp(rod.medium.level * gain), v: Math.exp(gain) };
  }

  var tools = {};                     // for each medium, waves.js made when a table first has a loop

  function waveTools(rod) {
    if (!tools[rod.kind]) tools[rod.kind] = O.waves.create({ width: 4 * rod.half, lam: rod.lam });
    return tools[rod.kind];
  }

  // ----- The ways light can take from rod to rod -----

  // The rods' ends as numbers: 2·i the front of rod i, 2·i + 1 its back.
  // Light that enters one end leaves by the other. A way's `rod`: the
  // numbers of the rod it comes to.
  function endName(node) { return node % 2 ? "back" : "front"; }

  function waysFrom(table, node, launch, shares) {
    return table.pencil(table.rods[node >> 1].id, endName(node), launch, shares).map(function (one) {
      var to = table.rods.map(function (rod) { return rod.id; }).indexOf(one.id);
      return {
        from: node, to: 2 * to + (one.end === "front" ? 1 : 0), rod: table.rods[to],
        launch: launch, x: one.x, angle: one.angle, swaps: one.swaps, h: one.h, v: one.v,
        cuts: one.cuts, jones: one.jones, opl: one.opl, path: one.path
      };
    }).filter(function (way) { return strongest(way.jones) > FAINT; });
  }

  // The most of any light's power that this Jones matrix can let through (at
  // most twice that, for a matrix that mixes both).
  function strongest(j) {
    return Math.max(C.abs2(j[0][0]) + C.abs2(j[1][0]), C.abs2(j[0][1]) + C.abs2(j[1][1]));
  }

  function findWays(table) {
    var ways = [];
    var known = {};
    var bare = {};
    table.rods.forEach(function (rod, i) {
      [2 * i, 2 * i + 1].forEach(function (node) {
        var found = table.search(rod.id, endName(node));
        if (!found.mirror) bare[rod.id] = true;
        var launched = {};
        var nothingNew = {};            // for each direction of the search: how many in a row
        found.launches.forEach(function (launch) {
          // Light that leaves the rod the same way takes the same ways.
          var start = launch.x + " " + launch.angle;
          if (launched[start] || nothingNew[launch.fan] >= ENOUGH) return;
          launched[start] = true;
          if (known[node + launch.path]) return;          // found already, by a ray before this one
          nothingNew[launch.fan] = (nothingNew[launch.fan] || 0) + 1;
          waysFrom(table, node, launch).forEach(function (way) {
            var name = node + way.path;
            if (known[name]) return;
            known[name] = true;
            ways.push(way);
            nothingNew[launch.fan] = 0;
          });
        });
      });
    });
    // The ways that keep most of the light first: findLoops stops after so
    // many, and a block of bare glass alone has dozens of faint ones, round
    // and round inside it.
    ways.sort(function (a, b) { return strongest(b.jones) - strongest(a.jones); });
    return { ways: ways, bare: bare };
  }

  // Every loop: a list of ways, each starting where the one before ended,
  // back to the first, through no end twice.
  function findLoops(ways, count) {
    var loops = [];
    function goOn(chain, visited) {
      if (loops.length > 400) return;
      var last = chain[chain.length - 1];
      if (last.to === chain[0].from) {
        loops.push(chain);
        return;
      }
      if (visited[last.to] || last.to < chain[0].from) return;    // each loop once: from its lowest end
      var now = Object.assign({}, visited);
      now[last.to] = true;
      ways.forEach(function (way) {
        if (way.from === last.to) goOn(chain.concat(way), now);
      });
    }
    for (var node = 0; node < count; node++) {
      ways.forEach(function (way) {
        if (way.from !== node) return;
        var visited = {};
        visited[node] = true;
        goOn([way], visited);
      });
    }
    return loops;
  }

  // ----- The rays of a loop -----
  //
  // A bundle of rays: its middle ray (x, angle, to the rod's axis) and how
  // widely the rays lie round it (xx, xt, tt: the squares' and the product's
  // means). It starts as all the light a rod gives out, and each opening
  // keeps the rays that pass.

  function allLight(rod) {
    return { x: 0, angle: 0, xx: rod.half * rod.half / 4, xt: 0, tt: Math.pow(rod.half / rod.inside / 2, 2), lost: 0 };
  }

  // The rays that pass an opening from `from` to `to`, where a ray's place
  // is a·x + b·angle; its edges soft, so that some rays always pass.
  function keep(rod, rays, a, b, from, to) {
    var width = Math.pow((to - from) / 4, 2);
    var px = rays.xx * a + rays.xt * b;
    var pt = rays.xt * a + rays.tt * b;
    var spread = a * px + b * pt + width;
    var off = (from + to) / 2 - a * rays.x - b * rays.angle;
    rays.lost += Math.log(spread / width) / 2 + off * off / (2 * spread);
    rays.x += px * off / spread;
    rays.angle += pt * off / spread;
    rays.xx -= px * px / spread;
    rays.xt -= px * pt / spread;
    rays.tt -= pt * pt / spread;
    var size = Math.sqrt(Math.max(0, rays.xx * rays.tt - rays.xt * rays.xt));
    if (size < rod.narrowest) {
      // Light is a wave: a narrower bundle spreads more.
      rays.tt = (rod.narrowest * rod.narrowest + rays.xt * rays.xt) / rays.xx;
    }
  }

  function moved(rays, m) {
    return {
      x: m[0][0] * rays.x + m[0][1] * rays.angle,
      angle: m[1][0] * rays.x + m[1][1] * rays.angle,
      xx: m[0][0] * m[0][0] * rays.xx + 2 * m[0][0] * m[0][1] * rays.xt + m[0][1] * m[0][1] * rays.tt,
      xt: m[0][0] * m[1][0] * rays.xx + (m[0][0] * m[1][1] + m[0][1] * m[1][0]) * rays.xt + m[0][1] * m[1][1] * rays.tt,
      tt: m[1][0] * m[1][0] * rays.xx + 2 * m[1][0] * m[1][1] * rays.xt + m[1][1] * m[1][1] * rays.tt,
      lost: rays.lost
    };
  }

  // The rays out of one rod's end after this way and the rod at its end.
  function alongWay(rays, way) {
    var here = Object.assign({}, rays, { x: rays.x - way.launch.x, angle: rays.angle - way.launch.angle });
    way.cuts.forEach(function (cut) {
      // Something on one side only: no need to keep to the middle of it all.
      var wide = cut.oneSided ? Math.max(4 * way.rod.half, Math.min(-cut.from, cut.to)) : Infinity;
      keep(way.rod, here, cut.h[0][0], cut.h[0][1], Math.max(cut.from, -wide), Math.min(cut.to, wide));
    });
    var there = moved(here, way.h);
    there.x = way.x + way.swaps * there.x;
    there.angle = way.angle + way.swaps * there.angle;
    keep(way.rod, there, 1, 0, -way.rod.half, way.rod.half);
    there = moved(there, [[1, way.rod.inside], [0, 1]]);
    keep(way.rod, there, 1, 0, -way.rod.half, way.rod.half);
    return there;
  }

  // How much of the light's rays a loop loses in one round, once they have
  // settled (its logarithm: soft edges lose far more than the light does, so
  // it only says which loop is better).
  function raysLost(loop) {
    var rays = allLight(loop[loop.length - 1].rod);     // the loop starts at the rod it ends at
    for (var i = 0; i < ROUNDS; i++) {
      rays.lost = 0;
      loop.forEach(function (way) { rays = alongWay(rays, way); });
    }
    return rays.lost;
  }

  // The loop's axis: the ray that comes back onto itself after one round,
  // or, where there is none (two flat mirrors not quite parallel), the one
  // that comes nearest to it; inside the rod, and near its middle where many
  // do. Its place and angle at the start of each way.
  function axisOf(loop) {
    function round(ray) {
      return loop.reduce(function (now, way) {
        var next = moved({ x: now.x - way.launch.x, angle: now.angle - way.launch.angle, xx: 0, xt: 0, tt: 0 }, way.h);
        var angle = way.angle + way.swaps * next.angle;
        return { x: way.x + way.swaps * next.x + way.rod.inside * angle, angle: angle };
      }, ray);
    }
    // The way round is a straight-line sum: known from three rays.
    var from = loop[0].launch;
    var half = loop[loop.length - 1].rod.half;
    var off = function (ray) {
      var back = round(ray);
      return { x: back.x - ray.x, angle: back.angle - ray.angle };
    };
    var none = off(from);
    var byX = off({ x: from.x + 1e-3, angle: from.angle });
    var byAngle = off({ x: from.x, angle: from.angle + 1e-3 });
    var m = [
      [(byX.x - none.x) / 1e-3, (byAngle.x - none.x) / 1e-3],
      [(byX.angle - none.angle) / 1e-3, (byAngle.angle - none.angle) / 1e-3]
    ];
    // Least squares: how far it misses itself, in rod widths and in the
    // angle that misses by a rod's width in one round; and a little pull
    // towards the rod's middle.
    var far = Math.max(0.05, Math.abs(m[0][1]));
    var pull = 1e-3;
    var a = m[0][0] * m[0][0] + far * far * m[1][0] * m[1][0] + pull;
    var b = m[0][0] * m[0][1] + far * far * m[1][0] * m[1][1];
    var d = m[0][1] * m[0][1] + far * far * m[1][1] * m[1][1] + pull * far * far;
    var p = -(m[0][0] * none.x + far * far * m[1][0] * none.angle) - pull * from.x;
    var q = -(m[0][1] * none.x + far * far * m[1][1] * none.angle) - pull * far * far * from.angle;
    var x = (p * d - q * b) / (a * d - b * b);
    var place = Math.max(-half, Math.min(half, from.x + x));
    var ray = { x: place, angle: from.angle + (q - b * (place - from.x)) / d };
    return loop.map(function (way) {
      var here = ray;
      var next = moved({ x: ray.x - way.launch.x, angle: ray.angle - way.launch.angle, xx: 0, xt: 0, tt: 0 }, way.h);
      var angle = way.angle + way.swaps * next.angle;
      ray = { x: Math.max(-half, Math.min(half, way.x + way.swaps * next.x + way.rod.inside * angle)), angle: angle };
      return here;
    });
  }

  // How well the loop keeps polarized light, where a ruby helps upright
  // light most.
  function keepsPolarized(loop) {
    var help = grown(loop[0].rod, 1);
    var rod = C.diag(C.of(Math.sqrt(help.h / help.v)), C.of(1));
    var all = C.identity();
    loop.forEach(function (way) { all = C.matMul(C.matMul(rod, way.jones), all); });
    return Math.pow(growth(toList(all), 2), 2);
  }

  function toList(m) { return [m[0][0], m[0][1], m[1][0], m[1][1]]; }

  // The loop with every way started again along its axis (the matrices are
  // then right for the rays that stay). Itself where a way is not found.
  function straightened(table, loop) {
    var axis = axisOf(loop);
    return loop.map(function (way, i) {
      var again = waysFrom(table, way.from, axis[i]).filter(function (one) { return one.path === way.path; });
      return again[0] || way;
    });
  }

  // ----- The wave in a loop -----

  function inverse(m) { return [[m[1][1], -m[0][1]], [-m[1][0], m[0][0]]]; }

  // A way seen from the middle of the rod's end, at this angle to its axis:
  // where that ray comes to (x beside the middle of the rod there, and its
  // angle), and the openings on the way beside that ray.
  function fromMiddle(way, angle) {
    var ray = { x: -way.launch.x, angle: angle - way.launch.angle };
    return {
      rod: way.rod, swaps: way.swaps, h: way.h, v: way.v,
      x: way.x + way.swaps * (way.h[0][0] * ray.x + way.h[0][1] * ray.angle),
      angle: way.angle + way.swaps * (way.h[1][0] * ray.x + way.h[1][1] * ray.angle),
      cuts: way.cuts.map(function (cut) {
        var here = cut.h[0][0] * ray.x + cut.h[0][1] * ray.angle;
        var bar = cut.bar && [cut.bar[0] - here, cut.bar[1] - here];
        return { h: cut.h, v: cut.v, from: cut.from - here, to: cut.to - here, up: cut.up, bar: bar };
      })
    };
  }

  // Openings on the way that light from rod to rod can never touch the edges
  // of are left out: it lies between the lines from edge to edge.
  function cutsThatMatter(way, upright) {
    var m = upright ? way.v : way.h;
    if (Math.abs(m[0][1]) < 1e-6) return way.cuts;
    return way.cuts.filter(function (cut) {
      if (cut.bar && !upright) return true;          // metal in the middle
      var c = upright ? cut.v : cut.h;
      var end = c[0][1] / m[0][1];
      var start = c[0][0] - end * m[0][0];
      var middle = upright ? 0 : -end * way.swaps * way.x;
      var reach = 1.2 * way.rod.half * (Math.abs(end) + Math.abs(start));
      var from = upright ? -cut.up : cut.from;
      var to = upright ? cut.up : cut.to;
      return middle - reach < from || middle + reach > to;
    });
  }

  // A way from a rod's end, and through the rod there, for a wave (waves.way).
  // The picture's middle is the middle of the rods' ends; its light goes at
  // the angles `leaves` and `ends` to the rods' axes when its wavefronts are
  // flat across the picture.
  function waveWay(way, leaves, ends, upright) {
    var seen = fromMiddle(way, leaves);
    var rod = way.rod;
    var wave = waveTools(rod).way();
    var before = [[1, 0], [0, 1]];
    var all = upright ? seen.v : seen.h;
    var aside = upright ? 0 : seen.swaps * seen.x;
    var cuts = cutsThatMatter(seen, upright);
    if (cuts.length) wave.aim(all, aside, rod.half);
    cuts.forEach(function (cut) {
      var here = upright ? cut.v : cut.h;
      wave.through(G.multiply(here, inverse(before)), 0);
      if (upright) wave.cut(-cut.up, cut.up);
      else wave.cut(cut.from, cut.to);
      if (cut.bar && !upright) wave.block(cut.bar[0], cut.bar[1]);
      before = here;
    });
    wave.through(G.multiply(all, inverse(before)), aside);
    if (!upright && seen.swaps < 0) wave.flip();
    wave.cut(-rod.half, rod.half);
    if (!upright) wave.tilt(seen.angle - ends);
    wave.travel(rod.inside, upright ? 0 : ends * rod.inside);
    wave.cut(-rod.half, rod.half);
    return wave;
  }

  // The narrow beam that comes back as itself after one round, where lenses
  // or bent mirrors keep the light together: { w, bend }, or null where
  // nothing does or where it would be wider than the rod.
  function ownBeam(loop, upright) {
    var rod = loop[0].rod;
    var m = loop.reduce(function (sofar, way) {
      var sign = upright ? 1 : way.swaps;
      var next = G.multiply([[1, way.rod.inside], [0, 1]], G.multiply(upright ? way.v : way.h, sofar));
      return [[sign * next[0][0], sign * next[0][1]], [sign * next[1][0], sign * next[1][1]]];
    }, [[1, 0], [0, 1]]);
    var half = (m[0][0] + m[1][1]) / 2;
    var b = m[0][1];
    if (Math.abs(half) > 0.9999 || Math.abs(b) < 1e-6) return null;
    var w = Math.sqrt(rod.lam * Math.abs(b) / (Math.PI * Math.sqrt(1 - half * half)));
    return w < rod.half ? { w: w, bend: (m[1][1] - m[0][0]) / (2 * b) } : null;
  }

  // The wave that a loop keeps, along one axis: at the start of each way
  // (its power 1), and the share of its power that each way keeps.
  function settle(loop, axis, upright) {
    var rod = loop[0].rod;
    var W = waveTools(rod);
    var steps = loop.map(function (way, j) {
      var next = axis[(j + 1) % loop.length];
      return waveWay(way, axis[j].angle, next.angle, upright);
    });
    // It settles soonest from a wave that is nearly right.
    var own = ownBeam(loop, upright) || { w: 0.6 * rod.half, bend: 0 };
    var f = W.gaussian(upright ? 0 : axis[0].x, own.w, own.bend);
    var fields = [];
    var before = null;
    var later = [];
    // Some rounds at a time, until they keep what the ones before kept.
    // Light that a lens only just holds together swings to and fro for long:
    // then the mean of the later turns.
    for (var turn = 0; turn < MOST_TURNS; turn++) {
      var logs = loop.map(function () { return 0; });
      for (var i = 0; i < TURN; i++) {
        for (var j = 0; j < loop.length; j++) {
          fields[j] = W.copy(f);
          steps[j].follow(f);
          var share = W.power(f);
          if (!(share > 1e-12)) return null;
          W.scaled(f, 1 / Math.sqrt(share));
          logs[j] += Math.log(share) / TURN;
        }
      }
      var all = logs.reduce(function (sum, one) { return sum + one; }, 0);
      if (before !== null && Math.abs(all - before) < 0.003 * (1 - all)) {
        later = [logs];
        break;
      }
      before = all;
      if (turn >= MOST_TURNS / 3) later.push(logs);
    }
    return {
      fields: fields,
      kept: loop.map(function (way, j) {
        return Math.exp(later.reduce(function (sum, one) { return sum + one[j]; }, 0) / later.length);
      })
    };
  }

  // ----- 1. The loops of a table -----

  function loops(params) {
    var where = "OpticsEngine.lasers.loops";
    check.params(where, params, ["parts", "bounds"]);
    var table = O.trace.open(params);
    table.rods = table.rods.map(numbersOf);
    var count = 2 * table.rods.length;
    var found = findWays(table);
    var nodes = [];                    // for each rod's end: its ray and its wave
    var inLoop = {};                   // the rods that some light comes back to

    // The best loop through each end. (A line of two mirrors is one loop
    // through both ends of its rod; a ring is one for each way round.)
    var ranked = findLoops(found.ways, count).map(function (loop) {
      return { loop: loop, lost: raysLost(loop) - Math.log(keepsPolarized(loop) + 1e-30) };
    });
    ranked.forEach(function (one) {
      one.loop.forEach(function (way) { inLoop[table.rods[way.from >> 1].id] = true; });
    });
    ranked.sort(function (a, b) { return a.lost - b.lost; });
    ranked = ranked.slice(0, MOST_LOOPS);
    ranked.forEach(function (one) {
      if (one.loop.some(function (way) { return nodes[way.from]; })) return;
      var loop = straightened(table, straightened(table, one.loop));
      var axis = axisOf(loop);
      var across = settle(loop, axis, false);
      var upright = across && settle(loop, axis, true);
      if (!upright) return;
      loop.forEach(function (way, i) {
        nodes[way.from] = {
          rod: table.rods[way.from >> 1], ray: axis[i], h: across.fields[i], v: upright.fields[i], passes: loop.length,
          next: way.to, path: way.path, kept: across.kept[i] * upright.kept[i]
        };
      });
    });

    // Every way as it is for that light, and the rods it comes to from there.
    var ways = [];
    var asked = [];
    var again = nodes.length > 0;
    while (again) {
      again = false;
      for (var node = 0; node < count; node++) {
        if (!nodes[node] || asked[node]) continue;
        asked[node] = true;
        again = true;
        ways = ways.concat(waysForWave(table, found.ways, nodes, node));
      }
    }
    var links = ways.map(function (way) { return linkOf(way, nodes); })
      .filter(function (link) { return link && C.abs2(link.wave) * strongest(link.jones) > FAINT; });
    return {
      rods: table.rods, pencil: table.pencil, bare: found.bare, inLoop: inLoop, links: links,
      nodes: Array.from({ length: count }, function (_, i) {
        return nodes[i] ? { shape: shapeOf(nodes[i]), passes: nodes[i].passes, spot: nodes[i].rod.medium.spot } : null;
      })
    };
  }

  // The ways that the light of this rod's end takes. A rod that no loop
  // goes through gets its light's shape from the first that comes to it.
  function waysForWave(table, all, nodes, node) {
    var here = nodes[node];
    var own = waysFrom(table, node, here.ray);
    var paths = own.map(function (way) { return way.path; });
    var others = all.filter(function (way) { return way.from === node && paths.indexOf(way.path) === -1; });
    own.concat(others).forEach(function (way) {
      if (nodes[way.to]) return;
      var rod = way.rod;
      var W = waveTools(rod);
      var ray = { x: Math.max(-rod.half, Math.min(rod.half, way.x + way.angle * rod.inside)), angle: way.angle };
      var h = W.copy(here.h);
      var v = W.copy(here.v);
      waveWay(way, here.ray.angle, ray.angle, false).follow(h);
      waveWay(way, 0, 0, true).follow(v);
      var kept = W.power(h) * W.power(v);
      if (!(kept > FAINT)) return;
      W.scaled(h, 1 / Math.sqrt(W.power(h)));
      W.scaled(v, 1 / Math.sqrt(W.power(v)));
      nodes[way.to] = { rod: rod, ray: ray, h: h, v: v, passes: 0, next: null, path: null, kept: 0 };
    });
    return own.concat(others);
  }

  // A way as the light sees it: how much of the wave it brings into the
  // shape of the light there (complex: with its phase).
  function linkOf(way, nodes) {
    var here = nodes[way.from];
    var there = nodes[way.to];
    if (!there) return null;
    var W = waveTools(there.rod);
    var wave;
    if (here.next === way.to && here.path === way.path) {
      // The loop's own way: what it keeps, from the settled rounds.
      wave = C.of(Math.sqrt(here.kept));
    } else {
      var h = W.copy(here.h);
      var v = W.copy(here.v);
      waveWay(way, here.ray.angle, there.ray.angle, false).follow(h);
      waveWay(way, 0, 0, true).follow(v);
      wave = C.mul(W.overlap(there.h, h), W.overlap(there.v, v));
    }
    return { from: way.from, to: way.to, wave: wave, jones: way.jones, opl: way.opl, launch: way.launch, path: way.path };
  }

  // The Gaussian beam that is drawn and traced for a wave.
  function shapeOf(node) {
    var W = waveTools(node.rod);
    var h = W.shape(node.h);
    var v = W.shape(node.v);
    return {
      x: h.middle, angle: node.ray.angle + h.angle,
      wh: h.w, wv: v.w, bendH: h.bend, bendV: v.bend
    };
  }

  // The same loops with doubling crystals in the light's way, each turning
  // this share of the light along its axis green: a loss for the laser.
  function withCrystals(params) {
    var where = "OpticsEngine.lasers.withCrystals";
    check.params(where, params, ["loops", "shares"]);
    var table = params.loops;
    return Object.assign({}, table, {
      links: table.links.map(function (link) {
        var way = waysFrom(table, link.from, link.launch, params.shares).filter(function (one) { return one.path === link.path; })[0];
        return way ? Object.assign({}, link, { jones: way.jones }) : link;
      })
    });
  }

  // ----- 2. How strong the light gets -----

  // The square of a matrix (a list of n·n complex numbers, row by row), its
  // largest number made 1, and `most`, what it was: { m, most }; m null when
  // nothing is left.
  function squared(m, n) {
    var next = [];
    var most = 0;
    for (var a = 0; a < n; a++) {
      for (var b = 0; b < n; b++) {
        var re = 0;
        var im = 0;
        for (var c = 0; c < n; c++) {
          var p = m[a * n + c];
          var q = m[c * n + b];
          re += p.re * q.re - p.im * q.im;
          im += p.re * q.im + p.im * q.re;
        }
        next.push({ re: re, im: im });
        most = Math.max(most, Math.abs(re), Math.abs(im));
      }
    }
    if (!(most > 1e-150)) return { m: null, most: 0 };
    return { m: next.map(function (one) { return { re: one.re / most, im: one.im / most }; }), most: most };
  }

  // How much such a matrix makes light grow each time, in the end: its
  // largest eigenvalue's size. Worked out from the matrix 2^DOUBLINGS times in
  // a row, so that two lights that grow almost alike (ruby's level and
  // upright light between good mirrors) are told apart too.
  function growth(m, n) {
    var all = m;
    var logs = 0;
    for (var k = 0; k < DOUBLINGS; k++) {
      var twice = squared(all, n);
      if (!twice.m) return 0;
      logs = 2 * logs + Math.log(twice.most);
      all = twice.m;
    }
    return Math.exp(logs / Math.pow(2, DOUBLINGS));
  }

  // How the light at every end is polarized once the laser has run for a
  // while. It starts from the glow, which has no polarization, and goes round
  // 2^DOUBLINGS times, about a second. Whatever polarization grows even a
  // little better then has all the light; where nothing on the table favours
  // one, both stay, and the laser is unpolarized, as a real one is that has no
  // polarizing part in it. For each end a coherency matrix of 1 W, or null.
  function settled(m, n) {
    var all = m;
    for (var k = 0; k < DOUBLINGS; k++) {
      all = squared(all, n).m;
      if (!all) return [];
    }
    var ends = [];
    for (var node = 0; node < n / 2; node++) {
      var J = [[C.of(0), C.of(0)], [C.of(0), C.of(0)]];
      for (var from = 0; from < n; from++) {
        var h = all[2 * node * n + from];
        var v = all[(2 * node + 1) * n + from];
        J[0][0] = C.add(J[0][0], C.of(C.abs2(h)));
        J[0][1] = C.add(J[0][1], C.mul(h, C.conj(v)));
        J[1][0] = C.add(J[1][0], C.mul(v, C.conj(h)));
        J[1][1] = C.add(J[1][1], C.of(C.abs2(v)));
      }
      var power = J[0][0].re + J[1][1].re;
      ends.push(power > 1e-18 ? J.map(function (row) {
        return row.map(function (one) { return C.scale(one, 1 / power); });
      }) : null);
    }
    return ends;
  }

  // The matrix of all links at the wavelength lam, each rod's gain in it:
  // for each end, level and upright light. line: the middle of the laser's
  // line (whole waves of it are left out, for the sake of small numbers).
  function matrixAt(links, count, gains, lam, line) {
    var n = 2 * count;
    var m = [];
    for (var i = 0; i < n * n; i++) m.push(C.of(0));
    links.forEach(function (link) {
      var phase = 2 * Math.PI * (link.opl / lam - Math.floor(link.opl / line));
      var wave = C.mul(link.wave, C.expi(phase));
      var gain = gains[link.to >> 1];
      for (var a = 0; a < 2; a++) {
        for (var b = 0; b < 2; b++) {
          var place = (2 * link.to + a) * n + 2 * link.from + b;
          m[place] = C.add(m[place], C.scale(C.mul(wave, link.jones[a][b]), Math.sqrt(a ? gain.v : gain.h)));
        }
      }
    });
    return m;
  }

  // Mirrors give back no more light than they get. Between two good mirrors
  // light goes to and fro for longer than trace.js follows it, and where that
  // sum of waves is broken off it can come out as more than all the light. So
  // here is what to multiply every link with, 1 for nearly every table: the
  // links together (their largest singular value, without the rods' gain)
  // then keep MOST_KEPT at most.
  function heldBack(links, count, lam, line) {
    var n = 2 * count;
    var none = [];
    for (var i = 0; i < count; i++) none.push({ h: 1, v: 1 });
    var m = matrixAt(links, count, none, lam, line);
    var back = [];                      // m turned round: its rows as columns, conjugated
    for (var a = 0; a < n; a++) {
      for (var b = 0; b < n; b++) back.push(C.conj(m[b * n + a]));
    }
    var both = [];
    for (a = 0; a < n; a++) {
      for (b = 0; b < n; b++) {
        var sum = C.of(0);
        for (var k = 0; k < n; k++) sum = C.add(sum, C.mul(back[a * n + k], m[k * n + b]));
        both.push(sum);
      }
    }
    var kept = Math.sqrt(growth(both, n));
    return kept > MOST_KEPT ? MOST_KEPT / kept : 1;
  }

  // The colour within the medium's line that the light grows most at. It only
  // matters where light meets itself again: where two ways end together.
  function bestColour(links, count, gains, medium) {
    var ends = {};
    var meets = links.some(function (link) {
      var twice = ends[link.to];
      ends[link.to] = true;
      return twice;
    });
    if (!meets) return medium.lam;
    var best = { lam: medium.lam, by: 0 };
    function look(lam) {
      // Off the line's middle the medium amplifies less.
      var off = 2 * (lam - medium.lam) / medium.lineWidth;
      var there = gains.map(function (gain) {
        var power = 1 / (1 + off * off);
        return { h: Math.pow(gain.h, power), v: Math.pow(gain.v, power) };
      });
      var by = growth(matrixAt(links, count, there, lam, medium.lam), 2 * count) * heldBack(links, count, lam, medium.lam);
      if (by > best.by * (1 + 1e-9)) best = { lam: lam, by: by };
    }
    look(medium.lam);
    // Paths that differ by millimetres to metres: steps coarse and fine.
    [0.15, 0.015, 0.0015].forEach(function (part) {
      for (var i = -40; i <= 40; i++) look(medium.lam + i / 40 * part * medium.lineWidth);
    });
    for (var step = 0.0015 / 40 * medium.lineWidth; step > 1e-7 * medium.lineWidth; step /= 2) {
      var middle = best.lam;
      look(middle - step);
      look(middle + step);
    }
    return best.lam;
  }

  // The links that rod i's light can reach or come from.
  function groupOf(links, i) {
    var inGroup = {};
    inGroup[i] = true;
    for (var again = true; again;) {
      again = false;
      links.forEach(function (link) {
        var a = link.from >> 1;
        var b = link.to >> 1;
        if (!!inGroup[a] !== !!inGroup[b]) {
          inGroup[a] = inGroup[b] = true;
          again = true;
        }
      });
    }
    return inGroup;
  }

  function light(params) {
    var where = "OpticsEngine.lasers.light";
    check.params(where, params, ["loops", "pumped"]);
    var table = params.loops;
    var count = table.nodes.length;
    var pumps = table.rods.map(function (rod) {
      var pump = params.pumped[rod.id];
      if (!pump) check.fail(where, "pumped must have what pumps " + rod.id + ".");
      return pump;
    });
    var gains = pumps.map(function (pump, i) { return grown(table.rods[i], pump.gain); });
    var rods = {};
    var groups = [];
    var groupOfRod = [];

    table.rods.forEach(function (rod, i) {
      if (groupOfRod[i]) return;
      var members = groupOf(table.links, i);
      var links = table.links.filter(function (link) { return members[link.from >> 1]; });
      var lam = links.length ? bestColour(links, count, gains, rod.medium) : rod.lam;
      var part = heldBack(links, count, lam, rod.lam);
      if (part < 1) links = links.map(function (link) { return Object.assign({}, link, { wave: C.scale(link.wave, part) }); });
      var matrix = matrixAt(links, count, gains, lam, rod.lam);
      var grows = growth(matrix, 2 * count);
      var group = {
        members: members, links: links, lam: lam, line: rod.lam, grows: grows,
        polarized: grows > 1 ? settled(matrix, 2 * count) : []
      };
      Object.keys(members).forEach(function (member) { groupOfRod[member] = group; });
      groups.push(group);
    });

    var state = balance(groups, table.rods, pumps);
    table.rods.forEach(function (rod, i) {
      var group = groupOfRod[i];
      var limit = thresholdOf(group, table, i, pumps);
      var says = "lases";
      if (!limit.closed && state.made[i]) says = "amplifies";
      else if (!limit.closed && !table.inLoop[rod.id]) says = "open";
      else if (limit.needs > Math.max(1, pumps[i].most)) says = "loss";
      else if (limit.needs >= 1) says = "weak";
      rods[rod.id] = {
        says: says, bare: !!table.bare[rod.id],
        gain: state.gain[i], glow: pumps[i].glow(state.gain[i]), made: state.made[i],
        needs: limit.needs < Infinity ? limit.needs : null, loss: limit.loss,
        front: beamOf(table, state, 2 * i, group.lam, pumps[i]), back: beamOf(table, state, 2 * i + 1, group.lam, pumps[i])
      };
    });
    return {
      rods: rods,
      forTrace: table.rods.map(function (rod, i) {
        var lit = rods[rod.id];
        return { id: rod.id, gain: lit.gain, spot: pumps[i].spot, glow: lit.glow, front: lit.front, back: lit.back };
      })
    };
  }

  // The weakest pump of rod i that makes light grow, with the other rods as
  // they are: at what gain of its the group's light just holds. And the
  // share of the light that one round loses, without what rods add.
  function thresholdOf(group, table, i, pumps) {
    var count = table.nodes.length;
    var rod = table.rods[i];
    var least = M.unpumped({ kind: rod.kind, length: rod.length });
    var gain = least;

    function grows(change) {
      var gains = pumps.map(function (pump, k) { return change(grown(table.rods[k], k === i ? gain : pump.gain)); });
      return growth(matrixAt(group.links, count, gains, group.lam, group.line), 2 * count);
    }
    function asItIs(one) { return one; }
    // Without the light it adds: the polarization it helps most kept whole.
    function addingNone(one) {
      var by = Math.max(1, one.v);
      return { h: one.h / by, v: one.v / by };
    }

    var before = grows(asItIs);
    gain = least < 0 ? Math.min(O.pumping.MOST_GAIN, -least) : O.pumping.MOST_GAIN;
    var most = grows(asItIs);
    // Does this rod's own gain count for the light that goes round?
    if (!(most > 1e-6) || most <= before * (1 + 1e-6)) return { closed: false, needs: Infinity, loss: 1 };
    if (most > 1) {
      var low = least;
      var high = gain;
      for (var k = 0; k < 30; k++) {
        gain = (low + high) / 2;
        if (grows(asItIs) > 1) high = gain;
        else low = gain;
      }
      gain = high;
    }
    var passes = (table.nodes[2 * i] || table.nodes[2 * i + 1]).passes || 2;
    return {
      closed: true, needs: most > 1 ? pumps[i].needs(gain) : Infinity,
      loss: Math.max(0, 1 - Math.pow(grows(addingNone), 2 * passes))
    };
  }

  // The steady state: the light out of every end, and every rod's gain, each
  // following from the other. The light goes round and round, a little of it
  // always there to begin with, until nothing changes.
  function balance(groups, rods, pumps) {
    var count = 2 * rods.length;
    var links = [];
    var full = [];                     // for each end: all the light its group's rods could make, W
    var polarized = [];
    groups.forEach(function (group) {
      // Each end's polarization (upright where no light grows).
      for (var node = 0; node < count; node++) {
        if (!group.members[node >> 1]) continue;
        polarized[node] = group.polarized[node] || [[C.of(0), C.of(0)], [C.of(0), C.of(1)]];
      }
      // What comes into each end's rod for 1 W out of another end.
      var between = {};
      group.links.forEach(function (link) {
        var key = link.from + ">" + link.to;
        var wave = C.mul(link.wave, C.expi(2 * Math.PI * (link.opl / group.lam - Math.floor(link.opl / group.line))));
        if (!between[key]) between[key] = { from: link.from, to: link.to, jones: [[C.of(0), C.of(0)], [C.of(0), C.of(0)]] };
        between[key].jones = between[key].jones.map(function (row, a) {
          return row.map(function (one, b) { return C.add(one, C.mul(wave, link.jones[a][b])); });
        });
      });
      var found = Object.keys(between).map(function (key) {
        var comes = O.polar.transform(between[key].jones, polarized[between[key].from]);
        return { from: between[key].from, to: between[key].to, h: comes[0][0].re, v: comes[1][1].re };
      });
      // Ways that end together were added as powers here, and as waves in
      // the light that grows: the same growth for both.
      var gains = pumps.map(function (pump, i) { return grown(rods[i], pump.gain); });
      var asPowers = growthOfPowers(found, count, gains);
      var by = asPowers > 0 ? group.grows * group.grows / asPowers : 1;
      found.forEach(function (link) { links.push({ from: link.from, to: link.to, h: link.h * by, v: link.v * by }); });
    });

    // Light that does not grow from the first spark never becomes a laser.
    var out = [];
    groups.forEach(function (group) {
      var all = Object.keys(group.members).reduce(function (sum, i) {
        return sum + Math.max(0, pumps[i].lasing(1e-3 * pumps[i].gain));
      }, 0);
      for (var node = 0; node < count; node++) {
        if (!group.members[node >> 1]) continue;
        full[node] = all;
        out[node] = group.grows > 1 ? 0.3 * all : 0;
      }
    });
    var held = pumps.map(function (pump) { return pump.gain; });
    var into = [];
    for (var round = 0; round < 6000; round++) {
      into = rods.map(function () { return { h: 0, v: 0 }; });
      links.forEach(function (link) {
        into[link.to >> 1].h += link.h * out[link.from];
        into[link.to >> 1].v += link.v * out[link.from];
      });
      held = pumps.map(function (pump, i) { return pump.holds(into[i]); });
      var gain = held.map(function (one, i) { return grown(rods[i], one); });
      var next = out.map(function (power, node) { return power ? 1e-9 * full[node] : 0; });
      links.forEach(function (link) {
        if (out[link.to]) next[link.to] += (gain[link.to >> 1].h * link.h + gain[link.to >> 1].v * link.v) * out[link.from];
      });
      var change = 0;
      next.forEach(function (power, i) {
        if (out[i]) change = Math.max(change, Math.abs(Math.log(power / out[i])));
      });
      // Half way each time, or the light between two mirrors would only take
      // turns at the rod's two ends.
      out = next.map(function (power, i) { return Math.sqrt(power * out[i]); });
      if (change < 1e-6) break;
    }
    return {
      gain: held,
      polarized: polarized,
      out: out.map(function (power, node) { return power > NO_LIGHT * full[node] ? power : 0; }),
      made: held.map(function (one, i) {
        var gain = grown(rods[i], one);
        var made = (gain.h - 1) * into[i].h + (gain.v - 1) * into[i].v;
        return made > NO_LIGHT * full[2 * i] ? made : 0;
      })
    };
  }

  function growthOfPowers(links, count, gains) {
    var m = [];
    for (var i = 0; i < count * count; i++) m.push(C.of(0));
    links.forEach(function (link) {
      var gain = gains[link.to >> 1];
      m[link.to * count + link.from] = C.of(link.h * gain.h + link.v * gain.v);
    });
    return growth(m, count);
  }

  function beamOf(table, state, node, lam, pump) {
    var power = state.out[node];
    if (!power || !table.nodes[node]) return null;
    var shape = Object.assign({}, table.nodes[node].shape);
    // Only the channel that a thin pump beam makes amplifies.
    if (pump.spot < table.nodes[node].spot) {
      Object.assign(shape, { wh: Math.min(shape.wh, pump.spot), wv: Math.min(shape.wv, pump.spot), bendH: 0, bendV: 0 });
    }
    return Object.assign({
      power: power, lam: lam,
      J: state.polarized[node].map(function (row) {
        return row.map(function (one) { return C.scale(one, power); });
      })
    }, shape);
  }

  O.lasers = Object.freeze({ loops: loops, withCrystals: withCrystals, light: light });
})(this);
