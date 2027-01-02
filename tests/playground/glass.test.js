/* glass.js against docs/playground-physics.md §2's worked values. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEngine, assertClose, deepFreeze } = require("./helpers.js");

const glass = loadEngine().glass;
const nm = 1e-9;

function n(name, lam) { return glass.index(deepFreeze({ glass: name, lam: lam * nm })); }
function ng(name, lam) { return glass.groupIndex(deepFreeze({ glass: name, lam: lam * nm })); }

test("N-BK7, N-SF11 and fused silica: the doc's indices and group indices", () => {
  const table = {
    nbk7: [[405, 1.53020, 1.5820], [532, 1.51947, 1.5489], [587.6, 1.51680, 1.5414], [632.8, 1.51509, 1.5368]],
    nsf11: [[405, 1.84213, 2.1011], [532, 1.79482, 1.9097], [587.6, 1.78472, 1.8745], [632.8, 1.77860, 1.8543]]
  };
  for (const name of Object.keys(table)) {
    for (const [lam, index, group] of table[name]) {
      assertClose(n(name, lam), index, 0, name + " n at " + lam, 2e-5);
      assertClose(ng(name, lam), group, 0, name + " n_g at " + lam, 2e-4);
    }
  }
  for (const [lam, index] of [[405, 1.46958], [532, 1.46071], [587.6, 1.45846], [632.8, 1.45702]]) {
    assertClose(n("fusedSilica", lam), index, 0, "fused silica at " + lam, 2e-5);
  }
});

test("Schott's catalogue n_d at 587.6 nm, and B270's table from its fit", () => {
  assertClose(n("nbk7", 587.6), 1.51680, 0, "N-BK7 n_d", 1e-5);
  assertClose(n("nsf11", 587.6), 1.78472, 0, "N-SF11 n_d", 2e-5);
  assertClose(n("nsf1", 587.6), 1.71736, 0, "N-SF1 n_d", 2e-5);
  for (const [lam, index] of [[435.8, 1.5341], [546.1, 1.5251], [587.6, 1.5230], [643.8, 1.5207]]) {
    assertClose(n("b270", lam), index, 0, "B270 at " + lam, 3e-4);
  }
});

test("quartz: n_e − n_o as in the doc (the wave plates' retardance comes from it)", () => {
  for (const [lam, difference] of [[405, 0.009542], [532, 0.009191], [587.6, 0.009102], [632.8, 0.009045]]) {
    assertClose(n("quartzE", lam) - n("quartzO", lam), difference, 0, "birefringence at " + lam, 2e-6);
  }
});

test("ruby: sapphire's ordinary index, 1.763 at its laser line, as the laser lab's 1.76", () => {
  assertClose(n("ruby", 694.3), 1.763, 0, "ruby at 694.3", 1e-3);
  assertClose(n("ruby", 587.6), 1.768, 0, "sapphire n_d", 1e-3);
});

test("Nd:YAG: YAG's index, 1.815 at its laser line, as the laser lab's 1.82; the gas tube's is 1", () => {
  assertClose(n("yag", 1064), 1.815, 0, "YAG at 1064", 1e-3);
  assertClose(n("yag", 808), 1.822, 0, "YAG at 808", 1e-3);
  assert.equal(n("gas", 632.8), 1);
  assert.equal(ng("gas", 632.8), 1);
});

test("dispersion: every glass is denser in the blue, and its group index is above its index", () => {
  for (const name of glass.NAMES) {
    if (name === "gas") continue;
    assert.ok(n(name, 405) > n(name, 532) && n(name, 532) > n(name, 632.8), name + " falls with λ");
    assert.ok(ng(name, 532) > n(name, 532), name + ": n_g > n (normal dispersion)");
  }
});

test("names itself, and refuses an unknown glass, a wavelength outside its fit, or an extra input", () => {
  assert.deepEqual(Array.from(glass.NAMES).sort(), ["b270", "calciteE", "calciteO", "fusedSilica", "gas", "ktpY", "ktpZ", "nbk7", "nsf1", "nsf11", "quartzE", "quartzO", "ruby", "tgg", "water", "yag"]);
  assert.throws(() => glass.index({ glass: "crown", lam: 500e-9 }), /OpticsEngine\.glass\.index: glass must be one of/);
  assert.throws(() => glass.index({ glass: "nbk7", lam: 10e-6 }), /lam must be/);
  assert.throws(() => glass.groupIndex({ glass: "nbk7", lam: 500 }), /OpticsEngine\.glass\.groupIndex: lam/);
  assert.throws(() => glass.index({ glass: "nbk7", lam: 500e-9, n: 1 }), /n is not one of its inputs/);
});
