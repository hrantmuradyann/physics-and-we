/* ============================================================================
   rods.js — what pumps each laser medium on the table, and the light it
   gives then. One call for everything the page needs to know about them.

   PART OF THE OPTICS PLAYGROUND'S ENGINE (docs/playground-physics.md §14).

     OpticsEngine.rods.light({ parts: parts, bounds: bounds, loops: loops })
       → { rods: { id: { kind, pumps, pump, light, says, ... } }, forTrace }
     OpticsEngine.trace.run({ parts, bounds, rods: that.forTrace })

   A crystal is pumped by every flashlamp that is on and beside it
   (pumping.lampShare), and by the light of any laser that runs through it:
   the table is traced once with the rods dark, and what goes into each rod
   is its pump (doc §14). So a mirror or a lens in the pump's way counts as
   it is. A gas tube is pumped by its own current.

   A DOUBLING CRYSTAL BETWEEN A LASER'S MIRRORS (doc §17) takes light out of
   the laser, and the more, the stronger the light there. So the laser is
   worked out with a loss in the crystal, the table traced to see what share
   the crystal then really takes, and again, until both agree.

   LIGHT FROM OUTSIDE at a rod's own colour (the infrared laser through an
   Nd:YAG rod) is made stronger too, but only by the energy the pump gives
   the rod: strong light uses up the ions and the gain falls (`drained`).

   loops: OpticsEngine.lasers.loops's answer for this table, if it is known
   (it takes the longest, and turning a pump up or down does not change it).

   For each rod, besides what lasers.js says of it:
     kind, pumps    what pumps it: [{ id, kind, light }], the parts on the
                    table and the light it takes in from each (W), the
                    strongest first; a tube that is on has itself; the
                    lamps that are off or shine past it are not there
     pump           "lamp", "laser", "current", or null (nothing pumps it)
     light          the pump light it takes in, all of it, W
     unloaded       its gain without any laser light
     takes          the share of the laser pumps' light in it that it
                    absorbs, 0 to 1; null without one: next to nothing means
                    the wrong colour
     says           lasers.js's word, or "noPump" when nothing pumps it
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;

  // A lamp that gives a rod less than this share of its best is no pump.
  var LEAST_LAMP = 0.02;
  // W: a weaker beam through a rod (a 5 mW laser's) pumps nothing to speak of.
  var LEAST_BEAM = 0.05;

  var LEAST_SHARE = 1e-6;
  var MOST_ROUNDS = 20;

  function settingsOf(part) {
    return Object.assign({}, O.parts.DEFAULTS[part.kind], part.settings);
  }

  // How strong a pump laser could be made, over what it is set to.
  function room(part) {
    var source = O.sources.SOURCES[part.kind];
    return source.max ? source.max / settingsOf(part).power : 1;
  }

  // The mean 1/e² radius of a piece of light, over its ends and its middle.
  function radiusOf(segment) {
    var sum = 0;
    [0, 0.5, 1].forEach(function (along) {
      ["h", "v"].forEach(function (axis) {
        var q = segment.qStart[axis];
        sum += O.gauss.describe({
          q: { re: q.re + along * segment.length / segment.n, im: q.im }, lam: segment.lam, m2: segment.m2[axis], n: segment.n
        }).w;
      });
    });
    return sum / 6;
  }

  function pumpedOf(part, parts, segments) {
    var settings = settingsOf(part);
    var medium = O.media.get(part.kind);
    if (medium.discharge) {
      var tube = O.pumping.tube({ current: settings.on ? settings.current : 0 });
      var best = O.pumping.tube({ current: medium.discharge.peak });
      return {
        pumps: tube.gain > 0 ? [{ id: part.id, kind: part.kind, light: 0 }] : [], pump: tube.gain > 0 ? "current" : null,
        takes: null, pumped: Object.assign(tube, { most: tube.gain > 0 ? best.gain / tube.gain : 1 })
      };
    }
    var length = settings.length;
    var pumps = [];
    var lamp = 0;
    var strongest = 0;                  // the light with every pump at its most, a lamp right beside the rod
    var bestShare = O.pumping.lampShare({
      lamp: { x: 0, y: O.pumping.LAMP.nearest, angle: 0 }, rod: { x: 0, y: 0, angle: 0, length: length }
    });
    parts.forEach(function (other) {
      if (other.kind !== "flashlamp" || !settingsOf(other).on) return;
      var share = O.pumping.lampShare({
        lamp: { x: other.x, y: other.y, angle: other.angle },
        rod: { x: part.x, y: part.y, angle: part.angle, length: length }
      });
      if (share < LEAST_LAMP * O.pumping.LAMP.share) return;
      var light = share * settingsOf(other).power;
      lamp += light;
      strongest += Math.max(light, bestShare * O.pumping.LAMP.max);
      pumps.push({ id: other.id, kind: other.kind, light: light });
    });
    var beams = [];
    var into = 0;
    var taken = 0;
    segments.forEach(function (segment) {
      if (segment.medium !== medium.glass || segment.finish.partId !== part.id || segment.power < LEAST_BEAM) return;
      var source = parts.filter(function (one) { return one.id === segment.source; })[0];
      // The green of a doubling crystal is not counted as a pump: the laser
      // it is made of is not known yet.
      if (source.kind === "doubler") return;
      var axis = segment.dir.x * Math.cos(part.angle) + segment.dir.y * Math.sin(part.angle);
      beams.push({ lam: segment.lam, power: segment.power, radius: radiusOf(segment), back: axis > 0 });
      var light = segment.power * -Math.expm1(-O.media.absorption({ kind: part.kind, lam: segment.lam }) * length);
      into += segment.power;
      taken += light;
      strongest += light * room(source);
      var known = pumps.filter(function (one) { return one.id === source.id; })[0];
      if (known) known.light += light;
      else pumps.push({ id: source.id, kind: source.kind, light: light });
    });
    pumps.sort(function (a, b) { return b.light - a.light; });
    var pump = null;
    if (pumps.length) pump = lamp >= taken ? "lamp" : "laser";
    return {
      pumps: pumps, pump: pump, takes: into > 0 ? taken / into : null,
      pumped: Object.assign(O.pumping.rod({ kind: part.kind, length: length, lamp: lamp, beams: beams }), {
        most: lamp + taken > 0 ? strongest / (lamp + taken) : 1
      })
    };
  }

  // The crystals that light on its way from rod to rod goes through.
  function crystalsIn(loops, parts) {
    return parts.filter(function (part) {
      return part.kind === "doubler" && loops.links.some(function (link) { return link.path.indexOf("/" + part.id + ".") !== -1; });
    }).map(function (part) { return part.id; });
  }

  // The lasers with what such crystals take from them. Even next to nothing
  // (LEAST_SHARE) tells the two polarizations apart: a laser that may choose
  // takes the one that the crystal leaves alone.
  function withDoubling(table, loops, pumped, ids) {
    var shares = {};
    ids.forEach(function (id) { shares[id] = LEAST_SHARE; });
    var first = null;
    var lit;
    for (var round = 0; round < MOST_ROUNDS; round++) {
      lit = O.lasers.light({ loops: O.lasers.withCrystals({ loops: loops, shares: shares }), pumped: pumped });
      first = first || lit;
      var found = O.trace.run({ parts: table.parts, bounds: table.bounds, rods: lit.forTrace }).crystals;
      var change = 0;
      ids.forEach(function (id) {
        var one = found[id];
        var real = Math.max(LEAST_SHARE, one.along > 0 ? one.made / one.along : 0);
        change = Math.max(change, Math.abs(Math.log(real / shares[id])));
        // Half way each time but the first, or it would only go to and fro.
        shares[id] = round === 0 ? real : Math.sqrt(real * shares[id]);
      });
      if (change < 0.01) break;
    }
    // Whether it starts does not depend on light that is not there yet.
    Object.keys(lit.rods).forEach(function (id) {
      ["says", "needs", "loss"].forEach(function (name) { lit.rods[id][name] = first.rods[id][name]; });
    });
    return lit;
  }

  // Light of other sources at a rod's own colour: as it goes into its ends,
  // W, each way polarized. segments: the whole table's.
  function fromOutside(part, segments) {
    var medium = O.media.get(part.kind);
    var into = { h: 0, v: 0 };
    segments.forEach(function (segment) {
      if (segment.medium !== medium.glass || segment.finish.partId !== part.id) return;
      if (O.sources.KINDS.indexOf(segment.sourceKind) === -1) return;
      var near = O.media.onLine(medium, segment.lam);
      var J = O.polar.transform(segment.jones, segment.J0);
      into.h += near * J[0][0].re;
      into.v += near * J[1][1].re;
    });
    return into;
  }

  // Such light takes its energy from the ions: the more it takes, the lower
  // the gain (pumping.js holds), which changes the light in turn. Followed
  // until the two agree. A rod that lases holds its gain low already.
  function drained(table, media, pumped, lit) {
    for (var round = 0; round < MOST_ROUNDS; round++) {
      var segments = O.trace.run({ parts: table.parts, bounds: table.bounds, rods: lit.forTrace }).segments;
      var change = 0;
      media.forEach(function (part) {
        var laser = lit.rods[part.id];
        var into = fromOutside(part, segments);
        if (laser.undrained === undefined) laser.undrained = laser.gain;
        var held = into.h + into.v > 0 ? pumped[part.id].holds(into) : laser.undrained;
        // Only ever nearer to 0 than without that light.
        if (Math.abs(held) > Math.abs(laser.undrained)) held = laser.undrained;
        var gain = round === 0 ? held : (held + laser.gain) / 2;
        change = Math.max(change, Math.abs(gain - laser.gain));
        laser.gain = gain;
        laser.glow = pumped[part.id].glow(gain);
      });
      lit.forTrace = lit.forTrace.map(function (one) {
        return Object.assign({}, one, { gain: lit.rods[one.id].gain, glow: lit.rods[one.id].glow });
      });
      if (change < 1e-3) break;
    }
    media.forEach(function (part) { delete lit.rods[part.id].undrained; });
    return lit;
  }

  function light(params) {
    var where = "OpticsEngine.rods.light";
    check.params(where, params, ["parts", "bounds", "loops"]);
    var table = { parts: params.parts, bounds: params.bounds };
    var media = params.parts.filter(function (part) { return O.media.KINDS.indexOf(part.kind) !== -1; });
    if (!media.length) return { rods: {}, forTrace: [] };
    var dark = O.trace.run(table).segments;
    var found = {};
    var pumped = {};
    media.forEach(function (part) {
      found[part.id] = pumpedOf(part, params.parts, dark);
      pumped[part.id] = found[part.id].pumped;
    });
    var loops = params.loops || O.lasers.loops(table);
    var inside = crystalsIn(loops, params.parts);
    var lit = inside.length ? withDoubling(table, loops, pumped, inside) : O.lasers.light({ loops: loops, pumped: pumped });
    var lightFromOutside = media.some(function (part) {
      var into = fromOutside(part, dark);
      return into.h + into.v > 0;
    });
    if (lightFromOutside) lit = drained(table, media, pumped, lit);
    var rods = {};
    media.forEach(function (part) {
      var one = found[part.id];
      var laser = lit.rods[part.id];
      rods[part.id] = Object.assign({
        kind: part.kind, pumps: one.pumps, pump: one.pump, light: one.pumped.light, unloaded: one.pumped.gain, takes: one.takes
      }, laser);
      if (!one.pump && laser.says !== "amplifies") rods[part.id].says = "noPump";
    });
    return { rods: rods, forTrace: lit.forTrace };
  }

  O.rods = Object.freeze({ light: light });
})(this);
