/* ============================================================================
   turning.test.js — the parts that turn light's polarization along their
   length: the sugar-water tube and the Faraday rotator; and the laser of any
   colour (docs/playground-physics.md §17).

   What is checked against: the sugar's turn against the National Institute of
   Standards' measured one (its certificate for sucrose, SRM 17f) and the sugar
   industry's formula for its colours (ICUMSA); the magnet's against the
   published Verdet constants of its crystal. Which way each turns light that
   comes back is worked out here in the table's own frame, by hand.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");
const { oldSetup } = require("./old-setups.js");

const O = loadEngine();
const P = O.polar;
const bounds = O.setups.LIGHT_BOUNDS;
const nm = 1e-9;

const part = (id, kind, x, angle, settings, y) => ({ id, kind, x, y: y || 0, angle: (angle || 0) * DEG, settings: settings || {} });
const run = (parts) => O.trace.run({ parts, bounds });
const colour = (lam, x, angle, y) => part("laser", "tunable", x || 0, angle, { lam: lam / 1e9 }, y);
const upright = (x) => part("first", "polarizer", x, 0, { theta: 90 * DEG });
const coherencyOf = (hit) => P.transform(hit.jones, hit.J0);
// The angle of the light's polarization on a part, in degrees from 0 to 180.
function angleOn(result, id) {
  const hit = result.hits.find((one) => one.partId === id);
  return ((P.ellipse(coherencyOf(hit)).azimuth / DEG) + 180) % 180;
}
function powerOn(result, id) {
  return result.hits.filter((one) => one.partId === id).reduce((sum, hit) => sum + hit.power, 0);
}
// How far apart two polarizations are, 0 to 90 degrees.
const apart = (a, b) => Math.abs(((a - b) % 180 + 270) % 180 - 90);

// ----- How far -----

test("sugar: the turn measured for 26.016 g in 100 ml, and its colours as the sugar industry's formula", () => {
  const turn = (lam, sugar, length) => -P.sugarTurn({ lam, sugar }) * length / DEG;
  // NIST, SRM 17f, table 2a: 20 °C, tubes of 100 and 200 mm.
  [[546.2271, 20.379, 40.758], [589.44, 17.305, 34.610], [632.9914, 14.869, 29.737], [882.6, 7.414, 14.829]].forEach(([lam, one, two]) => {
    assertClose(turn(lam * nm, 26.016, 0.1), one, 0.005, lam + " nm, 100 mm");
    assertClose(turn(lam * nm, 26.016, 0.2), two, 0.005, lam + " nm, 200 mm");
  });
  const icumsa = (um) => 1 / (-0.075047659 + 3.588221904585 * um ** 2 + 0.0519461783 * um ** 4 - 0.006515194377 * um ** 6);
  for (let lam = 400; lam <= 700; lam += 20) {
    const ratio = P.sugarTurn({ lam: lam * nm, sugar: 50 }) / P.sugarTurn({ lam: 546.2271 * nm, sugar: 50 });
    assertClose(ratio, icumsa(lam / 1000), 0.003, lam + " nm");
  }
  assert.equal(Math.abs(P.sugarTurn({ lam: 500 * nm, sugar: 0 })), 0, "water turns nothing");
  assert.throws(() => P.sugarTurn({ lam: 500 * nm, sugar: -1 }), /sugar/);
});

test("the magnet's crystal: TGG's Verdet constant at 632.8 and 1064 nm, and 45° at the colour it is made for", () => {
  assertClose(P.verdet(632.8 * nm), -134, 0.02);
  assertClose(P.verdet(1064 * nm), -40, 0.05);
  [532, 632.8, 1064].forEach((design) => {
    const turn = O.parts.turnThrough({ kind: "faraday", settings: { design: design * nm }, lam: design * nm });
    assertClose(turn / DEG, -45, 1e-9, design + " nm");
  });
  // Another colour: V(λ)/V(design) with the published fit's λ₀ = 258.2 nm.
  const turn = O.parts.turnThrough({ kind: "faraday", settings: { design: 632.8 * nm }, lam: 532 * nm });
  assertClose(turn / DEG, -45 * (632.8 ** 2 - 258.2 ** 2) / (532 ** 2 - 258.2 ** 2), 1e-9);
});

// ----- Which way -----

test("upright light, through sugar or along the magnet's arrow, turns clockwise as you look into the beam", () => {
  // 50 g in 100 ml, 20 cm: 66.5° for each dm and g/ml at 589.3 nm.
  const sugar = (angle) => angleOn(run([colour(589.3), part("tube", "sugarTube", 0.2, angle), part("card", "screen", 0.5)]), "card");
  assertClose(sugar(0), 90 - 66.5, 1e-3);
  assertClose(sugar(180), sugar(0), 1e-9, "the tube the other way round: the same");
  const magnet = (angle) => angleOn(run([colour(632.8), part("magnet", "faraday", 0.2, angle), part("card", "screen", 0.5)]), "card");
  assertClose(magnet(0), 45, 1e-6);
  assertClose(magnet(180), 135, 1e-6, "the magnet the other way round: the other way");
});

test("there and back: sugar undoes its turn, the magnet doubles it", () => {
  // Through a polarizer at 90° to a mirror and back onto a card beside the
  // laser: a plate splitter in between sends the light that returns to it.
  const back = (middle) => {
    const result = run([colour(632.8, -0.3), part("apart", "bsPlate", -0.1, -135), middle, part("mirror", "mirror", 0.4, 180), part("card", "screen", -0.1, 90, {}, 0.2), part("card2", "screen", -0.1, 90, {}, -0.2)]);
    const hit = result.hits.find((one) => one.cosIncidence > 0.9 && result.segments[one.segment].dir.y !== 0 && ways(result, one) > 4);
    return P.stokes(coherencyOf(hit));
  };
  const ways = (result, hit) => { let n = 0; for (let i = hit.segment; i >= 0; i = result.segments[i].parent) n++; return n; };
  // The splitter reflects level and upright light unequally, never mixing them.
  const level = (s) => (s[0] + s[1]) / 2 / s[0];
  const straight = level(back(part("none", "iris", 0.1, 0)));
  assertClose(level(back(part("tube", "sugarTube", 0.1, 0, { sugar: 63 }))), straight, 1e-6, "sugar: as if it were not there");
  assertClose(level(back(part("tube", "sugarTube", 0.1, 180, { sugar: 63 }))), straight, 1e-6);
  assert.ok(straight < 0.01, "upright light stays upright: " + straight);
  for (const angle of [0, 180]) {
    const turned = level(back(part("magnet", "faraday", 0.1, angle)));
    assert.ok(turned > 0.99, "the magnet: upright light comes back level, " + turned);
  }
});

test("seen from one fixed place, the magnet turns light the same way whichever way it runs", () => {
  // The field's direction on the card, in the table's frame: (across, up),
  // across along +y. Light along +x has h = +y, light along −x h = −y.
  const seen = (from) => {
    const result = run([colour(632.8, from ? 0.5 : -0.5, from), part("magnet", "faraday", 0, 0), part("card", "screen", from ? -0.3 : 0.3)]);
    const angle = angleOn(result, "card") * DEG;
    const across = (from ? -1 : 1) * Math.cos(angle);
    return Math.sign(across * Math.sin(angle));
  };
  assert.equal(seen(0), seen(180));
});

test("light at an angle: in sugar the way is longer and the turn with it; along the magnet's field only the way along it counts", () => {
  const through = (kind, lam, tilt, settings) => {
    const result = run([colour(lam, -0.3), part("middle", kind, 0, tilt, settings), part("card", "screen", 0.4)]);
    const inside = result.segments.find((one) => one.medium !== "air");
    return { turn: apart(angleOn(result, "card"), 90), length: inside.length };
  };
  const straight = through("sugarTube", 632.8, 0, { length: 0.1, sugar: 40 });
  const tilted = through("sugarTube", 632.8, 4, { length: 0.1, sugar: 40 });
  assert.ok(tilted.length > 1.001 * straight.length);
  assertClose(tilted.turn / straight.turn, tilted.length / straight.length, 1e-6);
  assertClose(through("faraday", 632.8, 5).turn, 45, 1e-6);
});

// ----- What follows by itself -----

test("an isolator: the magnet between two polarizers 45° apart lets light through one way only", () => {
  const table = (from) => run([
    colour(632.8, from ? 0.6 : -0.6, from), upright(-0.2), part("magnet", "faraday", 0), part("second", "polarizer", 0.2, 0, { theta: 45 * DEG }),
    part("card", "screen", from ? -0.5 : 0.5)
  ]);
  const ahead = powerOn(table(0), "card") / 3e-3;
  const back = powerOn(table(180), "card") / 3e-3;
  // By hand: ahead both polarizers pass what comes (the laser is upright to
  // 1 in 501). Back: half the upright light passes the second one, and the
  // magnet turns it the wrong way, to level, so the first one lets only its
  // leak through: ½ · pass · leak. The other half leaks through the second
  // one and arrives upright: ½ · leak · pass, as much again.
  const { tPass, tBlock } = O.parts.polarizerAt(632.8 * nm);
  assertClose(ahead, tPass * tPass * 500 / 501, 1e-3);
  assertClose(back, tPass * tBlock, 1e-3);
  assert.ok(ahead / back > 1.7e4, "ahead " + ahead + ", back " + back);
  // The magnet turned round: the other way through.
  const turned = (from) => powerOn(run([
    colour(632.8, from ? 0.6 : -0.6, from), upright(-0.2), part("magnet", "faraday", 0, 180), part("second", "polarizer", 0.2, 0, { theta: 45 * DEG }),
    part("card", "screen", from ? -0.5 : 0.5)
  ]), "card") / 3e-3;
  assert.ok(turned(0) < 1e-4 && turned(180) > 0.3, turned(0) + " " + turned(180));
});

test("sugar between crossed polarizers lets sin² of its turn through; white light comes out coloured", () => {
  const through = (lam, sugar) => powerOn(run([
    colour(lam), upright(0.1), part("tube", "sugarTube", 0.3, 0, { sugar }), part("second", "polarizer", 0.5), part("card", "screen", 0.6)
  ]), "card") / 3e-3;
  for (const lam of [450, 532, 632.8, 700]) {
    const { tPass } = O.parts.polarizerAt(lam * nm);
    const turn = 66.5 * 0.5 * 2 * (589.3 ** 2 - 146 ** 2) / (lam ** 2 - 146 ** 2) * DEG;
    assertClose(through(lam, 50), tPass * tPass * Math.sin(turn) ** 2, 0.005, lam + " nm");
    assert.ok(through(lam, 0) < 1e-3, "pure water: dark");
  }
  // The ready setup: what is left of each colour of the white lamp.
  const white = (theta, sugar) => {
    const parts = oldSetup("sugar").parts.map((one) => {
      const settings = Object.assign({}, one.settings);
      if (one.id === "analyser") settings.theta = theta * DEG;
      if (one.id === "tube") settings.sugar = sugar;
      return Object.assign({}, one, { settings });
    });
    const sums = { blue: 0, red: 0 };
    run(parts).hits.filter((hit) => hit.partId === "card").forEach((hit) => {
      if (hit.lam < 490 * nm) sums.blue += hit.power;
      if (hit.lam > 620 * nm) sums.red += hit.power;
    });
    return sums.blue / sums.red;
  };
  assert.ok(white(120, 50) > 10 * white(30, 50), "blue at 120°, orange at 30°");
  assertClose(white(120, 0) / white(30, 0), 1, 0.05, "without sugar: the same white, brighter or weaker");
});

test("no light is made or lost: in, and out again, at any angle", () => {
  for (const kind of ["sugarTube", "faraday"]) {
    for (let tilt = -3; tilt <= 183; tilt += 31) {
      const result = run([colour(480, -0.3), part("middle", kind, 0, tilt), part("card", "screen", 0.4, 0, { width: 0.5, height: 0.16 })]);
      const ends = result.segments.filter((one, i) => !result.segments.some((other) => other.parent === i));
      const sum = ends.reduce((total, one) => total + one.power, 0);
      assertClose(sum, 3e-3, 2e-3, kind + " at " + tilt + "°");
    }
  }
});

// ----- Between a laser's mirrors -----

const rodParts = (parts) => O.rods.light({ parts, bounds }).rods.rod;
// A ruby rod with its flashlamp, a mirror on each side.
const cavity = (middle, design) => [
  part("end", "mirror", -0.2), part("rod", "ruby", 0),
  part("lamp", "flashlamp", 0, 0, { on: true, power: 150e3 }, 0.025), ...middle, part("out", "partMirror", 0.35, 180)
];

test("between two mirrors: sugar changes nothing, the magnet turns the light and it still lases, a polarizer with it stops it", () => {
  const bare = rodParts(cavity([]));
  const sugar = rodParts(cavity([part("tube", "sugarTube", 0.2)]));
  assert.equal(sugar.says, "lases");
  assertClose(sugar.made, bare.made, 0.01);
  const magnet = rodParts(cavity([part("magnet", "faraday", 0.2)]));
  assert.equal(magnet.says, "lases");
  const upright90 = part("pol", "polarizer", 0.1, 0, { theta: 90 * DEG });
  const both = rodParts(cavity([upright90, part("tube", "sugarTube", 0.22, 0, { length: 0.1 })]));
  const alone = rodParts(cavity([upright90]));
  assertClose(both.needs, alone.needs, 0.02, "sugar after a polarizer: the light comes back as it went");
  // At ruby's 694.3 nm the magnet turns 36.2°, there and back 72.4°: of the
  // light cos² of it, 9 %, comes back through the polarizer.
  const stopped = rodParts(cavity([upright90, part("magnet", "faraday", 0.2)]));
  assert.ok(stopped.loss > 0.9 && stopped.needs > 2 * alone.needs, stopped.loss + " " + stopped.needs);
});

test("a ring with a polarizer, the magnet and a λ/2 plate: the laser runs round one way only", () => {
  const ring = (middle) => [
    part("rod", "ruby", 0), part("lamp", "flashlamp", 0, 0, { on: true, power: 150e3 }, 0.025),
    part("m1", "mirror", 0.4, 135), part("m2", "mirror", 0.4, -135, {}, 0.4), part("m3", "mirror", -0.25, -45, {}, 0.4), part("out", "partMirror", -0.25, 45)
  ].concat(middle);
  const pol = part("pol", "polarizer", 0.12, 0, { theta: 90 * DEG });
  const plate = (theta) => part("plate", "halfWave", 0.28, 0, { theta: theta * DEG });
  const magnet = part("magnet", "faraday", 0.2);
  const forward = (light) => (light.front ? light.front.power : 0);
  const backward = (light) => (light.back ? light.back.power : 0);
  // Without the magnet both ways are alike.
  const even = rodParts(ring([pol, plate(90)]));
  assert.equal(even.says, "lases");
  assertClose(forward(even), backward(even), 1e-3);
  // At 694.3 nm the magnet turns upright light to 53.8°; the plate at 72°
  // (half way to 90°) turns it back. The other way round the two turns add.
  const one = rodParts(ring([pol, magnet, plate(72)]));
  assert.equal(one.says, "lases");
  assert.ok(forward(one) > 1e3 && backward(one) < 1e-6 * forward(one), forward(one) + " " + backward(one));
  // The plate the other way, or the magnet turned round: the other way.
  const other = rodParts(ring([pol, magnet, plate(108)]));
  assert.ok(backward(other) > 1e3 && forward(other) < 1e-6 * backward(other), forward(other) + " " + backward(other));
  const round = rodParts(ring([pol, part("magnet", "faraday", 0.2, 180), plate(72)]));
  assert.ok(backward(round) > 1e3 && forward(round) < 1e-6 * backward(round));
});

// ----- The laser of any colour -----

test("the laser of any colour: 400 to 700 nm, always 3 mW, upright, through every part without an error or a jump", () => {
  const source = O.sources.SOURCES.tunable;
  assert.throws(() => run([colour(399)]), /lam/);
  assert.throws(() => run([colour(701)]), /lam/);
  const [beam] = O.sources.beamsOf("tunable", { lam: 480 * nm });
  assert.equal(beam.lam, 480 * nm);
  assertClose(beam.power, source.power, 1e-12);
  // What leaves each part along the beam, every nanometre. Ruby's own line is
  // sharp, and a grating's or a prism's colours sweep across the table.
  const skipped = ["ruby", "grating", "prism", "rightPrism"];
  for (const kind of O.parts.KINDS.filter((one) => !skipped.includes(one) && !O.sources.KINDS.includes(one))) {
    const settings = kind === "dichroic" ? { line: 694.3e-9 } : {};
    let before = null;
    for (let lam = 400; lam <= 700; lam += 1) {
      const result = run([colour(lam, -0.3), part("middle", kind, 0, 0, settings), part("card", "screen", 0.3, 0, { width: 0.3, height: 0.15 })]);
      const now = powerOn(result, "card") / source.power;
      assert.ok(now >= 0 && now <= 1 + 1e-9, kind + " at " + lam + " nm: " + now);
      if (before !== null) assert.ok(Math.abs(now - before) < 0.15, kind + " jumps at " + lam + " nm: " + before + " to " + now);
      before = now;
    }
  }
  for (let lam = 400; lam <= 700; lam += 5) {
    const at = (kind) => run([colour(lam), part("eye", kind, 0.2)]).hits;
    assertClose(O.detect.meter({ hits: at("meter") }).power, source.power, 1e-3, "the meter at " + lam);
    const [line] = O.detect.spectrum({ hits: at("spectrometer") }).lines;
    assertClose(line.lam, lam * nm, 1e-9, "the spectrometer at " + lam);
  }
});

test("the dichroic mirror's edge is smooth: half at 620 nm, all or nothing far from it, and nothing lost", () => {
  const share = (lam, passes) => O.parts.dichroicShare({ at: 620 * nm, passes }, lam * nm);
  assertClose(share(620, "pump"), 0.5, 1e-9);
  assert.equal(share(532, "pump"), 0);
  assert.equal(share(694.3, "pump"), 1);
  assert.equal(share(532, "laser"), 1);
  assert.equal(share(694.3, "laser"), 0);
  assertClose(share(625, "pump") + share(625, "laser"), 1, 1e-12);
  const result = run([colour(620, -0.3), part("mirror", "dichroic", 0, 180, { line: 694.3e-9 }), part("card", "screen", 0.3), ]);
  const back = result.segments.filter((one) => one.dir.x < -0.9).reduce((sum, one) => sum + one.power, 0);
  assertClose(back / 3e-3, 0.99 / 2, 1e-6);
  assertClose(powerOn(result, "card") / 3e-3, 1 - 0.99 / 2, 1e-6);
});
