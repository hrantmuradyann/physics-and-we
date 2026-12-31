// A ruby rod's shot as the page shows it (docs/playground-physics.md §14):
// 2 ms after the flash, SLOWER times slower, so 5 seconds on screen.
//
// An ES module of plain numbers and one drawing, no three.js; page.js gets
// it through scene.js.
//
//   const show = makeShow(pulse, ruby, still);   // pulse: OpticsEngine.ruby.shoot(...); ruby: OpticsEngine.ruby
//   momentOf(show, seconds)   → { t, beam, flash, glow, running, over }
//   drawPulse(canvas, show, t, title);           // the beam's power against time, up to t
//
// - beam, flash and glow are 0 to 1: how strongly the beam, the lamp and
//   the rod's own red light show at that moment. The pulse is a run of
//   spikes a few microseconds apart, too quick to see even this slowed
//   down, and flickering light is unpleasant: the beam shows their average
//   over the last SMOOTH; the chart shows the spikes. A beam weaker than
//   FAINT is none.
// - running: the 2 ms are not over. After them the rod's glow dies away
//   with the ions' own lifetime, 3 ms; over: it is too weak to see.
// - still (a visitor who asked for less motion): nothing flashes or fades;
//   the beam just stands there for STILL_TIME.
//
// Tests: tests/playground/pulse.test.js

export const SLOWER = 2500;
const SMOOTH = 50e-6;          // s
const FAINT = 0.02;
const STILL_TIME = 3;          // s on screen
const GONE = 0.03;             // a glow weaker than this is over

// Each value replaced by the average of the last `count` up to it.
function smoothed(values, count) {
  const sums = [0];
  values.forEach(function (value, i) { sums.push(sums[i] + value); });
  return values.map(function (value, i) {
    const from = Math.max(0, i + 1 - count);
    return (sums[i + 1] - sums[from]) / (i + 1 - from);
  });
}

export function makeShow(pulse, ruby, still) {
  const lases = pulse.starts !== null;
  const step = pulse.times[0];
  const average = lases ? smoothed(pulse.powers, Math.round(SMOOTH / step)) : pulse.powers.map(function () { return 0; });
  const most = Math.max.apply(null, average);
  return {
    pulse: pulse,
    lases: lases,
    still: !!still,
    // The eye's sense of brightness grows more slowly than the power.
    beam: average.map(function (power) {
      const level = most > 0 ? Math.sqrt(power / most) : 0;
      return level < FAINT ? 0 : level;
    }),
    end: ruby.DURATION,
    flashTime: ruby.FLASH_TIME,
    lifetime: ruby.LIFETIME
  };
}

export function momentOf(show, seconds) {
  const last = show.pulse.times.length - 1;
  if (show.still) {
    const running = seconds < STILL_TIME;
    return {
      t: show.end, beam: running && show.lases ? 1 : 0, flash: 0, glow: running ? show.pulse.up[last] : 0,
      running: running, over: !running
    };
  }
  const t = seconds / SLOWER;
  const i = Math.min(last, Math.max(0, Math.floor(t / show.end * (last + 1))));
  const running = t < show.end;
  const glow = running ? show.pulse.up[i] : show.pulse.up[last] * Math.exp(-(t - show.end) / show.lifetime);
  const x = t / show.flashTime;
  return {
    t: Math.min(t, show.end), beam: running ? show.beam[i] : 0, flash: x * Math.exp(1 - x), glow: glow,
    running: running, over: !running && glow < GONE
  };
}

// The laser lab's chart (js/laser/ui/draw-plots.js), its time and power
// axes fixed: 0 to 2 ms, and up to the pulse's highest spike.
export function drawPulse(canvas, show, t, title) {
  const plots = window.LaserUI && window.LaserUI.plots;
  if (!plots) return;
  const style = window.getComputedStyle(document.documentElement);
  const colors = {};
  Object.keys(window.LaserUI.loop.PALETTE).forEach(function (name) {
    colors[name] = style.getPropertyValue(window.LaserUI.loop.PALETTE[name]).trim();
  });
  const width = canvas.clientWidth || 300;
  const height = Math.round(0.52 * width);
  const sharp = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * sharp);
  canvas.height = Math.round(height * sharp);
  const g = canvas.getContext("2d");
  g.setTransform(sharp, 0, 0, sharp, 0, 0);
  const points = [];
  for (let i = 0; i < show.pulse.times.length && show.pulse.times[i] <= t; i += 1) {
    points.push({ t: show.pulse.times[i], P: show.pulse.powers[i] });
  }
  plots.draw({ g: g, w: width, h: height, colors: colors, font: style.getPropertyValue("--font-site").trim() || "sans-serif" }, {
    points: points, key: "P", tNow: show.end, shownTime: show.end, floor: show.pulse.peak, unit: "W",
    title: title, color: "accent", lines: [], cursor: null
  });
}
