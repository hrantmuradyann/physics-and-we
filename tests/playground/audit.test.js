/* ============================================================================
   audit.test.js — the physics checked by another way than the engine's own
   (2027-01-02): published tables, boundary conditions solved for the fields,
   single rays followed through curved faces in space, waves added up by hand,
   the textbook's formulas for resonators and lasers.

   Nothing here uses the engine's formulas: each expected number is worked out
   in this file. docs/playground-physics.md §13 lists what is simplified.
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const P = O.polar;
const bounds = O.setups.LIGHT_BOUNDS;
const nm = 1e-9;
const LAM = 632.8e-9;
const H = 6.62607015e-34;
const C = 299792458;

const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: (angle || 0) * DEG, settings: settings || {} });
const run = (parts) => O.trace.run({ parts, bounds });
const on = (result, id) => result.hits.filter((hit) => hit.partId === id);
const laser = (lam, x, y) => part("laser", "tunable", x, y || 0, 0, { lam });
const meter = (result, id) => (on(result, id).length ? O.detect.meter({ hits: on(result, id) }).power : 0);
const powerOn = (result, id) => on(result, id).reduce((sum, hit) => sum + hit.power, 0);
const J = (piece) => P.transform(piece.jones, piece.J0);
const phaseBetween = (j) => Math.atan2(j[0][1].im, j[0][1].re) / DEG;       // of level light before upright

// N-BK7 by Schott's data sheet, λ in µm.
function bk7(um) {
  const s = um * um;
  return Math.sqrt(1 + 1.03961212 * s / (s - 0.00600069867) + 0.231792344 * s / (s - 0.0200179144) + 1.01046945 * s / (s - 103.560653));
}
const N = bk7(0.6328);

// ----- Colours -----

test("gas lines: each peak of the spectrometer where NIST has the line, its height the sum of 1.5 nm wide peaks", () => {
  const lines = {
    hydrogen: [[656.28, 300], [486.13, 100], [434.05, 30], [410.17, 15]],
    mercury: [[404.66, 400], [435.83, 1000], [546.07, 500], [576.96, 50], [579.07, 60]],
    sodium: [[589.0, 1000], [589.59, 500]]
  };
  Object.keys(lines).forEach((gas) => {
    const found = O.detect.spectrum({ hits: on(run([part("lamp", "gasLamp", 0, 0, 0, { gas }), part("s", "spectrometer", 0.2, 0)]), "s") });
    const height = (lam) => lines[gas].reduce((sum, [at, strength]) => sum + strength * Math.exp(-4 * Math.LN2 * ((lam - at) / 1.5) ** 2), 0);
    const mine = Array.from(found.curve, (_, i) => height((found.from + i * found.step) / nm));
    const mostMine = Math.max(...mine);
    const most = Math.max(...found.curve);
    mine.forEach((value, i) => assertClose(found.curve[i] / most, value / mostMine, 0, gas, 2e-3));
  });
});

test("two colour filters in a row let through the product of what each does", () => {
  const edge = (x) => 1 / (1 + Math.exp(-x / 4));
  const passes = {
    red: (lam) => 1e-4 + (0.9 - 1e-4) * edge(lam - 600),
    green: (lam) => 1e-4 + (0.75 - 1e-4) * edge(lam - 500) * edge(570 - lam)
  };
  [[532, "red", "green"], [590, "red", "green"], [650, "red", "red"]].forEach(([lam, one, two]) => {
    const light = run([laser(lam * 1e-9, 0), part("f1", "colourFilter", 0.15, 0, 0, { colour: one }),
      part("f2", "colourFilter", 0.3, 0, 0, { colour: two }), part("m", "meter", 0.45, 0)]);
    assertClose(powerOn(light, "m") / light.segments[0].power, passes[one](lam) * passes[two](lam), 5e-3, lam + " nm, " + one + " and " + two);
  });
});

// ----- Glass and curved faces -----

// The phase that total reflection puts between level and upright light: both
// fields matched along the face, E and H, with the wave in the air dying
// away. r = (n₁·a − n₂·b)/(n₁·a + n₂·b), one factor imaginary: a phase of −2φ.
function totalReflection(angle) {
  const away = Math.sqrt((N * Math.sin(angle)) ** 2 - 1);                    // of the wave in the air, in 1/k₀
  const upright = -2 * Math.atan2(away, N * Math.cos(angle));
  const level = -2 * Math.atan2(N * away, Math.cos(angle));
  return (level - upright) / DEG;
}

test("the right-angle prism: total reflection's phase, and a 90° roof that sends light back unswapped", () => {
  const before = [laser(LAM, -0.3), part("p", "polarizer", -0.2, 0, 0, { theta: 45 * DEG })];
  const turned = run(before.concat(part("prism", "rightPrism", 0, 0), part("card", "screen", 0, 0.2, 90)));
  const hit = on(turned, "card").sort((a, b) => b.power - a.power)[0];
  assertClose(totalReflection(45 * DEG), -39.47, 1e-3);
  assertClose(phaseBetween(J(hit)), totalReflection(45 * DEG), 1e-6);
  const face = ((N - 1) / (N + 1)) ** 2;
  const sent = turned.segments.find((s) => Math.abs(s.start.x + 0.2) < 1e-3).power;
  assertClose(hit.power / sent, (1 - face) ** 2, 1e-6, "4 % lost at each of two faces");

  // In through the long face, the prism turned a little: two reflections, at
  // 45° and as much more and less as the light is bent inside.
  [0, 2, -3].forEach((angle) => {
    const back = run([laser(LAM, -0.3, 0.004), part("p", "polarizer", -0.2, 0.004, 0, { theta: 45 * DEG }), part("prism", "rightPrism", 0, 0, 225 + angle)])
      .segments.filter((s) => s.medium === "air" && s.dir.x < -0.999 && s.start.x > -0.05).sort((a, b) => b.power - a.power)[0];
    const inside = Math.asin(Math.sin(angle * DEG) / N);
    assertClose(back.dir.y, 0, 0, "straight back", 1e-12);
    assertClose(phaseBetween(J(back)), totalReflection(45 * DEG + inside) + totalReflection(45 * DEG - inside), 1e-6, angle + "°");
    assert.equal(back.swaps, 1, "two mirrors: left and right as before");
  });
});

test("the curved mirror off its axis: where single rays in space cross, across and up and down", () => {
  const R = 0.2;
  const centre = [-R, 0, 0];
  // A ray along k, `off` beside the middle one, off the sphere.
  function reflected(k, off) {
    const from = k.map((one, i) => -0.5 * R * one + off[i] - centre[i]);
    const b = from.reduce((sum, one, i) => sum + one * k[i], 0);
    const way = -b + Math.sqrt(b * b - from.reduce((sum, one) => sum + one * one, 0) + R * R);
    const normal = from.map((one, i) => (one + way * k[i]) / R);
    const inward = normal.reduce((sum, one, i) => sum + one * k[i], 0);
    return { at: normal.map((one, i) => centre[i] + R * one), dir: k.map((one, i) => one - 2 * inward * normal[i]) };
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function crossing(a, b) {
    const apart = a.at.map((one, i) => one - b.at[i]);
    const both = dot(a.dir, b.dir);
    return (both * dot(b.dir, apart) - dot(a.dir, apart)) / (1 - both * both);
  }
  const bend = (q) => q.re / (q.re * q.re + q.im * q.im);
  [20, 45].forEach((angle) => {
    const k = [Math.cos(angle * DEG), Math.sin(angle * DEG), 0];
    const middle = reflected(k, [0, 0, 0]);
    const across = (reflectedAt) => crossing(middle, reflected(k, [-k[1] * reflectedAt, k[0] * reflectedAt, 0]));
    const light = run([laser(LAM, -0.3), part("m", "curvedMirror", 0, 0, 180 - angle, { focal: R / 2 })]).segments;
    assertClose(1 / (bend(light[0].qEnd.h) - bend(light[1].qStart.h)), (across(1e-4) + across(-1e-4)) / 2, 1e-4, angle + "°, across");
    assertClose(1 / (bend(light[0].qEnd.v) - bend(light[1].qStart.v)), crossing(middle, reflected(k, [0, 0, 1e-5])), 1e-4, angle + "°, up and down");
  });
});

test("two cylindrical lenses crossed, and one round lens: thick glass, face by face", () => {
  const radius = 0.1 * (bk7(0.5876) - 1);
  const thick = 1.8e-3 + radius - Math.sqrt(radius ** 2 - 0.0127 ** 2);
  const times = (a, b) => [0, 1].map((i) => [0, 1].map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j]));
  const chain = (steps) => steps.reduce((sofar, step) => times(step, sofar));
  const air = (d) => [[1, d], [0, 1]];
  const face = [[1, 0], [-(N - 1) / radius, 1]];
  const through = (q, m) => {
    const top = { re: m[0][0] * q.re + m[0][1], im: m[0][0] * q.im };
    const low = { re: m[1][0] * q.re + m[1][1], im: m[1][0] * q.im };
    const size = low.re ** 2 + low.im ** 2;
    return { re: (top.re * low.re + top.im * low.im) / size, im: (top.im * low.re - top.re * low.im) / size };
  };
  const glass = air(thick / N);
  const curved = (x) => [air(x + 0.1 - thick / 2), face, glass, air(0.15 - x - thick / 2)];
  const end = (parts) => on(run([laser(LAM, -0.1)].concat(parts, part("card", "screen", 0.15, 0))), "card").sort((a, b) => b.power - a.power)[0];
  const start = run([laser(LAM, -0.1)]).segments[0].qStart;
  const same = (found, m, note) => {
    assertClose(found.re, through(start.h, m).re, 1e-6, note);
    assertClose(found.im, through(start.h, m).im, 1e-6, note);
  };
  const round = end([part("a", "lens", 0, 0, 0, { focal: 0.1 })]);
  same(round.qh, chain(curved(0)), "round, across");
  same(round.qv, chain(curved(0)), "round, up");
  const crossed = end([part("a", "cylinderLens", 0, 0, 0, { focal: 0.1, curved: "across" }), part("b", "cylinderLens", 0.03, 0, 0, { focal: 0.1, curved: "up" })]);
  const less = air(thick / N - thick);                                       // the other lens is a flat plate this way
  same(crossed.qh, chain(curved(0).concat([less])), "the first works across");
  same(crossed.qv, chain([less].concat(curved(0.03))), "the second up and down");
});

// ----- Polarization -----

test("the λ/4 and λ/2 plates at other colours than theirs, by quartz's printed indices", () => {
  // n_o and n_e of crystal quartz, 18 °C (CRC Handbook): to the fifth decimal,
  // so their difference is good to about 0.2 %.
  const quartz = [[404.66, 1.55716, 1.56671], [435.83, 1.55396, 1.56340], [546.07, 1.54617, 1.55535], [589.29, 1.54424, 1.55335], [656.28, 1.54189, 1.55093]];
  const split = (row) => row[2] - row[1];
  const atDesign = split(quartz[3]) + (632.8 - 589.29) / (656.28 - 589.29) * (split(quartz[4]) - split(quartz[3]));
  quartz.forEach((row) => {
    const delay = Math.PI / 2 * split(row) / atDesign * 632.8 / row[0];
    const behind = (kind) => J(on(run([laser(row[0] * 1e-9, -0.3), part("p", "polarizer", -0.2, 0, 0, { theta: 90 * DEG }),
      part("w", kind, 0, 0, 0, { theta: 45 * DEG, design: LAM }), part("card", "screen", 0.2, 0)]), "card")[0]);
    const quarter = behind("quarterWave");
    assertClose(2 * Math.abs(quarter[0][1].im) / (quarter[0][0].re + quarter[1][1].re), Math.sin(delay), 0, "roundness at " + row[0], 5e-3);
    const half = behind("halfWave");
    assertClose(half[1][1].re / (half[0][0].re + half[1][1].re), Math.cos(delay) ** 2, 0, "left upright at " + row[0], 5e-3);
  });
});

test("a ring interferometer with a Faraday rotator: the two ways round turn opposite ways, and light comes out of the dark side", () => {
  const ring = (lam, more) => run([laser(lam, -0.4), part("p", "polarizer", -0.2, 0, 0, { theta: 90 * DEG }), part("cube", "bsCube", 0, 0),
    part("m1", "mirror", 0.3, 0, 135), part("m2", "mirror", 0.3, 0.3, 225), part("m3", "mirror", 0, 0.3, -45), part("side", "meter", 0, -0.2, -90)].concat(more));
  const share = (result) => meter(result, "side") / result.segments.find((s) => Math.abs(s.start.x + 0.2) < 1e-3).power;
  const all = 4 * 0.47 ** 2 * 0.99 ** 3;
  assertClose(share(ring(LAM, [])), 0, 0, "without it the side stays dark", 1e-9);
  const rotator = part("f", "faraday", 0.15, 0, 0, { design: LAM });
  // V ∝ 1/(λ² − (258.2 nm)²), published for its crystal.
  [LAM, 532e-9].forEach((lam) => {
    const turn = 45 * DEG * ((LAM / nm) ** 2 - 258.2 ** 2) / ((lam / nm) ** 2 - 258.2 ** 2);
    assertClose(share(ring(lam, [rotator])), all * Math.sin(turn) ** 2, 1e-6, lam + " m");
  });
});

// ----- Interference -----

test("a glass block in one arm of a Mach–Zehnder, turned a little: the two outputs, every echo in the glass added up", () => {
  const deep = 0.04;
  const k = 2 * Math.PI / LAM;
  const w0 = 0.5e-3;
  const zR = Math.PI * w0 * w0 / LAM;
  const along = 1.2 - 0.0508 + 0.0508 / bk7(0.6328);                        // laser to meter, two cubes of glass on the way
  // One beam's field x beside the axis, z after its waist, in one direction.
  const field = (z, x) => {
    const w = w0 * Math.hypot(1, z / zR);
    return { size: Math.sqrt(Math.sqrt(2 / Math.PI) / w) * Math.exp(-x * x / (w * w)), turn: k * x * x * z / (2 * (z * z + zR * zR)) - Math.atan(z / zR) / 2 };
  };
  function common(a, b, aside) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < 400; i++) {
      const x = -5e-3 + (i + 0.5) * 2.5e-5;
      const one = field(a.z, x - (aside ? a.aside : 0));
      const two = field(b.z, x - (aside ? b.aside : 0));
      re += one.size * two.size * Math.cos(one.turn - two.turn) * 2.5e-5;
      im += one.size * two.size * Math.sin(one.turn - two.turn) * 2.5e-5;
    }
    return { re, im };
  }
  [0, 0.1, 0.2, 0.5, 2].forEach((degrees) => {
    const angle = degrees * DEG;
    const inside = Math.asin(Math.sin(angle) / N);
    const back = ((N - 1) / (N + 1)) ** 2;
    const beams = [{ size: 1, path: 0, z: along, aside: 0 }];
    for (let echo = 0; echo < 2; echo++) {
      beams.push({
        size: (1 - back) * back ** echo,
        path: deep * (N * Math.cos(inside) - Math.cos(angle)) + 2 * echo * N * deep * Math.cos(inside),
        z: along + deep / N - deep + 2 * echo * deep / N,
        aside: deep * Math.sin(angle - inside) / Math.cos(inside) - 2 * echo * deep * Math.tan(inside) * Math.cos(angle)
      });
    }
    let bright = 0;
    let other = 0;
    beams.forEach((a, i) => beams.forEach((b, j) => {
      const across = common(a, b, true);
      const up = common(a, b, false);
      const turn = k * (a.path - b.path);
      const shared = a.size * b.size * 0.47 ** 2 * 0.99 *
        (Math.cos(turn) * (across.re * up.re - across.im * up.im) - Math.sin(turn) * (across.re * up.im + across.im * up.re));
      bright += shared;
      other += (i === 0) === (j === 0) ? shared : -shared;
    }));
    const light = run([laser(LAM, -0.3), part("b1", "bsCube", 0, 0), part("m1", "mirror", 0.3, 0, 135), part("m2", "mirror", 0, 0.3, -45), part("b2", "bsCube", 0.3, 0.3),
      part("block", "glassBlock", 0.15, 0, degrees), part("A", "meter", 0.6, 0.3), part("B", "meter", 0.3, 0.6, 90)]);
    assertClose(meter(light, "A") / light.segments[0].power, bright, 0, degrees + "°, one way out", 4e-3);
    assertClose(meter(light, "B") / light.segments[0].power, other, 0, degrees + "°, the other", 4e-3);
  });
});

test("two partly reflecting mirrors: Airy's formula up to R = 80 %; at 95 % the peak is too low, as written down", () => {
  const passes = (refl, gap) => {
    const light = run([laser(LAM, -0.2), part("a", "partMirror", 0, 0, 0, { refl }), part("b", "partMirror", gap, 0, 180, { refl }), part("m", "meter", 0.1, 0)]);
    return { share: meter(light, "m") / light.segments[0].power, limited: light.flags.limited };
  };
  // The phase of a round is not known beforehand (the waves are curved): found
  // from the brightest gap, then every other gap must fit.
  const gaps = (steps, from, width) => Array.from({ length: steps }, (_, i) => from + i / steps * width);
  [0.5, 0.8].forEach((refl) => {
    const sharp = 4 * refl / (1 - refl) ** 2;
    const airy = (gap, best) => 1 / (1 + sharp * Math.sin(2 * Math.PI * (gap - best) / LAM) ** 2);
    const found = gaps(6, 0.02, LAM / 2).map((gap) => ({ gap, share: passes(refl, gap).share }));
    const wrong = (best) => Math.max(...found.map((one) => Math.abs(one.share - airy(one.gap, best))));
    const least = Math.min(...gaps(2000, 0.02, LAM / 2).map(wrong));
    assert.ok(least < 0.03, "R = " + refl + ": off by " + least);
  });
  // Light is followed for 64 steps, 31 rounds here: (1 − R³¹)² of the peak.
  const near = gaps(6, 0.02 + 0.86 * LAM / 2, 0.03 * LAM / 2).map((gap) => passes(0.95, gap));
  assert.ok(near.every((one) => one.limited), "flagged");
  assertClose(Math.max(...near.map((one) => one.share)), (1 - 0.95 ** 31) ** 2, 0.05);
});

test("a Michelson in lamplight: white light's fringes only at equal arms, sodium's come and go every 0.29 mm of the mirror", () => {
  const side = (source, travel) => meter(run([Object.assign(part("lamp", source.kind, -0.25, 0), { settings: source.settings }), part("i", "iris", -0.1, 0, 0, { diameter: 5e-3 }), part("cube", "bsCube", 0, 0),
    part("m1", "stageMirror", 0.15, 0, 180, { travel }), part("m2", "mirror", 0, 0.15, -90), part("m", "meter", 0, -0.1, -90)]), "m");
  const white = { kind: "lamp", settings: {} };
  const planck = (lam) => 1 / (lam ** 5 * (Math.exp(1.438777e7 / (lam * 2796)) - 1));
  const fringe = (travel) => {
    let sum = 0;
    let all = 0;
    for (let lam = 400.25; lam < 700; lam += 0.5) {
      sum += planck(lam) * Math.cos(4 * Math.PI * travel / (lam * nm));
      all += planck(lam);
    }
    return sum / all;
  };
  const equal = side(white, 0);
  assertClose(2 * side(white, 0.14e-6) / equal - 1, fringe(0.14e-6), 0, "the first dark fringe", 0.04);
  assertClose(fringe(0.14e-6), -0.909, 1e-2);

  const sodium = { kind: "gasLamp", settings: { gas: "sodium" } };
  // Two lines, 2 : 1. In step at first, against each other after λ²/(4Δλ).
  [[0.147e-3, 1 / 3], [0.294e-3, 1]].forEach(([travel, contrast]) => {
    // Four places a quarter of a fringe apart give its height and its mean.
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => side(sodium, travel + i / 4 * 589.2e-9 / 2));
    assertClose(2 * Math.hypot(a - c, b - d) / (a + b + c + d), contrast, 0, travel + " m", 0.03);
  });
});

// ----- Lasers -----

const lampBeside = (power) => part("lamp", "flashlamp", 0, O.pumping.LAMP.nearest, 0, { on: true, power });
const rodOf = (parts) => O.rods.light({ parts, bounds }).rods.rod;

test("a telescope between a laser's mirrors: the light stays together exactly where the matrices say", () => {
  // −50 and +100 mm (thick glass), flat mirrors: |A + D|/2 of a round within 1.
  const red = bk7(0.6943);
  const radius = (focal) => focal * (bk7(0.5876) - 1);
  const thick = 1.8e-3 + radius(0.1) - Math.sqrt(radius(0.1) ** 2 - 0.0127 ** 2);
  const times = (a, b) => [0, 1].map((i) => [0, 1].map((j) => a[i][0] * b[0][j] + a[i][1] * b[1][j]));
  const air = (d) => [[1, d], [0, 1]];
  const lens = (power) => [[1, 0], [-power, 1]];
  const halfTrace = (apart) => {
    const one = [air(0.25 - 0.0375), air(0.075 / 1.7634), air(0.1 - 0.0375 - 1e-3), lens(-(red - 1) / radius(0.05)), air(2e-3 / red),
      air(apart - 1e-3 - thick / 2), air(thick / red), lens((red - 1) / radius(0.1)), air(0.3 - apart - thick / 2)].reduce((sofar, step) => times(step, sofar));
    return one[0][0] * one[1][1] + one[0][1] * one[1][0];                    // there and back
  };
  [0.048, 0.056].forEach((apart) => {
    const rod = rodOf([part("e", "mirror", -0.25, 0), part("rod", "ruby", 0, 0), lampBeside(100e3), part("a", "lens", 0.1, 0, 0, { focal: -0.05 }),
      part("b", "lens", 0.1 + apart, 0, 0, { focal: 0.1, flip: true }), part("o", "partMirror", 0.4, 0, 180, { refl: 0.8 })]);
    if (Math.abs(halfTrace(apart)) < 1) assertClose(rod.loss, 1 - 0.99 * 0.8, 0, apart + " m: only the mirrors take light", 2e-3);
    else assert.ok(rod.loss > 0.6, apart + " m: the light runs apart, " + rod.loss);
  });
});

test("an Nd:YAG laser's output against its mirror: Rigrod's curve, the best near 80 %", () => {
  const sigma = 2.8e-23;
  const tau = 230e-6;
  const area = Math.PI * 9e-6;
  const lifted = 0.12 * 20e3 * 0.9 * 808e-9 / (H * C);                       // ions a second: 12 % of the lamp's 20 kW, 90 % of its photons
  const gain = sigma * tau * lifted / area;
  const full = H * C / 1064e-9 / (sigma * tau) * area;
  const back = 0.99 * 0.996;                                                 // the mirror, and what a Ø6 mm rod's edge takes (Fox and Li)
  const rigrod = (refl) => {
    const both = Math.sqrt(back * refl);
    return full * (1 - refl) * Math.sqrt(back) * (gain + Math.log(both)) / ((Math.sqrt(back) + Math.sqrt(refl)) * (1 - both));
  };
  const out = {};
  [0.8, 0.95].forEach((refl) => {
    const parts = [part("e", "mirror", -0.2, 0), part("rod", "ndYag", 0, 0), lampBeside(20e3), part("o", "partMirror", 0.2, 0, 180, { refl })];
    const light = O.rods.light({ parts, bounds });
    out[refl] = O.trace.run({ parts, bounds, rods: light.forTrace }).segments
      .filter((s) => s.parent >= 0 && s.finish.kind === "leaves" && s.dir.x > 0.99).reduce((sum, s) => sum + s.power, 0);
    assertClose(out[refl], rigrod(refl), 0.06, "R = " + refl);
  });
  assert.ok(out[0.8] > out[0.95] && rigrod(0.8) > rigrod(0.95) && rigrod(0.8) > rigrod(0.6), "more reflection is not more light");
});

test("a polarizer and a λ/4 plate between a laser's mirrors: what comes back through the polarizer, by hand", () => {
  // The plate is a 632.8 nm one: at 1064 nm it is 51.7°, there and back 103.4°.
  const loss = (theta) => rodOf([part("e", "mirror", -0.25, 0), part("rod", "ndYag", 0, 0), lampBeside(100e3), part("p", "polarizer", 0.1, 0, 0, { theta: 90 * DEG }),
    part("q", "quarterWave", 0.2, 0, 0, { theta, design: LAM }), part("o", "partMirror", 0.35, 0, 180, { refl: 0.8 })]).loss;
  const plain = 1 - loss(0);
  assertClose((1 - loss(45 * DEG)) / plain, Math.cos(51.7 * DEG) ** 2, 0.01);
});
