/* The tracer and the parts' optics (stage P4) against
   docs/playground-physics.md §4–§7 and §12. Each test lays a few parts on
   the table and follows the light. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const G = O.gauss;
const P = O.polar;
const BOUNDS = Object.freeze({ xMin: -1, xMax: 1, yMin: -1, yMax: 1 });
const HENE_MW = 5e-3;

function run(parts) {
  return O.trace.run({ parts: parts, bounds: BOUNDS });
}

function hene(extra) {
  return Object.assign({ id: "laser", kind: "hene", x: 0, y: 0, angle: 0 }, extra || {});
}

function width(q, lam, m2) {
  return G.describe({ q: q, lam: lam, m2: m2 || 1, n: 1 }).w;
}

function hitOn(result, partId) {
  return result.hits.filter((h) => h.partId === partId);
}

function angleOf(dir) {
  return Math.atan2(dir.y, dir.x);
}

test("a mirror at 45° turns the HeNe by 90° and keeps 99 %; the screen sees the free beam's width", () => {
  const result = run([
    hene(),
    { id: "mirror", kind: "mirror", x: 0.3, y: 0, angle: 135 * DEG },
    { id: "card", kind: "screen", x: 0.3, y: 0.4, angle: 90 * DEG }
  ]);
  assert.equal(result.segments.length, 2);
  const [hit] = hitOn(result, "card");
  assertClose(hit.power, 0.99 * HENE_MW, 1e-9);
  assertClose(angleOf(hit.dir), 90 * DEG, 1e-9);
  const expected = width(G.fromWaist({ w0: 0.405e-3, lam: 632.8e-9, m2: 1, distance: 0.7 }), 632.8e-9);
  assertClose(width(hit.qh, hit.lam), expected, 1e-6, "w after 0.7 m");
  assertClose(hit.opl, 0.7, 0, "the phase path is the distance in air (from 1 µm in front of the laser)", 2e-6);
  assert.equal(result.segments[0].finish.kind, "optic");
  assert.equal(result.segments[1].finish.kind, "detected");
});

test("an f = 100 mm plano-convex lens focuses the HeNe to λf/(πw0)/√(1 + (f/z_R)²), and steers an off-centre beam", () => {
  const result = run([
    hene(),
    { id: "lens", kind: "lens", x: 0.01, y: 0, angle: 0, settings: { focal: 0.1 } },
    { id: "card", kind: "screen", x: 0.6, y: 0, angle: 0 }
  ]);
  const out = result.segments[result.segments.length - 1];
  const seen = G.describe({ q: out.qStart.h, lam: out.lam, m2: 1, n: 1 });
  const n = O.glass.index({ glass: "nbk7", lam: 632.8e-9 });
  const f = 0.1 * (O.glass.index({ glass: "nbk7", lam: 587.6e-9 }) - 1) / (n - 1);   // 100.33 mm at 632.8 nm
  const zR = Math.PI * 0.405e-3 ** 2 / 632.8e-9;
  assertClose(seen.w0, 632.8e-9 * f / (Math.PI * 0.405e-3) / Math.sqrt(1 + (f / zR) ** 2), 0.01, "waist at the focus");
  assertClose(seen.w0, 49.36e-6, 0.01, "about the doc's 49.36 µm");
  assert.equal(result.segments.filter((s) => s.medium === "nbk7").length, 1, "one piece inside the glass");

  // 2 mm off centre the ray bends towards the axis and crosses it near the focus.
  const off = run([
    hene({ y: 2e-3 }),
    { id: "lens", kind: "lens", x: 0.01, y: 0, angle: 0, settings: { focal: 0.1 } }
  ]);
  const leaving = off.segments[2];
  assert.ok(leaving.dir.y < 0, "bent towards the axis");
  const crossing = leaving.start.x - leaving.start.y * leaving.dir.x / leaving.dir.y;
  assertClose(crossing - 0.01, f, 0.03, "it crosses the axis about f after the lens");
});

test("a 50 + 200 mm telescope makes the beam 4 times wider", () => {
  const result = run([
    hene(),
    { id: "short", kind: "lens", x: 0.05, y: 0, angle: 0, settings: { focal: 0.05 } },
    { id: "long", kind: "lens", x: 0.3, y: 0, angle: 0, settings: { focal: 0.2 } },
    { id: "card", kind: "screen", x: 0.32, y: 0, angle: 0 }
  ]);
  const [hit] = hitOn(result, "card");
  const before = width(G.fromWaist({ w0: 0.405e-3, lam: 632.8e-9, m2: 1, distance: 0.05 }), 632.8e-9);
  assertClose(width(hit.qh, hit.lam) / before, 4, 0.04, "×4");
});

test("the N-SF11 prism: minimum deviation 65.57° at 632.8 nm, and its first face's ghost (R_s 29.4 %) there", () => {
  let best = { deviation: Infinity };
  // Unturned, the light meets the second face at 43.7°, past the critical
  // angle; minimum deviation needs 62.8° on the first face: turned about −33°.
  for (let degrees = -33; degrees <= -27; degrees += 0.02) {
    // 6 mm aside, so the beam meets the middle of the first face, not its corner.
    const result = run([hene(), { id: "prism", kind: "prism", x: 0.2, y: -0.006, angle: degrees * DEG }]);
    // The main beam: through two faces, the strongest one that leaves in air.
    const out = result.segments.filter((s) => s.medium === "air" && s.depth === 2)
      .sort((a, b) => b.power - a.power)[0];
    if (!out) continue;
    const deviation = Math.abs(angleOf(out.dir));
    if (deviation < best.deviation) best = { deviation: deviation, result: result };
  }
  assertClose(best.deviation / DEG, 65.57, 2e-4, "minimum deviation");
  const ghost = best.result.segments.find((s) => s.depth === 1 && s.medium === "air");
  assertClose(ghost.power / HENE_MW, 0.294, 0.01, "the HeNe is vertical, s on this face");
});

test("the lamp through the prism: violet is bent more than red", () => {
  const result = O.trace.run({
    parts: [
      { id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0 },
      { id: "prism", kind: "prism", x: 0.2, y: -0.006, angle: -30 * DEG }
    ],
    bounds: BOUNDS
  });
  const roots = result.segments.filter((s) => s.parent === -1);
  assert.equal(roots.length, 31, "31 wavelengths");
  let total = 0;
  roots.forEach((s) => { total += s.power; });
  assertClose(total, 4.3e-3, 1e-9, "4.3 mW in 400–700 nm");
  const angleAt = (sample) => {
    const out = result.segments.filter((s) => s.sample === sample && s.medium === "air" && s.parent !== -1)
      .sort((a, b) => b.power - a.power)[0];
    return angleOf(out.dir);
  };
  assert.notEqual(angleAt(0), angleAt(30), "the colours part");
  assert.ok(Math.abs(angleAt(0)) > Math.abs(angleAt(30)), "400 nm deviated more than 700 nm");
});

test("the 300 /mm grating at normal incidence: first order at 10.94°, 9.18°, 6.98°, with 66 %, 74 %, 42 %", () => {
  const lasers = [["hene", 10.94, 0.66, 5e-3], ["green", 9.18, 0.74, 4.5e-3], ["violet", 6.98, 0.42, 4.5e-3]];
  for (const [kind, angle, efficiency, power] of lasers) {
    const result = run([
      { id: "laser", kind: kind, x: 0, y: 0, angle: 0 },
      { id: "grating", kind: "grating", x: 0.2, y: 0, angle: 0 }
    ]);
    const out = result.segments.filter((s) => s.medium === "air" && s.parent !== -1 && s.dir.x > 0);
    const first = out.sort((a, b) => b.power - a.power)[0];
    assertClose(Math.abs(angleOf(first.dir)) / DEG, angle, 1e-3, kind + " first order");
    assertClose(first.power / power, efficiency, 0.01, kind + " efficiency");
    let all = 0;
    out.forEach((s) => { all += s.power; });
    assert.ok(all < power, "the orders carry less than came in");
    const ghost = result.segments.find((s) => s.medium === "air" && s.dir.x < 0);
    assert.ok(ghost && ghost.power / power > 0.03 && ghost.power / power < 0.06, "the entrance face's 4 % ghost");
  }
});

test("vertical light, a λ/2 plate turned t, a polarizing cube: transmitted ≈ 0.95 sin²2t, and the two ports add up", () => {
  for (const degrees of [0, 10, 22.5, 45]) {
    const result = run([
      hene(),
      { id: "plate", kind: "halfWave", x: 0.1, y: 0, angle: 0, settings: { theta: (90 + degrees) * DEG } },
      { id: "pbs", kind: "pbs", x: 0.2, y: 0, angle: 0 },
      { id: "straight", kind: "meter", x: 0.35, y: 0, angle: 0 },
      { id: "turned", kind: "meter", x: 0.2, y: 0.15, angle: 90 * DEG }
    ]);
    const [through] = hitOn(result, "straight");
    const [turned] = hitOn(result, "turned");
    const s2 = Math.sin(2 * degrees * DEG) ** 2;
    assertClose(through.power / HENE_MW, 0.95 * s2 + 0.0009 * (1 - s2), 0.01, "transmitted at " + degrees + "°", 2e-3);
    assertClose((through.power + turned.power) / HENE_MW, 1, 1e-9, "nothing lost at " + degrees + "°");
  }
});

test("a λ/4 plate at 45°, a mirror and back: vertical comes back horizontal, into the laser (G3)", () => {
  const result = run([
    hene(),
    { id: "quarter", kind: "quarterWave", x: 0.1, y: 0, angle: 0, settings: { theta: 45 * DEG } },
    { id: "mirror", kind: "mirror", x: 0.3, y: 0, angle: 180 * DEG }
  ]);
  const circular = result.segments[1];
  const once = P.stokes(P.transform(circular.jones, circular.J0 || P.coherency({ power: HENE_MW, angle: 90 * DEG, ratio: 500 })));
  assertClose(Math.abs(once[3] / once[0]), 499 / 501, 1e-6, "circular after one pass");
  const back = result.segments[3];
  const J = P.transform(back.jones, P.coherency({ power: HENE_MW, angle: 90 * DEG, ratio: 500 }));
  const s = P.stokes(J);
  assertClose(s[1] / s[0], 499 / 501, 1e-6, "horizontal on its way back (S₁ > 0)");
  assert.equal(back.finish.kind, "into-laser");
  assert.deepEqual(Array.from(result.flags.intoLaser), ["laser"]);
});

test("Malus with the film polarizer: T_pass·cos²(θ − 90°) of the vertical HeNe", () => {
  const { tPass, tBlock } = O.parts.polarizerAt(632.8e-9);
  for (const degrees of [90, 60, 45, 0]) {
    const result = run([
      hene(),
      { id: "pol", kind: "polarizer", x: 0.1, y: 0, angle: 0, settings: { theta: degrees * DEG } },
      { id: "meter", kind: "meter", x: 0.2, y: 0, angle: 0 }
    ]);
    const [hit] = hitOn(result, "meter");
    const vertical = 500 / 501;
    const along = vertical * Math.cos((degrees - 90) * DEG) ** 2 + (1 - vertical) * Math.sin((degrees - 90) * DEG) ** 2;
    const expected = tPass * along + tBlock * (1 - along);
    assertClose(hit.power / HENE_MW, expected, 1e-3, "at " + degrees + "°", 1e-6);
  }
});

test("hard apertures: the iris passes 1 − e^(−2a²/w²), a pinhole leaves a narrow beam and the place to diffract from", () => {
  const green = { id: "laser", kind: "green", x: 0, y: 0, angle: 0 };
  const result = run([
    green,
    { id: "iris", kind: "iris", x: 0.001, y: 0, angle: 0, settings: { diameter: 2e-3 } },
    { id: "card", kind: "screen", x: 0.2, y: 0, angle: 0 }
  ]);
  const [hit] = hitOn(result, "card");
  const w = 1.75e-3;
  assertClose(hit.power / 4.5e-3, 1 - Math.exp(-2 * 1e-6 / (w * w)), 2e-3, "centred iris");
  assert.equal(hit.aperture.partId, "iris");
  assertClose(hit.abcd.h[0][1], 0.2 - 0.001, 1e-6, "from the aperture to the card: B = the distance");

  const pin = run([
    hene(),
    { id: "pin", kind: "slit", x: 0.01, y: 0, angle: 0, settings: { shape: "pinhole", diameter: 50e-6 } }
  ]);
  const after = pin.segments[1];
  const a = 25e-6;
  const w0 = width(pin.segments[0].qEnd.h, 632.8e-9);
  assertClose(after.power / HENE_MW, 2 * a * a / (w0 * w0), 0.02, "a small hole: ≈ 2a²/w² of the light");
  assertClose(width(after.qStart.h, 632.8e-9), 0.892 * a, 0.01, "the beam goes on 0.892a wide");

  const slit = run([
    hene(),
    { id: "slit", kind: "slit", x: 0.01, y: 0, angle: 0, settings: { width: 100e-6 } }
  ]);
  assert.equal(slit.segments[1].aperture.hole, "slit");
  assert.ok(slit.segments[1].power < 0.2 * HENE_MW);

  // Off its hole, the beam stops on the plate.
  const missed = run([hene({ y: 3e-3 }), { id: "pin", kind: "slit", x: 0.01, y: 0, angle: 0, settings: { shape: "pinhole" } }]);
  assert.equal(missed.segments[0].finish.kind, "stopped");
});

test("the plate splitter at 45°: 60 % of the vertical HeNe turned, the rest through, 1.57 mm aside", () => {
  const result = run([hene(), { id: "plate", kind: "bsPlate", x: 0.2, y: 0, angle: 135 * DEG }]);
  const turned = result.segments.find((s) => s.depth === 1 && s.medium === "air");
  assertClose(angleOf(turned.dir), 90 * DEG, 1e-9);
  const vertical = 500 / 501;
  assertClose(turned.power / HENE_MW, 0.6 * vertical + 0.4 * (1 - vertical), 1e-9);
  const through = result.segments.find((s) => s.depth === 2 && s.medium === "air");
  assertClose(through.dir.x, 1, 1e-12, "parallel to the input");
  assertClose(Math.abs(through.start.y), 1.57e-3, 3e-3, "the offset");
});

test("the plate splitter's thin ring lets light cross at 45° from all four ways, narrow or wide, at any size", () => {
  // The owner's case (2026-12-31): the light ran through its mount's metal.
  for (const size of [0.0254, 0.05, 0.075]) {
    for (const degrees of [45, 135, 225, 315]) {
      const plate = { id: "plate", kind: "bsPlate", x: 0.2, y: 0, angle: degrees * DEG, settings: { size: size } };
      const wide = { id: "lens", kind: "lens", x: 0.12, y: 0, angle: 0, settings: { focal: -0.025 } };
      for (const parts of [[hene(), plate], [hene(), wide, plate]]) {
        const label = size + " m at " + degrees + "°, " + parts.length + " parts";
        const out = run(parts).segments.filter((s) => s.medium === "air" && s.start.x > 0.19 && Math.abs(s.start.y) < 0.02 && !s.finish.partId);
        const ways = new Set(out.map((s) => Math.round(s.dir.x) + "," + Math.round(s.dir.y)));
        assert.equal(ways.size, 2, label + ": straight on and turned");
        const power = out.reduce((sum, s) => sum + s.power, 0);
        assertClose(power, HENE_MW, 0.03, label + ": nothing lost on the ring");
      }
    }
  }
});

test("the partly reflecting mirror reflects the share that is set, whatever the polarization, and lets the rest through", () => {
  for (const refl of [0.1, 0.8, 0.9]) {
    for (const kind of ["hene", "violet", "lamp"]) {
      for (const turned of [135, 315]) {
        const result = run([hene({ kind }), { id: "m", kind: "partMirror", x: 0.05, y: 0, angle: turned * DEG, settings: { refl, size: 75e-3 } }]);
        const out = result.segments.filter((s) => s.medium === "air" && s.parent >= 0);
        const sum = (list) => list.reduce((total, s) => total + s.power, 0);
        assertClose(sum(out.filter((s) => s.dir.y > 0.99)) / sum(out), refl, 1e-3, kind + " at " + turned + "°, " + refl);
      }
    }
  }
  assert.equal(O.parts.DEFAULTS.partMirror.refl, 0.8);
  assert.throws(() => run([{ id: "m", kind: "partMirror", x: 0, y: 0, angle: 0, settings: { refl: 0.995 } }]), /refl/);
});

test("the one-way mirror: the lasers go through along its arrow and are reflected from the front, at 45° and head on; nothing leaks the wrong way", () => {
  // The one beam that leaves it: its share of the laser, and which way it goes.
  const after = (kind, theta, turned) => {
    const result = run([hene({ kind }), { id: "m", kind: "oneWayMirror", x: 0.2, y: 0, angle: turned * DEG, settings: { theta: theta * DEG } }]);
    const out = result.segments.filter((s) => s.depth === 1);
    assert.equal(out.length, 1, kind + ", turned " + turned + "°: one beam");
    return { share: out[0].power / result.segments[0].power, through: out[0].dir.x > 0.99 };
  };
  // [the laser, the mirror's axis, how pure the laser's polarization is]
  for (const [kind, theta, pure] of [["hene", 90, 500 / 501], ["green", 90, 100 / 101], ["violet", 0, 100 / 101]]) {
    for (const turned of [0, 45, 315, 180, 135, 225]) {
      const seen = after(kind, theta, turned);
      const name = kind + " turned " + turned + "°";
      assert.equal(seen.through, [0, 45, 315].includes(turned), name);
      assertClose(seen.share, pure, 1e-9, name);
    }
  }
  assertClose(after("violet", 90, 0).share, 1 / 101, 1e-9, "across its axis: absorbed");
});

test("light that went through the one-way mirror never comes back through it: reflected once, turned by 90°, then absorbed", () => {
  const result = run([
    hene(),
    { id: "m", kind: "oneWayMirror", x: 0.2, y: 0, angle: 0 },
    { id: "end", kind: "mirror", x: 0.4, y: 0, angle: 180 * DEG }
  ]);
  const strong = result.segments.filter((s) => s.power > 1e-4 * HENE_MW);
  assert.equal(JSON.stringify(strong.map((s) => Math.round(s.dir.x))), "[1,1,-1,1,-1]", "in, to the mirror, back, to the mirror, back");
  const azimuth = (s) => Math.abs(P.ellipse(P.transform(s.jones, s.J0)).azimuth) / DEG;
  assertClose(azimuth(strong[1]), 90, 0, "vertical going in", 1e-6);
  assertClose(azimuth(strong[3]), 0, 0, "horizontal off the one-way mirror", 1e-6);
  assert.equal(result.flags.intoLaser.length, 0, "none gets back to the laser");
});

test("a Michelson with the cube: both arms reach the screen with R·T·0.99 each, balanced; the stage adds 2Δ", () => {
  function michelson(travel) {
    return run([
      hene(),
      { id: "cube", kind: "bsCube", x: 0.2, y: 0, angle: 0 },
      { id: "arm1", kind: "stageMirror", x: 0.35, y: 0, angle: 180 * DEG, settings: { travel: travel } },
      { id: "arm2", kind: "mirror", x: 0.2, y: 0.15, angle: -90 * DEG },
      { id: "card", kind: "screen", x: 0.2, y: -0.2, angle: 90 * DEG }
    ]);
  }
  const even = hitOn(michelson(0), "card");
  assert.equal(even.length, 2, "two beams on the screen");
  for (const hit of even) assertClose(hit.power / HENE_MW, 0.47 * 0.47 * 0.99, 1e-9);
  assertClose(even[0].opl, even[1].opl, 1e-12, "equal arms, equal phase paths", 1e-12);
  assertClose(even[0].group, even[1].group, 1e-12, "the cube is balanced: equal glass in both arms (G7)", 1e-12);
  const moved = hitOn(michelson(1e-3), "card");
  assertClose(Math.abs(moved[0].opl - moved[1].opl), 2e-3, 1e-9, "the mirror 1 mm back: 2 mm more path");
  assert.ok(michelson(0).flags.intoLaser.length === 1, "the other half goes back into the laser");
});

test("an ND filter of OD 2 passes 1 %, its front face sends a ghost back", () => {
  const result = run([
    hene(),
    { id: "nd", kind: "nd", x: 0.1, y: 0, angle: 5 * DEG, settings: { od: 2 } },
    { id: "meter", kind: "meter", x: 0.3, y: 0, angle: 0 }
  ]);
  const [hit] = hitOn(result, "meter");
  assertClose(hit.power / HENE_MW, 0.01, 1e-9);
  const ghost = result.segments.find((s) => s.depth === 1 && s.dir.x < 0);
  assertClose(ghost.power / HENE_MW, 0.042, 0.05, "about 4 %");
});

// Every part's metal (parts.js body()) stops light from any side: edge on,
// from behind, or past its optic. Only the holes let it through.
test("no light through a part's metal: mounts edge on, a detector from behind, the cage's walls", () => {
  const ending = (part, laserAt) => {
    const result = run([hene(laserAt), Object.assign({ id: "part", x: 0.2, y: 0 }, part)]);
    const first = result.segments[0];
    return { kind: first.finish.kind, on: first.finish.partId, endX: first.end.x, hits: hitOn(result, "part").length };
  };
  for (const kind of ["mirror", "stageMirror", "bsPlate", "polarizer", "halfWave", "quarterWave", "lens", "iris", "slit", "nd", "grating", "screen"]) {
    const edgeOn = ending({ kind: kind, angle: 90 * DEG });
    assert.equal(edgeOn.on, "part", kind + " edge on: the light ends on it");
    assert.ok(edgeOn.kind === "stopped" || edgeOn.kind === "mirror-back", kind + " edge on: on its metal, got " + edgeOn.kind);
    assert.ok(edgeOn.endX < 0.2, kind + " edge on: before its middle");
  }
  for (const kind of ["meter", "camera", "photonCamera", "photonDetector", "block"]) {
    const behind = ending({ kind: kind, angle: 180 * DEG });
    assert.equal(behind.kind, "stopped", kind + " from behind: its housing");
    assert.equal(behind.hits, 0, kind + " from behind records nothing");
    assert.equal(ending({ kind: kind, angle: 0 }).hits, 1, kind + " facing the light records it");
  }
  // The owner's case (2026-12-30): a laser from the other side, a mirror
  // turned 90° on its line of holes.
  const across = run([
    { id: "green", kind: "green", x: 0.3125, y: 0.0125, angle: 180 * DEG },
    { id: "mirror", kind: "mirror", x: 0.0125, y: 0.0125, angle: 90 * DEG }
  ]);
  assert.equal(across.segments[0].finish.partId, "mirror", "a mirror turned 90° in the beam stops it");
  for (const kind of ["mirror", "polarizer", "lens", "meter", "photonDetector", "screen"]) {
    for (const angle of [90, -90]) {
      const other = run([
        { id: "laser", kind: "violet", x: 0.3125, y: 0.0125, angle: 180 * DEG },
        { id: "part", kind: kind, x: 0.0125, y: 0.0125, angle: angle * DEG }
      ]);
      assert.equal(other.segments[0].finish.partId, "part", kind + " at " + angle + "° from the other side");
    }
  }
  const mirrorBack = ending({ kind: "mirror", angle: 0 });
  assert.equal(mirrorBack.kind, "mirror-back", "a mirror from behind: its solid back plate");
  assert.ok(mirrorBack.endX < 0.2 - 0.018, "on the back plate, not on the glass");
  const cageWall = ending({ kind: "bsCube", angle: 0 }, { y: 0.018 });
  assert.equal(cageWall.kind, "stopped", "past the cube's window: the cage");
  const window = ending({ kind: "bsCube", angle: 0 });
  assert.equal(window.kind, "optic", "through the window: the cube");
});

test("flags and stops: a mirror's back, a missed lens, the table's edge, a laser turned off", () => {
  const back = run([hene(), { id: "m", kind: "mirror", x: 0.1, y: 0, angle: 0 }]);
  assert.equal(back.segments[0].finish.kind, "mirror-back", "a mirror's back is its mount");
  const missed = run([hene({ y: 0.015 }), { id: "lens", kind: "lens", x: 0.1, y: 0, angle: 0 }]);
  assert.equal(missed.segments[0].finish.kind, "stopped", "outside the lens: its mount");
  const free = run([hene()]);
  assert.equal(free.flags.leavesTable, true);
  assertClose(free.segments[0].end.x, 1, 1e-12, "it runs to the table's edge");
  assert.equal(free.segments[0].finish.kind, "leaves");
  assert.equal(run([hene({ settings: { on: false } })]).segments.length, 0, "off");
});

test("limits: 70 lossless wave plates in a row stop the light after 64 interactions; the lamp's 31 colours fill the 2000 segments", () => {
  const plates = [];
  for (let i = 0; i < 70; i++) {
    plates.push({ id: "p" + i, kind: "halfWave", x: 0.05 + 0.012 * i, y: 0, angle: 0, settings: { theta: 90 * DEG } });
  }
  const laser = run([hene()].concat(plates));
  assert.equal(laser.flags.limited, true);
  assert.equal(laser.segments.length, O.trace.MAX_DEPTH + 1, "the source's piece and one after each of 64 plates");
  const lamp = run([{ id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0 }].concat(plates));
  assert.equal(lamp.flags.truncated, true);
  assert.equal(lamp.segments.length, O.trace.MAX_SEGMENTS);
});

test("bad tables are refused, naming the part", () => {
  assert.throws(() => run([{ id: "x", kind: "laser", x: 0, y: 0, angle: 0 }]), /kind must be one of/);
  assert.throws(() => run([hene(), hene()]), /used twice/);
  assert.throws(() => run([{ id: "i", kind: "iris", x: 0, y: 0, angle: 0, settings: { diameter: 0.1 } }]), /diameter/);
  assert.throws(() => run([{ id: "l", kind: "lens", x: 0, y: 0, angle: 0, settings: { power: 10 } }]), /power is not one of its inputs/);
  assert.throws(() => run([{ id: "w", kind: "halfWave", x: 0, y: 0, angle: 0, settings: { design: 600e-9 } }]), /design must be one of/);
  assert.throws(() => O.trace.run({ parts: [], bounds: { xMin: 1, xMax: 0, yMin: 0, yMax: 1 } }), /min < max/);
  assert.throws(() => run([hene({ x: NaN })]), /parts\[0\]\): x must be/);
});

// The share of a Gaussian beam's light that falls on a part, its post and its
// clamps, added up place by place. The beam runs along +x through the part's
// own middle
// (or part.y beside it); onFront(x, y): is the place on the part itself?
const shareOnAll = (segment, part, onFront, places) => {
  const wh = width(segment.qEnd.h, segment.lam, segment.m2.h);
  const wv = width(segment.qEnd.v, segment.lam, segment.m2.v);
  const { body, rest } = O.parts.build({ kind: part.kind, settings: part.settings || {} }).solids;
  const solids = (body || []).concat(rest).map((solid) => O.outlines.seen({ solid, angle: -part.angle }));
  const isOn = (one, x, y) => Math.abs(y - one.rise) < one.up &&
    Math.abs(x - one.centre - (part.y || 0)) < one.middle + one.round * Math.sqrt(1 - ((y - one.rise) / one.up) ** 2);
  const steps = places || 1000;
  const size = 8 / steps;
  let on = 0;
  let all = 0;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const a = -4 + (i + 0.5) * size;
      const b = -4 + (j + 0.5) * size;
      const light = Math.exp(-2 * (a * a + b * b));
      const x = a * wh;
      const y = b * wv;
      all += light;
      if (onFront(x, y) || solids.some((one) => isOn(one, x, y))) on += light;
    }
  }
  return on / all;
};

// The owner's case (2026-12-31): a −25 mm lens spreads the HeNe, and 1.4 m
// on the beam is wider than a second lens. Its middle goes through that
// lens, the light outside the mount goes on past it, the ring between stops.
test("a beam wider than a lens: the middle through it, the outside past it unchanged, the mount's ring stopped", () => {
  const parts = [
    hene({ x: -0.9 }),
    { id: "spread", kind: "lens", x: -0.8, y: 0, angle: 0, settings: { focal: -0.025 } },
    { id: "lens", kind: "lens", x: 0.6, y: 0, angle: 0, settings: { focal: 0.1 } }
  ];
  const result = run(parts);
  const into = result.segments.findIndex((s) => s.finish.partId === "lens" && s.medium === "air");
  const arriving = result.segments[into];
  const w = width(arriving.qEnd.h, arriving.lam);
  assert.ok(w > 12.7e-3, "wider than the glass: " + (w * 1e3).toFixed(1) + " mm");
  const children = result.segments.filter((s) => s.parent === into);
  const glass = children.filter((s) => s.medium === "nbk7");
  const past = children.filter((s) => s.medium === "air");
  assert.equal(glass.length, 1, "the middle into the glass");
  assert.equal(past.length, 1, "and one beam past the lens");
  const shareIn = G.shareInHole(12.7e-3, 0, w, width(arriving.qEnd.v, arriving.lam));
  const shareOut = 1 - shareOnAll(arriving, parts[2], (x, y) => Math.hypot(x, y) < 16.5e-3);
  assertClose(glass[0].power, arriving.power * shareIn, 1e-6, "through the glass: the share inside its radius");
  assertClose(past[0].power, arriving.power * shareOut, 0, "past it: the share outside the mount and its post", 1.5e-3 * arriving.power);
  assert.ok(glass[0].power + past[0].power < 0.99 * arriving.power, "the mount's ring stops the rest");
  // Past the lens: the same direction and the same beam, as if nothing were there.
  assertClose(past[0].dir.x, arriving.dir.x, 1e-12, "dir x", 1e-12);
  assertClose(past[0].dir.y, arriving.dir.y, 1e-12, "dir y", 1e-12);
  assertClose(past[0].qStart.h.re, arriving.qEnd.h.re, 1e-12);
  assertClose(past[0].qStart.h.im, arriving.qEnd.h.im, 1e-12);
  assert.equal(past[0].finish.kind, "leaves", "it passes the lens's glass and mount, out to the table's edge");
  // The light through the glass is cut to the glass: narrower than it came.
  assert.ok(width(glass[0].qStart.h, glass[0].lam) < 12.7e-3);

  // A beam that fits (no spreading lens) goes through whole: nothing past.
  const fits = run([hene({ x: -0.9 }), parts[2]]);
  const intoFit = fits.segments.findIndex((s) => s.finish.partId === "lens" && s.medium === "air");
  assert.equal(JSON.stringify(fits.segments.filter((s) => s.parent === intoFit).map((s) => s.medium)), '["nbk7"]');
});

test("the lens's diameter: a 2-inch lens takes the beam a 1-inch one splits; no wider than its curved face allows", () => {
  const parts = (diameter) => [
    hene({ x: -0.9 }),
    { id: "spread", kind: "lens", x: -0.8, y: 0, angle: 0, settings: { focal: -0.025 } },
    { id: "lens", kind: "lens", x: -0.1, y: 0, angle: 0, settings: { focal: 0.2, size: diameter } }
  ];
  const childrenOf = (result) => {
    const into = result.segments.findIndex((s) => s.finish.partId === "lens" && s.medium === "air");
    return result.segments.filter((s) => s.parent === into).map((s) => s.medium);
  };
  assert.equal(JSON.stringify(childrenOf(run(parts(25.4e-3)))), '["nbk7","air"]', "1 inch: split");
  assert.equal(JSON.stringify(childrenOf(run(parts(50.8e-3)))), '["nbk7"]', "2 inches: all through the glass");
  // The default is 1 inch; the mount grows with the glass, so a beam just
  // outside a small lens's ring passes, and stops on a bigger lens's ring.
  assert.equal(O.parts.DEFAULTS.lens.size, 25.4e-3);
  const beside = (diameter) => run([
    hene({ x: -0.5, y: 0.02 }),
    { id: "lens", kind: "lens", x: 0, y: 0, angle: 0, settings: { focal: 0.2, size: diameter } }
  ]).segments[0].finish.kind;
  assert.equal(beside(25.4e-3), "leaves", "20 mm off axis: past a 1-inch lens's ring");
  assert.equal(beside(34e-3), "stopped", "on a 34 mm lens's ring (17 to 20.8 mm)");
  assert.equal(beside(50.8e-3), "optic", "through a 2-inch lens");
  // R_s = |f|(n − 1): a 25 mm lens is at most 25.6 mm wide, a 1 m one 100 mm.
  const n = O.glass.index({ glass: "nbk7", lam: 587.6e-9 });
  assertClose(O.parts.lensMaxDiameter(0.025), 2 * 0.99 * 0.025 * (n - 1), 1e-12);
  assertClose(O.parts.lensMaxDiameter(-0.025), O.parts.lensMaxDiameter(0.025), 1e-12);
  assert.equal(O.parts.lensMaxDiameter(1), 0.1);
  assert.throws(() => O.parts.build({ kind: "lens", settings: { focal: 0.025, size: 30e-3 } }), /size/);
  assert.throws(() => O.parts.build({ kind: "lens", settings: { focal: 0.1, size: 5e-3 } }), /size/);
  // A big short lens is a thick dome that bulges out of its ring; the part
  // reaches round all of it.
  const dome = O.parts.build({ kind: "lens", settings: { focal: 0.1, size: 0.1 } });
  const glass = dome.faces.filter((f) => f.type === "refract");
  const us = (faces) => faces.flatMap((f) => f.shape === "arc" ? [f.vertex.u] : [f.a.u, f.b.u]);
  assert.ok(dome.from <= Math.min(...us(glass)) && dome.to >= Math.max(...us(glass)));
});

// "Should work for everything" (the owner, 2026-12-31): a beam wider than
// any part goes on past it, and an optic acts on its middle only.
test("a beam wider than any part: a 45° mirror reflects the middle and the rest goes straight on; a bigger mirror takes it all", () => {
  const spread = [
    hene({ x: -0.9 }),
    { id: "spread", kind: "lens", x: -0.8, y: 0, angle: 0, settings: { focal: -0.025 } }
  ];
  const onto = (part) => {
    const result = run(spread.concat([part]));
    const into = result.segments.findIndex((s) => s.finish.partId === part.id && s.parent >= 0 && s.medium === "air");
    return { arriving: result.segments[into], children: result.segments.filter((s) => s.parent === into) };
  };
  const mirror = (size) => ({ id: "mirror", kind: "mirror", x: -0.1, y: 0, angle: 135 * DEG, settings: { size: size } });
  const small = onto(mirror(25.4e-3));
  const wh = width(small.arriving.qEnd.h, small.arriving.lam);
  const wv = width(small.arriving.qEnd.v, small.arriving.lam);
  assert.ok(wh > 10e-3, "about 11.6 mm wide");
  assert.equal(small.children.length, 2);
  const [turned, past] = small.children;
  assertClose(turned.dir.y, 1, 1e-9, "the middle turned by 90°");
  assertClose(turned.power, small.arriving.power * 0.99 * G.shareInHole(12.7e-3, 0, wh / Math.SQRT1_2, wv), 0.01,
    "the mirror's disc, seen at 45°: an ellipse 9 mm wide, its edge a little in the shade of the mount");
  assertClose(past.dir.x, 1, 1e-12, "the rest straight on");
  // The mount, 38 mm wide and 19.5 mm deep (0.5 mm in front of the mirror),
  // is a rectangle seen from above; at 45° its middle is a little aside.
  // And it is square from the front: 38 mm high at every place across it.
  const middle = 9.25e-3 * Math.SQRT1_2;
  const half = (19e-3 + 9.75e-3) * Math.SQRT1_2;
  const onMount = shareOnAll(small.arriving, mirror(25.4e-3), (x, y) => Math.abs(x + middle) < half && Math.abs(y) < 19e-3);
  assertClose(past.power, small.arriving.power * (1 - onMount), 0, "outside the mount", 2e-3 * small.arriving.power);
  assert.equal(past.finish.kind, "leaves");
  const big = onto(mirror(75e-3));
  assert.equal(big.children.length, 1, "a 75 mm mirror reflects it all");
  assertClose(big.children[0].power, big.arriving.power * 0.99, 1e-3);
  assert.throws(() => run([mirror(80e-3)]), /size/);
});

test("a beam wider than a polarizer or a screen: the polarizer's window cuts the middle, the light outside both goes past", () => {
  const polarizer = { id: "pol", kind: "polarizer", x: 0.6, y: 0, angle: 0, settings: { theta: 90 * DEG } };
  const result = run([
    hene({ x: -0.9 }),
    { id: "spread", kind: "lens", x: -0.8, y: 0, angle: 0, settings: { focal: -0.025 } },
    polarizer,
    { id: "card", kind: "screen", x: 0.95, y: 0, angle: 0 }
  ]);
  const into = result.segments.findIndex((s) => s.finish.partId === "pol");
  const arriving = result.segments[into];
  const wh = width(arriving.qEnd.h, arriving.lam);
  const wv = width(arriving.qEnd.v, arriving.lam);
  assert.ok(wh > 20e-3, "about 23 mm wide");
  const children = result.segments.filter((s) => s.parent === into);
  assert.equal(children.length, 2, "through the window, and past the mount");
  assert.ok(children[0].power < arriving.power * G.shareInHole(11e-3, 0, wh, wv), "at most the 22 mm window's share");
  assert.ok(width(children[0].qStart.h, children[0].lam) < 11e-3, "narrowed to it");
  assertClose(children[1].power, arriving.power * (1 - shareOnAll(arriving, polarizer, (x, y) => Math.hypot(x, y) < 27e-3)), 0,
    "outside the 54 mm mount and its post", 1.5e-3 * arriving.power);
  // Both reach the screen; the light past the polarizer is wider than the
  // 60 mm card, so some of it goes on past the screen too.
  const onCard = hitOn(result, "card");
  assert.equal(onCard.length, 2);
  const pastCard = result.segments.filter((s) => onCard.some((h) => s.parent === h.segment));
  assert.equal(pastCard.length, 1);
  assert.equal(pastCard[0].finish.kind, "leaves");
});

// docs/playground-part-rules.md, rules 1, 2 and 5, for every part there is
// and every part added later: one that misses its reach or an opening
// fails here.
test("the part rules hold for every part: a reach, an opening on every optic face light meets from the air, 1 inch by default", () => {
  const OPTIC = ["mirror", "oneway", "polarizer", "waveplate", "filter"];
  const GLASS = ["refract", "bare", "split", "grating"];
  for (const kind of O.parts.KINDS) {
    const built = O.parts.build({ kind });
    assert.ok(built.reach > 0, kind + ": a reach");
    built.faces.forEach((face, i) => {
      const fromAir = OPTIC.includes(face.type) || (GLASS.includes(face.type) && (face.inside === "air" || face.outside === "air"));
      if (fromAir) assert.ok(face.clear > 0, kind + " face " + i + " (" + face.type + "): an opening, clear");
      // (Glass standing free, its height in `high`, has no rim round it.)
      if (face.clear) assert.ok(face.high ? face.clear <= built.reach : face.clear < built.reach, kind + ": the opening inside the part");
    });
    if (O.parts.SIZES[kind]) assert.equal(O.parts.DEFAULTS[kind].size, 25.4e-3, kind + ": 1 inch by default");
  }
});

// The owner's case (2026-12-31): a wide beam met a laser's front, and all
// of it stopped there. A source was the one part no light went past.
test("a wide beam goes on past every part, from every side: one beam straight on, unchanged, with the light outside the part", () => {
  // A longer table, for a beam wider than the photon camera's 100 mm.
  const long = Object.assign({}, BOUNDS, { xMax: 3 });
  for (const kind of O.parts.KINDS) {
    for (const turn of [0, 30, 45, 90, 180, 250]) {
      const name = kind + " turned " + turn + "°";
      const part = { id: "part", kind: kind, x: 2.2, y: 0, angle: turn * DEG };
      if (O.sources.KINDS.includes(kind)) part.settings = { on: false };
      const result = O.trace.run({ bounds: long, parts: [
        hene({ x: -0.9 }),
        { id: "spread", kind: "lens", x: -0.8, y: 0, angle: 0, settings: { focal: -0.02, size: 12e-3 } },
        part
      ] });
      const into = result.segments.findIndex((s) => s.finish.partId === "part" && s.parent >= 0);
      const arriving = result.segments[into];
      assert.ok(width(arriving.qEnd.h, arriving.lam) > 50e-3, name + ": a beam wider than any part");
      const past = result.segments.filter((s) => s.parent === into && s.medium === "air" &&
        Math.abs(s.dir.x - arriving.dir.x) < 1e-12 && Math.abs(s.qStart.h.im - arriving.qEnd.h.im) < 1e-9);
      assert.equal(past.length, 1, name + ": one beam past it");
      assertClose(past[0].power, arriving.power * (1 - arriving.finish.share), 1e-9, name);
      assert.ok(arriving.finish.share < 0.96, name + ": light past it, " + arriving.finish.share);
      assert.equal(past[0].finish.kind, "leaves", name);
    }
  }
});

// The owner's wish (2026-12-31): the screen wider and higher, each by itself.
test("the screen's card is as wide and as high as it is set: a rectangle, and only the light outside it goes past", () => {
  const onto = (settings, angle) => {
    const result = run([
      hene({ x: -0.9 }),
      { id: "spread", kind: "lens", x: -0.8, y: 0, angle: 0, settings: { focal: -0.02, size: 12e-3 } },
      { id: "card", kind: "screen", x: 0.6, y: 0, angle: (angle || 0) * DEG, settings: settings }
    ]);
    return Object.assign({ card: settings }, result.segments.find((s) => s.finish.partId === "card"));
  };
  // On the card, its clamp and its post.
  const inside = (seen, w, h, angle) => shareOnAll(seen, { kind: "screen", angle: (angle || 0) * DEG, settings: seen.card },
    (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < h / 2);
  const small = onto({ width: 40e-3, height: 40e-3 });
  const wide = onto({ width: 200e-3, height: 40e-3 });
  const high = onto({ width: 40e-3, height: 160e-3 });
  assertClose(small.finish.share, inside(small, 40e-3, 40e-3), 4e-3, "40 × 40 mm");
  assertClose(wide.finish.share, inside(wide, 200e-3, 40e-3), 4e-3, "200 × 40 mm");
  assertClose(high.finish.share, inside(high, 40e-3, 160e-3), 4e-3, "40 × 160 mm");
  assert.ok(wide.finish.share > small.finish.share + 0.1 && high.finish.share > small.finish.share + 0.1);
  assertClose(onto(undefined).finish.share, inside(onto(undefined), 60e-3, 75e-3), 4e-3, "60 × 75 mm by default");
  // Turned by 60° it looks half as wide (and its 1.5 mm of thickness shows).
  const turned = onto({ width: 100e-3, height: 160e-3 }, 60);
  assertClose(turned.finish.share, inside(turned, 100e-3 * 0.5 + 1.5e-3 * Math.sin(60 * DEG), 160e-3, 60), 4e-3, "turned by 60°");
  // A beam 20 cm beside the middle lands on a 50 cm card and misses the first one.
  const beside = (settings) => hitOn(run([hene({ y: 0.2 }), { id: "card", kind: "screen", x: 0.5, y: 0, angle: 0, settings: settings }]), "card");
  assertClose(beside({ width: 0.5, height: 75e-3 })[0].offset, 0.2, 1e-9);
  assert.equal(beside(undefined).length, 0);
  for (const settings of [{ width: 0.51 }, { width: 0.03 }, { height: 0.17 }, { height: 0.03 }]) {
    assert.throws(() => O.parts.build({ kind: "screen", settings }), /OpticsEngine\.parts\.build/, JSON.stringify(settings));
  }
});

test("the slit and the pinhole work the same from both sides", () => {
  for (const settings of [{ width: 100e-6 }, { shape: "pinhole", diameter: 100e-6 }]) {
    const through = [0, 180].map((angle) => run([
      hene(), { id: "slit", kind: "slit", x: 0.01, y: 0, angle: angle * DEG, settings: settings }, { id: "card", kind: "screen", x: 0.5, y: 0, angle: 0 }
    ]));
    const powers = through.map((result) => hitOn(result, "card")[0].power);
    assert.ok(powers[0] > 0.01 * HENE_MW);
    assertClose(powers[1], powers[0], 1e-9, JSON.stringify(settings));
  }
});

test("a laser's housing in a wide beam: a disc from the front, a long shadow from the side; the light that misses it lands on a screen behind", () => {
  const onto = (angle, y) => {
    const result = run([
      hene({ x: -0.9 }),
      { id: "spread", kind: "lens", x: -0.8, y: 0, angle: 0, settings: { focal: -0.02, size: 12e-3 } },
      { id: "other", kind: "hene", x: 0.4, y: y || 0, angle: angle * DEG, settings: { on: false } },
      { id: "card", kind: "screen", x: 0.9, y: 0, angle: 0 }
    ]);
    const into = result.segments.findIndex((s) => s.finish.partId === "other");
    return { result, arriving: result.segments[into] };
  };
  const front = onto(180);
  assert.equal(front.arriving.finish.kind, "into-laser");
  assertClose(front.arriving.finish.share, shareOnAll(front.arriving, { kind: "hene", angle: 180 * DEG }, (x, y) => Math.hypot(x, y) < 22.2e-3), 3e-3,
    "a 44.4 mm disc, its clamps and its posts");
  assert.equal(hitOn(front.result, "card").length, 1, "the rest lands on the screen behind the laser");
  // From the side, the beam on the middle of the housing (0.30 m, and 15 mm
  // for its cable's end): only the light above and below it goes past.
  const side = onto(90, 0.1575);
  assert.equal(side.arriving.finish.kind, "stopped");
  assertClose(side.arriving.finish.outline.across, 0.1575, 1e-9);
  assertClose(side.arriving.finish.share, shareOnAll(side.arriving, { kind: "hene", y: 0.1575, angle: 90 * DEG }, (x, y) => Math.abs(y) < 22.2e-3), 3e-3,
    "a 315 × 44.4 mm shadow, and the clamps' and posts' under it");
  // The laser's own narrow beam coming back is all on its front.
  const back = run([hene(), { id: "m", kind: "mirror", x: 0.3, y: 0, angle: 180 * DEG }]);
  assert.equal(JSON.stringify(back.flags.intoLaser), '["laser"]');
  assert.equal(back.segments.length, 2, "nothing goes on past it");
  assert.equal(back.segments[1].finish.share, 1);
});

test("light past a part leaves its shadow: a lens right behind another gets nothing round the first", () => {
  const lens = (id, x, size) => ({ id: id, kind: "lens", x: x, y: 0, angle: 0, settings: { focal: 0.2, size: size } });
  const lamp = { id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0 };
  const result = O.trace.run({ parts: [lamp, lens("small", 0.3, 0.0254), lens("behind", 0.33, 0.0254)], bounds: O.setups.LIGHT_BOUNDS });
  const past = result.segments.filter((segment) => segment.shadows.length > 0 && segment.sample === 0);
  assert.ok(past.length > 0, "light goes on past the small lens");
  past.filter((segment) => segment.finish.partId === "behind").forEach((segment) => {
    assert.ok(segment.finish.share < 0.02, "in the first one's shadow: " + segment.finish.share);
  });
});

// ----- Number 4: the gas lamp and the colour filters (doc §17) -----

function gasLamp(gas, extra) {
  return Object.assign({ id: "lamp", kind: "gasLamp", x: 0, y: 0, angle: 0, settings: { gas: gas } }, extra || {});
}

test("the gas lamp: each gas's own lines, unpolarized, one power for all; a dark lamp and a wrong gas", () => {
  // Textbook wavelengths (nm): the Balmer lines from Rydberg's formula with
  // hydrogen's constant 1.0967758e7 /m, turned into air (n = 1.00028).
  const balmer = [3, 4, 5, 6].map((n) => 1e9 / (1.0967758e7 * (1 / 4 - 1 / (n * n))) / 1.00028);
  const lines = {
    hydrogen: balmer,
    sodium: [589.0, 589.6],
    mercury: [404.7, 435.8, 546.1, 577.0, 579.1]
  };
  Object.keys(lines).forEach((gas) => {
    const sent = run([gasLamp(gas)]).segments;
    assert.equal(sent.length, lines[gas].length, gas);
    lines[gas].forEach((nm, i) => {
      assert.ok(sent.some((s) => Math.abs(s.lam * 1e9 - nm) < 0.06), gas + " " + nm.toFixed(1) + " nm (" + i + ")");
    });
  });
  for (const gas of Object.keys(O.sources.GASES)) {
    const sent = run([gasLamp(gas)]).segments;
    assertClose(sent.reduce((sum, s) => sum + s.power, 0), 2e-3, 1e-12, gas);
    for (const s of sent) {
      assert.ok(s.lam > 400e-9 && s.lam < 700e-9, "visible");
      assertClose(P.power(s.J0), s.power, 1e-12);
      assertClose(s.J0[0][0].re, s.J0[1][1].re, 1e-12, "unpolarized");
    }
  }
  const colours = (gas) => run([gasLamp(gas)]).segments.map((s) => s.lam);
  const yellow = colours("sodium");
  assert.ok(Math.abs(yellow[0] - yellow[1]) < 1e-9, "sodium: two lines that look like one");
  assert.equal(run([gasLamp("neon", { settings: { on: false } })]).segments.length, 0);
  assert.throws(() => run([gasLamp("argon")]), /gas must be one of hydrogen/);
  assert.throws(() => O.sources.beamsOf("gasLamp", { gas: "toString" }), /gas must be one of/);
});

test("the gas lamp behind the 300 /mm grating: sin θ = λ/d for each line of hydrogen", () => {
  const result = run([gasLamp("hydrogen"), { id: "grating", kind: "grating", x: 0.1, y: 0, angle: 0 }]);
  const expected = { 656.28: 11.36, 486.13: 8.39, 434.05: 7.48, 410.17: 7.07 };     // degrees
  Object.keys(expected).forEach((nm) => {
    const out = result.segments.filter((s) => Math.abs(s.lam * 1e9 - Number(nm)) < 0.01 && s.medium === "air" && s.dir.x > 0.5);
    const first = out.find((s) => Math.abs(Math.abs(angleOf(s.dir)) / DEG - expected[nm]) < 0.02);
    assert.ok(first, nm + " nm at " + expected[nm] + "°, got " + out.map((s) => (angleOf(s.dir) / DEG).toFixed(2)).join(", "));
  });
});

test("the colour filters: each passes its own laser and blocks the others; red passes infrared; what is not sent on is absorbed", () => {
  const through = (colour, kind, angle) => {
    const result = run([
      { id: "laser", kind: kind, x: 0, y: 0, angle: 0 },
      { id: "glass", kind: "colourFilter", x: 0.1, y: 0, angle: angle || 0, settings: { colour: colour } },
      { id: "meter", kind: "meter", x: 0.3, y: 0, angle: 0 }
    ]);
    const sent = result.segments[0].power;
    const back = result.segments.filter((s) => s.depth === 1 && s.dir.x < 0).reduce((sum, s) => sum + s.power, 0);
    return { on: hitOn(result, "meter").reduce((sum, hit) => sum + hit.power, 0) / sent, back: back / sent };
  };
  const passes = { red: ["hene", "pumpDiode"], green: ["green"], blue: ["violet"] };
  for (const colour of Object.keys(passes)) {
    for (const kind of ["hene", "green", "violet", "pumpDiode"]) {
      const seen = through(colour, kind);
      if (passes[colour].includes(kind)) assert.ok(seen.on > 0.7 && seen.on < 0.92, colour + " passes " + kind + ": " + seen.on);
      else assert.ok(seen.on < 2e-4, colour + " blocks " + kind + ": " + seen.on);
      assert.ok(Math.abs(seen.back - 0.042) < 0.002, "the glass's first face sends 4 % back");
      assert.ok(seen.on + seen.back < 1);
    }
  }
  // Nd:YAG's 1064 nm, which no source on the table gives by itself.
  assert.ok(O.parts.filterAt("red", 1064e-9) > 0.85 && O.parts.filterAt("green", 1064e-9) < 1e-3 && O.parts.filterAt("blue", 1064e-9) < 1e-3);
  // Smooth edges: half of the most at the edge, and no jump anywhere.
  assertClose(O.parts.filterAt("red", 600e-9), 0.45, 1e-3);
  for (const colour of ["red", "green", "blue"]) {
    for (let nm = 380; nm < 1100; nm += 1) {
      const step = Math.abs(O.parts.filterAt(colour, (nm + 1) * 1e-9) - O.parts.filterAt(colour, nm * 1e-9));
      assert.ok(step < 0.07, colour + " at " + nm + " nm: " + step);
    }
  }
  assert.ok(through("red", "hene", 75 * DEG).on < through("red", "hene").on, "turned, its faces reflect more of the upright light");
  assert.throws(() => O.parts.build({ kind: "colourFilter", settings: { colour: "pink" } }), /colour must be one of red, green, blue/);
});

// ----- Free-standing glass, curved and cylindrical optics (2027-01-02) -----
// Handbook: N-BK7 n = 1.51509 and N-SF11 n = 1.77862 at 632.8 nm. The
// numbers beside each test are worked out from these by hand.

// The block with the middle of its front face, 20 mm before its own, in the beam.
const glassBlock = (angle, glass) => run([hene(), { id: "block", kind: "glassBlock", x: 0.3, y: 0.02 * Math.sin(angle * DEG), angle: angle * DEG, settings: { glass: glass || "nbk7" } }]);
const abs2 = (c) => c.re * c.re + c.im * c.im;

test("the glass block: the light comes out parallel, shifted by t·sin(θ − θ′)/cos θ′", () => {
  // t = 40 mm. N-BK7: 30° → 7.89 mm, 45° → 13.36 mm, 60° → 20.71 mm; N-SF11, 45° → 16.03 mm.
  for (const [glass, n, angle, millimetres] of [["nbk7", 1.51509, 30, 7.89], ["nbk7", 1.51509, 45, 13.36], ["nbk7", 1.51509, 60, 20.71], ["nsf11", 1.77862, 45, 16.03]]) {
    const inside = Math.asin(Math.sin(angle * DEG) / n);
    const shift = 0.04 * Math.sin(angle * DEG - inside) / Math.cos(inside);
    assertClose(shift * 1e3, millimetres, 2e-3, "the number in the comment");
    const out = glassBlock(angle, glass).segments.find((s) => s.depth === 2 && s.medium === "air");
    assertClose(angleOf(out.dir), 0, 0, "parallel to itself", 1e-12);
    assertClose(Math.abs(out.start.y), shift, 1e-4, glass + " at " + angle + "°");
  }
});

test("the glass block's reflections: 4.19 % head on, 9.56 % and 0.91 % at 45°, and none at Brewster's angle for light in the plane", () => {
  // jones of the first face's reflection: [0][0] level light (p here), [1][1] upright (s).
  const reflected = (angle, glass) => {
    const ghost = glassBlock(angle, glass).segments.find((s) => s.depth === 1 && s.medium === "air");
    return { p: abs2(ghost.jones[0][0]), s: abs2(ghost.jones[1][1]) };
  };
  assertClose(reflected(0).s, 0.04194, 1e-3);
  assertClose(reflected(0).p, 0.04194, 1e-3);
  assertClose(reflected(45).s, 0.09559, 1e-3);
  assertClose(reflected(45).p, 0.009137, 2e-3);
  // tan θ = n: 56.57° and 60.65°; upright light there ((n² − 1)/(n² + 1))²: 15.45 % and 27.00 %.
  for (const [glass, n, brewster, upright] of [["nbk7", 1.51509, 56.574, 0.1545], ["nsf11", 1.77862, 60.654, 0.27]]) {
    assertClose(Math.atan(n) / DEG, brewster, 1e-4);
    assert.ok(reflected(brewster, glass).p < 1e-9, glass + ": " + reflected(brewster, glass).p);
    assertClose(reflected(brewster, glass).s, upright, 1e-3, glass);
  }
});

test("the right-angle prism: into a leg the light turns by 90°, into the long face it comes back parallel", () => {
  const through = (1 - 0.04194) ** 2;             // two faces of glass; the long face reflects everything
  for (const from of [0, 90]) {                   // into either leg
    const result = run([hene(), { id: "prism", kind: "rightPrism", x: 0.3, y: 0, angle: from === 0 ? 0 : 90 * DEG }]);
    const out = result.segments.filter((s) => s.medium === "air" && s.depth === 3)[0];
    assertClose(Math.abs(angleOf(out.dir)), 90 * DEG, 1e-9);
    assertClose(out.power / HENE_MW, through, 1e-3);
    assert.ok(!result.segments.some((s) => s.medium === "air" && s.depth === 2), "nothing goes out through the long face");
  }
  // The long face towards the light, and turned 5° from it: always back the
  // way it came, as far on the other side of the middle.
  for (const aside of [0, 5]) {
    const result = run([hene({ y: 4e-3 }), { id: "prism", kind: "rightPrism", x: 0.3, y: 0, angle: (-135 + aside) * DEG }]);
    const out = result.segments.filter((s) => s.medium === "air" && s.depth === 4 && s.dir.x < 0)[0];
    assertClose(Math.abs(angleOf(out.dir)), 180 * DEG, 1e-9, aside + "°");
    assertClose(out.power / HENE_MW, through, 2e-3);
    if (!aside) assertClose(out.start.y, -4e-3, 1e-6);
  }
});

test("the right-angle prism's long face stops reflecting everything at the critical angle, 41.30°", () => {
  // Turned by α the light meets it at 45° − α′, sin α = n sin α′: 41.30° at
  // α = 5.60° one way; the other way the angle only grows.
  const critical = Math.asin(1 / 1.51509) / DEG;
  assertClose(critical, 41.30, 1e-4);
  const edge = Math.asin(1.51509 * Math.sin((45 - critical) * DEG)) / DEG;
  assertClose(edge, 5.60, 2e-3);
  const leaks = (turn) => run([hene(), { id: "prism", kind: "rightPrism", x: 0.3, y: 0, angle: turn * DEG }]).segments
    .some((s) => s.medium === "air" && s.depth === 2);
  const sides = [edge + 0.05, -edge - 0.05].filter(leaks);
  assert.equal(sides.length, 1, "one way only");
  assert.ok(!leaks(Math.sign(sides[0]) * (edge - 0.05)));
});

test("the curved mirror: f = R/2 on its axis, f·cos θ across and f/cos θ up when it is turned, and a convex one spreads", () => {
  // A mirror changes the wavefront's curvature by 1/f: read off before and after it.
  const power = (focal, theta) => {
    const result = run([hene(), { id: "bowl", kind: "curvedMirror", x: 0.3, y: 0, angle: (180 - theta) * DEG, settings: { focal: focal } }]);
    const [before, after] = result.segments;
    assertClose(after.power, 0.99 * HENE_MW, 1e-9);
    assertClose(Math.abs(Math.abs(angleOf(after.dir)) - Math.PI), 2 * theta * DEG, 1e-6, "and it turns the light as a flat one", 1e-12);
    const bend = (q) => O.complex.div({ re: 1, im: 0 }, q).re;
    return { h: bend(before.qEnd.h) - bend(after.qStart.h), v: bend(before.qEnd.v) - bend(after.qStart.v) };
  };
  for (const focal of [0.1, 0.5, -0.1]) {
    assertClose(power(focal, 0).h, 1 / focal, 1e-9);
    assertClose(power(focal, 0).v, 1 / focal, 1e-9);
    assertClose(power(focal, 30).h, 1 / (focal * Math.cos(30 * DEG)), 1e-9);
    assertClose(power(focal, 30).v, Math.cos(30 * DEG) / focal, 1e-9);
  }
});

test("the curved mirror's rays: one 5 mm beside its axis crosses it where a sphere sends it, R − R/(2 cos φ)", () => {
  const offset = 5e-3;
  for (const focal of [0.1, -0.1]) {
    const result = run([hene({ y: offset }), { id: "bowl", kind: "curvedMirror", x: 0.3, y: 0, angle: 180 * DEG, settings: { focal: focal } }]);
    const back = result.segments[1];
    const crossing = back.start.x - back.start.y * back.dir.x / back.dir.y;
    const radius = 0.2;                                          // R = 2f
    const fromMirror = radius - radius / (2 * Math.cos(Math.asin(offset / radius)));
    assertClose(0.3 - crossing, Math.sign(focal) * fromMirror, 1e-6, focal + " m");
  }
});

test("the cylindrical lens: a line at its focus, λf/(πw) thin and as long as the beam; turned, the other way round", () => {
  const at = (settings, x) => {
    const result = run([
      hene(),
      { id: "lens", kind: "cylinderLens", x: 0.05, y: 0, angle: 0, settings: settings },
      { id: "card", kind: "screen", x: x, y: 0, angle: 0 }
    ]);
    const [hit] = hitOn(result, "card");
    return { h: width(hit.qh, hit.lam), v: width(hit.qv, hit.lam) };
  };
  // f = 50 mm is 50.17 mm at 632.8 nm (× 0.5168/0.51509). The glass: a curve
  // of R = 25.84 mm over ±12.7 mm is 3.34 mm deep, so it is 5.14 mm thick,
  // and the focus lies f − 5.14/n = 46.77 mm behind the flat face. The
  // beam's radius on the lens is 0.405 mm: the line is 0.0250 mm by 0.405 mm.
  const focus = 0.05 + 5.14e-3 / 2 + 46.77e-3;
  const line = at({ focal: 0.05 }, focus);
  assertClose(line.h, 632.8e-9 * 0.0502 / (Math.PI * 0.405e-3), 0.01);
  assertClose(line.h, 25.0e-6, 0.01);
  assertClose(line.v, 0.405e-3, 0.01);
  const level = at({ focal: 0.05, curved: "up" }, focus);
  assertClose(level.v, line.h, 0.01);
  assertClose(level.h, line.v, 0.01);
  // A ray beside the axis is bent by the upright cylinder only.
  const ray = (curved) => run([hene({ y: 3e-3 }), { id: "lens", kind: "cylinderLens", x: 0.05, y: 0, angle: 0, settings: { curved: curved } }])
    .segments.find((s) => s.depth === 2 && s.medium === "air").dir.y;
  assertClose(ray("across"), -3e-3 / 0.1, 0.02);
  assertClose(ray("up"), 0, 0, "straight on", 1e-12);
});

test("two cylindrical lenses, −50 and +100 mm, round off the violet laser's oval beam", () => {
  const card = (parts) => {
    const [hit] = hitOn(run([{ id: "violet", kind: "violet", x: 0, y: 0, angle: 0 }].concat(parts, { id: "card", kind: "screen", x: 0.3, y: 0, angle: 0 })), "card");
    return width(hit.qv, hit.lam) / width(hit.qh, hit.lam);
  };
  const oval = card([]);
  assert.ok(oval > 1.8, "about twice as high as wide: " + oval);
  const round = card([
    { id: "spread", kind: "cylinderLens", x: 0.1, y: 0, angle: 0, settings: { focal: -0.05 } },
    { id: "gather", kind: "cylinderLens", x: 0.15, y: 0, angle: 0, settings: { focal: 0.1 } }
  ]);
  assertClose(round, oval / 2, 0.06, "twice as wide as before");
});

test("a wide beam on free-standing glass: what misses the prism goes past it, as much as its square front leaves", () => {
  // The prism seen from its leg is 25 × 25 mm; its clamp's bar stands 15.5 to
  // 20.5 mm beside the middle, and under it are its plate and its post.
  const wide = { id: "lamp", kind: "lamp", x: 0, y: 0, angle: 0 };
  const result = run([wide, { id: "prism", kind: "rightPrism", x: 0.3, y: 0, angle: 0 }]);
  const first = result.segments.filter((s) => s.parent === -1);
  first.forEach((s) => {
    const expected = shareOnAll(s, { kind: "rightPrism", angle: 0 }, (x, y) => Math.abs(y) < 12.5e-3 && (Math.abs(x) < 12.5e-3 || (x > 15.5e-3 && x < 20.5e-3)), 400);
    const index = result.segments.indexOf(s);
    const past = result.segments.filter((one) => one.parent === index && one.medium === "air" && one.dir.x > 0.999).reduce((sum, one) => sum + one.power, 0);
    // Where the light finds its way past is looked for in steps across the beam: to half a percent of it, and what falls on a clamp is counted only
    // from a thousandth on.
    assertClose(past / s.power, 1 - expected, 0, "past it", 8e-3);
  });
});
