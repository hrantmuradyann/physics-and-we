"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, deepFreeze } = require("./helpers.js");

const C = loadEngine().complex;

function assertComplex(actual, re, im, label) {
  assertClose(actual.re, re, 1e-12, (label || "") + " re", 1e-12);
  assertClose(actual.im, im, 1e-12, (label || "") + " im", 1e-12);
}

test("arithmetic: (1 + 2i)(3 − i) = 5 + 5i, its quotient, conjugate, size and angle", () => {
  const a = deepFreeze(C.of(1, 2));
  const b = deepFreeze(C.of(3, -1));
  assertComplex(C.add(a, b), 4, 1, "sum");
  assertComplex(C.sub(a, b), -2, 3, "difference");
  assertComplex(C.mul(a, b), 5, 5, "product");
  assertComplex(C.mul(C.div(a, b), b), 1, 2, "quotient");
  assertComplex(C.conj(a), 1, -2, "conjugate");
  assertComplex(C.scale(a, 2), 2, 4, "scaled");
  assertClose(C.abs2(a), 5, 1e-12);
  assertClose(C.abs(a), Math.sqrt(5), 1e-12);
  assertClose(C.arg(C.of(0, 1)), Math.PI / 2, 1e-12);
  assertComplex(C.expi(Math.PI / 2), 0, 1, "e^(iπ/2)");
  assertComplex(C.of(7), 7, 0, "a real number");
});

test("sqrt is the principal root: its real part is never negative, and its square is the number", () => {
  for (const [re, im] of [[4, 0], [-4, 0], [0, 2], [0, -2], [-3, 4], [-3, -4], [1e-20, 5]]) {
    const z = C.of(re, im);
    const root = C.sqrt(z);
    assert.ok(root.re >= 0, "re ≥ 0 for " + re + ", " + im);
    assertComplex(C.mul(root, root), re, im, "square of the root of " + re + ", " + im);
  }
  assertComplex(C.sqrt(C.of(-4, 0)), 0, 2, "√−4 = 2i");
  assertComplex(C.sqrt(C.of(-4, -0.0)), 0, 2, "√(−4 − 0i)");
});

test("2 × 2 matrices: rotation, product, apply, dagger, trace", () => {
  const turn = C.rotation(Math.PI / 2);
  const v = C.apply(turn, [C.of(1), C.of(0)]);
  assertComplex(v[0], 0, 0, "x of R(90°)·h");
  assertComplex(v[1], 1, 0, "y of R(90°)·h: h turns towards v");
  const back = C.matMul(C.rotation(-Math.PI / 2), turn);
  assertComplex(back[0][0], 1, 0); assertComplex(back[0][1], 0, 0);
  assertComplex(back[1][0], 0, 0); assertComplex(back[1][1], 1, 0);

  const m = deepFreeze(C.matrix(C.of(1, 1), C.of(2, -1), C.of(0, 3), C.of(4)));
  const d = C.dagger(m);
  assertComplex(d[0][1], 0, -3, "dagger swaps and conjugates");
  assertComplex(d[1][0], 2, 1);
  assertComplex(C.trace(m), 5, 1, "trace");
  const id = C.matMul(m, C.identity());
  assertComplex(id[1][0], 0, 3, "M·I = M");
  const s = C.matScale(C.diag(C.of(1), C.of(2)), C.of(0, 1));
  assertComplex(s[1][1], 0, 2, "scaled by i");
  const mv = C.apply(m, [C.of(1), C.of(0, 1)]);
  assertComplex(mv[0], 2, 3, "(1 + i)·1 + (2 − i)·i");
});
