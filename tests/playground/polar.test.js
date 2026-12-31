/* polar.js against docs/playground-physics.md §5 and §12's checks. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, DEG } = require("./helpers.js");

const O = loadEngine();
const P = O.polar;
const C = O.complex;

const VERTICAL = () => P.coherency({ power: 1, angle: 90 * DEG, ratio: 1e12 });

function chain(J, ...elements) {
  let out = J;
  for (const m of elements) out = P.transform(m, out);
  return out;
}

test("Malus: vertical light through a polarizer at θ keeps cos²(θ − 90°)", () => {
  for (const degrees of [0, 30, 45, 60, 90, 135]) {
    const M = P.polarizer({ theta: degrees * DEG, tPass: 1, tBlock: 0 });
    assertClose(P.power(chain(VERTICAL(), M)), Math.cos((degrees - 90) * DEG) ** 2, 1e-9, "at " + degrees + "°", 1e-12);
  }
  // A real one: tPass at its best, tBlock = tPass/ER.
  const crossed = P.polarizer({ theta: 0, tPass: 0.8, tBlock: 0.8 / 17500 });
  assertClose(P.power(chain(VERTICAL(), crossed)), 0.8 / 17500, 1e-6, "crossed, the extinction ratio's leak");
});

test("a λ/2 plate at θ turns straight light by 2θ; a λ/4 at 45° makes vertical light circular, S₃ = +1", () => {
  for (const degrees of [10, 22.5, 30]) {
    const half = P.wavePlate({ theta: (90 + degrees) * DEG, retard: Math.PI });
    const out = P.ellipse(chain(VERTICAL(), half));
    const expected = ((90 + 2 * degrees + 90) % 180) - 90;     // as an azimuth from −90° to 90°
    assertClose(out.azimuth / DEG, expected, 1e-9, "turned by " + 2 * degrees + "°");
    assertClose(out.ellipticity, 0, 0, "still straight", 1e-9);
  }
  const quarter = P.wavePlate({ theta: 45 * DEG, retard: Math.PI / 2 });
  const s = P.stokes(chain(VERTICAL(), quarter));
  assertClose(s[3] / s[0], 1, 1e-9, "S₃ = +1: counterclockwise, looking into the beam");
  assertClose(P.ellipse(chain(VERTICAL(), quarter)).ellipticity, Math.PI / 4, 1e-9, "χ = π/4");
});

test("vertical light, a λ/2 plate turned t from vertical, then a polarizing cube: transmitted sin²2t (G8)", () => {
  // The doc's cube: T_p 0.95, R_p 0.05, T_s 0.0009, R_s 0.9991 (h = p, v = s).
  const cube = P.splitter({ reflH: 0.05, reflV: 0.9991, transH: 0.95, transV: 0.0009, n1: 1.5, n2: 1.5 });
  const ideal = P.splitter({ reflH: 0, reflV: 1, transH: 1, transV: 0, n1: 1.5, n2: 1.5 });
  for (const degrees of [0, 10, 22.5, 45]) {
    const half = P.wavePlate({ theta: (90 + degrees) * DEG, retard: Math.PI });
    const through = P.power(chain(VERTICAL(), half, ideal.transmit));
    assertClose(through, Math.sin(2 * degrees * DEG) ** 2, 1e-9, "ideal at " + degrees + "°", 1e-12);
    const real = P.power(chain(VERTICAL(), half, cube.transmit)) + P.power(chain(VERTICAL(), half, cube.reflect));
    assertClose(real, 1, 1e-9, "the real cube loses nothing: its two ports add up");
  }
});

test("zero-order quartz plates: Γ = π at the design wavelength, 1.21π for a 633 nm λ/2 plate at 532 nm", () => {
  assertClose(P.retardance({ lam: 632.8e-9, design: 632.8e-9, kind: "half" }), Math.PI, 1e-12);
  assertClose(P.retardance({ lam: 405e-9, design: 405e-9, kind: "quarter" }), Math.PI / 2, 1e-12);
  assertClose(P.retardance({ lam: 532e-9, design: 632.8e-9, kind: "half" }) / Math.PI, 1.21, 0, "", 0.005);
  assert.throws(() => P.retardance({ lam: 532e-9, design: 532e-9, kind: "full" }), /kind must be "half" or "quarter"/);
});

test("a mirror turns circular light the other way; two mirrors bring it back", () => {
  const circular = chain(VERTICAL(), P.wavePlate({ theta: 45 * DEG, retard: Math.PI / 2 }));
  const once = P.stokes(chain(circular, P.mirror(1)));
  const twice = P.stokes(chain(circular, P.mirror(1), P.mirror(1)));
  assertClose(once[3], -1, 1e-9, "one mirror: S₃ = −1");
  assertClose(twice[3], 1, 1e-9, "two: S₃ = +1 again");
  assertClose(P.power(chain(circular, P.mirror(0.99))), 0.99, 1e-12, "R = 0.99");
});

test("a lossless splitter: whatever two beams come in, the two outputs carry all their power", () => {
  // One beam comes in from each side, both vertical, with any phase between
  // them: at a cube's coating (glass on both sides) and a plate's (air, glass).
  const shares = { reflH: 0.6, reflV: 0.4, transH: 0.4, transV: 0.6 };
  for (const [n1, n2] of [[1.5, 1.5], [1, 1.5]]) {
    const front = P.splitter({ ...shares, n1: n1, n2: n2 });
    const behind = P.splitter({ ...shares, n1: n2, n2: n1 });
    const t = front.transmit[1][1];
    for (const phase of [0, 0.7, Math.PI / 2, 2.5]) {
      const a = C.of(0.8);
      const b = C.scale(C.expi(phase), 0.6);
      const out1 = C.add(C.mul(t, a), C.mul(behind.reflect[1][1], b));
      const out2 = C.add(C.mul(front.reflect[1][1], a), C.mul(t, b));
      assertClose(C.abs2(out1) + C.abs2(out2), C.abs2(a) + C.abs2(b), 1e-12, n1 + " to " + n2 + " at phase " + phase);
    }
  }
  assert.throws(() => P.splitter({ reflH: 0.6, reflV: 0.5, transH: 0.5, transV: 0.5, n1: 1, n2: 1.5 }), /at most 1/);
});

test("a one-way mirror: along its axis through from the back, turned back from the front; it never makes light", () => {
  for (const theta of [0, 90 * DEG, 30 * DEG]) {
    const back = P.oneWay({ theta: theta, fromBack: true });
    const front = P.oneWay({ theta: theta, fromBack: false });
    // Light coming from the front sees the axis at 180° − θ (h turns round).
    const pure = (angle) => P.coherency({ power: 1, angle: angle, ratio: 1e12 });
    assertClose(P.power(chain(pure(theta), back)), 1, 1e-9, "from the back: through");
    assertClose(P.power(chain(pure(Math.PI - theta), front)), 1, 1e-9, "from the front: reflected");
    assertClose(P.power(chain(pure(theta + Math.PI / 2), back)), 0, 0, "across the axis: absorbed", 1e-9);
    assertClose(P.power(chain(pure(Math.PI / 2 - theta), front)), 0, 0, "from the front too", 1e-9);
    // Both leave by the front: whatever comes from the two sides at once,
    // with any phase, no more light leaves than came.
    const act = (m, e) => [C.add(C.mul(m[0][0], e[0]), C.mul(m[0][1], e[1])), C.add(C.mul(m[1][0], e[0]), C.mul(m[1][1], e[1]))];
    const size = (e) => C.abs2(e[0]) + C.abs2(e[1]);
    for (const phase of [0, 1, 2, 3, 4, 5]) {
      const a = [C.of(Math.cos(theta)), C.of(Math.sin(theta))];
      const b = [C.scale(C.expi(phase), -Math.cos(theta)), C.scale(C.expi(phase), Math.sin(theta))];
      const through = act(back, a);
      const turned = act(front, b);
      assertClose(size([C.add(through[0], turned[0]), C.add(through[1], turned[1])]), size(a) + size(b), 1e-12, "phase " + phase);
    }
  }
  assert.throws(() => P.oneWay({ theta: 0, fromBack: 1 }), /fromBack/);
});

test("sources: the HeNe's 500:1, the unpolarized lamp, a pure field", () => {
  const hene = P.coherency({ power: 5e-3, angle: 90 * DEG, ratio: 500 });
  assertClose(P.power(hene), 5e-3, 1e-12, "power");
  assertClose(hene[1][1].re / hene[0][0].re, 500, 1e-9, "500:1, vertical");
  assertClose(P.ellipse(hene).degree, 499 / 501, 1e-12, "degree of polarization");
  const lamp = P.coherency({ power: 4.3e-3, angle: 0, ratio: 1 });
  assertClose(P.ellipse(lamp).degree, 0, 0, "unpolarized", 1e-15);
  // Half the lamp's light gets through any polarizer.
  assertClose(P.power(chain(lamp, P.polarizer({ theta: 1.1, tPass: 1, tBlock: 0 }))), 4.3e-3 / 2, 1e-12);
  const field = P.fromField([C.of(0.6), C.of(0, 0.8)]);
  assertClose(P.power(field), 1, 1e-12, "|E|²");
  assertClose(P.ellipse(field).degree, 1, 1e-12, "a field is fully polarized");
  assert.throws(() => P.coherency({ power: 1, angle: 0, ratio: 0.5 }), /OpticsEngine\.polar\.coherency: ratio/);
});
