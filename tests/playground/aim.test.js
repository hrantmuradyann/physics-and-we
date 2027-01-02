/* ============================================================================
   aim.test.js — "Aim at a part" (js/playground/engine/aim.js), against the
   tracer: after aiming, the light must really go there.

   Run: node --test
   ========================================================================== */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, DEG } = require("./helpers.js");

const E = loadEngine();
const bounds = E.setups.LIGHT_BOUNDS;

function part(id, kind, x, y, angle, settings) {
  return { id, kind, x, y, angle: (angle || 0) * DEG, settings: settings || {} };
}

function aim(parts, id, target) {
  return E.aim.at({ parts, bounds, rods: [], id, target });
}

function turned(parts, id, angle) {
  return parts.map((one) => (one.id === id ? Object.assign({}, one, { angle }) : one));
}

// How near to the place the light that the part reflects passes (m): the
// nearest of the pieces that leave it.
function missesBy(parts, id, place) {
  const segments = E.trace.run({ parts, bounds }).segments;
  const leaving = segments.filter((one) => one.medium === "air" && one.parent !== -1 && segments[one.parent].finish.partId === id);
  return Math.min(...leaving.map((one) => {
    const to = { x: place.x - one.start.x, y: place.y - one.start.y };
    const ahead = to.x * one.dir.x + to.y * one.dir.y > 0;
    return ahead ? Math.abs(to.x * one.dir.y - to.y * one.dir.x) : Infinity;
  }));
}

// The same random numbers every time.
function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const SETTINGS = {
  mirror: {}, stageMirror: { travel: 9e-3 }, curvedMirror: { focal: 0.1 }, partMirror: { refl: 0.5 },
  dichroic: { line: 694.3e-9, passes: "pump" }, oneWayMirror: {}, bsPlate: {}
};

test("the parts that can be aimed are those with one reflecting face in front", () => {
  assert.deepEqual(Array.from(E.aim.KINDS).sort(), Object.keys(SETTINGS).sort());
});

test("from random places and angles the light passes the target's middle within 0.1 mm", () => {
  const random = randomFrom(7);
  Object.keys(SETTINGS).concat("bulging").forEach((name) => {
    const kind = name === "bulging" ? "curvedMirror" : name;
    const settings = name === "bulging" ? { focal: -0.075 } : SETTINGS[name];
    let aimed = 0;
    for (let i = 0; i < 80; i += 1) {
      const way = 360 * random();
      const far = 0.15 + 0.6 * random();
      // The laser's light passes up to 2 mm beside the mirror's post.
      const beside = 4e-3 * (random() - 0.5);
      const laser = part("laser", "hene", -far * Math.cos(way * DEG) - beside * Math.sin(way * DEG), -far * Math.sin(way * DEG) + beside * Math.cos(way * DEG), way);
      const turn = 50 + 260 * random();       // the target: at least 50° from straight ahead
      const near = 0.12 + 0.6 * random();
      const target = part("target", "meter", near * Math.cos((way + turn) * DEG), near * Math.sin((way + turn) * DEG), way + turn);
      const parts = [laser, part("m", kind, 0, 0, 360 * random(), settings), target];
      if (Math.abs(turn - 180) < 25) continue;                     // the laser itself stands there
      const found = aim(parts, "m", "target");
      // A stage carries its mirror behind its post: light at a flat angle
      // then falls beside the glass.
      if (kind === "stageMirror" && found.says === "misses") {
        assert.ok(turn < 90 || turn > 270, "stage " + i + " turn " + turn.toFixed(0));
        continue;
      }
      assert.equal(found.says, "aimed", name + " " + i + " turn " + turn.toFixed(0));
      // Light that reaches the glass's edge is cut there (it goes the last
      // bit as a new piece), and the middle of what is left is elsewhere.
      const segments = E.trace.run({ parts: turned(parts, "m", found.angle), bounds }).segments;
      const cut = segments.some((one) => one.parent === 0 && one.medium === "air" && one.finish.partId === "m");
      if (cut) continue;
      const miss = missesBy(turned(parts, "m", found.angle), "m", target);
      assert.ok(miss < 1e-6, name + " " + i + " misses by " + miss);
      aimed += 1;
    }
    assert.ok(aimed > (kind === "stageMirror" ? 20 : 35), name);
  });
});

test("the light reaches the meter, and a fold of three mirrors can be aimed one by one", () => {
  let parts = [
    part("laser", "hene", -0.4, 0), part("a", "mirror", 0, 0, 200), part("b", "stageMirror", 0.05, 0.3, 10, { travel: 6e-3 }),
    part("c", "curvedMirror", -0.3, 0.25, 77, { focal: 0.5 }), part("meter", "meter", 0.35, 0.12, -11)
  ];
  [["a", "b"], ["b", "c"], ["c", "meter"]].forEach(([from, to]) => {
    const found = aim(parts, from, to);
    assert.equal(found.says, "aimed", from);
    parts = turned(parts, from, found.angle);
  });
  // The stage's mirror turned after the first was aimed at its face: a little beside its middle now.
  const hit = E.trace.run({ parts, bounds }).hits.find((one) => one.partId === "meter");
  assert.ok(hit && Math.abs(hit.offset) < 1e-4);
});

test("clicking where the light comes from sends it straight back", () => {
  Object.keys(SETTINGS).forEach((kind) => {
    const parts = [
      part("laser", "hene", -0.3, 0.001, 0), part("fold", "mirror", 0, 0, 120), part("m", kind, -0.14, 0.25, 15, SETTINGS[kind])
    ];
    const fold = aim(parts, "fold", "m");
    const folded = turned(parts, "fold", fold.angle);
    const found = aim(folded, "m", "fold");
    assert.equal(found.says, "back", kind);
    const segments = E.trace.run({ parts: turned(folded, "m", found.angle), bounds }).segments;
    const first = segments.find((one) => one.finish.partId === "m");
    const to = segments.filter((one) => one.finish.partId === "m" && one.medium === "air" && one.dir.x * first.dir.x + one.dir.y * first.dir.y > 0.999).pop();
    const back = segments.find((one) => one.parent === segments.indexOf(to) && one.medium === "air" && one.dir.x * to.dir.x + one.dir.y * to.dir.y < 0);
    assert.ok(1 + back.dir.x * to.dir.x + back.dir.y * to.dir.y < 1e-15, kind);
    assert.equal(back.finish.partId, "fold");
  });
});

test("a laser built by hand: both mirrors aimed at the tube's own glow, and it lases", () => {
  const light = (parts) => E.rods.light({ parts, bounds, loops: E.lasers.loops({ parts, bounds }) });
  let parts = [
    part("m", "mirror", -0.25, 0, 20), part("tube", "heneTube", 0, 0, 0, { on: true }), part("o", "partMirror", 0.25, 0, 155, { refl: 0.98 })
  ];
  assert.notEqual(light(parts).rods.tube.says, "lases");
  ["m", "o"].forEach((id) => {
    const found = E.aim.at({ parts, bounds, rods: light(parts).forTrace, id, target: "tube" });
    assert.equal(found.says, "back");
    parts = turned(parts, id, found.angle);
  });
  assert.equal(light(parts).rods.tube.says, "lases");
});

test("it says so when it cannot, and leaves the angle out", () => {
  const laser = part("laser", "hene", -0.3, 0);
  const meter = part("meter", "meter", 0, 0.3, 90);
  const refuses = (says, parts) => {
    const found = aim(parts, "m", "meter");
    assert.equal(found.says, says);
    assert.equal(found.angle, null);
  };
  refuses("noLight", [part("laser", "hene", -0.3, 0, 90), part("m", "mirror", 0, 0), meter]);
  refuses("noLight", [Object.assign({}, laser, { settings: { on: false } }), part("m", "mirror", 0, 0), meter]);
  refuses("behind", [laser, part("m", "mirror", 0, 0, 90), part("meter", "meter", 0.3, 0.01)]);
  refuses("misses", [Object.assign({}, laser, { y: 0.0135 }), part("m", "mirror", 0, 0, 135), meter]);
});

test("a part in the way, several beams, and light the mirror lets through", () => {
  const laser = part("laser", "hene", -0.3, 0);
  const meter = part("meter", "meter", 0, 0.3, 90);
  const edgeOn = aim([laser, part("m", "stageMirror", 0, 0.002, 90, { travel: 9e-3 }), meter], "m", "meter");
  assert.equal(edgeOn.says, "aimed", "a mirror the light only just passes now");
  const inTheWay = aim([laser, part("m", "mirror", 0, 0, 90), meter, part("lens", "lens", 0, 0.15, 90)], "m", "meter");
  assert.equal(inTheWay.says, "aimed");
  assert.equal(inTheWay.stopsAt, "lens");
  const clear = aim([laser, part("m", "mirror", 0, 0, 90), meter], "m", "meter");
  assert.equal(clear.stopsAt, null);
  assert.equal(clear.several, false);
  assert.ok(Math.abs(clear.angle - 135 * DEG) < 1e-9);

  const two = [part("weak", "hene", 0.2, 0.2, -135), part("strong", "pumpGreen", -0.3, 0, 0, { on: true }), part("m", "mirror", 0, 0, 90), meter];
  const both = aim(two, "m", "meter");
  assert.equal(both.several, false, "5 mW beside 15 W is not counted");
  const alike = aim([two[0], laser, part("m", "mirror", 0, 0, 90), meter], "m", "meter");
  assert.equal(alike.several, true);

  // A dichroic mirror for 1064 nm that passes shorter waves.
  assert.equal(aim([laser, part("m", "dichroic", 0, 0, 90, { line: 1064e-9, passes: "pump" }), meter], "m", "meter").says, "through");
});

test("wrong questions are refused", () => {
  const parts = [part("laser", "hene", -0.3, 0), part("m", "mirror", 0, 0)];
  assert.throws(() => aim(parts, "laser", "m"), /can be aimed/);
  assert.throws(() => aim(parts, "m", "m"), /another part/);
  assert.throws(() => aim(parts, "m", "nothing"), /another part/);
});
