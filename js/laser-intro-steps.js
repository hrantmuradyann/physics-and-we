/* =========================================================================
   The laser intro tour's twelve steps (js/laser-intro.js runs them; the
   drawing helpers are js/laser-intro-draw.js).

   The story (the owner's, 2026-11-24; population inversion first and in
   depth since 2026-12-20): one atom on its own sends light any way; a
   passing photon makes a twin, and light grows where more atoms are up
   than down (population inversion); left alone or heated, most atoms are
   down; two levels pumped by light never pass half; three levels (ruby)
   need more than half lifted; four levels (Nd:YAG) invert with any pump;
   two mirrors and some light; one mirror lets 10% through, so the light
   dies in nanoseconds; a candle between the mirrors keeps light coming,
   but it is just candlelight; up close it is a jumble of waves; the
   laser, with the candle outside, too weak, and a flash lamp that starts
   it; your turn.

   Each step is watched first (`watch` seconds, captions starting at
   `captions`), then played with (its `controls`). A step is an object:

     watch, captions     seconds; the caption starts (one per caption in
                         data/laser.json intro.steps[i].captions)
     view                [top, bottom]: the heights of the board the step
                         draws on; the tour zooms to them
     controls            [{ type: "slider", name, min, max, step }
                          { type: "button", name }
                          { type: "choice", name, options: [..] }]
     start(env)          a new state
     update(s, dt, env)  moves it on (dt in seconds of screen time)
     draw(s, env)        draws it on the 1280 x 720 board
     value(s, name)      a slider's value
     set(s, name, v)     a slider moved or a choice made
     press(s, name, env) a button pressed
     valueText(s, name, env)  a slider's words (also its aria-valuetext)
     notes(s, env)       the readouts under the controls, a list of lines
     toTry(s)            the watching part is over (optional)
     buttonWord(s, name) the button's word, when it changes (optional)
     pointer(s, x, y, env)    a click on the picture (optional)

   env: { t (seconds since the step started), trying (the watching part is
   over), random() (0..1), still (less motion asked), w(key, values) (a
   word of this step: intro.steps[i].<key>, {name}s filled in), page(path)
   (a word of the page) }.

   LaserIntro.physics holds the numbers the words state (tested in
   tests/laser/intro.test.js), so a readout never disagrees with a bar.

   Adds LaserIntro.physics and LaserIntro.steps.
   ========================================================================= */

(function (global) {
  "use strict";

  var LaserIntro = global.LaserIntro = global.LaserIntro || {};
  var D = LaserIntro.draw;

  var W = 1280;
  var H = 720;
  var C = 299792458;        // the speed of light, m/s
  var AXIS = 300;           // the height of the mirrors' line on the board
  var RAIL = 470;           // the bench's rail

  /* ---------- The physics behind the words ---------- */

  // Seconds for light to go from one mirror to the other and back.
  function roundTrip(length) {
    return 2 * length / C;
  }

  // How many bounces off a mirror that lets `through` (0..1) of the light
  // out, before less than `share` of it is left.
  function bouncesUntil(share, through) {
    var left = 1;
    var bounces = 0;
    while (left >= share && bounces < 100000) {
      left *= 1 - through;
      bounces += 1;
    }
    return bounces;
  }

  // Is atom i (of `total` in a row) excited, when `up` of them are? The
  // excited ones are spread along the row, starting with the first.
  function isUp(i, up, total) {
    return Math.floor((total - i) * up / total) > Math.floor((total - i - 1) * up / total);
  }

  // The chance that one photon of the right energy, passing an atom, acts
  // on it: a calm atom swallows it, an excited one gives a twin. The two
  // chances are the same (Einstein's coefficients: absorption and
  // stimulated emission are equally likely). For a real atom it is far
  // smaller; 0.6 keeps it visible.
  var P_MEET = 0.6;

  // The watching part's two runs: seeds that give a typical run (2 up: the
  // photon is swallowed; 9 up: it grows). tests/laser/intro.test.js
  // checks both.
  var FEW_SEED = 7;
  var MANY_SEED = 7;

  // The chance that at least one of n photons passing an atom acts on it
  // (an atom can take or give only one).
  function meetChance(n) {
    return 1 - Math.pow(1 - P_MEET, n);
  }

  // A photon group going through a row of atoms: each excited atom it
  // passes may add a twin (and fall down), each calm one may swallow a
  // photon (and go up), by chance (`random`, 0 to 1). Returns the count
  // after each atom (the last = out).
  // n photons pass atom i of `atoms` (true: up; changed in place): with
  // the chance meetChance(n) one of them acts on it. An excited atom gives
  // a twin and goes down; a calm one swallows a photon and goes up.
  // Returns the photons after it. Step 2's rows run on this.
  function passAtom(atoms, i, n, random) {
    if (n > 0 && random() < meetChance(n)) {
      if (atoms[i]) {
        atoms[i] = false;
        n += 1;
      } else {
        atoms[i] = true;
        n -= 1;
      }
    }
    return n;
  }

  function passRow(up, total, photonsIn, random) {
    var atoms = [];
    for (var a = 0; a < total; a++) atoms.push(isUp(a, up, total));
    var n = photonsIn;
    var counts = [];
    for (var i = 0; i < total; i++) {
      n = passAtom(atoms, i, n, random);
      counts.push(n);
    }
    return counts;
  }

  // A repeatable source of chance (the same numbers from the same seed),
  // for the watching parts: they show a typical run every time.
  function seeded(seed) {
    var x = seed;
    return function () {
      x = (x * 16807) % 2147483647;
      return x / 2147483647;
    };
  }

  /* The laser of step 11, atom by atom (an illustration: far fewer atoms,
     and far slower, than a real ruby). Each of the ruby's atoms is up or
     down. The pump lifts a calm atom by chance, at PUMP_RATE (per second,
     at full brightness: a candle's light lifts few, a flash lamp's many);
     an excited atom falls back by itself after ATOM_LIFE seconds on
     average, sending a photon in a random direction; TO_AXIS of them
     happen to run along the mirrors and stay between them, the others
     leave sideways or end at a mirror's edge. Each photon between the
     mirrors is followed on its own: passing an atom it acts on it with
     the chance P_RUBY: an excited atom gives a twin (flying with it), a
     calm one swallows the photon and goes up (the same chance both ways,
     as in step 2). The left mirror turns every photon back; at the right
     one each leaves with the chance LETS_OUT. */
  var RUBY_ATOMS = 32;
  var PUMP_RATE = { candle: 0.15, lamp: 4 };
  var ATOM_LIFE = 2;        // seconds
  var P_RUBY = 0.04;        // smaller than P_MEET: the light passes many atoms
  var TO_AXIS = 0.12;
  var LETS_OUT = 0.1;
  var FLASH_EVERY = 3;      // seconds between the lamp's flashes (screen time)
  var FLASH_RISE = 0.6;     // seconds to the flash's top
  var BEAM_SHOWN = 6;       // photons between the mirrors at which the beam is named
  var MAX_PHOTONS = 60;     // the most followed between the mirrors (the pump limits them first)

  // How bright the pump is now (0..1): a candle burns steadily, the lamp
  // flashes again and again.
  function pumpNow(pump, brightness, time) {
    if (pump === "candle") return brightness;
    var since = time % FLASH_EVERY;
    var f = since / FLASH_RISE;
    return brightness * f * Math.exp(1 - f);
  }

  // The share of atoms up once the pump has run a while at this level,
  // with no light between the mirrors: lifted at the pump's rate, falling
  // at 1 / ATOM_LIFE.
  function upShare(pump, level) {
    var rate = PUMP_RATE[pump] * level;
    return rate / (rate + 1 / ATOM_LIFE);
  }

  // A photon passing atom i (`up`: the atoms, changed in place): with the
  // chance P_RUBY it acts on it. Returns "twin" (the atom was up: it gives
  // a twin and goes down), "taken" (it was down: it swallows the photon
  // and goes up), or null (nothing happened).
  function photonMeets(up, i, random) {
    if (random() >= P_RUBY) return null;
    up[i] = !up[i];
    return up[i] ? "taken" : "twin";
  }

  /* Population inversion (steps 3-6): the average share of the atoms on
     the laser's upper and lower levels. Degeneracies (the levels' g) are
     left out, as everywhere in the tour. */

  function constants() {
    return global.LaserEngine.constants;
  }

  // The energy of ruby's laser step, J (694.3 nm: 1.79 eV). Worked out
  // once: the heat step asks for it for every atom in every frame.
  var gapOfRuby = null;
  function rubyGap() {
    if (gapOfRuby === null) {
      var K = constants();
      gapOfRuby = K.h * K.c / global.LaserEngine.media.get("ruby").lam;
    }
    return gapOfRuby;
  }

  // Left alone at the temperature T (K): Boltzmann's share up of two
  // levels ruby's step apart, 1 / (1 + e^(ΔE/kT)). Never half.
  function thermalUp(T) {
    return 1 / (1 + Math.exp(rubyGap() / (constants().k * T)));
  }

  // Two levels under a pump light w = W·τ: it lifts a calm atom at W and
  // brings an excited one down at W too, so up = w / (1 + 2w): under half.
  function twoLevelUp(w) {
    return w / (1 + 2 * w);
  }

  // Three or four levels: the pump lifts at W to a band, which empties
  // into the upper laser level at once; the upper level falls at 1/τ. So
  // up = w / (1 + w), past half once w > 1.
  function pumpedUp(w) {
    return w / (1 + w);
  }

  // [upper, lower]: the average shares on the laser's two levels, for a
  // scheme of steps 3-6 ("heat": `value` is T in K; else it is w). Four
  // levels' lower one empties at once (about 10⁻¹⁰ s), so it holds none.
  function laserPair(scheme, value) {
    var up;
    if (scheme === "heat") up = thermalUp(value);
    else if (scheme === "two") up = twoLevelUp(value);
    else up = pumpedUp(value);
    if (scheme === "four") return [up, 0];
    return [up, 1 - up];
  }

  // Steps 3-6's atoms, jumping by chance (an illustration: their average
  // is what laserPair states). r = 1 / LEVEL_LIFE is the upper level's
  // rate of falling by itself, in screen time (a real ruby's is
  // 1 / (3 × 10⁻³ s)); w = W·τ is the pump.
  var LEVEL_ATOMS = 20;
  var LEVEL_LIFE = 2;       // seconds of screen time an atom stays up, on average
  var LEVEL_FAST = 10;      // per second: the quick drops (band -> upper, lower -> ground)

  // The chance per second that an atom on `level` moves, and to where:
  // [[to, rate], ...]. `value` is the temperature (K) for heat, else w.
  function levelMoves(scheme, level, value) {
    var r = 1 / LEVEL_LIFE;
    if (scheme === "heat") {
      // down at r, up at r·e^(−ΔE/kT): on average thermalUp(T) up
      var boltzmann = Math.exp(-rubyGap() / (constants().k * value));
      return level === 0 ? [[1, r * boltzmann]] : [[0, r]];
    }
    if (scheme === "two") return level === 0 ? [[1, value * r]] : [[0, (value + 1) * r]];
    if (scheme === "three") {
      if (level === 0) return [[2, value * r]];
      if (level === 2) return [[1, LEVEL_FAST]];
      return [[0, r]];
    }
    // four levels
    if (level === 0) return [[3, value * r]];
    if (level === 3) return [[2, LEVEL_FAST]];
    if (level === 2) return [[1, r]];
    return [[0, LEVEL_FAST]];
  }

  // Moves each atom on by dt seconds, by chance.
  // Each jump made is added to `made` (optional) as { atom, from, to },
  // for the picture to play.
  function levelJumps(levels, scheme, value, dt, random, made) {
    for (var i = 0; i < levels.length; i++) {
      var moves = levelMoves(scheme, levels[i], value);
      for (var m = 0; m < moves.length; m++) {
        if (random() < 1 - Math.exp(-moves[m][1] * dt)) {
          if (made) made.push({ atom: i, from: levels[i], to: moves[m][0] });
          levels[i] = moves[m][0];
          break;
        }
      }
    }
  }

  var physics = Object.freeze({
    C: C,
    roundTrip: roundTrip,
    bouncesUntil: bouncesUntil,
    isUp: isUp,
    passRow: passRow,
    meetChance: meetChance,
    P_MEET: P_MEET,
    seeded: seeded,
    FEW_SEED: FEW_SEED,
    MANY_SEED: MANY_SEED,
    RUBY_ATOMS: RUBY_ATOMS,
    PUMP_RATE: Object.freeze(PUMP_RATE),
    ATOM_LIFE: ATOM_LIFE,
    P_RUBY: P_RUBY,
    LETS_OUT: LETS_OUT,
    BEAM_SHOWN: BEAM_SHOWN,
    pumpNow: pumpNow,
    upShare: upShare,
    photonMeets: photonMeets,
    rubyGap: rubyGap,
    thermalUp: thermalUp,
    twoLevelUp: twoLevelUp,
    pumpedUp: pumpedUp,
    laserPair: laserPair,
    levelJumps: levelJumps,
    LEVEL_ATOMS: LEVEL_ATOMS,
    LEVEL_LIFE: LEVEL_LIFE
  });

  /* ---------- Small helpers ---------- */

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function fadeIn(t, start, duration) {
    var f = clamp((t - start) / duration, 0, 1);
    return f * f * (3 - 2 * f);
  }

  // Puts a step's state back to a fresh one, in place (the frame keeps
  // the same object).
  function resetTo(s, fresh) {
    for (var key in fresh) s[key] = fresh[key];
  }

  // 1234567 -> "1 200 000": two significant digits, spaces between
  // thousands (the same in both languages).
  function bigNumber(value) {
    if (value < 100) return String(Math.round(value));
    var power = Math.pow(10, Math.floor(Math.log(value) / Math.LN10) - 1);
    var digits = String(Math.round(value / power) * power);
    // a space between each group of three digits, from the right
    var grouped = "";
    while (digits.length > 3) {
      grouped = " " + digits.slice(-3) + grouped;
      digits = digits.slice(0, -3);
    }
    return digits + grouped;
  }

  // A time or a length as the lab writes it: a power of ten, no prefix
  // ("2.00 × 10⁻⁹ s"; the owner's choice, 2026-11-23).
  function si(value, unit) {
    return global.LaserUI.format.si(value, unit);
  }

  function metres(length) {
    return global.LaserUI.format.number(length) + " m";
  }

  function colours() {
    return D.colors();
  }

  // The two mirrors of steps 7-9, `length` (m) apart, centred on the board. 0.3 m, the
  // length of steps 8 and 9, is 760 px; the picture is not to scale (1 m
  // would not fit), but a longer cavity is always drawn wider.
  var MIRROR_W = 22;
  function pairFor(length) {
    var gap = Math.round(760 * Math.pow(length / 0.3, 0.3));
    var xl = W / 2 - gap / 2;
    var xr = W / 2 + gap / 2;
    return {
      left: { x: xl - MIRROR_W, y: 220, w: MIRROR_W, h: 160 },
      right: { x: xr, y: 220, w: MIRROR_W, h: 160 },
      xl: xl,
      xr: xr,
      gap: gap
    };
  }

  var PAIR = pairFor(0.3);
  var XL = PAIR.xl;
  var XR = PAIR.xr;
  var GAP = PAIR.gap;

  function drawPair(rightStrong, alpha, pair) {
    var p = pair || PAIR;
    var g = D.context();
    g.save();
    g.globalAlpha *= alpha === undefined ? 1 : alpha;
    D.rail(Math.min(170, p.xl - 90), Math.max(1110, p.xr + 90), RAIL);
    D.post(p.left.x + p.left.w / 2, p.left.y + p.left.h + 4, RAIL);
    D.post(p.right.x + p.right.w / 2, p.right.y + p.right.h + 4, RAIL);
    D.mirror(p.left, true, true, AXIS, 30);
    D.mirror(p.right, false, rightStrong, AXIS, 30);
    g.restore();
  }

  // Where a pulse is on its way between the mirrors: `pos` counts the
  // crossings (0.5 = the middle of the first one, going right).
  function pulseAt(pos, pair) {
    var p = pair || PAIR;
    var k = Math.floor(pos);
    var f = pos - k;
    if (k % 2 === 0) return { x: p.xl + f * p.gap, dir: 1 };
    return { x: p.xr - f * p.gap, dir: -1 };
  }

  // The title card the tour opens with (step 1's first seconds, the atom's): the
  // question and a red beam drawn across under it.
  var COVER = 5.5;           // film seconds the title card stays (time to read it)
  function drawCover(env) {
    var c = colours();
    var t = env.t;
    var show = 1 - fadeIn(t, COVER - 0.8, 0.8);
    if (show <= 0) return;
    var g = D.context();
    g.save();
    g.globalAlpha = show;
    D.text(env.page("page.eyebrow"), W / 2, 220, { size: 22, color: c.muted, weight: "600", alpha: fadeIn(t, 0.1, 0.6) });
    D.text(env.w("canvas.cover"), W / 2, 300, { size: 60, color: c.heading, weight: "600", maxWidth: 1160, alpha: fadeIn(t, 0.3, 0.8) });
    var reach = fadeIn(t, 0.6, 1.2);
    g.strokeStyle = c.beam;
    g.lineWidth = 4;
    D.line(W / 2 - 420, 362, W / 2 - 420 + 840 * reach, 362);
    D.glow(W / 2 - 420 + 840 * reach, 362, 40, c.beam, 0.6 * reach * (1 - reach / 1.2));
    g.restore();
  }

  /* ======================================================================
     Step 7: two mirrors and some light
     ====================================================================== */

  var mirrorsStep = {
    view: [80, 510],
    watch: 15.5,
    captions: [0, 4, 10],
    controls: [
      { type: "slider", name: "slow", min: 7, max: 9, step: 0.05 },
      { type: "slider", name: "length", min: 0.1, max: 1, step: 0.05 },
      { type: "button", name: "again" }
    ],
    start: function () {
      return { length: 0.3, power: 9, pos: 0.5, real: 0, going: false };
    },
    update: function (s, dt, env) {
      if (!s.going && (env.t >= 1.6 || env.trying)) s.going = true;
      if (!s.going) return;
      var slow = Math.pow(10, s.power);
      var crossing = s.length / C * slow;   // seconds of screen time per crossing
      s.pos += dt / crossing;
      s.real += dt / slow;
    },
    draw: function (s, env) {
      var c = colours();
      var slow = Math.pow(10, s.power);
      var pair = pairFor(s.length);
      var show = env.trying ? 1 : fadeIn(env.t, 0, 1);
      drawPair(true, show, pair);
      D.scaleBar(pair.xl, pair.xr, 420, env.w("canvas.distance", { m: metres(s.length) }));
      if (!s.going) return;
      var crossing = s.length / C * slow;
      if (crossing < 0.15) {
        // too fast to follow: a streak of light from mirror to mirror
        var g = D.context();
        g.save();
        g.globalAlpha = 0.7;
        g.strokeStyle = c.amber;
        g.lineWidth = 6;
        D.line(pair.xl, AXIS, pair.xr, AXIS);
        g.restore();
        D.glow(W / 2, AXIS, 120, c.amberRaw, 0.5);
      } else {
        var p = pulseAt(s.pos, pair);
        D.packet(p.x, AXIS, p.dir, 1, c.amber, c.amberRaw);
      }
      D.text(env.w("canvas.slowed", { n: bigNumber(slow) }), W / 2, 110, { size: 24, color: c.heading, weight: "600", maxWidth: 1100 });
      D.text(env.w("canvas.clock", { t: si(s.real, "s") }), Math.max(40, pair.xl - 10), 175, { size: 20, color: c.muted, align: "left" });
      D.text(env.w("canvas.bounces", { n: Math.max(0, Math.floor(s.pos)) }), Math.min(W - 40, pair.xr + 10), 175, { size: 20, color: c.muted, align: "right" });
    },
    value: function (s, name) {
      return name === "slow" ? s.power : s.length;
    },
    set: function (s, name, v) {
      if (name === "slow") s.power = v;
      else s.length = v;
    },
    press: function (s) {
      s.pos = 0.5;
      s.real = 0;
      s.going = true;
    },
    valueText: function (s, name, env) {
      if (name === "slow") return env.w("try.slowValue", { n: bigNumber(Math.pow(10, s.power)) });
      return env.w("try.lengthValue", { m: metres(s.length) });
    },
    notes: function (s, env) {
      var trip = roundTrip(s.length);
      return [env.w("try.roundTrip", { t: si(trip, "s"), n: bigNumber(1 / trip) })];
    }
  };

  /* ======================================================================
     Step 8: one mirror lets light through
     ====================================================================== */

  var LEAK_SLOW = 5e8;     // twice step 7's pace at its start: easy to follow (the owner)
  var LEAK_LENGTH = 0.3;

  function leakStart(through) {
    return { through: through, pos: 0.5, left: 1, history: [1], outs: [], wait: 0 };
  }

  var leakStep = {
    view: [150, 700],
    watch: 26,
    captions: [0, 6, 16],
    controls: [{ type: "slider", name: "through", min: 1, max: 50, step: 1 }],
    start: function () {
      return leakStart(0.1);
    },
    update: function (s, dt, env) {
      if (env.t < 1.5 && !env.trying) return;
      var crossing = LEAK_LENGTH / C * LEAK_SLOW;
      var speed = GAP / crossing;
      for (var i = 0; i < s.outs.length; i++) s.outs[i].x += speed * dt;
      s.outs = s.outs.filter(function (o) { return o.x < W + 80; });
      if (s.left < 0.01) {
        // nearly all gone: start again after a moment (only while playing)
        if (env.trying) {
          s.wait += dt;
          if (s.wait > 1.2) {
            var keep = s.through;
            var fresh = leakStart(keep);
            resetTo(s, fresh);
          }
        }
        return;
      }
      var before = Math.floor(s.pos);
      s.pos += dt / crossing;
      var after = Math.floor(s.pos);
      for (var k = before + 1; k <= after; k++) {
        if (k % 2 === 1) {
          // a hit on the right mirror: a part leaves, the rest comes back
          s.outs.push({ x: XR + 40, strength: s.left * s.through });
          s.left *= 1 - s.through;
          s.history.push(s.left);
        }
      }
    },
    draw: function (s, env) {
      var c = colours();
      drawPair(false);
      D.text(env.w("canvas.through", { p: Math.round(s.through * 100) }), XR + 30, 190, { size: 19, color: c.muted });
      if (s.left >= 0.01) {
        var p = pulseAt(s.pos);
        D.packet(p.x, AXIS, p.dir, s.left, c.amber, c.amberRaw);
      }
      for (var i = 0; i < s.outs.length; i++) {
        D.packet(s.outs[i].x, AXIS, 1, Math.min(1, s.outs[i].strength * 4), c.amber, c.amberRaw);
      }
      drawBars(s, env);
    },
    value: function (s) {
      return Math.round(s.through * 100);
    },
    set: function (s, name, v) {
      var fresh = leakStart(v / 100);
      resetTo(s, fresh);
    },
    valueText: function (s, name, env) {
      return env.w("try.throughValue", { p: Math.round(s.through * 100) });
    },
    notes: function (s, env) {
      var half = bouncesUntil(0.5, s.through);
      var tenth = bouncesUntil(0.1, s.through);
      var gone = bouncesUntil(0.01, s.through);
      return [
        env.w("try.half", { n: half }),
        env.w("try.tenth", { n: tenth }),
        env.w("try.gone", { n: gone, t: si(gone * roundTrip(LEAK_LENGTH), "s") })
      ];
    }
  };

  // The bars under the mirrors: how much light is left after each bounce.
  function drawBars(s, env) {
    var c = colours();
    var g = D.context();
    var x0 = 170;
    var x1 = 1110;
    var top = 500;
    var bottom = 680;
    var count = clamp(bouncesUntil(0.01, s.through) + 1, 24, 60);
    var width = (x1 - x0) / count;
    var half = bouncesUntil(0.5, s.through);
    var tenth = bouncesUntil(0.1, s.through);
    g.save();
    g.strokeStyle = c.line;
    g.lineWidth = 1;
    D.line(x0, bottom, x1, bottom);
    g.restore();
    for (var i = 0; i < s.history.length && i < count; i++) {
      var h = (bottom - top) * s.history[i];
      g.save();
      g.globalAlpha = (i === half || i === tenth) ? 1 : 0.6;
      g.fillStyle = c.amber;
      g.fillRect(x0 + i * width + 1, bottom - h, Math.max(1, width - 2), h);
      g.restore();
    }
    var marks = [{ share: 0.5, at: half, key: "canvas.halfLine" }, { share: 0.1, at: tenth, key: "canvas.tenthLine" }];
    for (var m = 0; m < marks.length; m++) {
      var y = bottom - (bottom - top) * marks[m].share;
      D.dashed(x0, y, x1, y, c.muted, 1.2);
      if (s.history.length > marks[m].at && marks[m].at < count) {
        D.text(env.w(marks[m].key, { n: marks[m].at }), Math.min(x0 + (marks[m].at + 0.5) * width + 8, x1 - 340), y - 14,
          { size: 18, color: c.heading, align: "left", weight: "600", maxWidth: 360 });
      }
    }
  }

  /* ======================================================================
     Step 9: a candle between the mirrors
     ====================================================================== */

  var CANDLE_X = 640;
  var FLAME_Y = AXIS - 2;   // the flame's middle sits on the mirrors' line
  var RING_EVERY = 0.45;    // seconds between two rings of light at full flame
  var RING_SPEED = 170;     // px per second
  var RING_REACH = 620;     // px: a ring has faded out by then

  // The candle's light, drawn as rings spreading out from the flame: light
  // leaves a flame in every direction at once. Along the mirrors' line a
  // faint band stays, the little light the mirrors keep sending back.
  var candleStep = {
    view: [60, 560],
    watch: 13,
    captions: [0, 4.5, 9.5],
    controls: [
      { type: "button", name: "candle" },
      { type: "slider", name: "flame", min: 0.2, max: 1, step: 0.05 }
    ],
    start: function () {
      return { lit: true, flame: 1, shown: 0, glow: 0, rings: [], due: 0 };
    },
    update: function (s, dt, env) {
      var target = s.lit ? s.flame : 0;
      s.shown += (target - s.shown) * Math.min(1, dt * 6);
      if (env.t < 1.2 && !env.trying) s.shown = 0;
      s.due += dt * s.shown / RING_EVERY;
      while (s.due >= 1) {
        s.rings.push({ r: 0, strength: s.shown });
        s.due -= 1;
      }
      for (var i = 0; i < s.rings.length; i++) s.rings[i].r += RING_SPEED * dt;
      s.rings = s.rings.filter(function (ring) { return ring.r < RING_REACH; });
      // the light leaving through the right mirror follows the flame, and
      // goes almost at once when the candle does
      s.glow += (s.shown - s.glow) * Math.min(1, dt * 12);
    },
    draw: function (s, env) {
      var c = colours();
      var g = D.context();
      var flicker = env.still ? 1 : 0.85 + 0.15 * Math.sin(17 * env.t) * Math.sin(5.3 * env.t);
      // the rings, under everything else
      g.save();
      g.strokeStyle = c.amber;
      g.lineWidth = 3;
      for (var i = 0; i < s.rings.length; i++) {
        var ring = s.rings[i];
        var fade = 1 - ring.r / RING_REACH;
        g.globalAlpha = 0.45 * ring.strength * fade * fade;
        g.beginPath();
        g.arc(CANDLE_X, FLAME_Y, Math.max(1, ring.r + 26), 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
      // the faint band of light along the mirrors' line
      if (s.glow > 0.01) {
        g.save();
        g.globalAlpha = 0.25 * s.glow * flicker;
        g.fillStyle = c.amberRaw;
        g.fillRect(XL, AXIS - 10, XR - XL, 20);
        g.restore();
      }
      drawPair(false);
      D.candle(CANDLE_X, FLAME_Y, RAIL, s.shown, env.t, env.still);
      // a weak, flickering glow leaving through the right mirror
      D.glow(XR + 80, AXIS, 60, c.amberRaw, 0.55 * s.glow * flicker);
      D.text(env.w("canvas.candle"), CANDLE_X, RAIL + 34, { size: 19, color: c.muted });
      if (s.glow > 0.05) {
        D.text(env.w("canvas.out"), XR + 70, AXIS + 70, { size: 18, color: c.muted, align: "left", maxWidth: 190, alpha: clamp(s.glow * 2, 0, 1) });
      }
      // the last caption: a ring round the place to look closer
      if (!env.trying && env.t > 10) {
        g.save();
        g.globalAlpha = fadeIn(env.t, 10, 0.8);
        g.strokeStyle = c.heading;
        g.lineWidth = 2.5;
        g.setLineDash([8, 6]);
        g.beginPath();
        g.arc(XR + 60, AXIS, 70, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
    },
    value: function (s) {
      return s.flame;
    },
    set: function (s, name, v) {
      s.flame = v;
    },
    press: function (s) {
      s.lit = !s.lit;
    },
    buttonWord: function (s) {
      return s.lit ? "try.blowOut" : "try.light";
    },
    valueText: function (s, name, env) {
      return env.w("try.flameValue", { p: Math.round(s.flame * 100) });
    },
    notes: function (s, env) {
      return [s.lit ? env.w("try.litNote") : env.w("try.outNote")];
    }
  };

  /* ======================================================================
     Step 10: a closer look: chaos
     ====================================================================== */

  var NM_PX = 0.3;          // px of the board per nm of wavelength
  var WAVE_SPEED = 120;     // px per second: every wave moves at the speed of light
  var BASE_LAM = 600;       // nm: the first wave's
  var WAVES = 4;            // few, so each can be followed (the owner, 2026-12-20)
  var TRAIN_PHASES = 16;    // the phases a wave's trains take in turn

  // Ordinary light, all of one wavelength (the owner's choice,
  // 2026-12-20): each wave is a row of short trains, and each train
  // starts at its own moment (a new phase), as the light of atoms falling
  // at random does. Waves of one wavelength and fixed phases would add up
  // to one clean wave; these add up to a jumble.
  function randomWaves(random) {
    var list = [];
    for (var i = 0; i < WAVES; i++) {
      var phases = [];
      for (var k = 0; k < TRAIN_PHASES; k++) phases.push(random() * Math.PI * 2);
      list.push({ train: 300 + random() * 300, start: random() * 400, phases: phases });
    }
    return list;
  }

  var TRAIN_BLEND = 0.25;   // the last quarter of each train turns smoothly into the next

  // The height (-1 to 1) of wave `w` at `u` px from the left end, moved on
  // by `shift`: its trains move with it. Over the last TRAIN_BLEND of a
  // train the wave turns smoothly into the next train's, so it never jumps.
  function trainY(w, u, shift) {
    var along = u - shift + w.start;
    var k = Math.floor(along / w.train);
    var into = along / w.train - k;          // 0 to 1 along this train
    var angle = 2 * Math.PI * (u - shift) / (BASE_LAM * NM_PX);
    var now = Math.sin(angle + w.phases[trainIndex(k)]);
    if (into < 1 - TRAIN_BLEND) return now;
    var next = Math.sin(angle + w.phases[trainIndex(k + 1)]);
    var b = smooth((into - (1 - TRAIN_BLEND)) / TRAIN_BLEND);
    return (1 - b) * now + b * next;
  }

  function trainIndex(k) {
    return ((k % TRAIN_PHASES) + TRAIN_PHASES) % TRAIN_PHASES;
  }

  function waveColour(lam) {
    var c = colours();
    var M = global.LaserUI.materials;
    return M.readable(M.beam(lam * 1e-9).color, c.bg);
  }

  function waveY(x, lam, phase, shift) {
    return Math.sin(2 * Math.PI * (x - shift) / (lam * NM_PX) + phase);
  }

  // The words for the two waves (both of one wavelength, the owner's
  // choice 2026-12-20): in step, cancelling, or neither.
  function twoWaves(phaseDeg) {
    var p = ((phaseDeg % 360) + 360) % 360;
    if (p < 20 || p > 340) return "inStep";
    if (Math.abs(p - 180) < 20) return "cancel";
    return "partly";
  }

  var wavesStep = {
    view: [20, 715],
    watch: 25,
    captions: [0, 8, 15, 20],
    controls: [
      { type: "slider", name: "phase", min: 0, max: 360, step: 5 }
    ],
    start: function (env) {
      return { mode: "two", phase2: 0, waves: randomWaves(env.random), shift: 0 };
    },
    // the playing part: two waves, starting in step
    toTry: function (s) {
      s.mode = "two";
      s.phase2 = 0;
    },
    update: function (s, dt, env) {
      s.shift += WAVE_SPEED * dt;
      if (!env.trying) {
        // the watching part: two waves of one colour in step, then
        // cancelling; then all four
        var t = env.t;
        if (t < 8) s.mode = "many";
        else if (t < 15) {
          s.mode = "two";
          s.phase2 = t < 10.5 ? 0 : 180 * fadeIn(t, 10.5, 1.5);
        } else s.mode = "many";
      }
    },
    draw: function (s, env) {
      var c = colours();
      var g = D.context();
      var x0 = 50;
      var x1 = 1230;
      var open = env.trying ? 1 : fadeIn(env.t, 0, 3);
      g.save();
      // the magnifier opening from the edge of the right mirror
      if (open < 1) {
        g.beginPath();
        g.arc(lerp(1100, W / 2, open), lerp(AXIS, H / 2, open), 40 + open * 760, 0, Math.PI * 2);
        g.clip();
      }
      g.fillStyle = c.bg;
      g.fillRect(0, 0, W, H);
      var sumTop = 450;
      var sumMid = 570;
      D.text(env.w("canvas.waves"), x0, 50, { size: 24, color: c.muted, align: "left" });
      D.text(env.w("canvas.sum"), x0, sumTop - 18, { size: 24, color: c.muted, align: "left" });
      g.save();
      g.strokeStyle = c.line;
      g.lineWidth = 1;
      D.line(x0, sumMid, x1, sumMid);
      g.restore();
      var points = [];
      var x;
      if (s.mode === "two") {
        D.wave(x0, x1, 150, 62, BASE_LAM * NM_PX, 0, s.shift, waveColour(BASE_LAM), 4.5);
        D.wave(x0, x1, 310, 62, BASE_LAM * NM_PX, s.phase2 * Math.PI / 180, s.shift, waveColour(BASE_LAM), 4.5);
        for (x = x0; x <= x1; x += 3) {
          var sum = waveY(x - x0, BASE_LAM, 0, s.shift) + waveY(x - x0, BASE_LAM, s.phase2 * Math.PI / 180, s.shift);
          points.push({ x: x, y: sumMid - 62 * sum });
        }
        D.curve(points, c.heading, 4.5);
        var verdict = twoWaves(s.phase2);
        D.tag(env.w("canvas." + verdict), 1040, sumTop - 24, { width: 360 });
      } else {
        for (var i = 0; i < s.waves.length; i++) {
          var one = [];
          for (x = x0; x <= x1; x += 3) one.push({ x: x, y: 240 - 110 * trainY(s.waves[i], x - x0, s.shift) });
          D.curve(one, waveColour(BASE_LAM), 3, 0.55);
        }
        for (x = x0; x <= x1; x += 3) {
          var total = 0;
          for (var k = 0; k < s.waves.length; k++) total += trainY(s.waves[k], x - x0, s.shift);
          points.push({ x: x, y: sumMid - 130 * total / s.waves.length });
        }
        D.curve(points, c.heading, 4.5);
      }
      // the three things the light would need, at the end of the watching part
      if (!env.trying && env.t > 20) {
        var keys = ["canvas.mono", "canvas.coherent", "canvas.direction"];
        for (var n = 0; n < keys.length; n++) {
          D.tag(env.w(keys[n]), 240 + n * 400, 690, { width: 380, alpha: fadeIn(env.t, 20.5 + n * 0.8, 0.6) });
        }
      }
      g.restore();
    },
    value: function (s) {
      return s.phase2;
    },
    set: function (s, name, v) {
      s.mode = "two";
      s.phase2 = v;
    },
    valueText: function (s, name, env) {
      return env.w("try.phaseValue", { deg: s.phase2 });
    },
    notes: function (s, env) {
      return [env.w("try.twoNote")];
    }
  };

  function lerp(a, b, f) {
    return a + (b - a) * f;
  }

  /* ======================================================================
     Step 1: an atom on its own
     ====================================================================== */

  var ATOM_SPEED = 260;     // px per second, a photon's

  function gridAtoms() {
    var atoms = [];
    for (var row = 0; row < 3; row++) {
      for (var col = 0; col < 4; col++) {
        atoms.push({ x: 400 + col * 160 + (row % 2) * 40, y: 200 + row * 140, up: false, wait: 0, glow: 0 });
      }
    }
    return atoms;
  }

  function excite(a, random) {
    if (a.up) return;
    a.up = true;
    a.wait = 0.6 + random() * 2.4;
  }

  function sendStray(s, a, angle) {
    s.photons.push({ x: a.x, y: a.y, dx: Math.cos(angle), dy: Math.sin(angle), laser: true, stray: true });
    s.sent += 1;
  }

  var ONE = { x: 470, y: 330 };
  var LEVEL_X0 = 780;
  var LEVEL_X1 = 1060;
  var LEVEL_UP = 220;
  var LEVEL_DOWN = 450;

  var atomStep = {
    view: [110, 690],
    // the tour opens on this step: its title card first (COVER seconds)
    watch: COVER + 18,
    captions: [COVER, COVER + 5.5, COVER + 11.5],
    controls: [{ type: "button", name: "all" }],
    start: function () {
      return {
        one: { x: ONE.x, y: ONE.y, up: false, glow: 0 },
        atoms: gridAtoms(),
        photons: [],
        events: 0,
        sent: 0,
        grid: false
      };
    },
    update: function (s, dt, env) {
      var t = env.t - COVER;   // the film's time after the title card
      // the watching part's single atom: the lamp sends photons at it; one
      // of a wrong colour flies through, one of the right colour flies past
      // too (it is a chance), the next is taken and the atom goes up; it
      // falls back by itself; once more; then the grid, all excited at once
      if (!env.trying && !s.grid) {
        var script = [
          { at: 0.5, what: "in", lam: 450, pass: true },
          { at: 1.6, what: "in", pass: true },
          { at: 2.7, what: "in" }, { at: 4.1, what: "up" }, { at: 6.2, what: "down", angle: 2.3 },
          { at: 6.8, what: "in", lam: 530, pass: true },
          { at: 7.9, what: "in" }, { at: 9.3, what: "up" }, { at: 10.6, what: "down", angle: -0.8 }
        ];
        while (s.events < script.length && t >= script[s.events].at) {
          var e = script[s.events];
          if (e.what === "in") {
            s.photons.push({
              x: 90, y: ONE.y, dx: 1, dy: 0, laser: false, lam: e.lam || null,
              stopAt: e.pass ? null : ONE.x - 22
            });
          }
          if (e.what === "up") s.one.up = true;
          if (e.what === "down") {
            s.one.up = false;
            sendStray(s, s.one, e.angle);
          }
          s.events += 1;
        }
        if (t >= 11.5) {
          s.grid = true;
          s.photons = [];
        }
      }
      if (env.trying) s.grid = true;
      if (s.grid && !env.trying && t >= 12 && !s.allDone) {
        for (var i = 0; i < s.atoms.length; i++) excite(s.atoms[i], env.random);
        s.allDone = true;
      }
      s.one.glow += ((s.one.up ? 1 : 0) - s.one.glow) * Math.min(1, dt * 8);
      for (var a = 0; a < s.atoms.length; a++) {
        var atom = s.atoms[a];
        if (atom.up) {
          atom.wait -= dt;
          if (atom.wait <= 0) {
            atom.up = false;
            sendStray(s, atom, env.random() * Math.PI * 2);
          }
        }
        atom.glow += ((atom.up ? 1 : 0) - atom.glow) * Math.min(1, dt * 8);
      }
      for (var p = 0; p < s.photons.length; p++) {
        var ph = s.photons[p];
        ph.x += ph.dx * ATOM_SPEED * dt;
        ph.y += ph.dy * ATOM_SPEED * dt;
        if (ph.stopAt && ph.x >= ph.stopAt) ph.gone = true;
      }
      s.photons = s.photons.filter(function (q) {
        return !q.gone && q.x > -40 && q.x < W + 40 && q.y > -40 && q.y < H + 40;
      });
    },
    draw: function (s, env) {
      var c = colours();
      var i;
      if (!env.trying && env.t < COVER) {
        drawCover(env);
        return;
      }
      if (!s.grid) {
        D.atom(s.one.x, s.one.y, s.one.glow, 24);
        // its two levels, with a dot on the one it is on
        var g = D.context();
        g.save();
        g.strokeStyle = c.heading;
        g.lineWidth = 3;
        D.line(LEVEL_X0, LEVEL_UP, LEVEL_X1, LEVEL_UP);
        D.line(LEVEL_X0, LEVEL_DOWN, LEVEL_X1, LEVEL_DOWN);
        g.restore();
        D.text(env.w("canvas.high"), LEVEL_X1 + 12, LEVEL_UP, { size: 19, align: "left", color: c.muted, maxWidth: 200 });
        D.text(env.w("canvas.low"), LEVEL_X1 + 12, LEVEL_DOWN, { size: 19, align: "left", color: c.muted, maxWidth: 200 });
        var y = lerp(LEVEL_DOWN, LEVEL_UP, s.one.glow);
        D.atom((LEVEL_X0 + LEVEL_X1) / 2, y - 14, s.one.glow, 12);
      } else {
        for (i = 0; i < s.atoms.length; i++) D.atom(s.atoms[i].x, s.atoms[i].y, s.atoms[i].glow, 22);
      }
      for (i = 0; i < s.photons.length; i++) {
        var p = s.photons[i];
        // the lamp's light is amber, the colour the atom can take; a photon
        // of another colour (`lam`, nm) is drawn in its own
        var colour = p.laser ? c.beam : p.lam ? waveColour(p.lam) : c.amber;
        D.photon(p.x, p.y, p.dx, p.dy, colour, 1, 1, p.stray);
      }
      if (s.grid && env.trying) {
        D.text(env.w("canvas.click"), W / 2, 660, { size: 20, color: c.muted, maxWidth: 1000 });
      }
    },
    // the playing part counts its own photons
    toTry: function (s) {
      s.sent = 0;
      s.photons = [];   // the lone atom's, if its part was skipped
    },
    press: function (s, name, env) {
      for (var i = 0; i < s.atoms.length; i++) excite(s.atoms[i], env.random);
    },
    pointer: function (s, x, y, env) {
      for (var i = 0; i < s.atoms.length; i++) {
        var a = s.atoms[i];
        if ((x - a.x) * (x - a.x) + (y - a.y) * (y - a.y) < 36 * 36) {
          excite(a, env.random);
          return true;
        }
      }
      return false;
    },
    notes: function (s, env) {
      return [env.w("try.sent", { n: s.sent })];
    }
  };

  /* ======================================================================
     Step 2: the twin photon
     ====================================================================== */

  var ROW = 10;
  var CRYSTAL = { x: 240, y: AXIS - 80, w: 800, h: 160 };
  var ROW_X0 = 290;
  var ROW_STEP = 78;
  var GROUP_SPEED = 230;

  function rowState(up) {
    var atoms = [];
    for (var i = 0; i < ROW; i++) atoms.push(isUp(i, up, ROW));
    return { atoms: atoms, x: null, n: 0, next: 0, out: null };
  }

  function sendGroup(row) {
    row.x = 120;
    row.n = 1;
    row.next = 0;
    row.out = null;
  }

  function sendLone(s) {
    s.lone.photons.push({ x: 80, passed: false, twin: false });
    s.lone.sent += 1;
  }

  function moveGroup(row, dt, random) {
    if (row.x === null) return;
    row.x += GROUP_SPEED * dt;
    while (row.next < ROW && row.x >= ROW_X0 + row.next * ROW_STEP) {
      row.n = passAtom(row.atoms, row.next, row.n, random);
      row.next += 1;
    }
    if (row.next >= ROW && row.out === null) row.out = row.n;
    if (row.x > W + 60) row.x = null;
  }

  function drawGroup(row, colour, y) {
    if (row.x === null || row.n <= 0) return;
    var spacing = Math.min(14, 140 / row.n);
    for (var k = 0; k < row.n; k++) {
      D.photon(row.x, y + (k - (row.n - 1) / 2) * spacing, 1, 0, colour);
    }
  }

  var twinStep = {
    view: [110, 470],
    watch: 21,
    captions: [0, 7.5, 14],
    controls: [
      { type: "slider", name: "up", min: 0, max: 10, step: 1 },
      { type: "button", name: "send" }
    ],
    start: function () {
      return {
        up: 7,
        // the excited atom of the watching part, and the two photons sent
        // past it: the first flies by, the second gets a twin
        lone: { up: true, glow: 1, photons: [], sent: 0, twin: false },
        row: null,
        luck: null,      // the chance for the row's run (a repeatable one while watching)
        part: "lone"
      };
    },
    update: function (s, dt, env) {
      var t = env.t;
      if (!env.trying) {
        if (t < 7.5) {
          s.part = "lone";
          if (t >= 1 && s.lone.sent === 0) sendLone(s);
          if (t >= 3.4 && s.lone.sent === 1) sendLone(s);
        } else if (t < 14) {
          if (s.part !== "few") {
            s.part = "few";
            s.row = rowState(2);
            s.luck = seeded(FEW_SEED);
          }
          if (t >= 8.3 && s.row.x === null && s.row.out === null) sendGroup(s.row);
        } else {
          if (s.part !== "many") {
            s.part = "many";
            s.row = rowState(9);
            s.luck = seeded(MANY_SEED);
          }
          if (t >= 14.8 && s.row.x === null && s.row.out === null) sendGroup(s.row);
        }
      } else if (s.part !== "try") {
        s.part = "try";
        s.row = rowState(s.up);
        s.luck = env.random;
      }
      if (s.part === "lone") {
        for (var k = 0; k < s.lone.photons.length; k++) {
          var ph = s.lone.photons[k];
          ph.x += GROUP_SPEED * dt;
          // the first flies past; the second makes the atom give a twin
          if (!ph.passed && ph.x >= 640) {
            ph.passed = true;
            if (k === 1 && s.lone.up) {
              s.lone.up = false;
              s.lone.twin = true;
              ph.twin = true;
            }
          }
        }
        s.lone.glow += ((s.lone.up ? 1 : 0) - s.lone.glow) * Math.min(1, dt * 8);
      }
      if (s.row) moveGroup(s.row, dt, s.luck || env.random);
    },
    draw: function (s, env) {
      var c = colours();
      if (s.part === "lone") {
        D.atom(640, AXIS, s.lone.glow, 28);
        for (var k = 0; k < s.lone.photons.length; k++) {
          var ph = s.lone.photons[k];
          if (ph.x > W + 40) continue;
          D.photon(ph.x, AXIS - (ph.twin ? 26 : 0), 1, 0, c.beam, 1, 1.8);
          if (ph.twin) D.photon(ph.x, AXIS + 26, 1, 0, c.beam, 1, 1.8);
        }
        var first = s.lone.photons[0];
        if (s.lone.twin) D.tag(env.w("canvas.twin"), 640, 430, { width: 420, alpha: 1 });
        else if (first && first.passed) D.text(env.w("canvas.passedBy"), 640, 400, { size: 19, color: c.muted, maxWidth: 900 });
        else D.text(env.w("canvas.waiting"), 640, 380, { size: 19, color: c.muted });
        return;
      }
      D.ruby(CRYSTAL, 0);
      for (var i = 0; i < ROW; i++) {
        D.atom(ROW_X0 + i * ROW_STEP, AXIS, s.row.atoms[i] ? 1 : 0, 18);
      }
      drawGroup(s.row, c.beam, AXIS);
      var up = 0;
      for (var k = 0; k < ROW; k++) if (s.row.atoms[k]) up += 1;
      var label = s.part === "few" ? "canvas.fewUp" : s.part === "many" ? "canvas.manyUp" : null;
      if (label) D.tag(env.w(label), 640, 140, { width: 620 });
      if (s.row.out !== null) {
        D.text(env.w("canvas.out", { n: s.row.out }), 1160, AXIS + 120, { size: 20, color: c.heading, weight: "600", maxWidth: 220 });
      }
      D.text(env.w("canvas.crystal"), 640, CRYSTAL.y + CRYSTAL.h + 30, { size: 19, color: c.muted });
      if (env.trying && s.row.x === null) {
        D.text(env.w("canvas.upNow", { n: up, total: ROW }), 640, 140, { size: 20, color: c.muted });
      }
    },
    value: function (s) {
      return s.up;
    },
    set: function (s, name, v) {
      s.up = v;
      s.row = rowState(v);
    },
    press: function (s) {
      s.row = rowState(s.up);
      sendGroup(s.row);
    },
    valueText: function (s, name, env) {
      return env.w("try.upValue", { n: s.up, total: ROW });
    },
    // the last run's count, as the picture shows it (each run differs)
    notes: function (s, env) {
      if (!s.row || s.row.out === null) return [env.w("try.sendFirst")];
      return [env.w("try.inOut", { n: s.row.out }), env.w("try.again")];
    }
  };

  /* ======================================================================
     Steps 3-6: population inversion, level by level

     One picture for the four steps: a row of LEVEL_ATOMS atoms, each in
     its own column, sitting on the level it is on (the levels drawn as
     lines, a pump band as a strip), and on the right two bars: the
     average share of the atoms on the laser's upper level and on its
     lower one (laserPair in LaserIntro.physics, as the readout); an
     inversion is the left bar taller. The atoms jump by chance with the
     rates of levelMoves, so on average they do what the bars show, but
     for the few passing through a pump band or a four-level lower level:
     a real crystal empties those at once (10⁻⁷ s, 10⁻¹⁰ s), the picture
     in 1/LEVEL_FAST of a second, so they can be seen (at the slider's
     top about 4% of the atoms are in the pump band, and 4% on Nd:YAG's
     lower level). The bars are the average, not the atoms counted: with
     20 atoms, half up and half down by chance would often look like an
     inversion.

     The schemes (each level's index counts from the ground, 0, upwards):
       heat    two levels; heat alone, at the temperature T
       two     two levels; the pump's light lifts an atom at w·r and
               brings an excited one down at w·r too (stimulated)
       three   ruby: pumped to a band (2), dropping fast to the upper
               laser level (1), which ends on the ground (0)
       four    Nd:YAG: pumped to a band (3), dropping fast to the upper
               level (2), which ends on a lower level (1), emptied fast
               to the ground (0)
     (their rates: levelMoves, with LaserIntro.physics)
     ====================================================================== */

  var PUMP_TOP = { two: 10, three: 4, four: 4 };   // w at the pump slider's top
  var LOG_ROOM = Math.log(300) / Math.LN10;        // the temperature slider's bottom, 300 K
  var LOG_HOT = 5;                                 // its top, 10⁵ K
  // 50 steps from 300 K to 10⁵ K: a step that divides the range, so the
  // slider reaches its top (the browser snaps to min + n·step)
  var LOG_STEP = (LOG_HOT - LOG_ROOM) / 50;

  var LEVEL_X0 = 150;       // the first atom's column
  var LEVEL_STEP = 30;      // between two columns
  var LEVEL_LINE = [130, 740];
  var BAR = { x: 1000, gap: 120, w: 80, base: 560, tall: 320 };

  var SCHEMES = {
    // heat and two levels share one picture: SCHEMES.two = SCHEMES.heat below
    heat: { ys: [540, 260], names: ["ground", "upper"], laser: [1, 0], band: -1 },
    three: { ys: [560, 300, 170], names: ["ground", "upper", "band"], laser: [1, 0], band: 2 },
    four: { ys: [570, 470, 280, 160], names: ["ground", "lower", "upper", "band"], laser: [2, 1], band: 3 }
  };

  function levelStart(scheme, value) {
    // every atom on the ground, the bars at their average for the value
    var atoms = [];
    var shown = [];
    for (var i = 0; i < LEVEL_ATOMS; i++) {
      atoms.push(0);
      shown.push(SCHEMES[scheme].ys[0]);
    }
    var s = { scheme: scheme, value: value, levels: atoms, y: shown, queue: [], leg: [], effects: [] };
    for (var k = 0; k < LEVEL_ATOMS; k++) {
      s.queue.push([]);
      s.leg.push(null);
    }
    s.bars = laserPair(scheme, levelValue(s));
    return s;
  }

  /* How each jump is shown. The model jumps at once; the picture plays
     the jumps of each atom one after another, each a move of LEG seconds,
     so a visit to the pump band (in the model about 0.1 s) can be seen:
     up from the ground to the band, then down to the upper level. */
  var LEG = 0.45;            // seconds a drawn jump takes
  var QUEUE_MAX = 3;         // jumps waiting to be drawn, at most (older ones are skipped)
  var EFFECTS_MAX = 60;

  // What a jump is: "pump" (lifted by the pump's light), "warm" (lifted by
  // heat), "light" (a fall that sends out the laser's light) or "heat" (a
  // quick fall that gives its energy to the crystal as heat).
  function jumpKind(scheme, from, to) {
    if (to > from) return scheme === "heat" ? "warm" : "pump";
    var laser = SCHEMES[scheme].laser;
    if (from === laser[0] && to === laser[1]) return "light";
    return "heat";
  }

  // The effect a jump starts with: a pump photon rising into the atom, a
  // red photon leaving it, or a wisp of heat beside it.
  function jumpEffect(s, kind, x, y, random) {
    if (kind === "pump") s.effects.push({ kind: kind, x: x, y: y + 60, dx: 0, dy: -1, speed: 170, age: 0, life: LEG });
    else if (kind === "light") {
      var angle = (random() - 0.5) * 1.2;
      s.effects.push({ kind: kind, x: x, y: y, dx: Math.cos(angle), dy: Math.sin(angle), speed: 260, age: 0, life: 1.1 });
    } else if (kind === "heat") s.effects.push({ kind: kind, x: x + 16, y: y, age: 0, life: 0.7 });
    if (s.effects.length > EFFECTS_MAX) s.effects.shift();
  }

  // Moves the drawn atoms along their jumps and the effects on.
  function playJumps(s, made, dt, env) {
    var ys = SCHEMES[s.scheme].ys;
    var i;
    if (env.still) {
      // less motion asked: each atom simply stands on its level
      for (i = 0; i < s.levels.length; i++) {
        s.y[i] = ys[s.levels[i]];
        s.queue[i] = [];
        s.leg[i] = null;
      }
      s.effects = [];
      return;
    }
    for (var m = 0; m < made.length; m++) {
      var q = s.queue[made[m].atom];
      q.push(made[m]);
      if (q.length > QUEUE_MAX) q.shift();
    }
    for (i = 0; i < s.levels.length; i++) {
      if (!s.leg[i] && s.queue[i].length) {
        var jump = s.queue[i].shift();
        var kind = jumpKind(s.scheme, jump.from, jump.to);
        s.leg[i] = { from: s.y[i], to: ys[jump.to], t: 0 };
        jumpEffect(s, kind, LEVEL_X0 + i * LEVEL_STEP, s.y[i] - 14, env.random);
      }
      var leg = s.leg[i];
      if (leg) {
        leg.t = Math.min(1, leg.t + dt / LEG);
        s.y[i] = lerp(leg.from, leg.to, smooth(leg.t));
        if (leg.t >= 1) s.leg[i] = null;
      }
    }
    for (var e = 0; e < s.effects.length; e++) {
      var fx = s.effects[e];
      fx.age += dt;
      if (fx.speed) {
        fx.x += fx.dx * fx.speed * dt;
        fx.y += fx.dy * fx.speed * dt;
      }
    }
    s.effects = s.effects.filter(function (fx) {
      return fx.age < fx.life;
    });
  }

  function smooth(t) {
    return t * t * (3 - 2 * t);
  }

  function drawEffects(s) {
    var c = colours();
    for (var e = 0; e < s.effects.length; e++) {
      var fx = s.effects[e];
      var alpha = 1 - fx.age / fx.life;
      if (fx.kind === "pump") D.photon(fx.x, fx.y, 0, -1, c.amber, alpha, 1.1);
      else if (fx.kind === "light") D.photon(fx.x, fx.y, fx.dx, fx.dy, c.beam, alpha, 1.3);
      else {
        // heat: a short wavy wisp drifting up beside the atom
        var points = [];
        var rise = 18 * fx.age / fx.life;
        for (var k = 0; k <= 8; k++) points.push({ x: fx.x + 5 * Math.sin(k * 1.6), y: fx.y - rise - k * 3.5 });
        D.curve(points, c.muted, 2.5, alpha);
      }
    }
  }

  // The watching part's slider: `script` is [[at, value], ...]; the value
  // goes from one to the next over RAMP seconds.
  var RAMP = 1.5;
  function scripted(script, t) {
    var v = script[0][1];
    for (var i = 1; i < script.length; i++) {
      if (t >= script[i][0]) v = lerp(script[i - 1][1], script[i][1], fadeIn(t, script[i][0], RAMP));
    }
    return v;
  }

  // "3.1", "49", "< 0.1": a share as a percentage, two significant digits.
  function percentText(share) {
    if (share > 0 && share < 0.001) return "< 0.1";
    return global.LaserUI.format.number(100 * share, 2);
  }

  // The slider's value as the physics takes it: T in K, or w.
  function levelValue(s) {
    if (s.scheme === "heat") return Math.pow(10, s.value);
    return PUMP_TOP[s.scheme] * s.value / 100;
  }

  // 1.0e30 -> "10³⁰" (the nearest power of ten).
  var SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  function powerOfTen(value) {
    var digits = String(Math.round(Math.log(value) / Math.LN10));
    var out = "10";
    for (var i = 0; i < digits.length; i++) out += SUPERSCRIPT.charAt(Number(digits.charAt(i)));
    return out;
  }

  function drawLevels(s, env, arrows) {
    var c = colours();
    var g = D.context();
    var spec = SCHEMES[s.scheme];
    var i;
    // the band: a strip; the levels: lines
    g.save();
    for (i = 0; i < spec.ys.length; i++) {
      if (i === spec.band) {
        g.globalAlpha = 0.18;
        g.fillStyle = c.amberRaw;
        g.fillRect(LEVEL_LINE[0], spec.ys[i] - 22, LEVEL_LINE[1] - LEVEL_LINE[0], 44);
        g.globalAlpha = 1;
      } else {
        g.strokeStyle = c.heading;
        g.lineWidth = 3;
        D.line(LEVEL_LINE[0], spec.ys[i], LEVEL_LINE[1], spec.ys[i]);
      }
    }
    g.restore();
    for (i = 0; i < spec.ys.length; i++) {
      D.text(env.w("canvas." + spec.names[i]), LEVEL_LINE[1] + 16, spec.ys[i], { size: 18, align: "left", color: c.muted, maxWidth: 210 });
    }
    // the arrows on the left: the pump up (ordinary light), the laser
    // light down (red); their names under the ground level
    if (arrows.pump !== undefined) {
      var top = spec.ys[arrows.pump];
      g.save();
      g.strokeStyle = c.amber;
      g.fillStyle = c.amber;
      g.lineWidth = 4;
      D.line(80, spec.ys[0] - 4, 80, top + 18);
      D.arrowHead(80, top + 4, 0, -1, 16);
      g.restore();
      D.text(env.w("canvas.pump"), 40, spec.ys[0] + 36, { size: 17, align: "left", color: c.amber, weight: "600", maxWidth: 600 });
    }
    if (arrows.laser) {
      var from = spec.ys[spec.laser[0]];
      var to = spec.ys[spec.laser[1]];
      g.save();
      g.strokeStyle = c.beam;
      g.fillStyle = c.beam;
      g.lineWidth = 4;
      D.line(112, from + 4, 112, to - 18);
      D.arrowHead(112, to - 4, 0, 1, 16);
      g.restore();
      D.text(env.w("canvas.laser"), 40, spec.ys[0] + 62, { size: 17, align: "left", color: c.beam, weight: "600", maxWidth: 600 });
    }
    // the atoms, each in its own column, moving along its jumps; the
    // higher an atom is, the more it glows
    var bottom = spec.ys[0];
    var top = spec.ys[spec.ys.length - 1];
    for (i = 0; i < s.levels.length; i++) {
      var height = (bottom - s.y[i]) / (bottom - top);
      var energy = height < 0.02 ? 0 : Math.max(0.35, Math.min(1, height));
      D.atom(LEVEL_X0 + i * LEVEL_STEP, s.y[i] - 14, energy, 11);
    }
    drawEffects(s);
    // the two bars: the laser's upper level against its lower one
    var pair = laserPair(s.scheme, levelValue(s));
    var bars = [[s.bars[0], pair[0], c.accent, "canvas.barUpper"], [s.bars[1], pair[1], c.muted, "canvas.barLower"]];
    for (i = 0; i < 2; i++) {
      var x = BAR.x + i * BAR.gap;
      var h = BAR.tall * bars[i][0];
      g.save();
      g.fillStyle = bars[i][2];
      g.fillRect(x, BAR.base - h, BAR.w, h);
      g.strokeStyle = c.line;
      g.lineWidth = 1.5;
      D.line(x - 10, BAR.base, x + BAR.w + 10, BAR.base);
      g.restore();
      D.text(percentText(bars[i][1]) + "%", x + BAR.w / 2, BAR.base - h - 18, { size: 22, color: c.heading, weight: "600" });
      D.text(env.w(bars[i][3]), x + BAR.w / 2, BAR.base + 26, { size: 17, color: c.muted, maxWidth: BAR.gap - 6 });
    }
    var inverted = pair[0] > pair[1];
    D.tag(env.w(inverted ? "canvas.inversion" : "canvas.noInversion"), BAR.x + (BAR.w + BAR.gap) / 2, 170,
      { width: 260, border: inverted ? c.beam : c.line, color: inverted ? c.beam : c.heading });
  }

  // A step of this kind: `scheme`, its slider (`control`), the watching
  // part's script for the slider, the arrows it draws, and its readouts.
  function levelStep(scheme, control, script, arrows, notes) {
    return {
      view: [110, 650],
      watch: 18,
      captions: [0, 6, 12],
      controls: [control],
      start: function () {
        return levelStart(scheme, script[0][1]);
      },
      update: function (s, dt, env) {
        if (!env.trying) s.value = scripted(script, env.t);
        var made = [];
        levelJumps(s.levels, scheme, levelValue(s), dt, env.random, made);
        playJumps(s, made, dt, env);
        var ease = Math.min(1, dt * 9);
        var pair = laserPair(scheme, levelValue(s));
        s.bars[0] += (pair[0] - s.bars[0]) * ease;
        s.bars[1] += (pair[1] - s.bars[1]) * ease;
      },
      draw: function (s, env) {
        drawLevels(s, env, arrows);
      },
      value: function (s) {
        return s.value;
      },
      set: function (s, name, v) {
        s.value = v;
      },
      valueText: function (s, name, env) {
        if (scheme === "heat") return env.w("try.tempValue", { T: bigNumber(Math.pow(10, s.value)) });
        return env.w("try.pumpValue", { p: Math.round(s.value) });
      },
      notes: function (s, env) {
        return notes(levelValue(s), env);
      }
    };
  }

  SCHEMES.two = SCHEMES.heat;

  var PUMP_SLIDER = { type: "slider", name: "pump", min: 0, max: 100, step: 1 };

  var heatStep = levelStep(
    "heat",
    { type: "slider", name: "temp", min: LOG_ROOM, max: LOG_HOT, step: LOG_STEP },
    [[0, LOG_ROOM], [6, Math.log(6000) / Math.LN10], [12, LOG_HOT]],
    {},
    function (T, env) {
      var share = thermalUp(T);
      // "one in 10³⁰" only where a percentage would read "< 0.1" (the bar's)
      if (share < 0.001) return [env.w("try.oneIn", { n: powerOfTen(1 / share) }), env.w("try.never")];
      return [env.w("try.percent", { p: percentText(share) }), env.w("try.never")];
    }
  );

  var twoLevelStep = levelStep(
    "two", PUMP_SLIDER,
    [[0, 0], [1, 30], [6, 60], [12, 100]],
    { pump: 1 },
    function (w, env) {
      return [env.w("try.percent", { p: percentText(twoLevelUp(w)) }), env.w("try.never")];
    }
  );

  var threeLevelStep = levelStep(
    "three", PUMP_SLIDER,
    [[0, 0], [1, 15], [12, 100]],
    { pump: 2, laser: true },
    function (w, env) {
      var up = pumpedUp(w);
      return [env.w("try.percent", { p: percentText(up) }), env.w(up > 0.5 ? "try.inverted" : "try.notYet")];
    }
  );

  var fourLevelStep = levelStep(
    "four", PUMP_SLIDER,
    [[0, 0], [1, 5], [12, 10]],
    { pump: 3, laser: true },
    function (w, env) {
      if (w <= 0) return [env.w("try.off")];
      return [env.w("try.percent", { p: percentText(pumpedUp(w)) }), env.w("try.inverted")];
    }
  );

  /* ======================================================================
     Step 11: the laser
     ====================================================================== */

  var L7 = {
    candleX: 110,
    lensX: 250,
    left: { x: 340, y: AXIS - 70, w: 22, h: 140 },
    right: { x: 920, y: AXIS - 70, w: 22, h: 140 },
    rod: { x: 430, y: AXIS - 34, w: 420, h: 68 },
    lamp: { x: 450, y: AXIS + 74, w: 380, h: 22, cap: 12 }
  };

  function laserStart(pump, bright) {
    var up = [];
    for (var i = 0; i < RUBY_ATOMS; i++) up.push(false);
    return {
      pump: pump, bright: bright, clock: 0, level: 0,
      up: up,                 // the ruby's atoms: excited or not
      photons: [],            // photons between the mirrors: { x, y, dir }
      light: 0,               // how many there are
      // the most atoms up and photons between the mirrors in this flash and
      // the one before (for the candle: in the last FLASH_EVERY seconds)
      upPeak: 0, lightPeak: 0, lastUpPeak: 0, lastLightPeak: 0, peakAge: 0,
      sparks: [],             // atoms that just changed: { atom, kind, age }
      strays: [],             // photons atoms sent by themselves, flying off
      leaving: [],            // photons gone out through the right mirror
      seeded: false
    };
  }

  // Where the ruby's atoms are drawn: four rows of eight, staggered.
  var ATOM_COLS = 8;
  function atomPlace(i) {
    var row = Math.floor(i / ATOM_COLS);
    var col = i % ATOM_COLS;
    return {
      x: L7.rod.x + 30 + col * 51 + (row % 2) * 22,
      y: L7.rod.y + 11 + row * 15.5
    };
  }

  function countUp(s) {
    var n = 0;
    for (var i = 0; i < s.up.length; i++) if (s.up[i]) n += 1;
    return n;
  }

  function spark(s, atom, kind) {
    s.sparks.push({ atom: atom, kind: kind, age: 0 });
  }

  // The pump and the atoms falling by themselves, for dt seconds.
  function moveAtoms(s, dt, random) {
    // the chance of each in dt: 1 - e^(-rate dt), the same however the
    // time is cut into frames
    var lift = 1 - Math.exp(-PUMP_RATE[s.pump] * s.level * dt);
    var fall = 1 - Math.exp(-dt / ATOM_LIFE);
    for (var i = 0; i < s.up.length; i++) {
      if (!s.up[i]) {
        if (random() < lift) {
          s.up[i] = true;
          spark(s, i, "pumped");
        }
      } else if (random() < fall) {
        s.up[i] = false;
        // its photon flies off in a random direction; a few run along the
        // mirrors and stay between them
        var at = atomPlace(i);
        if (random() < TO_AXIS) {
          addPhoton(s, at.x, at.y, random() < 0.5 ? 1 : -1);
          spark(s, i, "twin");
        } else if (s.strays.length < 24) {
          // off the axis: at least 15° from it, so it leaves sideways or
          // ends at a mirror's edge
          var angle = (15 + random() * 150) * Math.PI / 180;
          if (random() < 0.5) angle = -angle;
          if (random() < 0.5) angle = Math.PI - angle;
          s.strays.push({ x: at.x, y: at.y, dx: Math.cos(angle), dy: Math.sin(angle), age: 0 });
        }
      }
    }
  }

  var PHOTON_SPEED = 900;   // px per second: far slower than light

  function addPhoton(s, x, y, dir) {
    if (s.photons.length >= MAX_PHOTONS) return;
    s.photons.push({ x: x, y: y, dir: dir });
  }

  // The photons between the mirrors, for dt seconds: each meets the atoms
  // it passes (a twin flies on beside it; a swallowed one is gone), the
  // left mirror turns it back, the right one lets it out by chance.
  function movePhotons(s, dt, random) {
    var left = L7.left.x + L7.left.w;
    var right = L7.right.x;
    var kept = [];
    var born = [];
    var count = s.photons.length;   // photons now, twins included
    for (var i = 0; i < s.photons.length; i++) {
      var p = s.photons[i];
      var from = p.x;
      p.x += p.dir * PHOTON_SPEED * dt;
      var lo = Math.min(from, p.x);
      var hi = Math.max(from, p.x);
      var gone = false;
      for (var a = 0; a < RUBY_ATOMS && !gone; a++) {
        var ax = atomPlace(a).x;
        if (ax <= lo || ax > hi) continue;
        // with no room for a twin, an excited atom is passed by (its
        // energy is never lost without a photon)
        if (s.up[a] && count >= MAX_PHOTONS) continue;
        var what = photonMeets(s.up, a, random);
        if (what === "twin") {
          spark(s, a, "twin");
          count += 1;
          // the twin: born at the atom, the same direction, a little beside it
          var side = random() < 0.5 ? -1 : 1;
          born.push({ x: ax, y: clamp(p.y + side * 4, L7.rod.y + 6, L7.rod.y + L7.rod.h - 6), dir: p.dir });
        } else if (what === "taken") {
          spark(s, a, "taken");
          count -= 1;
          gone = true;
        }
      }
      if (gone) continue;
      if (p.x >= right) {
        if (random() < LETS_OUT) {
          count -= 1;
          s.leaving.push({ x: right + L7.right.w + 4, y: p.y });
          continue;
        }
        p.x = right - (p.x - right);
        p.dir = -1;
      } else if (p.x <= left) {
        p.x = left + (left - p.x);
        p.dir = 1;
      }
      kept.push(p);
    }
    s.photons = kept;
    for (var k = 0; k < born.length; k++) s.photons.push(born[k]);
    s.light = s.photons.length;
  }

  function moveVisuals(s, dt) {
    var i;
    for (i = 0; i < s.sparks.length; i++) s.sparks[i].age += dt;
    s.sparks = s.sparks.filter(function (k) { return k.age < 0.5; });
    // photons flying off: one that reaches a mirror ends at its edge
    var left = L7.left.x + L7.left.w;
    var right = L7.right.x;
    for (i = 0; i < s.strays.length; i++) {
      var p = s.strays[i];
      p.x += p.dx * 260 * dt;
      p.y += p.dy * 260 * dt;
      p.age += dt;
      if (p.x <= left || p.x >= right) p.age = 99;
    }
    s.strays = s.strays.filter(function (q) { return q.age < 1.4; });
    for (i = 0; i < s.leaving.length; i++) s.leaving[i].x += PHOTON_SPEED * dt;
    s.leaving = s.leaving.filter(function (q) { return q.x < W + 40; });
  }

  var laserStep = {
    view: [60, 550],
    watch: 24,
    captions: [0, 8, 15],
    controls: [
      { type: "choice", name: "pump", options: ["candle", "lamp"] },
      { type: "slider", name: "bright", min: 0, max: 1, step: 0.05 }
    ],
    start: function () {
      return laserStart("candle", 1);
    },
    update: function (s, dt, env) {
      s.clock += dt;
      var on = env.trying || env.t > 3;
      s.level = on ? pumpNow(s.pump, s.bright, s.clock) : 0;
      moveAtoms(s, dt, env.random);
      // the watching part: one photon happens to run along the mirrors
      if (!env.trying && env.t > 9 && !s.seeded) {
        s.seeded = true;
        if (s.photons.length === 0) addPhoton(s, L7.rod.x + 20, AXIS, 1);
      }
      movePhotons(s, dt, env.random);
      s.peakAge += dt;
      if (s.peakAge > FLASH_EVERY) {
        // keep the flash just over for the notes: the new one starts dark
        s.lastUpPeak = s.upPeak;
        s.lastLightPeak = s.lightPeak;
        s.upPeak = 0;
        s.lightPeak = 0;
        s.peakAge -= FLASH_EVERY;   // not 0: stays in time with the flashes
      }
      s.upPeak = Math.max(s.upPeak, countUp(s));
      s.lightPeak = Math.max(s.lightPeak, s.light);
      moveVisuals(s, dt);
    },
    draw: function (s, env) {
      var c = colours();
      var g = D.context();
      var lamp = s.pump === "lamp";
      var show = env.trying ? 1 : fadeIn(env.t, 0, 1.5);
      g.save();
      g.globalAlpha = show;
      D.rail(60, 1000, RAIL);
      if (!lamp) D.post(L7.lensX, AXIS + 60, RAIL);
      D.post(L7.left.x + 11, L7.left.y + L7.left.h + 4, RAIL);
      D.post(L7.right.x + 11, L7.right.y + L7.right.h + 4, RAIL);
      D.post(L7.rod.x + 30, L7.rod.y + L7.rod.h, RAIL);
      D.post(L7.rod.x + L7.rod.w - 30, L7.rod.y + L7.rod.h, RAIL);

      // the pump's light
      var lit = clamp(s.level, 0, 1);
      if (!lamp) {
        // candle light through the lens: spreading before it, parallel after
        if (lit > 0.01) {
          g.save();
          g.strokeStyle = c.amber;
          g.lineWidth = 2;
          g.globalAlpha = 0.6 * lit;
          // from the focus the rays spread to the lens and leave it parallel
          var ys = [-30, -15, 0, 15, 30];
          for (var r = 0; r < ys.length; r++) {
            D.line(L7.candleX, AXIS, L7.lensX, AXIS + ys[r]);
            D.line(L7.lensX, AXIS + ys[r], L7.rod.x + L7.rod.w, AXIS + ys[r]);
          }
          g.restore();
        }
      } else {
        D.flashlamp(L7.lamp, lit, env.still ? 0 : s.clock, L7.rod);
      }
      D.ruby(L7.rod, lit * 0.8, lamp ? c.flash : c.amberRaw);
      // the ruby's atoms, and what just happened to some of them: lifted
      // by the pump (its colour), a twin given or a photon taken (red)
      for (var a = 0; a < RUBY_ATOMS; a++) {
        var place = atomPlace(a);
        D.atom(place.x, place.y, s.up[a] ? 0.9 : 0, 5.5);
      }
      for (var k = 0; k < s.sparks.length; k++) {
        var sp = s.sparks[k];
        var at = atomPlace(sp.atom);
        var fade = 1 - sp.age / 0.5;
        var tint = sp.kind === "pumped" ? (lamp ? c.flashLine : c.amber) : c.beam;
        D.glow(at.x, at.y, sp.kind === "taken" ? 12 : 18, tint, 0.8 * fade);
      }

      D.mirror(L7.left, true, true, AXIS, 46);
      D.mirror(L7.right, false, false, AXIS, 30);
      if (!lamp) {
        // the flame's middle on the axis, one focal length from the lens
        // (step 9's candle stands 16 px higher, its flame among the rays)
        D.candle(L7.candleX, AXIS, RAIL, env.trying || env.t > 3 ? s.bright : 0, env.t, env.still);
        D.lens(L7.lensX, AXIS, 130);
        // the focal length: the candle sits one focal length from the lens
        D.dashed(L7.candleX, AXIS - 110, L7.candleX, AXIS - 60, c.muted, 1.2);
        D.text("F", L7.candleX, AXIS - 124, { size: 20, color: c.heading, weight: "600" });
        g.save();
        g.strokeStyle = c.muted;
        g.lineWidth = 1.2;
        D.line(L7.candleX, AXIS - 90, L7.lensX, AXIS - 90);
        g.restore();
        D.text(env.w("canvas.focal"), (L7.candleX + L7.lensX) / 2, AXIS - 108, { size: 16, color: c.muted, maxWidth: 150 });
      }

      // the laser light between the mirrors, and the beam out
      var strength = clamp(s.light / (2 * BEAM_SHOWN), 0, 1);
      if (strength > 0.01) {
        g.save();
        g.globalAlpha = 0.25 + 0.6 * strength;
        g.strokeStyle = c.beam;
        g.lineWidth = 2 + 6 * strength;
        D.line(L7.left.x + L7.left.w, AXIS, L7.right.x, AXIS);
        g.globalAlpha = strength;
        D.line(L7.right.x + L7.right.w, AXIS, W, AXIS);
        g.restore();
        D.glow(W - 80, AXIS, 60, c.beam, 0.4 * strength);
      }
      g.restore();
      // the photons between the mirrors, each on its own (solid: laser
      // light), those gone out through the right mirror, and those the
      // atoms sent off sideways (dashed)
      for (var q = 0; q < s.photons.length; q++) {
        D.photon(s.photons[q].x, s.photons[q].y, s.photons[q].dir, 0, c.beam, show);
      }
      for (q = 0; q < s.leaving.length; q++) D.photon(s.leaving[q].x, s.leaving[q].y, 1, 0, c.beam, 0.8 * show);
      for (q = 0; q < s.strays.length; q++) {
        var st = s.strays[q];
        D.photon(st.x, st.y, st.dx, st.dy, c.beam, show * (1 - st.age / 1.4), 0.8, true);
      }

      // the two counters: atoms up, photons between the mirrors
      if (env.trying || env.t > 3) {
        drawCounters(s, env, env.trying ? 1 : fadeIn(env.t, 3, 0.8));
      }
      // the labels of the parts, in the watching part
      if (!env.trying && env.t < 15) {
        var la = fadeIn(env.t, 1, 1) * (1 - fadeIn(env.t, 13.5, 1));
        D.text(env.w("canvas.leftMirror"), L7.left.x + 11, L7.left.y - 30, { size: 17, color: c.heading, alpha: la, maxWidth: 260 });
        D.text(env.w("canvas.rightMirror"), L7.right.x + 11, L7.right.y - 30, { size: 17, color: c.heading, alpha: la, maxWidth: 260 });
        D.text(env.w("canvas.medium"), L7.rod.x + L7.rod.w / 2, RAIL + 30, { size: 18, color: c.muted, alpha: la });
      }
      if (lamp) D.text(env.w("canvas.lamp"), L7.lamp.x + L7.lamp.w / 2, RAIL + 30, { size: 18, color: c.muted });
      if (env.trying && s.light >= BEAM_SHOWN) {
        D.tag(env.w("canvas.beam"), 1100, AXIS + 90, { width: 220, border: c.beam });
        D.text(env.w("canvas.beamIs"), 1000, RAIL + 60, { size: 18, color: c.heading, maxWidth: 540 });
        // the waves of the beam, all the same and in step
        for (var n = 0; n < 3; n++) {
          D.wave(960, 1270, AXIS - 120 + n * 26, 9, 60, 0, s.clock * 120, c.beam, 2, 0.8);
        }
      }
    },
    value: function (s) {
      return s.bright;
    },
    set: function (s, name, v) {
      if (name === "pump") {
        var fresh = laserStart(v, s.bright);
        resetTo(s, fresh);
      } else {
        s.bright = v;
      }
    },
    pressed: function (s, name, option) {
      return s.pump === option;
    },
    valueText: function (s, name, env) {
      return env.w("try.brightValue", { p: Math.round(s.bright * 100) });
    },
    notes: function (s, env) {
      // this flash or the one just over, whichever was stronger
      var upPeak = Math.max(s.upPeak, s.lastUpPeak);
      var lightPeak = Math.max(s.lightPeak, s.lastLightPeak);
      var lines = [env.w("try.mostUp", { n: upPeak, total: RUBY_ATOMS })];
      if (s.pump === "candle") lines.push(env.w("try.tooWeak"));
      else if (lightPeak >= BEAM_SHOWN) lines.push(env.w("try.lasing"));
      else lines.push(env.w("try.below"));
      return lines;
    }
  };

  // Above the bench: how many atoms are up (more than half are needed
  // for the light to grow) and how many photons run between the mirrors.
  function drawCounters(s, env, alpha) {
    var c = colours();
    var up = countUp(s);
    var over = up > RUBY_ATOMS / 2;
    D.text(env.w("canvas.atomsUp", { n: up, total: RUBY_ATOMS }), 640, 96,
      { size: 28, color: over ? c.accent : c.heading, alpha: alpha, maxWidth: 900 });
    D.text(env.w("canvas.photons", { n: s.photons.length }), 640, 138,
      { size: 28, color: c.heading, alpha: alpha, maxWidth: 900 });
  }

  /* ======================================================================
     Step 12: your turn
     ====================================================================== */

  var yourTurnStep = {
    view: [110, 620],
    watch: 6,
    captions: [0],
    controls: [{ type: "button", name: "open", close: true }],
    start: function () {
      return {};
    },
    update: function () {},
    draw: function (s, env) {
      var c = colours();
      var g = D.context();
      var t = env.trying ? 10 : env.t;
      var reach = lerp(0, W, fadeIn(t, 0, 1.2));
      g.save();
      g.strokeStyle = c.beam;
      g.lineWidth = 5;
      D.line(0, 150, reach, 150);
      g.restore();
      D.text(env.page("page.title"), W / 2, 250, { size: 46, color: c.heading, weight: "600", alpha: fadeIn(t, 1, 1), maxWidth: 1100 });
      D.text(env.w("canvas.question"), W / 2, 315, { size: 26, color: c.muted, alpha: fadeIn(t, 1.4, 1), maxWidth: 1100 });
      for (var i = 0; i < 3; i++) {
        D.text(env.w("canvas.point" + (i + 1)), W / 2, 420 + i * 60, { size: 25, color: c.text, alpha: fadeIn(t, 2.2 + i * 0.9, 0.8), maxWidth: 1100 });
      }
    },
    press: function () {}
  };

  LaserIntro.physics = physics;
  LaserIntro.steps = Object.freeze([
    atomStep, twinStep, heatStep, twoLevelStep, threeLevelStep, fourLevelStep,
    mirrorsStep, leakStep, candleStep, wavesStep, laserStep, yourTurnStep
  ]);
})(this);
