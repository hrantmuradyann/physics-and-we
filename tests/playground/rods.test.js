/* rods.js: the lasers a visitor can build from the media, their pumps and
   mirrors, on whole tables (docs/playground-physics.md §14). */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, deepFreeze } = require("./helpers.js");

const O = loadEngine();
const BOUNDS = O.setups.LIGHT_BOUNDS;
const nm = 1e-9;
const mm = 1e-3;
const RUBY = 694.3 * nm;
const YAG = 1064 * nm;

function part(id, kind, x, settings, angle, y) {
  return { id: id, kind: kind, x: x, y: y || 0, angle: angle || 0, settings: settings };
}
function lamp(power, y, angle) { return part("lamp", "flashlamp", 0, { on: true, power: power }, angle || 0, y || 25 * mm); }
function mirrors(refl, at, tilt) {
  return [part("back", "mirror", -at), part("out", "partMirror", at, { refl: refl }, Math.PI + (tilt || 0))];
}
function light(parts) { return O.rods.light(deepFreeze({ parts: parts, bounds: BOUNDS })); }
function traced(parts) {
  const found = light(parts);
  return { rod: found.rods.rod, result: O.trace.run({ parts: parts, bounds: BOUNDS, rods: found.forTrace }) };
}
function readOn(result, id) {
  return O.detect.meter({ hits: result.hits.filter((hit) => hit.partId === id) }).power;
}
// A rod with a pump laser sent into it through a dichroic mirror.
function endPumped(kind, pump, given) {
  const line = kind === "ruby" ? RUBY : YAG;
  return [
    part("pump", pump, -0.4, { on: true, power: given.power }), part("in", "dichroic", -0.06, { line: line }),
    part("rod", kind, 0, { length: given.length }), part("out", "partMirror", 0.06, { refl: given.refl }, Math.PI)
  ].concat(given.lens ? [part("lens", "lens", -given.lens, { focal: given.lens })] : []);
}

test("ruby and a flashlamp: the laser lab's threshold and power", () => {
  const rod = light([part("rod", "ruby", 0), lamp(100e3)].concat(mirrors(0.8, 0.2))).rods.rod;
  assert.equal(rod.says, "lases");
  assert.equal(rod.pump, "lamp");
  assertClose(rod.light, 12e3, 1e-9);
  assertClose(rod.needs * 100e3, 52560, 0.01);
  assertClose(rod.made, 1517, 0.01);
});

test("the same lamp makes Nd:YAG lase with a hundredth of the light", () => {
  const rod = light([part("rod", "ndYag", 0), lamp(100e3)].concat(mirrors(0.8, 0.2))).rods.rod;
  assert.equal(rod.says, "lases");
  assert.ok(rod.needs < 0.03 && rod.made > 5e3);
});

test("a rod alone is not pumped; a lamp too far away, off or end to end pumps nothing", () => {
  const cavity = [part("rod", "ruby", 0)].concat(mirrors(0.8, 0.2));
  const says = (extra) => light(cavity.concat(extra)).rods.rod;
  assert.equal(says([]).says, "noPump");
  assert.equal(says([lamp(200e3, 0.4)]).says, "noPump");
  assert.equal(says([part("lamp", "flashlamp", 0, { on: false, power: 100e3 }, 0, 25 * mm)]).says, "noPump");
  assert.equal(says([lamp(100e3, 50 * mm)]).says, "weak");
  assert.equal(light([part("rod", "ruby", 0), lamp(200e3)].concat(mirrors(0.1, 0.2, 0.05))).rods.rod.says, "loss", "no lamp makes up for this mirror");
  assert.equal(says([lamp(200e3, 100 * mm)]).says, "weak", "right beside it that lamp would do");
});

test("two lamps, one on each side, add up", () => {
  const cavity = [part("rod", "ruby", 0)].concat(mirrors(0.8, 0.2));
  const one = light(cavity.concat(lamp(30e3))).rods.rod;
  const both = light(cavity.concat(lamp(30e3), Object.assign(lamp(30e3, -25 * mm), { id: "lamp2" }))).rods.rod;
  assert.equal(one.says, "weak");
  assert.equal(both.says, "lases");
  assertClose(both.light, 2 * one.light, 1e-9);
  assert.equal(both.pumps.length, 2);
});

test("808 nm through the dichroic mirror into Nd:YAG: watts of 1064 nm out of the other end", () => {
  const parts = endPumped("ndYag", "pumpDiode", { power: 20, length: 20 * mm, refl: 0.9 });
  const { rod, result } = traced(parts.concat(part("meter", "meter", 0.3)));
  assert.equal(rod.says, "lases");
  assert.equal(rod.pump, "laser");
  assert.ok(rod.takes > 0.99);
  const read = readOn(result, "meter");
  assert.ok(read > 6 && read < 20 * 808 / 1064, "read " + read);
  assert.ok(rod.front.wh <= 0.6 * mm, "as thin as its pump");
  // A quarter of the pump: a little above the threshold; a twentieth: none.
  assert.equal(light(endPumped("ndYag", "pumpDiode", { power: 1, length: 20 * mm, refl: 0.7 })).rods.rod.says, "weak");
});

test("the green laser and ruby: a short rod, and a lens to make the beam thin", () => {
  const says = (given) => light(endPumped("ruby", "pumpGreen", Object.assign({ power: 15, refl: 0.95 }, given))).rods.rod;
  const good = says({ length: 10 * mm, lens: 0.125 });
  assert.equal(good.says, "lases");
  assert.ok(good.made > 1 && good.made < 15);
  assert.notEqual(says({ length: 10 * mm }).says, "lases", "without a lens the beam is too wide");
  const long = says({ length: 75 * mm });
  assert.notEqual(long.says, "lases");
  assert.ok(long.gain < 0, "its far end absorbs");
});

test("the wrong colour goes through, or is taken in without a use", () => {
  const rod = light(endPumped("ruby", "pumpDiode", { power: 20, length: 20 * mm, refl: 0.9 })).rods.rod;
  assert.notEqual(rod.says, "lases");
  assert.ok(rod.takes < 0.01);
});

test("a plain mirror in the pump's way keeps it out", () => {
  const parts = endPumped("ndYag", "pumpDiode", { power: 20, length: 20 * mm, refl: 0.9 });
  parts[1] = part("in", "mirror", -0.06);
  assert.equal(light(parts).rods.rod.says, "noPump");
});

test("the helium-neon tube: milliwatts, only between two very good mirrors", () => {
  const tube = (refl, current, on) => light([part("rod", "heneTube", 0, { on: on !== false, current: current || 5e-3 })].concat(mirrors(refl, 0.18))).rods.rod;
  const good = tube(0.98);
  assert.equal(good.says, "lases");
  assert.equal(good.pump, "current");
  assert.ok(good.made > 1e-4 && good.made < 5e-3, "made " + good.made);
  assert.equal(tube(0.9).says, "loss");
  assert.equal(tube(0.99, 5e-3, false).says, "noPump");
  assert.equal(tube(0.98, 1e-3).says, "weak", "too little current");
  assert.ok(tube(0.98, 10e-3).made < good.made, "too much is worse again");
});

test("a mirror turned a little, or missing, and there is no laser: only a faint thin beam", () => {
  const all = {
    ruby: (cavity) => [part("rod", "ruby", 0), lamp(100e3)].concat(cavity),
    ndYag: (cavity) => [part("rod", "ndYag", 0), lamp(20e3)].concat(cavity),
    heneTube: (cavity) => [part("rod", "heneTube", 0, { on: true, current: 5e-3 })].concat(cavity)
  };
  for (const kind of Object.keys(all)) {
    const good = mirrors(0.98, 0.2);
    const cases = { good: good, turned: mirrors(0.98, 0.2, 0.05), one: good.slice(0, 1), none: [] };
    const seen = {};
    for (const name of Object.keys(cases)) {
      const { rod, result } = traced(all[kind](cases[name]).concat(part("meter", "meter", 0.6)));
      seen[name] = readOn(result, "meter");
      if (name === "good") {
        assert.equal(rod.says, "lases", kind);
        continue;
      }
      assert.notEqual(rod.says, "lases", kind + " " + name);
      assert.equal(rod.front, null);
      assert.ok(rod.glow > 0, kind + " " + name + ": it still glows");
      // The beam it gives out then: thin and nearly straight, with or
      // without the other mirror (the owner's wish, 2026-12-31).
      const first = result.segments.find((segment) => segment.sourceKind === kind + "Glow" && segment.dir.x > 0);
      const w = O.gauss.describe({ q: first.qStart.h, lam: first.lam, m2: first.m2.h, n: 1 });
      assert.ok(w.w < 2 * mm && w.w0 / w.zR < 3e-3, kind + ": thin");
    }
    assert.ok(seen.good > 1e3 * seen.one, kind + ": the laser is far stronger than the glow, " + seen.good + " W and " + seen.one + " W");
  }
});

test("its power grows and falls smoothly with the mirror's share, all the way", () => {
  const made = [];
  for (let refl = 0.1; refl < 0.995; refl += 0.0889) {
    made.push(light([part("rod", "ndYag", 0), lamp(100e3)].concat(mirrors(refl, 0.2))).rods.rod);
  }
  for (let i = 1; i < made.length; i++) {
    assert.equal(made[i].says, "lases");
    const inside = made[i].front.power / made[i - 1].front.power;
    assert.ok(inside > 1 && inside < 12, "the light between the mirrors grows step by step: " + inside);
  }
});

// The owner, 2026-12-31: "now the brightness changes visibly only until 20 %,
// then it looks the same". light.js draws a laser solid from FULL on, so the
// light between the mirrors must not reach it before the slider's end.
test("light.js: with its usual pump, every medium's beam still grows from 80 to 90 % of the mirror's slider", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../js/playground/ui/light.js"), "utf8");
  const text = source.match(/const FULL = Object\.freeze\((\{[\s\S]*?\})\);/)[1];
  const full = new Function("return " + text.replace(/Object\.freeze\(|\)/g, ""))();
  const tables = {
    lamp: { ruby: (refl) => [part("rod", "ruby", 0), lamp(100e3)].concat(mirrors(refl, 0.2)), ndYag: (refl) => [part("rod", "ndYag", 0), lamp(100e3)].concat(mirrors(refl, 0.2)) },
    laser: {
      ruby: (refl) => endPumped("ruby", "pumpGreen", { power: 15, length: 10 * mm, refl: refl, lens: 0.125 }),
      ndYag: (refl) => endPumped("ndYag", "pumpDiode", { power: 20, length: 20 * mm, refl: refl })
    },
    current: { heneTube: (refl) => [part("rod", "heneTube", 0, { on: true, current: 5e-3 })].concat(mirrors(0.9 + refl / 11, 0.18)) }     // 97 and 98 %: under 96 % it does not lase
  };
  for (const pump of Object.keys(tables)) {
    assert.deepEqual(Object.keys(full[pump]).sort(), Object.keys(tables[pump]).sort());
    for (const kind of Object.keys(tables[pump])) {
      const power = (refl) => light(tables[pump][kind](refl)).rods.rod.front.power;
      assert.ok(power(0.8) > 0 && power(0.8) < power(0.9), kind + " with a " + pump);
      assert.ok(power(0.9) < full[pump][kind], kind + " with a " + pump + ": " + power(0.9) + " W at 90 %, solid from " + full[pump][kind]);
    }
  }
});

// The owner, 2026-12-31, a ruby pumped with green light behind a one-way mirror:
// its faint red glow, drawn over the green left over, looked olive, and past a
// mirror of 99 % the red went on alone, though it was far weaker than the green.
test("light.js: beams that run the same way: much stronger light hides a rod's glow, others add up their colours", async () => {
  const nodeModule = require("node:module");
  const { pathToFileURL } = require("node:url");
  const here = (file) => pathToFileURL(require("node:path").join(__dirname, "../..", file)).href;
  // "three" is a name in the page's import map.
  const hooks = nodeModule.registerHooks({
    resolve: (name, context, next) => name === "three" ? { url: here("vendor/three/three.module.js"), shortCircuit: true } : next(name, context)
  });
  const drawing = await import(here("js/playground/ui/light.js"));
  hooks.deregister();
  const beam = (lam) => ({ color: lam > 600 * nm ? "#ff0000" : "#00ff00", band: "visible" });
  globalThis.window = { OpticsEngine: O, LaserUI: { materials: { beam: beam } } };
  const glowsDrawn = (parts) => {
    const { rod, result } = traced(parts);
    assert.notEqual(rod.says, "lases");
    const glow = (kind) => kind === "rubyGlow";
    assert.ok(result.segments.some((one) => glow(one.sourceKind)), "the rod still gives light");
    return drawing.piecesOf(result.segments, {}).filter((piece) => glow(piece.segment.sourceKind)).length;
  };
  try {
    [0.8, 0.99].forEach((refl) => {
      const byGreen = [part("pump", "pumpGreen", -0.4, { on: true, power: 15 }), part("in", "oneWayMirror", -0.1),
        part("rod", "ruby", 0), part("out", "partMirror", 0.125, { refl: refl }, Math.PI)];
      assert.equal(glowsDrawn(byGreen), 0, "only green at " + refl);
    });
    assert.ok(glowsDrawn([part("rod", "ruby", 0), lamp(100e3)]) > 0, "a lamp's rod still shows its glow");
    const apart = [part("pump", "pumpGreen", -0.4, { on: true, power: 15 }), part("rod", "ruby", 0),
      part("turn", "dichroic", 0.2, { line: RUBY }, 0.75 * Math.PI)];
    assert.ok(glowsDrawn(apart) > 0, "sent aside by a dichroic mirror, without the green");
    // A ruby that lases, and the green its short rod leaves over: one colour
    // for both, of red and green light added up, bright and not olive.
    const { rod, result } = traced(endPumped("ruby", "pumpGreen", { power: 15, length: 10 * mm, refl: 0.9, lens: 0.125 }));
    assert.equal(rod.says, "lases");
    const leaving = drawing.piecesOf(result.segments, { rod: "laser" }).filter((piece) => piece.segment.finish.kind === "leaves" && piece.segment.dir.x > 0);
    assert.deepEqual(leaving.map((piece) => piece.segment.sourceKind), ["pumpGreen", "ruby"]);
    leaving.forEach((piece) => {
      const green = piece.colour[1] / piece.colour[0];
      assert.ok(green > 0.1 && green < 0.8, piece.segment.sourceKind + ": red with some green, " + green);
    });
  } finally {
    delete globalThis.window;
  }
});

// The owner, 2026-12-31: "this setup should let red light go out, and keep the
// green pump light inside".
test("the other kind of dichroic mirror, after the output: the laser's light comes out, the pump's goes back", () => {
  const onCard = (extra) => {
    const parts = endPumped("ruby", "pumpGreen", { power: 15, length: 40 * mm, refl: 0.8, lens: 0.2 }).concat(part("card", "screen", 0.3), extra);
    const { rod, result } = traced(parts);
    assert.equal(rod.says, "lases");
    const sum = (kind) => result.hits.filter((hit) => hit.partId === "card" && hit.sourceKind === kind).reduce((all, hit) => all + hit.power, 0);
    return { red: sum("ruby"), green: sum("pumpGreen") };
  };
  const mirror = (settings) => part("last", "dichroic", 0.15, Object.assign({ line: RUBY }, settings), Math.PI);
  const without = onCard([]);
  const kept = onCard([mirror({ passes: "laser" })]);
  assertClose(kept.red, without.red, 0.01, "all of the red");
  assert.ok(without.green > 0.1 && kept.green < 0.06 * without.green, "green " + without.green + " W, then " + kept.green + " W");
  // The kind for the pump's side does the opposite, and is what a table without the setting has.
  const pumps = mirror({});
  const straight = O.trace.run({ parts: [part("g", "green", 0), pumps, part("card", "screen", 0.3)], bounds: BOUNDS });
  assertClose(straight.hits.filter((hit) => hit.partId === "card").reduce((all, hit) => all + hit.power, 0), O.sources.SOURCES.green.power, 0.01);
  assert.throws(() => O.parts.build({ kind: "dichroic", settings: { passes: "both" } }), /passes must be/);
});

// Each echo of the tube's glow was once diffracted at its bore like a laser
// beam: a screen's picture took seconds, for light too weak to see.
test("a glow is no single wave: a screen behind the gas tube shows it without diffraction, and quickly", () => {
  const { result } = traced([part("rod", "heneTube", 0, { on: true, current: 5e-3 })].concat(mirrors(0.98, 0.2), part("card", "screen", 0.35)));
  const hits = result.hits.filter((hit) => hit.partId === "card");
  assert.ok(hits.filter((hit) => hit.sourceKind === "heneTubeGlow" && hit.aperture).length > 10, "echoes that came through the bore");
  const started = performance.now();
  const picture = O.detect.image({ hits: hits, grid: { xMin: -30 * mm, xMax: 30 * mm, nx: 240, zMin: -37 * mm, zMax: 37 * mm, nz: 300 } });
  assert.ok(performance.now() - started < 600, "in " + (performance.now() - started).toFixed(0) + " ms");
  assert.ok(picture.brightest > 0);
});

test("the rod's light is counted once: what leaves is no more than what is made", () => {
  const parts = [part("rod", "ndYag", 0), lamp(100e3)].concat(mirrors(0.8, 0.2), part("card", "screen", 0.5));
  const { rod, result } = traced(parts);
  const out = O.trace.lightOut({ segments: result.segments, id: "rod" });
  assert.ok(out < rod.made && out > 0.8 * rod.made, out + " W of " + rod.made + " W");
});

test("rods of two media do not disturb each other; two of one share the light", () => {
  const two = light([
    part("rod", "ndYag", -0.05, { length: 20 * mm }), part("other", "ndYag", 0.05, { length: 20 * mm }), lamp(100e3)
  ].concat(mirrors(0.8, 0.2)));
  assert.equal(two.rods.rod.says, "lases");
  assert.equal(two.rods.other.says, "lases");
  const mixed = light([part("rod", "ndYag", 0, { length: 20 * mm }), lamp(100e3), part("dark", "ruby", 0.1, { length: 10 * mm })].concat(mirrors(0.8, 0.2)));
  assert.equal(mixed.rods.rod.says, "lases", "infrared light goes through ruby");
  assert.equal(mixed.rods.dark.front, null);
});

test("the ways the light can go round do not depend on the pump: they can be given", () => {
  const parts = [part("rod", "ruby", 0), lamp(100e3)].concat(mirrors(0.8, 0.2));
  const loops = O.lasers.loops({ parts: parts, bounds: BOUNDS });
  const weaker = [part("rod", "ruby", 0), lamp(60e3)].concat(mirrors(0.8, 0.2));
  const given = O.rods.light({ parts: weaker, bounds: BOUNDS, loops: loops }).rods.rod;
  const found = light(weaker).rods.rod;
  assertClose(given.made, found.made, 1e-9);
  assertClose(given.needs, found.needs, 1e-9);
});

test("light from elsewhere through a dark ruby: the HeNe passes, green stops, white light comes out red", () => {
  const share = (kind) => {
    const { result } = traced([part("light", kind, -0.3), part("rod", "ruby", 0), part("card", "screen", 0.6)]);
    const sent = result.segments.filter((s) => s.parent === -1).reduce((sum, s) => sum + s.power, 0);
    return { all: result.hits.reduce((sum, h) => sum + h.power, 0) / sent, hits: result.hits };
  };
  assert.ok(share("hene").all > 0.7, "the HeNe's red");
  assert.ok(share("green").all < 2e-3, "green");
  // The lamp's light that went through the rod, not past it.
  const inside = share("lamp").hits.filter((hit) => hit.aperture && hit.aperture.partId === "rod");
  const power = (from, to) => inside.filter((h) => h.lam >= from * nm && h.lam < to * nm).reduce((sum, h) => sum + h.power, 0);
  assert.ok(power(610, 701) > 20 * power(500, 600), "red over green and yellow");
});

test("ruby's laser light is upright: a polarizer across it stops the laser, one along it does not", () => {
  const says = (theta) => light([part("rod", "ruby", 0), lamp(100e3), part("pol", "polarizer", 0.1, { theta: theta })].concat(mirrors(0.5, 0.2))).rods.rod.says;
  assert.notEqual(says(0), "lases");
  assert.equal(says(Math.PI / 2), "lases");
  const { result } = traced([part("rod", "ruby", 0), lamp(100e3), part("card", "screen", 0.5)].concat(mirrors(0.8, 0.2)));
  const hit = result.hits.find((one) => one.partId === "card" && one.sourceKind !== "rubyGlow");
  assertClose(O.polar.stokes(O.polar.transform(hit.jones, hit.J0))[1] / hit.power, -1, 1e-3);
});

test("the glow runs out of both ends, alone or with one mirror, spreading 2 mrad", () => {
  const { result } = traced([part("rod", "ruby", 0), lamp(100e3)]);
  const ends = result.segments.filter((segment) => segment.parent === -1);
  assert.deepEqual([...ends.map((segment) => Math.round(segment.dir.x))].sort(), [-1, 1]);
  ends.forEach((segment) => {
    const far = O.gauss.describe({ q: segment.qEnd.h, lam: segment.lam, m2: segment.m2.h, n: 1 });
    assertClose(far.w, Math.hypot(1.5 * mm, segment.length * 2e-3), 0.01);
  });
});

test("a table without a laser medium: nothing to do", () => {
  assert.equal(Object.keys(light([part("card", "screen", 0)]).rods).length, 0);
});

test("how a laser's light is polarized: unpolarized where nothing favours a direction, along a polarizer between the mirrors, upright from ruby", () => {
  const degree = (rod) => O.polar.ellipse(rod.front.J).degree;
  // Nd:YAG, and the gas tube without Brewster windows, between plain mirrors.
  for (const kind of ["ndYag", "heneTube"]) {
    const pump = kind === "ndYag" ? [lamp(20e3)] : [];
    const settings = kind === "ndYag" ? {} : { on: true };
    for (const y of [0, 0.3]) {
      const moved = [part("rod", kind, 0, settings)].concat(pump, mirrors(0.98, 0.2)).map((one) => Object.assign({}, one, { y: one.y + y }));
      const rod = light(moved).rods.rod;
      assert.equal(rod.says, "lases", kind);
      assert.ok(degree(rod) < 1e-3, kind + ": " + degree(rod));
      assertClose(O.polar.power(rod.front.J), rod.front.power, 1e-9);
    }
  }
  for (const theta of [0, 30, 90]) {
    const rod = light([part("rod", "ndYag", 0), lamp(20e3), part("pol", "polarizer", 0.1, { theta: theta * Math.PI / 180 })].concat(mirrors(0.5, 0.2))).rods.rod;
    assert.equal(rod.says, "lases");
    const e = O.polar.ellipse(rod.front.J);
    assertClose(e.degree, 1, 1e-6);
    assertClose(Math.abs(Math.cos(e.azimuth - theta * Math.PI / 180)), 1, 1e-6);
  }
  assertClose(degree(light([part("rod", "ruby", 0), lamp(100e3)].concat(mirrors(0.8, 0.2))).rods.rod), 1, 1e-6);
});

test("something pushed into a laser's light from the side: the laser loses more and more, keeps to the free side, and stops only when hardly a gap is left", () => {
  // The rod's radius is 3 mm. edge: where the near edge of the part stands, beside the axis.
  const with_ = (kind, edge, x) => {
    const reach = O.parts.build({ kind: kind, settings: {} }).reach;
    return light([part("rod", "ruby", 0), lamp(200e3), part("x", kind, x || 0.15, {}, 0, reach + edge)].concat(mirrors(0.8, 0.3))).rods.rod;
  };
  const free = light([part("rod", "ruby", 0), lamp(200e3)].concat(mirrors(0.8, 0.3))).rods.rod;
  for (const kind of ["block", "lens"]) {
    assertClose(with_(kind, 5 * mm).loss, free.loss, 1e-6, kind + ": well beside the light it does nothing");
    let before = free.loss;
    for (const edge of [2, 1, 0.1, -0.1, -1, -2]) {
      const rod = with_(kind, edge * mm);
      assert.equal(rod.says, "lases", kind + " at " + edge + " mm");
      assert.ok(rod.loss > before && rod.loss < before + 0.45, kind + " at " + edge + " mm: " + rod.loss + " after " + before);
      assert.ok(rod.front.x < 0 && rod.front.x - rod.front.wh < edge * mm, "its beam is on the free side");
      before = rod.loss;
    }
    assert.notEqual(with_(kind, -3.2 * mm).says, "lases");
  }
  // On the other side of the rod it is the same.
  assertClose(with_("block", 1 * mm, -0.15).loss, with_("block", 1 * mm).loss, 0.02);
});

test("a laser from outside grows in a pumped rod only by what the pump puts in", () => {
  // The infrared laser through an Nd:YAG rod with a lamp beside it. By hand:
  // P2/P1 = e^g, and the ions lifted beyond those that hold g give P2 − P1.
  for (const power of [1e3, 20e3]) {
    for (const sent of [0.1, 2]) {
      const { rod, result } = traced([
        part("laser", "infrared", -0.3, { on: true, power: sent }), part("rod", "ndYag", 0, {}), lamp(power), part("meter", "meter", 0.3, {})
      ]);
      const out = readOn(result, "meter");
      assertClose(out / sent, Math.exp(rod.gain), 0.02, power + " W, " + sent + " W in");
      const most = rod.light * 0.9 * 808 / 1064;             // every lifted ion gives a photon
      const added = most * (1 - rod.gain / rod.unloaded);
      assert.ok(Math.abs(added - (out - sent)) < 0.05 * (out - sent) + 1e-6 * most, "the ions' energy: " + added + " W, the light's " + (out - sent));
    }
  }
  // Strong light lowers the gain, weak light leaves it.
  const gain = (sent) => light([part("laser", "infrared", -0.3, { on: true, power: sent }), part("rod", "ndYag", 0, {}), lamp(20e3)]).rods.rod;
  assert.ok(gain(2).gain < gain(0.1).gain && gain(0.1).gain <= gain(0.1).unloaded);
});
