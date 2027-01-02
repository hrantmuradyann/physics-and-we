/* The ready setups (stage P6): each one traced, its light reaching its
   detectors and showing what the setup is for. Five tables that were ready
   setups until the owner kept four (2026-12-31) are written here, so their
   physics stays checked. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");
const { oldSetup } = require("./old-setups.js");

const O = loadEngine();
const S = O.setups;
const G = O.gauss;

function traced(setup, change) {
  const parts = setup.parts.map((part) => {
    const copy = Object.assign({}, part);
    if (change && change[part.id]) copy.settings = Object.assign({}, part.settings || {}, change[part.id]);
    return copy;
  });
  return O.trace.run({ parts: parts, bounds: S.BOUNDS });
}

// The four lasers with their pumps on, as the page does it. change: settings
// or a new angle for a part, by its id.
const PUMPS = ["flashlamp", "pumpGreen", "pumpDiode", "heneTube"];
function lit(setup, change) {
  const parts = setup.parts.map((one) => {
    const given = Object.assign({}, change && change[one.id]);
    const angle = given.angle === undefined ? one.angle : given.angle;
    delete given.angle;
    const settings = Object.assign({}, one.settings, PUMPS.includes(one.kind) ? { on: true } : {}, given);
    return Object.assign({}, one, { angle: angle, settings: settings });
  });
  const table = { parts: parts, bounds: S.BOUNDS };
  const found = O.rods.light(table);
  return { rods: found.rods, result: O.trace.run(Object.assign({ rods: found.forTrace }, table)) };
}

const hole = S.hole;
const AXIS = hole(0);
const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: angle || 0, settings: settings || {} });
const TABLES = {
  // A λ/2 plate turns the polarization; the cube passes h, reflects v.
  halfWavePbs: { parts: [
    part("laser", "hene", hole(-14), AXIS),
    part("halfWave", "halfWave", hole(-6), AXIS, 0, { theta: 100 * DEG }),
    part("pbs", "pbs", hole(4), AXIS),
    part("meter", "meter", hole(14), AXIS),
    part("meterTurned", "meter", hole(4), hole(10), 90 * DEG)
  ] },
  // Two lenses f₁ + f₂ apart: the beam leaves f₂/f₁ = 4 times wider.
  expander: { parts: [
    part("laser", "hene", hole(-14), AXIS),
    part("lens1", "lens", hole(-10), AXIS, 0, { focal: 0.05 }),
    part("lens2", "lens", hole(0), AXIS, 0, { focal: 0.2 }),
    part("card", "screen", hole(16), AXIS)
  ] },
  // 300 lines/mm: the green's first orders at ±9.18°, 24 mm aside.
  gratingOrders: { parts: [
    part("laser", "green", hole(-8), AXIS),
    part("grating", "grating", hole(0), AXIS),
    part("card", "screen", hole(6), AXIS)
  ] },
  // A 100 µm slit 1 m before the screen: dark fringes λL/b = 6.3 mm apart.
  singleSlit: { parts: [
    part("laser", "hene", hole(-21), AXIS),
    part("slit", "slit", hole(-19), AXIS, 0, { width: 100e-6 }),
    part("card", "screen", hole(21), AXIS)
  ] },
  // A pinhole at the 50 mm lens's focus passes the middle of the beam; the
  // 200 mm lens makes it parallel, 4 times wider.
  pinholeFilter: { parts: [
    part("laser", "hene", hole(-14), AXIS),
    part("lens1", "lens", hole(-10), AXIS, 0, { focal: 0.05 }),
    part("pinhole", "slit", hole(-8), AXIS, 0, { shape: "pinhole", diameter: 50e-6 }),
    part("lens2", "lens", hole(0), AXIS, 0, { focal: 0.2 }),
    part("card", "screen", hole(14), AXIS)
  ] }
};

function on(result, id) {
  return result.hits.filter((hit) => hit.partId === id);
}

function width(hit) {
  return G.describe({ q: hit.qh, lam: hit.lam, m2: hit.m2.h, n: 1 }).w;
}

test("every setup: real parts with ids of their own, its chosen part on the table, light on a detector", () => {
  const words = require("../../data/playground.json").setups.groups.flatMap((group) => group.items.map((item) => item.id));
  assert.deepEqual([...S.LIST.map((setup) => setup.id)].sort(), words.sort(), "the same ids as data/playground.json");
  for (const setup of S.LIST) {
    const ids = setup.parts.map((part) => part.id);
    assert.equal(new Set(ids).size, ids.length, setup.id + ": no id twice");
    for (const part of setup.parts) assert.ok(O.parts.KINDS.includes(part.kind), part.kind);
    if (setup.chosen) assert.ok(ids.includes(setup.chosen), setup.id + " chooses one of its parts");
    // Lasers need their light, which the page works out first; the four are dark until turned on.
    const result = ["lasers", "green"].includes(setup.id) ? lit(setup).result : traced(setup);
    assert.equal(result.flags.truncated, false, setup.id);
    assert.ok(result.hits.length > 0, setup.id + " lights a detector");
    // Nothing but weak ghosts leaves the table.
    let source = 0;
    let leaving = 0;
    result.segments.forEach((s) => {
      if (s.parent === -1) source += s.power;
      if (s.finish.kind === "leaves") leaving += s.power;
    });
    assert.ok(leaving < 0.06 * source, setup.id + ": " + (100 * leaving / source).toFixed(1) + " % leaves the table");
  }
  assert.throws(() => S.LIST.push({}), /not extensible/, "frozen");
  assert.equal(S.byId("nope"), null);
});

test("Malus: the meter reads T·cos²(θ − 90°) of the HeNe; turned to 90° it passes the most", () => {
  const setup = S.byId("malus");
  const reading = (theta) => O.detect.meter({ hits: on(traced(setup, { polarizer: { theta: theta } }), "meter") }).power;
  const tPass = O.parts.polarizerAt(632.8e-9).tPass;
  assertClose(reading(60 * DEG), 5e-3 * tPass * Math.cos(30 * DEG) ** 2, 0.01);
  assert.ok(reading(90 * DEG) > reading(60 * DEG) && reading(60 * DEG) > reading(0));
});

test("λ/2 + polarizing cube: the two meters share the light, 0.95 sin²2t straight on", () => {
  const setup = TABLES.halfWavePbs;
  for (const degrees of [0, 10, 22.5, 45]) {
    const result = traced(setup, { halfWave: { theta: (90 + degrees) * DEG } });
    const straight = O.detect.meter({ hits: on(result, "meter") }).power;
    const turned = O.detect.meter({ hits: on(result, "meterTurned") }).power;
    assertClose(straight + turned, 5e-3, 0.001, "the cube loses nothing");
    const s2 = Math.sin(2 * degrees * DEG) ** 2;
    assertClose(straight, 5e-3 * (0.95 * s2 + 0.0009 * (1 - s2)), 0.02, degrees + "°", 2e-5);
  }
});

test("the beam expander: 4 times wider on the screen than the laser's beam", () => {
  const [hit] = on(traced(TABLES.expander), "card");
  assertClose(width(hit) / 0.405e-3, 4, 0.06);
});

test("the Michelson: both arms on the screen, rings there, one fringe per λ/2 of travel at its middle", () => {
  const setup = S.byId("michelson");
  const result = traced(setup);
  // (A little of the wide beams also goes between the cube and its cage.)
  const hits = on(result, "card").filter((hit) => hit.power > 1e-5);
  assert.equal(hits.length, 2);
  const row = O.detect.image({ hits: hits, grid: { xMin: 0, xMax: 0.025, nx: 500, zMin: -1e-7, zMax: 1e-7, nz: 1 } });
  const values = row.layers[0].irradiance;
  let rings = 0;
  for (let i = 1; i < values.length - 1; i++) if (values[i] > values[i - 1] && values[i] >= values[i + 1]) rings++;
  assert.ok(rings >= 3, rings + " bright rings");
  const middle = (travel) => O.detect.image({
    hits: on(traced(setup, { arm1: { travel: travel } }), "card"),
    grid: { xMin: -1e-5, xMax: 1e-5, nx: 1, zMin: -1e-5, zMax: 1e-5, nz: 1 }
  }).layers[0].irradiance[0];
  assertClose(middle(5e-3 + 316.4e-9), middle(5e-3), 0.01, "λ/2 on: the same");
  assert.ok(Math.abs(middle(5e-3 + 158.2e-9) - middle(5e-3)) > 0.3 * middle(5e-3), "λ/4 on: bright ↔ dark");
});

test("Young's double slit: stripes λL/d = 3.2 mm apart, the fifth missing; closer slits, wider stripes", () => {
  const setup = S.byId("doubleSlit");
  const row = (change) => {
    const hits = on(traced(setup, change), "card");
    const seen = O.detect.image({ hits: hits, grid: { xMin: -0.02, xMax: 0.02, nx: 4000, zMin: -1e-7, zMax: 1e-7, nz: 1 } });
    return { xs: seen.xs, values: seen.layers[0].irradiance };
  };
  const brightestNear = (seen, x, half) => {
    let best = -1;
    seen.xs.forEach((one, i) => { if (Math.abs(one - x) <= half && (best < 0 || seen.values[i] > seen.values[best])) best = i; });
    return { x: seen.xs[best], value: seen.values[best] };
  };
  // Green light, 0.9 m from the slits to the screen.
  const apart = 532e-9 * 0.9 / 150e-6;
  assertClose(apart, 3.19e-3, 0.001);
  const seen = row();
  const middle = brightestNear(seen, 0, 0.3 * apart).value;
  for (const order of [-2, -1, 1, 2]) assertClose(brightestNear(seen, order * apart, 0.3 * apart).x, order * apart, 0.02, "stripe " + order);
  // Slits 0.03 mm wide, a fifth of their distance: one slit's light is dark there.
  assert.ok(brightestNear(seen, 5 * apart, 0.05 * apart).value < 0.005 * middle, "the fifth is missing");
  // As close as the slider goes, 0.1 mm: 4.8 mm.
  const wider = 532e-9 * 0.9 / 100e-6;
  assertClose(brightestNear(row({ slits: { separation: 100e-6 } }), wider, 0.3 * wider).x, wider, 0.04);
});

test("a lens makes an image: twice as large, turned over, and sharp only where 1/f = 1/a + 1/b", () => {
  // f = 100, a = 150, b = 300 mm: size −2, so the upright's middle (1.4 mm to
  // the left) is 2.8 mm to the right, and the top arm is at the bottom.
  const light = (change) => {
    const grid = { xMin: -8e-3, xMax: 8e-3, nx: 80, zMin: -8e-3, zMax: 8e-3, nz: 80 };
    const total = new Array(6400).fill(0);
    O.detect.image({ hits: on(traced(S.byId("lensImage"), change), "card"), grid: grid }).layers
      .forEach((layer) => layer.irradiance.forEach((value, i) => { total[i] += value; }));
    return (x, z) => total[Math.floor((z + 8) / 0.2) * 80 + Math.floor((x + 8) / 0.2)];       // mm
  };
  const sharp = light();
  for (const [x, z] of [[-2.8, 0], [-2.8, 5], [-2.8, -5], [3, -4.8], [1.5, 0]]) {
    assert.ok(sharp(x, z) > 0.7 * sharp(-2.8, 0), "bright at " + x + ", " + z);
  }
  for (const [x, z] of [[2.8, 0.1], [3, 4.8], [1, 2.4], [1, -2.4]]) {
    assert.ok(sharp(x, z) < 0.02 * sharp(-2.8, 0), "dark at " + x + ", " + z);
  }
  // The lens a few holes nearer to the screen: the gap between the arms fills.
  const blurred = light({ lens: { focal: 0.15 } });
  assert.ok(blurred(0.5, -1.5) > 0.3 * blurred(-1, 0), "a wrong focal length blurs it");
});

test("Poisson's spot: a bright dot in the very middle of the ball's shadow, a dark ring round it; a smaller ball, a bigger dot", () => {
  // How bright the card is at x beside the shadow's middle.
  function brightAt(x, diameter) {
    const hits = on(traced(S.byId("poisson"), { ball: { diameter: diameter } }), "card");
    const grid = { xMin: x - 5e-10, xMax: x + 5e-10, nx: 1, zMin: -5e-10, zMax: 5e-10, nz: 1 };
    return O.detect.image({ hits: hits, grid: grid }).layers[0].irradiance[0];
  }
  for (const diameter of [1.5e-3, 1e-3]) {
    const dark = 2.4048 * 632.8e-9 / (Math.PI * diameter);         // J₀'s first zero, the card 1 m behind
    assert.ok(brightAt(dark, diameter) < 0.05 * brightAt(0, diameter), diameter + " m: dark at " + dark);
  }
  assert.ok(brightAt(0.2e-3, 1e-3) > 1.5 * brightAt(0.2e-3, 1.5e-3), "the smaller ball's dot is bigger");
});

test("the prism spectrum: all 31 colours on the screen, violet farthest from red", () => {
  const hits = on(traced(S.byId("prismSpectrum")), "card");
  const main = {};
  hits.forEach((hit) => { if (!main[hit.sample] || main[hit.sample].power < hit.power) main[hit.sample] = hit; });
  assert.equal(Object.keys(main).length, 31);
  const at = (sample) => main[sample].offset;
  assert.ok(Math.abs(at(15)) < 0.012, "the middle of the spectrum near the screen's middle");
  assert.ok(Math.abs(at(0) - at(30)) > 0.02, "spread over more than 2 cm");
  assert.ok(at(0) < at(15) && at(15) < at(30), "in order");
  assert.ok(width(main[15]) < 1e-3, "each colour a sharp image of the slit");
});

test("the gases' fingerprints: each gas its own sharp, separate lines on the screen, violet to red in order", () => {
  const linesOn = (gas) => {
    const hits = on(traced(oldSetup("gases"), { lamp: { gas: gas } }), "card");
    const main = {};
    hits.forEach((hit) => { if (!main[hit.sample] || main[hit.sample].power < hit.power) main[hit.sample] = hit; });
    return Object.values(main).sort((a, b) => a.lam - b.lam);
  };
  for (const gas of Object.keys(O.sources.GASES)) {
    const lines = linesOn(gas);
    assert.equal(lines.length, O.sources.GASES[gas].length, gas + ": every line lands on the screen");
    lines.forEach((hit, i) => {
      assert.ok(Math.abs(hit.offset) < 0.045, gas + ": on the card, not at its edge");
      assert.ok(width(hit) < 5 * 0.505 * 500e-6, gas + ": no wider than the slit's image, f₂/f₁ = 5 times the slit, " + width(hit));
      if (i > 0) assert.ok(hit.offset > lines[i - 1].offset, gas + ": in order");
    });
  }
  // Hydrogen's four are far apart: each gap is many times a line's width.
  const hydrogen = linesOn("hydrogen");
  assert.deepEqual(hydrogen.map((hit) => Math.round(hit.lam * 1e9)), [410, 434, 486, 656]);
  for (let i = 1; i < 4; i++) assert.ok(hydrogen[i].offset - hydrogen[i - 1].offset > 12e-3);
  // As far apart as the prism's angles say: f₂·tan of N-SF11's deviations
  // at 70° (n from its Sellmeier formula: 1.8389 and 1.7760).
  const deviation = (n) => Math.asin(n * Math.sin(60 * DEG - Math.asin(Math.sin(70 * DEG) / n)));
  const spread = 0.5 * Math.tan(deviation(1.8389) - deviation(1.7760));
  assertClose(hydrogen[3].offset - hydrogen[0].offset, spread, 0.02);
});

test("Brewster's angle: both reflections on the side card go out when the plate turns the light level", () => {
  const power = (theta, id) => on(traced(S.byId("brewster"), { plate: { theta: theta } }), id).reduce((sum, hit) => sum + hit.power, 0);
  const sent = 5e-3 * O.parts.polarizerAt(632.8e-9).tPass;
  // At Brewster's angle a face reflects ((n² − 1)/(n² + 1))² = 15.45 % of
  // upright light (n = 1.51509): R from the front, R(1 − R)² from the back.
  const R = 0.1545;
  assertClose(power(0, "side") / sent, R + R * (1 - R) ** 2, 0.02);
  assertClose(power(0, "card") / sent, (1 - R) ** 2, 0.02);
  assert.ok(power(45 * DEG, "side") < 1e-4 * power(0, "side"), "left: " + power(45 * DEG, "side") / power(0, "side"));
  assertClose(power(45 * DEG, "card") / sent, 1, 3e-3, "all of it goes through");
});

test("the grating: orders −1, 0 and +1 on the screen, ±24 mm apart, +1 the strongest", () => {
  const hits = on(traced(TABLES.gratingOrders), "card").sort((a, b) => a.offset - b.offset);
  assert.equal(hits.length, 3);
  assertClose(Math.abs(hits[0].offset), 0.15 * Math.tan(9.18 * DEG), 0.02);
  assertClose(Math.abs(hits[2].offset), 0.15 * Math.tan(9.18 * DEG), 0.02);
  const strongest = hits.reduce((a, b) => (a.power > b.power ? a : b));
  assert.notEqual(strongest, hits[1], "the blazed order is not the middle one");
});

test("the single slit: its first dark fringe 6.3 mm from the middle", () => {
  const hits = on(traced(TABLES.singleSlit), "card");
  const row = O.detect.image({ hits: hits, grid: { xMin: 0, xMax: 0.012, nx: 1200, zMin: -1e-7, zMax: 1e-7, nz: 1 } });
  const values = row.layers[0].irradiance;
  let zero = -1;
  for (let i = 1; i < values.length - 1; i++) if (values[i] <= values[i - 1] && values[i] < values[i + 1]) { zero = i; break; }
  assertClose(row.xs[zero], 632.8e-9 * 1.0 / 100e-6, 0.01);
});

test("the pinhole filter: most of the light through, 4 times wider and parallel on the screen", () => {
  const [hit] = on(traced(TABLES.pinholeFilter), "card");
  assert.ok(hit.power > 0.8 * 5e-3, "86 % through the 50 µm hole");
  const seen = G.describe({ q: hit.qh, lam: hit.lam, m2: 1, n: 1 });
  assert.ok(seen.w > 2e-3 && seen.w < 3e-3, "about 2.4 mm");
  assert.ok(Math.abs(seen.curvature) < 0.2, "nearly parallel");
});

test("BB84: plates set alike, the same detector nearly always clicks; set unlike, either, half and half", () => {
  const setup = S.byId("bb84");
  const chances = (first, second) => {
    const result = traced(setup, { plate1: { theta: first * DEG }, plate2: { theta: second * DEG } });
    return ["detector1", "detector2"].map((id) => {
      const seen = O.detect.counter({ hits: on(result, id) });
      return seen.chances.length ? seen.chances[0].chance : 0;
    });
  };
  // The first plate at θ turns the horizontal photon to 2θ.
  for (const [first, second, straight] of [[0, 0, true], [45, 0, false], [22.5, 22.5, true], [67.5, 22.5, false]]) {
    const [one, two] = chances(first, second);
    assertClose(one + two, 1, 0.005, first + "° and " + second + "°: every photon clicks one");
    assert.ok((straight ? one : two) > 0.94, first + "° and " + second + "°: " + one.toFixed(3) + " / " + two.toFixed(3));
  }
  for (const [first, second] of [[22.5, 0], [67.5, 0], [0, 22.5], [45, 22.5]]) {
    const [one, two] = chances(first, second);
    assert.ok(Math.abs(one - 0.5) < 0.03 && Math.abs(two - 0.5) < 0.03, first + "° and " + second + "°: " + one.toFixed(3) + " / " + two.toFixed(3));
  }
});

// The owner, 2026-12-31: "4 different on 1 board, ruby with flash, ruby with
// pump, HeNe, Nd:YAG, side by side".
test("the four lasers: dark at first; turned on, each lases by its own pump and lights its own detector", () => {
  const setup = S.byId("lasers");
  assert.equal(traced(setup).segments.length, 0, "no light before a pump is turned on");
  const dark = O.rods.light({ parts: setup.parts, bounds: S.BOUNDS }).rods;
  const own = { ruby: ["lamp", "card"], greenRuby: ["green", "greenCard"], gas: ["gas", "gasCard"], yag: ["diode", "yagMeter"] };
  assert.deepEqual(Object.keys(dark).sort(), Object.keys(own).sort());
  Object.keys(own).forEach((id) => assert.equal(dark[id].says, "noPump", id));

  const { rods, result } = lit(setup);
  Object.keys(own).forEach((id) => {
    const [pump, detector] = own[id];
    assert.equal(rods[id].says, "lases", id);
    assert.deepEqual([...rods[id].pumps.map((one) => one.id)], [pump], id + ": no other row's pump reaches it");
    let all = 0;
    let made = 0;
    on(result, detector).forEach((hit) => {
      all += hit.power;
      if (hit.sourceKind === setup.parts.find((one) => one.id === id).kind) made += hit.power;
    });
    assert.ok(made > 0.98 * all, detector + ": its laser's light, next to none of the pump's: " + made + " of " + all + " W");
  });
  let onScreen = 0;
  on(result, "card").forEach((hit) => { onScreen += hit.power; });
  assert.ok(onScreen > 0.9 * rods.ruby.made, "nearly all of the first ruby's light reaches its screen");
  assertClose(O.detect.meter({ hits: on(result, "yagMeter") }).power, 11, 0.1);
});

test("the four lasers: a weak lamp, or a mirror turned a little, ends one and leaves the others", () => {
  const setup = S.byId("lasers");
  const lasing = (change) => { const rods = lit(setup, change).rods; return Object.keys(rods).filter((id) => rods[id].says === "lases").sort(); };
  assert.deepEqual(lasing({ lamp: { power: 50e3 } }), ["gas", "greenRuby", "yag"]);
  // Its "try" line: one degree is enough.
  const mirrors = { ruby: "mirror", greenRuby: "greenOutput", gas: "gasMirror", yag: "yagOutput" };
  Object.keys(mirrors).forEach((id) => {
    const angle = setup.parts.find((one) => one.id === mirrors[id]).angle + 1 * DEG;
    assert.deepEqual(lasing({ [mirrors[id]]: { angle: angle } }), Object.keys(mirrors).filter((other) => other !== id).sort(), mirrors[id] + " turned");
  });
});

// The owner's wish (2026-12-30): the light runs on past the parts, to the
// edge of the whole table top the scene draws (10 × 6 m), not the parts' area.
test("the light runs to the table top's edge: LIGHT_BOUNDS, used by the page, the scene's table size", () => {
  const B = S.BOUNDS;
  const L = S.LIGHT_BOUNDS;
  assert.ok(L.xMin < B.xMin && L.xMax > B.xMax && L.yMin < B.yMin && L.yMax > B.yMax, "it holds the parts' area");
  const free = O.trace.run({ parts: [{ id: "laser", kind: "hene", x: 0, y: 0, angle: 0 }], bounds: L });
  assert.equal(free.segments[0].end.x, L.xMax, "a free beam runs to the edge");
  const fs = require("node:fs");
  const path = require("node:path");
  const read = (file) => fs.readFileSync(path.join(__dirname, "..", "..", file), "utf8");
  const page = read("js/playground/page.js");
  assert.equal((page.match(/bounds: E\.setups\.LIGHT_BOUNDS/g) || []).length, 1, "page.js traces on the whole table");
  assert.match(read("js/playground/table.js"), /bounds: E\.setups\.LIGHT_BOUNDS/, "and a kept table or a link is checked on it");
  assert.ok(!/bounds: E\.setups\.BOUNDS/.test(page), "never on the parts' area alone");
  const table = read("js/playground/ui/scene.js").match(/export const TABLE = Object\.freeze\(\{\s*length: ([\d.]+),\s*width: ([\d.]+)/);
  assert.equal(Number(table[1]), L.xMax - L.xMin, "as long as the table top");
  assert.equal(Number(table[2]), L.yMax - L.yMin, "as wide as the table top");
});

// The owner (2026-12-31): two crossed polarizers must look dark. The
// engine passes tPass·tBlock of the light, as real ones do; light.js draws
// nothing under LEFT_OVER.none of a source's power.
test("crossed polarizers: less light through than the board draws, Malus's 60° well above it", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const light = fs.readFileSync(path.join(__dirname, "..", "..", "js/playground/ui/light.js"), "utf8");
  const none = Number(/LEFT_OVER = Object\.freeze\(\{ none: ([\de.-]+), full: ([\de.-]+) \}\)/.exec(light)[1]);
  const through = (a, b) => {
    const result = O.trace.run({ parts: [
      part("laser", "hene", hole(-14), AXIS),
      part("p1", "polarizer", hole(-4), AXIS, 0, { theta: a * DEG }),
      part("p2", "polarizer", hole(4), AXIS, 0, { theta: b * DEG })
    ], bounds: S.LIGHT_BOUNDS });
    const last = result.segments.filter((s) => s.finish.kind === "leaves");
    return last.reduce((sum, s) => sum + s.power, 0) / 5e-3;
  };
  for (const [a, b] of [[0, 90], [90, 0], [45, 135], [30, 120]]) {
    assert.ok(through(a, b) < 0.5 * none, a + "° and " + b + "°: " + through(a, b).toExponential(1) + " of the laser");
  }
  assert.ok(through(90, 60) > 100 * none, "Malus at 30° between them shows");
});
