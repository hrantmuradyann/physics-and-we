/* ============================================================================
   rounds.js — light that goes round and round between mirrors, added up to
   the end.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §7).
   Between two partly reflecting mirrors of 99 % light makes hundreds of
   rounds before it is gone, and all of them count: left out, the light that
   goes through and the light that comes back no longer add up to what came
   in. trace.js follows every beam it has at every face, far too slow for
   that. So when a beam comes back to where it was, on the same way, it asks
   here:

     OpticsEngine.rounds.find(beam)      → the beams of its last round, the
                                           oldest first, or null
     OpticsEngine.rounds.follow({ round, index, inStep })
                                         → { beams, goesOn } or null

   index(beam): { n, ng } of what the beam is in; inStep(path): how far its
   source's light is in step after this path difference (m), from 1 to 0, or
   null for laser light, which always is.

   follow goes round by round with the beam's middle only: reflection and
   refraction at the round's flat faces, one number for what a round leaves
   of the light, and the beam spreading on. Rounds after one another look
   almost alike, so trace.js needs only some of them: `beams`, each followed
   for one round (its `lap`) and standing for its neighbours too.

     Laser light: a round between two chosen ones is the two mixed, the nearer
     one more, each with its phase. A chosen beam's amplitude is then the sum
     of its shares. Where the light is strong the chosen rounds lie close
     together, later ever farther apart (TOLERANCE).

     Light that is not in step with itself from round to round (a lamp's):
     powers are added. Each chosen beam has the power of a block of rounds,
     and what they add by interfering with the earlier ones (a gas lamp's
     light is in step over a centimetre or so).

   The edges of the optics take their share of each round's light here (the
   page's mirrors are 1.5 to 7.5 cm wide, and light spreads), so trace.js
   does not cut a lap's light at them again.

   goesOn: a last beam for trace.js to follow in the usual way, when the
   light has walked off a mirror sideways; else null.

   null, not a round to add up here: something in it cuts the beam, bends it
   (a lens, a curved mirror) or changes its polarization, or the light does
   not get weaker. trace.js then follows it face by face, and fades it out
   if it must stop too early (goDeeper there).

   Written down for what it is: a cut by an edge is taken as the share of
   the light inside it, without the diffraction at that edge.

   Tests: tests/playground/rounds.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var G = O.gauss;
  var S = O.surfaces;

  var MOST_STEPS = 12;          // faces in one round
  var MOST_ROUNDS = 1200;
  var MOST_BEAMS = 80;          // chosen rounds
  var WEAKEST = 0.01;           // a round that leaves less than this of the power: no need to come here
  var LEFT = 5e-4;              // followed until this is left of the amplitude,
  var LEFT_ALONE = 0.05;        // and for a lamp's light, whose powers add up, this
  var TOLERANCE = 0.03;         // how different two chosen rounds may be, times the amplitude left
  var ROOM = 2.2;               // an edge this many beam radii from the middle cuts nothing
  var NO_STEP = 0.01;           // light less in step than this only adds its power

  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function minus(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }

  // The beams of the round this beam has just finished: from the one that
  // left the same face the same way to the beam itself. null: it is not back.
  function find(beam) {
    var round = [beam];
    var earlier = beam.last;
    while (earlier && beam.left && round.length <= MOST_STEPS) {
      round.unshift(earlier);
      if (earlier.left === beam.left && earlier.medium === beam.medium && earlier.came === beam.came &&
          dot(earlier.dir, beam.dir) > 1 - 1e-4) return round;
      earlier = earlier.last;
    }
    return null;
  }

  // What a round leaves of the light: a complex number c with jones after =
  // c · jones before, or null when it changes the polarization.
  function leaves(before, after) {
    var top = C.of(0);
    var size = 0;
    var i;
    var j;
    for (i = 0; i < 2; i++) {
      for (j = 0; j < 2; j++) {
        top = C.add(top, C.mul(after[i][j], C.conj(before[i][j])));
        size += Math.pow(C.abs(before[i][j]), 2);
      }
    }
    if (size === 0) return null;
    var c = C.scale(top, 1 / size);
    var wrong = 0;
    for (i = 0; i < 2; i++) {
      for (j = 0; j < 2; j++) wrong += Math.pow(C.abs(C.sub(after[i][j], C.mul(c, before[i][j]))), 2);
    }
    return wrong < 1e-12 * size ? c : null;
  }

  // The 1/e² radius of a beam, and how its wavefront bends (1/m).
  function shape(q, lam, m2) {
    var size = q.re * q.re + q.im * q.im;
    return { w: Math.sqrt(m2 * lam / Math.PI * size / Math.abs(q.im)), bend: q.re / size };
  }

  // One round of the beam's middle: { point, dir, opl, group, ways, room }
  // from { point, dir, opl, group }, or null when it misses a face. ways: how
  // it leaves each face; edge: where it comes nearest to the edge of an
  // opening (m, across the beam): the room left, half the opening, and how
  // far from the opening's middle.
  function oneRound(round, media, from) {
    var at = { point: from.point, dir: from.dir, opl: from.opl, group: from.group, ways: [], edge: { room: Infinity, half: 0, aside: 0 } };
    for (var i = 1; i < round.length; i++) {
      var face = round[i].left;
      if (!face || face.shape === "arc") return null;
      var inside = media[i - 1];
      var slant = dot(at.dir, face.normal);
      var length = dot(minus(face.mid, at.point), face.normal) / slant;
      if (!(length > 0)) return null;
      at.point = { x: at.point.x + length * at.dir.x, y: at.point.y + length * at.dir.y };
      at.opl += inside.n * length;
      at.group += inside.ng * length;
      var half = Math.hypot(face.b.x - face.a.x, face.b.y - face.a.y) / 2;
      var aside = Math.abs(dot(minus(at.point, face.mid), face.along));
      half = Math.min(half, face.clear || half) * Math.abs(slant);
      aside *= Math.abs(slant);
      if (half - aside < at.edge.room) at.edge = { room: half - aside, half: half, aside: aside };
      if (round[i].medium !== round[i - 1].medium) {
        var bent = S.refract(at.dir, face.normal, inside.n, media[i].n);
        if (bent.tir) return null;
        at.dir = bent.dir;
      } else if (dot(round[i].dir, round[i - 1].dir) < 1 - 1e-9) {
        at.dir = S.reflect(at.dir, face.normal);
      }
      at.ways.push({ face: face, medium: round[i].medium, dir: at.dir });
    }
    return at;
  }

  function stateOf(beam) {
    return { point: beam.origin, dir: beam.dir, opl: beam.opl, group: beam.group };
  }

  // How far the beam spreads in a round: the same real number of metres
  // added to q each time, or null (a lens or a curved mirror in the round).
  function spreads(before, after) {
    var step = C.sub(after, before);
    return Math.abs(step.im) < 1e-6 * Math.abs(before.im) && step.re > 0 ? step.re : null;
  }

  // Is it the same light, only later: nothing has cut it, or turned it over.
  function sameLight(before, after) {
    return before.aperture === after.aperture && before.mirrored === after.mirrored && before.swaps === after.swaps &&
      before.m2h === after.m2h && before.m2v === after.m2v && !before.shadows.length && !after.shadows.length &&
      !before.skip.length && !after.skip.length;
  }

  function follow(params) {
    var round = params.round;
    var media = round.map(params.index);
    var before = round[0];
    var beam = round[round.length - 1];
    var left = leaves(before.jones, beam.jones);
    var stepH = spreads(before.qh, beam.qh);
    var stepV = spreads(before.qv, beam.qv);
    if (!left || stepH === null || stepV === null || !sameLight(before, beam)) return null;
    var size = C.abs(left);
    if (size * size < WEAKEST || size > 0.9999) return null;
    // Does this follow the way the light really took?
    var check = oneRound(round, media, stateOf(before));
    if (!check || Math.hypot(check.point.x - beam.origin.x, check.point.y - beam.origin.y) > 1e-9 ||
        dot(check.dir, beam.dir) < 1 - 1e-12 || Math.abs(check.opl - beam.opl) > 1e-10) return null;

    var k = 2 * Math.PI / beam.lam;
    var together = params.inStep(0) === null;
    // Weak light between the mirrors (a reflection off a filter there) needs
    // less care. 1: what comes through two like mirrors from outside.
    var strength = Math.min(1, Math.sqrt(O.polar.power(O.polar.transform(beam.jones, beam.J0)) / O.polar.power(beam.J0) / (1 - size)));
    var least = (together ? LEFT : LEFT_ALONE) / strength;
    var rounds = [];
    var at = stateOf(beam);
    var goesOn = null;
    for (var j = 0; j < MOST_ROUNDS; j++) {
      var one = lateBeam(beam, at, j, stepH, stepV);
      var next = oneRound(round, media, at);
      one.size = Math.pow(size, j) * (next ? Math.sqrt(within(next.edge, one)) : 1);
      one.phase = j * C.arg(left) + k * (at.opl - beam.opl) + C.arg(one.fh) + C.arg(one.fv);
      if (one.size < least) break;
      if (!next) {
        goesOn = one;
        break;
      }
      one.ways = next.ways;
      rounds.push(one);
      at = next;
    }
    if (j === MOST_ROUNDS) return null;
    if (!rounds.length) return { beams: [], goesOn: goesOn && asBeam(beam, goesOn, left, C.of(1)) };
    var chosen = together ? mixed(rounds, k, stepH, stepV, TOLERANCE / strength) : blocks(rounds, params.inStep);
    return {
      beams: chosen.map(function (one) { return asBeam(beam, one.round, left, one.by); }),
      goesOn: goesOn ? asBeam(beam, goesOn, left, C.of(1)) : null
    };
  }

  // The share of a round's light inside the nearest edge. Light that has
  // spread so far has run outwards in straight lines all the way, so what is
  // inside now was inside before: earlier edges took nothing more.
  function within(edge, one) {
    if (edge.room > ROOM * Math.max(one.h.w, one.v.w)) return 1;
    return G.shareInHole(edge.half, edge.aside, one.h.w, one.v.w);
  }

  // The beam j rounds later.
  function lateBeam(beam, at, j, stepH, stepV) {
    var spaceH = [[1, j * stepH], [0, 1]];
    var spaceV = [[1, j * stepV], [0, 1]];
    var h = G.propagate(beam.qh, spaceH);
    var v = G.propagate(beam.qv, spaceV);
    return {
      number: j, at: at, qh: h.q, qv: v.q,
      fh: C.mul(beam.fh, h.factor), fv: C.mul(beam.fv, v.factor),
      abcd: beam.abcd ? { h: G.multiply(spaceH, beam.abcd.h), v: G.multiply(spaceV, beam.abcd.v) } : null,
      h: shape(h.q, beam.lam, beam.m2h), v: shape(v.q, beam.lam, beam.m2v), ways: null
    };
  }

  // That round as a beam for trace.js, `by` times as strong.
  function asBeam(beam, one, left, by) {
    var power = C.scale(C.expi(one.number * C.arg(left)), one.size);
    return Object.assign({}, beam, {
      origin: one.at.point, dir: one.at.dir, opl: one.at.opl, group: one.at.group,
      qh: one.qh, qv: one.qv, fh: one.fh, fv: one.fv, abcd: one.abcd,
      jones: C.matScale(beam.jones, C.mul(power, by)),
      last: null, lap: one.ways
    });
  }

  // ----- Laser light -----

  // Some of the rounds, [{ round, by }], by: what each is multiplied by to
  // stand for its neighbours too.
  function mixed(rounds, k, stepH, stepV, tolerance) {
    var chosen = choose(rounds, k, stepH, stepV, tolerance);
    while (chosen.length > MOST_BEAMS) {
      tolerance *= 2;
      chosen = choose(rounds, k, stepH, stepV, tolerance);
    }
    for (var n = 0; n + 1 < chosen.length; n++) {
      // The two chosen ones before it and the two after it.
      var near = chosen.slice(Math.max(0, n - 1), n + 3);
      for (var j = chosen[n].round.number + 1; j < chosen[n + 1].round.number; j++) share(rounds[j], near, k);
    }
    return chosen;
  }

  function choose(rounds, k, stepH, stepV, tolerance) {
    var chosen = [{ round: rounds[0], by: C.of(1) }];
    var i = 0;
    while (i < rounds.length - 1) {
      var hop = 1;
      while (i + hop + 1 < rounds.length && rounds[i].size * different(rounds[i], rounds[i + hop + 1], k, stepH, stepV) < tolerance) hop += 1;
      i += hop;
      chosen.push({ round: rounds[i], by: C.of(1) });
    }
    return chosen;
  }

  // One round left out, shared among the chosen ones near it: the curve
  // through them (Lagrange's interpolation), read at this round.
  function share(round, near, k) {
    near.forEach(function (one) {
      var part = 1;
      near.forEach(function (other) {
        if (other !== one) part *= (round.number - other.round.number) / (one.round.number - other.round.number);
      });
      one.by = C.add(one.by, C.scale(ratio(round, one.round, k), part));
    });
  }

  // One round's amplitude in units of another's, both where the one's middle
  // is, with its phase.
  function ratio(one, other, k) {
    var away = minus(one.at.point, other.at.point);
    var aside = across(other, away);
    var there = other.phase + k * (dot(away, other.at.dir) + other.h.bend * aside * aside / 2);
    return C.scale(C.expi(one.phase - there), one.size / other.size);
  }

  // How far to the left of a round's beam this way goes (m; along h).
  function across(round, way) {
    return round.at.dir.x * way.y - round.at.dir.y * way.x;
  }

  // How different two rounds' beams are: 0 alike, 1 hardly any more. They
  // have spread, moved aside and turned (in units of the beam's own depth,
  // width and spread), squared and added.
  function different(a, b, k, stepH, stepV) {
    var rounds = b.number - a.number;
    var aside = across(a, minus(b.at.point, a.at.point));
    var turned = across(a, b.at.dir);
    return Math.pow(rounds * stepH / (2 * a.qh.im), 2) + Math.pow(rounds * stepV / (2 * a.qv.im), 2) +
      Math.pow(aside / a.h.w, 2) + Math.pow(k * a.h.w / 2 * (turned - aside * a.h.bend), 2);
  }

  // ----- Light that is not in step -----

  // All of them, in blocks: [{ round, by }], the round in the middle of each
  // with the block's power. The first ones stay by themselves for as long as
  // light is in step from round to round: the detectors add those as waves.
  function blocks(rounds, inStep) {
    var near = 1;               // from this many rounds on not in step any more
    while (near < rounds.length && inStep(rounds[near].at.group - rounds[0].at.group) > NO_STEP) near += 1;
    var chosen = [];
    var from = 0;
    while (from < rounds.length) {
      var to = from <= near ? from + 1 : Math.min(rounds.length, from + 2 * Math.max(near, from));
      var middle = rounds[Math.floor((from + to - 1) / 2)];
      var power = 0;
      for (var j = from; j < to; j++) power += to - from > 1 ? adds(rounds, j, near, inStep) : rounds[j].size * rounds[j].size;
      chosen.push({ round: middle, by: C.of(Math.sqrt(Math.max(0, power)) / middle.size) });
      from = to;
    }
    return chosen;
  }

  // The power that round j adds to the light: its own, and what it makes more
  // or less by interfering with the ones just before it.
  function adds(rounds, j, near, inStep) {
    var one = rounds[j];
    var power = one.size * one.size;
    for (var i = Math.max(0, j - near); i < j; i++) {
      power += 2 * one.size * rounds[i].size * inStep(one.at.group - rounds[i].at.group) * Math.cos(one.phase - rounds[i].phase);
    }
    return power;
  }

  O.rounds = Object.freeze({ find: find, follow: follow, leaves: leaves });
})(this);
