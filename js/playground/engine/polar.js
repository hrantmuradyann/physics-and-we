/* ============================================================================
   polar.js — polarization: Jones matrices, coherency matrices, Stokes.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (stage P3; docs/playground-physics.md
   §0 conventions, §4, §5).

   - A beam's field is (E_h, E_v) in its own basis h = ẑ × k̂ (horizontal,
     across the beam) and v = ẑ (up); |E_h|² + |E_v|² is its power in W.
   - A part's axis angle θ is measured from h towards v: counterclockwise
     for someone looking into the beam. Vertical light is at 90°.
   - A source is a coherency matrix J = ⟨E E†⟩ (W): it can be partly
     polarized (the HeNe's 500:1) or not at all (the lamp). A path through
     parts is one Jones matrix M; what comes out is M J M†, its power the
     trace.
   - S₃ > 0 means the field turns counterclockwise for someone looking into
     the beam. The engine never says "left" or "right" (books disagree).
   - A wave plate's common phase (the light's delay in the quartz) belongs
     to the phase path, as with any glass; its matrix carries only the
     difference Γ between its two axes.

     var P = OpticsEngine.polar;
     var J = P.coherency({ power: 5e-3, angle: Math.PI / 2, ratio: 500 });
     var M = P.polarizer({ theta: Math.PI / 4, tPass: 1, tBlock: 0 });
     P.power(P.transform(M, J));                       // ≈ 2.5e-3 (Malus)

   transform, power, stokes, ellipse, named and sum are plain arithmetic and do not
   check their inputs; the functions that take physical values do.

   Tests: tests/playground/polar.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var C = O.complex;
  var check = root.LaserEngine.check;

  // R(θ)·T₀·R(−θ): T₀ turned so its first axis lies at θ.
  function turned(base, theta) {
    return C.matMul(C.matMul(C.rotation(theta), base), C.rotation(-theta));
  }

  // A linear polarizer: power transmittances tPass along its axis, tBlock
  // across it (tBlock = tPass/extinction ratio), no phase between them.
  function polarizer(params) {
    var where = "OpticsEngine.polar.polarizer";
    check.params(where, params, ["theta", "tPass", "tBlock"]);
    var theta = check.finite(where, "theta", params.theta);
    var tPass = check.between(where, "tPass", params.tPass, 0, 1);
    var tBlock = check.between(where, "tBlock", params.tBlock, 0, 1);
    return turned(C.diag(C.of(Math.sqrt(tPass)), C.of(Math.sqrt(tBlock))), theta);
  }

  // A wave plate, its fast (ordinary) axis at theta, the slow one behind by
  // retard = Γ: diag(1, e^(iΓ)) turned to θ. Γ = π is a λ/2 plate, π/2 a λ/4.
  function wavePlate(params) {
    var where = "OpticsEngine.polar.wavePlate";
    check.params(where, params, ["theta", "retard"]);
    var theta = check.finite(where, "theta", params.theta);
    var retard = check.finite(where, "retard", params.retard);
    return turned(C.diag(C.of(1), C.expi(retard)), theta);
  }

  // Γ(λ) of a zero-order quartz plate made for the wavelength design:
  // its thickness gives Γ = π ("half") or π/2 ("quarter") there, and
  // Γ = 2π·(n_e − n_o)(λ)·d/λ elsewhere. A 633 nm λ/2 plate at 532 nm: 1.21π.
  function retardance(params) {
    var where = "OpticsEngine.polar.retardance";
    check.params(where, params, ["lam", "design", "kind"]);
    var lam = check.between(where, "lam", params.lam, 300e-9, 2500e-9);
    var design = check.between(where, "design", params.design, 300e-9, 2500e-9);
    if (params.kind !== "half" && params.kind !== "quarter") {
      check.fail(where, 'kind must be "half" or "quarter", got ' + check.describe(params.kind) + ".");
    }
    var wanted = params.kind === "half" ? Math.PI : Math.PI / 2;
    var thickness = wanted * design / (2 * Math.PI * birefringence(design));
    return 2 * Math.PI * birefringence(lam) * thickness / lam;
  }

  function birefringence(lam) {
    return O.glass.index({ glass: "quartzE", lam: lam }) - O.glass.index({ glass: "quartzO", lam: lam });
  }

  // ----- Turning the light's polarization (doc §17) -----
  // Both angles are from h towards v: above 0 is counterclockwise for
  // someone looking into the beam.

  // Sugar: how far one metre of a solution with this much table sugar
  // (g in 100 ml) turns light, rad/m. Clockwise, so below 0, whichever way
  // the light goes: light that a mirror sends back is turned back. 66.5° for
  // 10 cm of 100 g in 100 ml at 589.3 nm, and more for shorter waves, as
  // 1/(λ² − λ₀²) with λ₀ = 146 nm.
  var SUGAR = { turn: 665 * Math.PI / 180, at: 589.3e-9, lam0: 146e-9 };

  function sugarTurn(params) {
    var where = "OpticsEngine.polar.sugarTurn";
    check.params(where, params, ["lam", "sugar"]);
    var lam = check.between(where, "lam", params.lam, 300e-9, 2500e-9);
    var sugar = check.between(where, "sugar", params.sugar, 0, 100);
    return -SUGAR.turn * sugar / 100 *
      (SUGAR.at * SUGAR.at - SUGAR.lam0 * SUGAR.lam0) / (lam * lam - SUGAR.lam0 * SUGAR.lam0);
  }

  // The Faraday effect in TGG, its Verdet constant, rad/(T·m): light going
  // along the magnet's field is turned clockwise (below 0), light going
  // against it just as far the other way. So seen from one side both turn
  // alike, and light that a mirror sends back turns as far again. −133 at
  // 632.8 nm.
  var TGG = { strength: 4.45e7 * 1e-18, lam0: 258.2e-9 };

  function verdet(lam) {
    check.between("OpticsEngine.polar.verdet", "lam", lam, 300e-9, 2500e-9);
    return -TGG.strength / (lam * lam - TGG.lam0 * TGG.lam0);
  }

  // A mirror of power reflectance refl, the same for h and v: √R·diag(1, −1).
  // h flips with k̂, so circular light comes back turning the other way.
  function mirror(refl) {
    var r = Math.sqrt(check.between("OpticsEngine.polar.mirror", "refl", refl, 0, 1));
    return C.diag(C.of(r), C.of(-r));
  }

  // A coated (lossless or lossy) splitter, power fractions per axis:
  // reflected s·diag(√R_h, −√R_v), transmitted diag(√T_h, √T_v). n1 is the
  // index on the side the light comes from, n2 the one past the coating;
  // they set the phase s of the reflection:
  // - a cube, the same glass on both sides: s = i, a quarter wave from
  //   either side;
  // - a plate, glass on one side and air on the other: s = 1 from the air
  //   (half a wave lost, as at a mirror), s = −1 from the glass (none).
  // With R + T = 1 each axis is unitary either way, so the two outputs of an
  // interferometer add up to its input (docs/playground-physics.md §4).
  function splitter(params) {
    var where = "OpticsEngine.polar.splitter";
    check.params(where, params, ["reflH", "reflV", "transH", "transV", "n1", "n2"]);
    var reflH = check.between(where, "reflH", params.reflH, 0, 1);
    var reflV = check.between(where, "reflV", params.reflV, 0, 1);
    var transH = check.between(where, "transH", params.transH, 0, 1);
    var transV = check.between(where, "transV", params.transV, 0, 1);
    if (reflH + transH > 1 + 1e-12 || reflV + transV > 1 + 1e-12) {
      check.fail(where, "a splitter cannot send out more than comes in: R + T must be at most 1 for each axis.");
    }
    var n1 = check.positive(where, "n1", params.n1);
    var n2 = check.positive(where, "n2", params.n2);
    var phase = C.of(0, 1);
    if (n1 < n2) phase = C.of(1);
    if (n1 > n2) phase = C.of(-1);
    return {
      reflect: C.diag(C.scale(phase, Math.sqrt(reflH)), C.scale(phase, -Math.sqrt(reflV))),
      transmit: C.diag(C.of(Math.sqrt(transH)), C.of(Math.sqrt(transV)))
    };
  }

  // A one-way mirror (an ideal optical isolator; docs/playground-physics.md
  // §4): light polarized along its axis θ goes through from the back, and is
  // reflected from the front with its polarization turned by 90°. Light
  // polarized across the axis is absorbed, as in a polarizer. The turn is
  // not a choice: light from the back and light from the front leave by the
  // same way, and only at right angles can they do that with none made. So
  // no such mirror can work for every polarization at once.
  // One matrix: through for light from the back (along the part's own axis
  // +u, fromBack true), reflected for light from the front.
  function oneWay(params) {
    var where = "OpticsEngine.polar.oneWay";
    check.params(where, params, ["theta", "fromBack"]);
    var theta = check.finite(where, "theta", params.theta);
    if (typeof params.fromBack !== "boolean") check.fail(where, "fromBack must be true or false.");
    var along = [Math.cos(theta), Math.sin(theta)];
    var across = [-Math.sin(theta), Math.cos(theta)];
    // Light from the front sees the axis at 180° − θ (h turns round with the beam).
    var alongFromFront = [-along[0], along[1]];
    return params.fromBack ? turnsInto(along, along) : turnsInto(alongFromFront, across);
  }

  // The matrix that takes the part of a field along `from` and sends it out
  // along `to` (unit vectors [h, v]).
  function turnsInto(from, to) {
    return C.matrix(
      C.of(to[0] * from[0]), C.of(to[0] * from[1]),
      C.of(to[1] * from[0]), C.of(to[1] * from[1])
    );
  }

  // ----- The light itself -----

  // Linearly polarized light at angle, partly: ratio is the power along the
  // angle over the power across it (500 for the HeNe's 500:1; 1 is
  // unpolarized). J = P/(ratio + 1)·(I + (ratio − 1)·e e†).
  function coherency(params) {
    var where = "OpticsEngine.polar.coherency";
    check.params(where, params, ["power", "angle", "ratio"]);
    var power = check.atLeast(where, "power", params.power, 0);
    var angle = check.finite(where, "angle", params.angle);
    var ratio = check.atLeast(where, "ratio", params.ratio, 1);
    var e = [Math.cos(angle), Math.sin(angle)];
    var share = power / (ratio + 1);
    var extra = share * (ratio - 1);
    return C.matrix(
      C.of(share + extra * e[0] * e[0]), C.of(extra * e[0] * e[1]),
      C.of(extra * e[1] * e[0]), C.of(share + extra * e[1] * e[1])
    );
  }

  // E E† of a field E = [E_h, E_v] (complex).
  function fromField(field) {
    var h = field[0];
    var v = field[1];
    return C.matrix(
      C.of(C.abs2(h)), C.mul(h, C.conj(v)),
      C.mul(v, C.conj(h)), C.of(C.abs2(v))
    );
  }

  // M J M†
  function transform(jones, J) {
    return C.matMul(C.matMul(jones, J), C.dagger(jones));
  }

  function power(J) {
    return J[0][0].re + J[1][1].re;
  }

  // [S0, S1, S2, S3]: S1 = J_hh − J_vv, S2 = 2 Re J_hv, S3 = 2 Im(E_h* E_v).
  function stokes(J) {
    return [
      J[0][0].re + J[1][1].re,
      J[0][0].re - J[1][1].re,
      2 * J[0][1].re,
      -2 * J[0][1].im
    ];
  }

  // And back: the coherency matrix of light with these Stokes numbers.
  function fromStokes(s) {
    return C.matrix(
      C.of((s[0] + s[1]) / 2), C.of(s[2] / 2, -s[3] / 2),
      C.of(s[2] / 2, s[3] / 2), C.of((s[0] - s[1]) / 2)
    );
  }

  // The polarization ellipse, for the readouts: its long axis' angle from h
  // (−π/2 to π/2), its ellipticity angle χ (0 straight, ±π/4 circular; its
  // sign is S₃'s) and the degree of polarization (0 to 1).
  function ellipse(J) {
    var s = stokes(J);
    var polarized = Math.sqrt(s[1] * s[1] + s[2] * s[2] + s[3] * s[3]);
    return {
      azimuth: 0.5 * Math.atan2(s[2], s[1]),
      ellipticity: polarized > 0 ? 0.5 * Math.asin(Math.max(-1, Math.min(1, s[3] / polarized))) : 0,
      degree: s[0] > 0 ? Math.min(1, polarized / s[0]) : 0
    };
  }

  // What the light is called: the card's and the beam's words (page.js) and
  // the marks on the beams (ui/arrows.js) agree because both ask here.
  // shape: "unpolarized" (under 10 % of it polarized), "linear" (χ under
  // 3°), "circular" (over 40°) or "elliptical"; partly: under 90 % of it is
  // polarized.
  function named(J) {
    var e = ellipse(J);
    var chi = Math.abs(e.ellipticity) * 180 / Math.PI;
    var shape = "elliptical";
    if (chi < 3) shape = "linear";
    if (chi > 40) shape = "circular";
    if (e.degree < 0.1) shape = "unpolarized";
    return Object.assign({ shape: shape, partly: e.degree < 0.9 }, e);
  }

  // The coherency matrices of beams that do not interfere, added up.
  function sum(list) {
    return [0, 1].map(function (r) {
      return [0, 1].map(function (c) {
        return list.reduce(function (total, J) { return C.add(total, J[r][c]); }, C.of(0));
      });
    });
  }

  O.polar = Object.freeze({
    polarizer: polarizer,
    wavePlate: wavePlate,
    retardance: retardance,
    sugarTurn: sugarTurn,
    verdet: verdet,
    mirror: mirror,
    splitter: splitter,
    oneWay: oneWay,
    coherency: coherency,
    fromField: fromField,
    transform: transform,
    power: power,
    stokes: stokes,
    fromStokes: fromStokes,
    ellipse: ellipse,
    named: named,
    sum: sum
  });
})(this);
