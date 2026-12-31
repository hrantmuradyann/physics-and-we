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
    var lit = O.lasers.light({ loops: params.loops || O.lasers.loops(table), pumped: pumped });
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
