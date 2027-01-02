/* The marks that show a beam's polarization (js/playground/ui/arrows.js) and
   the label on a clicked beam (js/playground/ui/beam-pick.js).

   The expected figures are worked out here by hand, in space: the field's two
   parts along h = ẑ × k̂ and v = ẑ (docs/playground-physics.md §0), and the
   textbook rules for a λ/2 plate, a λ/4 plate and a metal mirror. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const nodeModule = require("node:module");
const { pathToFileURL } = require("node:url");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const ROOT = path.join(__dirname, "..", "..");
const O = loadEngine();
const mm = 1e-3;
let arrows;
let light;
let pick;

test.before(async () => {
  const here = (file) => pathToFileURL(path.join(ROOT, file)).href;
  // "three" is a name in the page's import map.
  const hooks = nodeModule.registerHooks({
    resolve: (name, context, next) => name === "three" ? { url: here("vendor/three/three.module.js"), shortCircuit: true } : next(name, context)
  });
  arrows = await import(here("js/playground/ui/arrows.js"));
  light = await import(here("js/playground/ui/light.js"));
  pick = await import(here("js/playground/ui/beam-pick.js"));
  hooks.deregister();
  globalThis.window = { OpticsEngine: O };
});
test.after(() => { delete globalThis.window; });

// ----- Vectors in space, [x, y, z up] -----

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a) => Math.sqrt(dot(a, a));
const UP = [0, 0, 1];
const way = (angle) => ({ x: Math.cos(angle), y: Math.sin(angle) });
const inSpace = (dir) => [dir.x, dir.y, 0];
// The field (h, v) of light going along dir, in space.
const field = (dir, h, v) => {
  const across = cross(UP, inSpace(dir));
  return [0, 1, 2].map((i) => h * across[i] + v * UP[i]);
};

// The mark is one arrow along `expected`, both ways.
function assertArrow(strokes, expected, message) {
  assert.equal(strokes.length, 1, message);
  assert.equal(strokes[0].closed, false, message);
  assert.equal(strokes[0].heads.length, 2, message);
  const [tail, tip] = strokes[0].points;
  const cos = dot(tip, expected) / size(tip) / size(expected);
  assertClose(Math.abs(cos), 1, 1e-3, message + ": its direction");
  assertClose(size(tip), 1, 1e-6, message + ": its length");
  assertClose(size([0, 1, 2].map((i) => tip[i] + tail[i])), 0, 1e-9, message + ": its middle on the beam", 1e-9);
}

// The sense a mark turns in, about an axis in space: +1 counterclockwise for
// someone the axis points at. Its heads must point the same way.
function sense(stroke, axis) {
  const senses = stroke.points.map((point, i) => Math.sign(dot(cross(point, stroke.points[(i + 1) % stroke.points.length]), axis)));
  assert.ok(senses.every((one) => one === senses[0]), "it turns one way all round");
  assert.equal(stroke.heads.length, 2);
  for (const head of stroke.heads) assert.equal(Math.sign(dot(cross(head.at, head.along), axis)), senses[0], "a head points the way the field turns");
  return senses[0];
}

const coherent = (h, hi, v, vi) => O.polar.fromField([{ re: h, im: hi }, { re: v, im: vi }]);

test("a mark stands across the beam, along the field: every direction on the table", () => {
  const half = Math.SQRT1_2;
  for (let degrees = 0; degrees < 360; degrees += 30) {
    const dir = way(degrees * DEG);
    const name = degrees + "°";
    assertArrow(arrows.figureOf(coherent(1, 0, 0, 0), dir), field(dir, 1, 0), name + ", horizontal");
    assertArrow(arrows.figureOf(coherent(0, 0, 1, 0), dir), UP, name + ", vertical");
    assertArrow(arrows.figureOf(coherent(half, 0, half, 0), dir), field(dir, 1, 1), name + ", 45°");
    assertArrow(arrows.figureOf(coherent(half, 0, -half, 0), dir), field(dir, 1, -1), name + ", −45°");
    // E_v a quarter period behind E_h, with e^(−iωt): h first, then v, which
    // is counterclockwise for someone looking into the beam.
    for (const [vi, expected] of [[half, 1], [-half, -1]]) {
      const [circle, ...others] = arrows.figureOf(coherent(half, 0, 0, vi), dir);
      assert.equal(others.length, 0);
      for (const point of circle.points) {
        assertClose(size(point), half, 1e-9, name + ": round, and its field the same in all as the arrow's");
        assertClose(dot(point, inSpace(dir)), 0, 1, name + ": across the beam", 1e-12);
      }
      assert.equal(sense(circle, inSpace(dir)), expected, name + ": the turning sense");
    }
  }
  // Two directions written out: light going along x has h = +y; along −y, h = +x.
  assertArrow(arrows.figureOf(coherent(half, 0, half, 0), { x: 1, y: 0 }), [0, 1, 1], "along x");
  assertArrow(arrows.figureOf(coherent(half, 0, half, 0), { x: 0, y: -1 }), [1, 0, 1], "along −y");
});

test("an ellipse: its long axis and its shape", () => {
  // Long axis at 30° from h, axes 2:1, counterclockwise.
  const c = Math.cos(30 * DEG);
  const s = Math.sin(30 * DEG);
  const a = 2 / Math.sqrt(5);
  const b = 1 / Math.sqrt(5);
  const dir = way(70 * DEG);
  const [ellipse] = arrows.figureOf(coherent(a * c, -b * s, a * s, b * c), dir);
  const sizes = ellipse.points.map(size);
  assertClose(Math.max(...sizes), a, 1e-9, "the long half axis");
  assertClose(Math.min(...sizes), b, 1e-9, "the short one");
  const longest = ellipse.points[sizes.indexOf(Math.max(...sizes))];
  assertClose(Math.abs(dot(longest, field(dir, c, s))), a, 1e-9, "along 30°");
  assert.equal(sense(ellipse, inSpace(dir)), 1);
});

test("unpolarized light is a star alike every way; partly polarized, the two together", () => {
  const I = (h, v) => [[{ re: h, im: 0 }, { re: 0, im: 0 }], [{ re: 0, im: 0 }, { re: v, im: 0 }]];
  const star = arrows.figureOf(I(0.5, 0.5), way(1));
  assert.equal(star.length, 4);
  for (const stroke of star) assertClose(size(stroke.points[1]), Math.SQRT1_2, 1e-9, "half of the power along every direction");
  // 80 % along h, 20 % along v: 60 % of it polarized, along h.
  const partly = arrows.figureOf(I(0.8, 0.2), way(1));
  assert.equal(partly.length, 5);
  for (const stroke of partly.slice(0, 4)) assertClose(size(stroke.points[1]), Math.sqrt(0.2), 1e-9);
  const arrow = partly[4].points[1];
  assertClose(size(arrow), Math.sqrt(0.6), 1e-9);
  assertClose(Math.abs(dot(arrow, field(way(1), 1, 0))), Math.sqrt(0.6), 1e-9, "along h");
});

// ----- On a table -----

const part = (id, kind, x, y, angle, settings) => ({ id, kind, x, y, angle: angle || 0, settings: settings || {} });
// As page.js's lightOf and scene.js: the light added up, then the pieces drawn.
function piecesOn(parts) {
  const lit = O.rods.light({ parts, bounds: O.setups.LIGHT_BOUNDS });
  const segments = O.trace.run({ parts, bounds: O.setups.LIGHT_BOUNDS, rods: lit.forTrace }).segments;
  const pumps = {};
  for (const id of Object.keys(lit.rods)) pumps[id] = lit.rods[id].pump;
  const added = O.detect.beams({ segments }).map((beam) => Object.assign({}, segments[beam.index], { index: beam.index, power: beam.power, J: beam.J }));
  return light.piecesOf(added, pumps);
}
const strongestInto = (pieces, id) => pieces.filter((one) => one.segment.finish.partId === id && one.segment.medium === "air")
  .sort((a, b) => b.power - a.power)[0].segment;

test("through a λ/2 and a λ/4 plate and off a mirror, for a laser turned every way: as worked out by hand", () => {
  for (let degrees = 0; degrees < 360; degrees += 45) {
    const turn = degrees * DEG;
    const dir = way(turn);
    // Along the laser's own line: a part `along` m from its front.
    const on = (id, kind, along, angle, settings) => part(id, kind, along * dir.x, along * dir.y, turn + angle, settings);
    const laser = on("laser", "hene", 0, 0);
    // A laser aimed at a mirror turned by 45°: its light goes off to the left (+90°) or comes straight back.
    const arriving = (parts, id) => {
      const segment = strongestInto(piecesOn(parts), id);
      return { dir: segment.dir, mark: arrows.figureOf(segment.J, segment.dir) };
    };
    // Vertical light, 90°, through a λ/2 plate with its axis at θ: 2θ − 90°.
    for (const [theta, out] of [[45, 0], [67.5, 45], [90, 90], [112.5, 135]]) {
      const found = arriving([laser, on("plate", "halfWave", 0.1, 0, { theta: theta * DEG }), on("card", "screen", 0.2, 0)], "card");
      assertArrow(found.mark, field(dir, Math.cos(out * DEG), Math.sin(out * DEG)), "λ/2 at " + theta + "°, the laser at " + degrees + "°");
    }
    // Through a λ/4 plate with its fast axis at 45°: E is half along it, half
    // across it (towards 135°), which comes out a quarter period late: from
    // the axis towards 135°, counterclockwise. At 135°, the other way round.
    for (const [theta, expected] of [[45, 1], [135, -1]]) {
      const plate = on("plate", "quarterWave", 0.1, 0, { theta: theta * DEG });
      const into = arriving([laser, plate, on("card", "screen", 0.2, 0)], "card");
      assert.equal(into.mark.length, 1);
      assert.equal(sense(into.mark[0], inSpace(dir)), expected, "λ/4 at " + theta + "°");
      // A mirror turned by 45° sends it off to the side. At a metal the field
      // along the surface turns over, the one into it stays: E′ = −E + 2(E·n)n.
      // So h and v keep their phases, and about the new beam it turns the other way.
      const turned = [laser, plate, on("mirror", "mirror", 0.2, 135 * DEG), part("card", "screen", 0.2 * dir.x - 0.1 * dir.y, 0.2 * dir.y + 0.1 * dir.x, turn + 90 * DEG)];
      const off = arriving(turned, "card");
      assertClose(off.dir.x * dir.x + off.dir.y * dir.y, 0, 1, "off to the side", 1e-9);
      assert.equal(sense(off.mark[0], inSpace(off.dir)), -expected, "after the mirror, about the new beam");
    }
    // 45° light off that mirror: E′ by the same rule.
    const plate = on("plate", "halfWave", 0.1, 0, { theta: 67.5 * DEG });
    const E = field(dir, 1, 1);
    const normal = [-(dir.x + dir.y), dir.x - dir.y, 0].map((one) => one * Math.SQRT1_2);
    const mirrored = [0, 1, 2].map((i) => -E[i] + 2 * dot(E, normal) * normal[i]);
    const off = arriving([laser, plate, on("mirror", "mirror", 0.2, 135 * DEG), part("card", "screen", 0.2 * dir.x - 0.1 * dir.y, 0.2 * dir.y + 0.1 * dir.x, turn + 90 * DEG)], "card");
    assertClose(dot(mirrored, inSpace(off.dir)), 0, 1, "the hand-made field is across the new beam", 1e-9);
    assertArrow(off.mark, mirrored, "45° light off a mirror, the laser at " + degrees + "°");
  }
});

test("straight back from a mirror: the field swings along the same line, and turns the same way, in space", () => {
  const back = (theta, plate) => {
    const pieces = piecesOn([part("laser", "hene", 0, 0), part("plate", plate, 0.1, 0, 0, { theta: theta * DEG }), part("mirror", "mirror", 0.3, 0, 180 * DEG)]);
    const going = pieces.find((one) => one.segment.finish.partId === "mirror" && one.segment.dir.x > 0).segment;
    const coming = pieces.find((one) => one.segment.medium === "air" && one.segment.dir.x < 0 && Math.abs(one.segment.start.x - 0.3) < 1 * mm).segment;
    return [going, coming].map((one) => arrows.figureOf(one.J, one.dir));
  };
  const [going, coming] = back(67.5, "halfWave");
  assertArrow(going, [0, 1, 1], "there");
  assertArrow(coming, [0, 1, 1], "and back");
  const turns = back(45, "quarterWave").map((mark) => sense(mark[0], [1, 0, 0]));
  assert.deepEqual(turns, [1, 1], "about the same axis in space");
});

test("where the marks go: along every beam that shows, in the air, never too many", () => {
  for (const setup of O.setups.LIST) {
    const parts = setup.parts.map((one) => Object.assign({}, one, { settings: Object.assign({}, one.settings, "on" in (O.parts.DEFAULTS[one.kind] || {}) ? { on: true } : {}) }));
    const pieces = piecesOn(parts);
    const places = arrows.placesOf(pieces);
    assert.ok(places.length > 5 && places.length < 600, setup.id + ": " + places.length + " marks");
    for (const place of places) {
      assert.ok(pieces.some((one) => {
        const at = (place.x - one.segment.start.x) * one.segment.dir.x + (place.y - one.segment.start.y) * one.segment.dir.y;
        const off = (place.x - one.segment.start.x) * one.segment.dir.y - (place.y - one.segment.start.y) * one.segment.dir.x;
        return one.segment.medium === "air" && Math.abs(off) < 1e-6 && at > 0 && at < one.segment.length;
      }), setup.id + ": a mark on a beam in the air");
    }
  }
  // Crossed polarizers: the light left behind the second does not show, so no marks.
  const crossed = arrows.placesOf(piecesOn([part("laser", "hene", 0, 0), part("one", "polarizer", 0.2, 0, 0, { theta: 90 * DEG }), part("two", "polarizer", 0.4, 0, 0, { theta: 0 }), part("card", "screen", 0.6, 0)]));
  assert.ok(crossed.some((place) => place.x > 0.2 && place.x < 0.4));
  assert.ok(!crossed.some((place) => place.x > 0.41));
  // A beam and its reflection with another polarization (λ/4, there and
  // back: vertical light comes back horizontal) show theirs in turn.
  const both = arrows.placesOf(piecesOn([part("laser", "hene", 0, 0), part("plate", "quarterWave", 0.5, 0, 0, { theta: 45 * DEG }), part("mirror", "mirror", 0.6, 0, 180 * DEG)]))
    .filter((place) => place.x < 0.49);
  const upright = (place) => Math.abs(arrows.figureOf(place.J, place.dir)[0].points[1][2]) > 0.9;
  assert.ok(both.filter((place) => place.dir.x > 0 && upright(place)).length >= 8);
  assert.ok(both.filter((place) => place.dir.x < 0 && !upright(place)).length >= 8);
});

// ----- A beam clicked -----

const HEIGHT = 0.1;
const fromAbove = (x, y) => ({ origin: [x, y, 1.5], toward: [0, 0, -1] });
const clicked = (pieces, sight, slack) => pick.beamAt(Object.assign({ pieces, perPixel: () => 1 * mm, slack: slack === undefined ? 6 : slack }, sight));

test("a click reads the beam under it, or a few pixels beside it, at the place clicked", () => {
  const pieces = piecesOn([part("laser", "hene", 0, 0), part("card", "screen", 1.2, 0)]);
  assert.equal(clicked(pieces, fromAbove(0.5, 30 * mm)), null, "30 pixels off");
  assert.equal(clicked(pieces, fromAbove(-0.5, 0)), null, "behind the laser");
  assert.equal(clicked(pieces, fromAbove(0.5, 12 * mm)), null);
  assert.ok(clicked(pieces, fromAbove(0.5, 12 * mm), 14), "a finger has more room");
  // w(z) = w₀·√(1 + (z/z_R)²), z_R = πw₀²/λ; the card says 2w.
  const w0 = 0.405 * mm;
  const zR = Math.PI * w0 * w0 / 632.8e-9;
  for (const x of [0.1, 0.5, zR, 1.1]) {
    const found = clicked(pieces, fromAbove(x, 4 * mm));
    assertClose(found.point.x, x, 1e-9);
    assertClose(found.point.y, 0, 1, "on the beam itself", 1e-9);
    const read = pick.readBeam(pieces, found);
    assertClose(read.width, 2 * w0 * Math.sqrt(1 + (x / zR) ** 2), 1e-6, "the width at " + x + " m");
    assertClose(read.power, 5e-3, 1e-9);
    assert.equal(read.from, 632.8e-9);
    assert.equal(read.to, 632.8e-9);
    assert.equal(read.white, false);
    assert.equal(read.others, 0);
    assert.equal(O.polar.named(read.J).shape, "linear");
  }
  // From the side, 45° down, across the beam: it is 0.1 m above the table, so the
  // line of sight to (0.5, 0) at its height meets the table 0.1 m farther on.
  const slanted = { origin: [0.5, -1, HEIGHT + 1], toward: [0, Math.SQRT1_2, -Math.SQRT1_2] };
  assertClose(clicked(pieces, slanted).point.x, 0.5, 1e-9);
  // And along it, from behind and above.
  const along = { origin: [-0.5, 0, HEIGHT + 1], toward: [Math.SQRT1_2, 0, -Math.SQRT1_2] };
  assertClose(clicked(pieces, along).point.x, 0.5, 1e-9);
});

test("where beams overlap the strongest is read, the others counted; white light, one colour, photons", () => {
  // Half comes straight back from a partly reflecting mirror, along the same line.
  const two = piecesOn([part("laser", "hene", 0, 0), part("half", "partMirror", 0.5, 0, 180 * DEG, { refl: 0.5 }), part("card", "screen", 0.8, 0)]);
  const there = pick.readBeam(two, clicked(two, fromAbove(0.25, 0)));
  assertClose(there.power, 5e-3, 1e-9, "the light going there, not the half coming back");
  assert.ok(there.others >= 1);
  assertClose(pick.readBeam(two, clicked(two, fromAbove(0.65, 0))).power, 2.5e-3, 0.02, "past it, half");

  // A Michelson: between the laser and its lens the light coming back is wide,
  // the laser's own beam thin. A click in the wide light beside the thin beam
  // reads the thin one, whose middle the label's ring is on.
  const michelson = piecesOn(O.setups.byId("michelson").parts);
  const gap = O.setups.hole(-8) - 0.01;
  const inside = pick.readBeam(michelson, clicked(michelson, fromAbove(gap, O.setups.hole(0) + 9 * mm), 2));
  assertClose(inside.power, 5e-3, 1e-9);
  assert.ok(inside.width < 1 * mm && inside.others >= 1);

  const prism = O.setups.byId("prismSpectrum").parts;
  const pieces = piecesOn(prism);
  const before = pick.readBeam(pieces, clicked(pieces, fromAbove(-0.2, O.setups.hole(0))));
  assert.equal(before.white, true);
  assert.equal(O.polar.named(before.J).shape, "unpolarized");
  const intoCard = pieces.filter((one) => one.segment.finish.partId === "card");
  const after = pick.readBeam(pieces, { piece: intoCard[0], z: 0.1, point: { x: 9, y: 9 } });
  assert.equal(after.white, false);
  assert.ok(after.to - after.from < 60e-9, "a narrow band of the spectrum");

  const photons = piecesOn(O.setups.byId("bb84").parts);
  const way = pick.readBeam(photons, clicked(photons, fromAbove(0, O.setups.hole(0))));
  assert.equal(way.sourceKind, "photonSource");
  assertClose(way.power / O.sources.SOURCES.photonSource.power, 1, 0.02, "nearly every photon goes this way");
});

test("the page: the switch and the label, green, and a word for every colour", () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
  const html = read("sections/playground.html");
  assert.match(html, /<button class="playground-tool playground-new" type="button" data-playground-polarization [^>]*aria-pressed="false">/);
  const page = read("js/playground/page.js");
  assert.match(page, /var showPolarization = false;/, "off at first");
  assert.match(page, /function schedule\(quick\) \{\s*if \(build\) hideBeam\(build\);/, "a change of the table takes the label away");
  assert.match(page, /key\.key === "Escape"\) \{\s*hideBeam\(current\)/);
  const words = JSON.parse(read("data/playground.json")).readouts;
  const names = Array.from(page.slice(page.indexOf("var COLOUR_NAMES")).split("];")[0].matchAll(/name: "(\w+)"/g), (m) => m[1]);
  assert.equal(names.length, 6);
  for (const name of names) for (const lang of ["hy", "en"]) assert.ok(words[name][lang].trim(), name);
  assert.ok(words.othersHere.hy.includes("{count}") && words.othersHere.en.includes("{count}"));
  for (const lang of ["hy", "en"]) assert.ok(words.mixture[lang].includes("{from}") && words.mixture[lang].includes("{to}"));
});

test("lights off: the beams glow as strongly as they show, and nothing but the look changes", () => {
  const pieces = (od) => piecesOn([part("laser", "hene", 0, 0), part("nd", "nd", 0.2, 0, 0, { od }), part("card", "screen", 0.6, 0)]);
  const segments = pieces(2).map((one) => one.segment);
  const drawn = light.createLight();
  const before = JSON.stringify(segments);
  drawn.show(segments, {});
  const [glow, halo, core] = drawn.group.children;
  assert.equal(drawn.group.children.length, 3);
  assert.equal(glow.visible, false, "no glow with the lights on");
  assert.ok(halo.visible && core.visible);
  drawn.setDark(1);
  assert.equal(glow.visible, true);
  assert.ok(glow.renderOrder < halo.renderOrder && halo.renderOrder < core.renderOrder, "the glow lies under the beam");
  // Past the filter the light is 100 times weaker: the glow takes the same strength as the beam there.
  const tint = glow.geometry.getAttribute("tint");
  const place = glow.geometry.getAttribute("position");
  const strongest = (from, to) => {
    let most = 0;
    for (let i = 0; i < tint.count; i += 1) if (place.getX(i) > from && place.getX(i) < to) most = Math.max(most, tint.getW(i));
    return most;
  };
  assert.ok(strongest(0.3, 0.5) < 0.8 * strongest(0, 0.15), "a weak beam glows less");
  drawn.show(segments, {});
  assert.equal(drawn.group.children[0].visible, true, "and after the next trace");
  drawn.setDark(0);
  assert.equal(drawn.group.children[0].visible, false);
  assert.equal(JSON.stringify(segments), before, "the light itself is not touched");
  drawn.dispose();
  assert.equal(drawn.group.children.length, 0);

  const page = fs.readFileSync(path.join(ROOT, "js/playground/page.js"), "utf8");
  assert.match(page, /var lightsOff = false;/, "off at first");
  const press = page.slice(page.indexOf('closest(click.target, "[data-playground-dark]")'));
  assert.doesNotMatch(press.slice(0, press.indexOf("return;")), /schedule|recompute/, "the table is not traced again");
});

// The pieces light.js draws for a table, as page.js hands them over.
function piecesWith(parts, rods, pumps) {
  const result = O.trace.run({ parts: parts, bounds: O.setups.LIGHT_BOUNDS, rods: rods || [] });
  return light.piecesOf(O.detect.beams({ segments: result.segments }).map((beam) =>
    Object.assign({}, result.segments[beam.index], { power: beam.power, J: beam.J })), pumps || {});
}
const standing = (id, kind, x, settings, angle) => ({ id: id, kind: kind, x: x, y: 0, angle: angle || 0, settings: settings || {} });
const markedBehind = (pieces, x) => arrows.placesOf(pieces).filter((one) => one.x > x && Math.abs(one.dir.y) < 1e-3);

test("a weak laser built on the table keeps its marks behind a calcite: one beam level, the other upright", () => {
  const parts = [
    standing("end", "mirror", -0.3), standing("tube", "heneTube", 0, { on: true, current: O.media.get("heneTube").discharge.peak }),
    standing("out", "partMirror", 0.3, { refl: 0.99 }, Math.PI), standing("crystal", "calcite", 0.4)
  ];
  const bounds = O.setups.LIGHT_BOUNDS;
  const rods = O.rods.light({ parts: parts, bounds: bounds, loops: O.lasers.loops({ parts: parts, bounds: bounds }) });
  assert.equal(rods.rods.tube.says, "lases");
  const marks = markedBehind(piecesWith(parts, rods.forTrace, { tube: "current" }), 0.42);
  const ways = marks.map((one) => Math.round(O.polar.stokes(one.J)[1] / O.polar.stokes(one.J)[0]));
  assert.ok(ways.includes(1) && ways.includes(-1), "level and upright: " + ways);
});

test("a lamp's light behind a filter and a calcite keeps its colours together; behind a prism they stay apart", () => {
  const behind = (parts) => piecesWith([standing("lamp", "lamp", -0.3)].concat(parts)).filter((one) =>
    one.segment.medium === "air" && one.segment.start.x > 0.005 && one.segment.start.x < 0.03 && one.segment.dir.x > 0.5 && one.segment.start.y > -2e-3 && one.power > 1e-6);
  // Narrowed by an iris, the crystal's two beams are apart.
  const red = behind([standing("filter", "colourFilter", -0.1, { colour: "red" }), standing("iris", "iris", -0.05, { diameter: 3e-3 }), standing("crystal", "calcite", 0), standing("card", "screen", 0.12)]);
  assert.equal(red.length, 2, "pieces: " + red.map((one) => one.members.length));
  assertClose(red[0].power, red[1].power, 0.02);
  const narrow = [standing("lamp", "lamp", -0.3), standing("filter", "colourFilter", -0.2, { colour: "red" }), standing("slit", "slit", -0.1, { width: 100e-6 })];
  const spread = piecesWith(narrow.concat([standing("prism", "prism", 0, {}, -35 * DEG)])).filter((one) =>
    one.segment.finish.kind === "leaves" && one.segment.dir.y < -0.3 && one.segment.dir.x > 0.4);   // not the faces' reflections, 5° beside
  assert.ok(spread.length > 8, "colours: " + spread.length);
  spread.forEach((one) => assert.ok(one.members.length < 3, "a colour of its own: " + one.members.length));
});
