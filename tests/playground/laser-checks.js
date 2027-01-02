/* ============================================================================
   laser-checks.js — is the laser right on ANY table? Not on one good setup.

   The owner's wish (2026-12-31): "the fundamental has to be right, then it
   doesn't matter how I construct things: if in a real lab there will be a
   laser, I need it here as well"; and code that checks this with every new
   part. So the tables here are thrown together at random (the same ones each
   time: the random numbers start from a seed), and what the engine says is
   compared with what must be true of every table.

   With one part, any part (part-checks.js runs these for every part in the
   engine's KINDS, so a new part is checked as soon as it is there):

     laserProblems(O, kind, settings)
        The part stands in a ruby rod's light, anywhere across it, turned
        any way. A thin beam goes through it, and wherever it comes out a
        mirror sends it back. How strong that beam comes back into the rod
        says how strong the rod must be; lasers.js, which finds the way and
        its loss by itself, must say the same: that it lases, and from which
        lamp on. (Where the part cuts or bends the rod's light, its loss is a
        matter of waves: lasers.test.js.)
     besideProblems(O, kind, settings)
        The part stands anywhere in a wide beam. The wide beam must do what
        the many thin beams it is made of do: as much light through the
        part, on its metal and past it.

   Whole tables (folded, rings, two rods, moved about): lasers.test.js.

   By hand:   node tests/playground/laser-checks.js [part] [how many tables]
   ========================================================================== */
"use strict";

const { loadEngine, DEG } = require("./helpers.js");

const TRIES = 3;                 // tables for each part and setting
const CLOSE = 0.07;              // the gain needed for one pass may differ by this share
const LEAST_BACK = 1e-3;         // a beam that comes back with less than this is no way back
const PUMP = 24e3;               // W of a lamp's light in the rod: all it can take in

// The rod of the tables here.
function rodOf(O) { return O.media.get("ruby"); }

function pumpedWith(O, light) {
  return O.pumping.rod({ kind: "ruby", length: rodOf(O).length.usual, lamp: light, beams: [] });
}

function nothingPumps(O, part) {
  if (part.kind === "heneTube") return O.pumping.tube({ current: 0 });
  const length = Object.assign({}, O.parts.DEFAULTS[part.kind], part.settings).length;
  return O.pumping.rod({ kind: part.kind, length: length, lamp: 0, beams: [] });
}

// Random numbers that are the same every time.
function randomFrom(seed) {
  let state = seed >>> 0;
  const next = function () {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  next.between = function (from, to) { return from + (to - from) * next(); };
  for (let i = 0; i < 5; i++) next();
  return next;
}

function seedOf(text) {
  let seed = 7;
  for (const letter of text) seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) >>> 0;
  return seed;
}

// ----- Light by hand -----

// A beam out of the rod's front: power 1 W, x beside its middle.
function beamOut(O, x, angle, wh, wv, bend) {
  const zero = { re: 0, im: 0 };
  return {
    power: 1, x: x, angle: angle, wh: wh, wv: wv, bendH: bend, bendV: bend, lam: rodOf(O).lam,
    J: [[zero, zero], [zero, { re: 1, im: 0 }]]
  };
}

function shine(O, parts, beam) {
  return O.trace.run({
    parts: parts, bounds: O.setups.LIGHT_BOUNDS,
    rods: [{ id: "ruby", gain: O.media.unpumped({ kind: "ruby", length: rodOf(O).length.usual }), spot: rodOf(O).spot, glow: 0, front: beam, back: null }]
  }).segments;
}

// How strong the rod must be for light that comes back with these Jones
// matrices behind both ends to stay as strong as it was: the gain of one
// pass for upright light, level light getting what the engine's rod gives it.
function gainNeeded(O, front, back) {
  const most = pumpedWith(O, 100 * PUMP).gain;
  let low = 0;
  let high = most;
  for (let i = 0; i < 40; i++) {
    const gain = (low + high) / 2;
    const rod = [[Math.exp(rodOf(O).level * gain / 2), 0], [0, Math.exp(gain / 2)]].map(function (row) {
      return row.map(function (value) { return { re: value, im: 0 }; });
    });
    const round = [rod, back, rod, front].reduce(O.complex.matMul);
    if (largest(O.complex, round) > 1) high = gain;
    else low = gain;
  }
  return high > 0.9999 * most ? Infinity : Math.exp(high);
}

// How much a 2 × 2 matrix makes light grow at most, time after time: its
// larger eigenvalue.
function largest(C, m) {
  const sum = C.scale(C.add(m[0][0], m[1][1]), 0.5);
  const product = C.sub(C.mul(m[0][0], m[1][1]), C.mul(m[0][1], m[1][0]));
  const root = C.sqrt(C.sub(C.mul(sum, sum), product));
  return Math.max(C.abs(C.add(sum, root)), C.abs(C.sub(sum, root)));
}

// What the engine says of a table: the gain one pass must have.
function gainFound(O, parts) {
  const loops = O.lasers.loops({ parts: parts, bounds: O.setups.LIGHT_BOUNDS });
  const pumped = {};
  parts.forEach(function (part) {
    if (O.media.KINDS.indexOf(part.kind) !== -1) pumped[part.id] = Object.assign(nothingPumps(O, part), { most: 1 });
  });
  pumped.ruby = Object.assign(pumpedWith(O, PUMP), { most: 1 });
  const rod = O.lasers.light({ loops: loops, pumped: pumped }).rods.ruby;
  // More than the strongest lamp gives: no laser here.
  if (rod.needs === null || rod.needs > 1) return { gain: Infinity, says: rod.says, rod: rod };
  return { gain: Math.exp(pumpedWith(O, rod.needs * PUMP).gain), says: rod.says, rod: rod };
}

function strongestGain(O) {
  return Math.exp(pumpedWith(O, PUMP).gain);
}

// ----- Any part between the mirrors -----

// Half the width of the part's smallest opening, m.
function openingOf(O, kind, settings) {
  let smallest = Infinity;
  O.parts.build({ kind: kind, settings: settings }).faces.forEach(function (face) {
    const half = face.type === "aperture" ? face.radius || face.width / 2 : face.clear;
    if (half > 0) smallest = Math.min(smallest, half);
  });
  return smallest;
}

function mirrorAcross(id, from, dir, distance) {
  return {
    id: id, kind: "mirror", x: from.x + distance * dir.x, y: from.y + distance * dir.y,
    angle: Math.atan2(-dir.y, -dir.x)
  };
}

// One random table with the part in it, for each way light leaves the part.
function tablesWith(O, kind, settings, random) {
  const opening = openingOf(O, kind, settings);
  const room = opening === Infinity ? 0 : Math.max(0, opening - 1.5 * rodOf(O).radius);
  const rod = { id: "ruby", kind: "ruby", x: 0, y: 0, angle: 0 };
  // A polarizer's or a wave plate's axis: any way too.
  const turned = O.parts.DEFAULTS[kind] && O.parts.DEFAULTS[kind].theta !== undefined && settings.theta === undefined;
  if (turned) settings = Object.assign({}, settings, { theta: random.between(0, 180) * DEG });
  // A long part stands further away: its end would be inside the rod.
  const built = O.parts.build({ kind: kind, settings: settings });
  const long = Math.max(0, Math.hypot(built.reach, Math.max(-built.from, built.to)) - 0.08);
  const part = {
    id: "part", kind: kind, x: random.between(0.12, 0.2) + long, y: random.between(-0.5, 0.5) * room,
    angle: random.between(0, 360) * DEG, settings: settings
  };
  const end = mirrorAcross("end", { x: 0, y: 0 }, { x: -1, y: 0 }, random.between(0.08, 0.3));
  const thin = beamOut(O, 0, 0, 0.5e-3, 0.5e-3, 0);
  const alone = shine(O, [rod, part], thin);
  const out = alone.filter(function (segment) {
    return segment.finish.kind === "leaves" && segment.parent >= 0 && segment.power > 0.03;
  });
  const distance = random.between(0.1, 0.3);
  return out.map(function (segment) {
    return { parts: [end, rod, part, mirrorAcross("back", segment.start, segment.dir, distance)], thin: thin };
  }).concat(out.length ? [] : [{ parts: [end, rod, part], thin: thin }]);
}

// The light of thin beams, sent out side by side over the rod's whole end,
// that comes back into it: for each { power, dir, jones }, null for none.
const ACROSS = [-2.4e-3, -1.2e-3, 0, 1.2e-3, 2.4e-3];

function comingBack(O, table) {
  return ACROSS.map(function (x) {
    const back = shine(O, table.parts, Object.assign({}, table.thin, { x: x })).filter(function (segment) {
      return segment.finish.kind === "into-rod";
    }).sort(function (a, b) { return b.power - a.power; });
    // Two ways back at once meet as waves: no simple answer.
    return { ways: back.filter(function (segment) { return segment.power > LEAST_BACK; }).length, light: back[0] || null, faint: faintBeside(back) };
  });
}

// Light that comes back more weakly still, by other ways (round inside a
// glass block), adds to the strongest as waves do: at most by the sum of its
// amplitudes beside that one's.
function faintBeside(back) {
  return back.slice(1).reduce(function (sum, segment) { return sum + Math.sqrt(segment.power / back[0].power); }, 0);
}

// How much the light's wavefronts bend, along h and v, 1/m.
function bendOf(O, segment) {
  return { h: O.complex.div({ re: 1, im: 0 }, segment.qEnd.h).re, v: O.complex.div({ re: 1, im: 0 }, segment.qEnd.v).re };
}

// Is the way back the same for all of the rod's light: none cut off, none
// bent? Only then one thin beam says what happens to all of it. The beams
// lie side by side, so light bent up and down (a cylindrical lens) shows in
// the beam itself: it is round at first and stays so where nothing bends it.
function sameForAll(O, rays) {
  const first = rays[0].light;
  if (first && rays[0].ways === 1) {
    const bend = bendOf(O, first);
    if (Math.abs(bend.h - bend.v) > 0.05) return false;
  }
  return rays.every(function (ray) {
    if (ray.ways !== 1) return false;
    const turned = ray.light.dir.x * first.dir.y - ray.light.dir.y * first.dir.x;
    return Math.abs(turned) < 2e-5 && Math.abs(ray.light.power / first.power - 1) < 0.01;
  });
}

function laserProblems(O, kind, settings, tries) {
  // Two rods of one medium make one laser: rods.test.js.
  if (kind === "ruby") return { problems: [], compared: 0 };
  const random = randomFrom(seedOf(kind + JSON.stringify(settings)));
  const problems = [];
  const most = strongestGain(O);
  const mirror = O.polar.mirror(O.parts.build({ kind: "mirror" }).faces.find(function (face) { return face.type === "mirror"; }).refl);
  let compared = 0;
  for (let i = 0; i < (tries || TRIES); i++) {
    tablesWith(O, kind, settings, random).forEach(function (table) {
      const rays = comingBack(O, table);
      const found = gainFound(O, table.parts);
      const part = table.parts[2];
      const where = "turned " + (part.angle / DEG).toFixed(1) + "°, " + (part.y * 1e3).toFixed(1) + " mm aside: ";
      if (sameForAll(O, rays)) {
        compared += 1;
        const needed = gainNeeded(O, rays[2].light.jones, mirror);
        const wrong = found.gain < needed * (1 - CLOSE) / (1 + rays[2].faint) ||
          (found.gain > needed * (1 + CLOSE) && needed * (1 + CLOSE) < most);
        if (wrong) {
          problems.push(where + "one pass must make the light " + needed.toFixed(2) + " times stronger, the engine says " + found.gain.toFixed(2));
        }
      } else if (found.says === "lases") {
        // The engine has found a way of its own: do thin beams that leave
        // as its laser beam does come back?
        const out = found.rod.front;
        const back = [-0.7, -0.35, 0, 0.35, 0.7].some(function (part) {
          const beam = Object.assign({}, table.thin, { x: out.x + part * out.wh, angle: out.angle + part * out.wh * out.bendH });
          return shine(O, table.parts, beam).some(function (segment) {
            return segment.finish.kind === "into-rod" && segment.power > LEAST_BACK;
          });
        });
        if (!back) problems.push(where + "it lases, but no light comes back to the rod");
      }
    });
  }
  return { problems: problems, compared: compared };
}

// ----- Any part in a wide beam -----

// Where the light of a table ends: through the part's optic, on the part, or
// past it (shares of the light sent).
function sharesOf(segments) {
  const shares = { through: 0, on: 0, past: 0 };
  segments.forEach(function (segment) {
    const kind = segment.finish.kind;
    if (kind === "leaves") {
      let touched = false;
      for (let one = segment; one.parent >= 0; one = segments[one.parent]) {
        const before = segments[one.parent];
        // Light that only went past keeps its direction and its shadow.
        // Through a gap in the part it goes straight on too, a piece that
        // starts beside the place where the light's middle met the part.
        const x = one.start.x - before.end.x;
        const y = one.start.y - before.end.y;
        const slipped = Math.hypot(x, y) > 1e-6 && Math.abs(x * before.dir.x + y * before.dir.y) < 1e-9;
        if (before.finish.partId === "part" && one.shadows.length <= before.shadows.length && !slipped) touched = true;
      }
      shares[touched ? "through" : "past"] += segment.power;
    }
  });
  shares.on = 1 - shares.through - shares.past;
  return shares;
}

const WIDE = 12e-3;                // m, the wide beam's 1/e² radius at the part's distance
const BEFORE = 0.6;                // m, from the light's start to the part
const ASIDE = 0.4;                 // m, from the rod to the light's start

function besideProblems(O, kind, settings, tries) {
  const random = randomFrom(seedOf("beside " + kind + JSON.stringify(settings)));
  const problems = [];
  for (let i = 0; i < (tries || TRIES); i++) {
    const part = {
      id: "part", kind: kind, x: 0, y: random.between(-1.6, 1.6) * WIDE, angle: random.between(0, 360) * DEG, settings: settings
    };
    // The light starts beside the rod, clear of its mount.
    const rod = { id: "ruby", kind: "ruby", x: -BEFORE - rodOf(O).length.usual / 2, y: -ASIDE, angle: 0 };
    const wide = sharesOf(shine(O, [rod, part], beamOut(O, ASIDE, 0, WIDE, WIDE, 0.2)));
    const sum = { through: 0, on: 0, past: 0 };
    const THIN = 81;
    let all = 0;
    for (let j = 0; j < THIN; j++) {
      const x = (j / (THIN - 1) * 2 - 1) * 1.7 * WIDE;
      const weight = Math.exp(-2 * x * x / (WIDE * WIDE));
      const one = sharesOf(shine(O, [rod, part], beamOut(O, ASIDE + x, Math.atan(0.2 * x), 0.5e-3, WIDE, 0.2)));
      all += weight;
      Object.keys(sum).forEach(function (key) { sum[key] += weight * one[key]; });
    }
    Object.keys(sum).forEach(function (key) {
      const thin = sum[key] / all;
      if (Math.abs(thin - wide[key]) > 0.1) {
        problems.push(
          "turned " + (part.angle / DEG).toFixed(1) + "°, " + (part.y * 1e3).toFixed(1) + " mm beside a wide beam's middle: " +
          (100 * wide[key]).toFixed(0) + " % " + { through: "through it", on: "ends on it", past: "past it" }[key] +
          ", but " + (100 * thin).toFixed(0) + " % of its thin beams"
        );
      }
    });
  }
  return problems;
}

module.exports = {
  randomFrom: randomFrom, gainFound: gainFound, strongestGain: strongestGain, mirrorAcross: mirrorAcross,
  beamOut: beamOut, shine: shine,
  laserProblems: laserProblems, besideProblems: besideProblems
};

// ----- Run by hand: a report -----

if (require.main === module) {
  const O = loadEngine();
  const settingsOf = require("./part-checks.js").settingsOf;    // here, as part-checks.js needs this file
  const kinds = process.argv[2] && process.argv[2] !== "all" ? [process.argv[2]] : Array.from(O.parts.KINDS);
  const tries = Number(process.argv[3]) || TRIES;
  let wrong = 0;
  kinds.forEach(function (kind) {
    settingsOf(O, kind).forEach(function (settings) {
      const laser = laserProblems(O, kind, settings, tries);
      const problems = laser.problems.concat(besideProblems(O, kind, settings, tries));
      wrong += problems.length;
      console.log((problems.length ? "✗ " : "✓ ") + kind + " " + JSON.stringify(settings) + ", " + laser.compared + " lasers compared");
      problems.slice(0, 6).forEach(function (text) { console.log("    " + text); });
      if (problems.length > 6) console.log("    and " + (problems.length - 6) + " more");
    });
  });
  console.log(wrong ? "\n" + wrong + " problems." : "\nAll right.");
  process.exitCode = wrong ? 1 : 0;
}
