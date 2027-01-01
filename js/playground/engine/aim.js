/* ============================================================================
   aim.js — turns a mirror so that the light arriving on it goes to another
   part's middle, or straight back the way it came.

   PART OF THE OPTICS PLAYGROUND'S ENGINE.

     OpticsEngine.aim.KINDS    the parts that can be aimed: each has one face
                               that reflects, towards its +u (parts.js)
     OpticsEngine.aim.at({ parts, bounds, rods, id, target })
       parts, bounds, rods: the table, as for trace.run
       id: the mirror, target: the part to aim at
       → { says, angle, several, stopsAt }

   says     "aimed"    the light goes to the target's middle
            "back"     the target is where the light comes from: the mirror
                       faces the light, which goes back along itself
            "through"  aimed, but the mirror lets this light through
            "noLight"  no light arrives on the mirror
            "misses"   the light would pass beside the mirror's glass
            "behind"   the target is so nearly straight ahead of the light
                       that the mirror would have to stand along it
   angle    the mirror's new angle on the table (rad, 0 to 2π), null for the
            last three
   several  more beams arrive, from other directions; the strongest counts
   stopsAt  the part that stands in the way before the target, or null

   A mirror turns about its post, and its face stands in front of it or is
   curved, so the place the light meets moves as it turns. So the angle is
   found in steps: where the light meets the face now, which way the face
   would have to look there, turn it by the difference, again. Then the table
   is traced with the mirror turned, and says and stopsAt come from that.

   Tests: tests/playground/aim.test.js
   ========================================================================== */
(function (root) {
  "use strict";

  var O = root.OpticsEngine = root.OpticsEngine || {};
  var check = root.LaserEngine.check;

  var KINDS = Object.freeze(["mirror", "stageMirror", "curvedMirror", "partMirror", "dichroic", "oneWayMirror", "bsPlate"]);
  var REFLECTS = ["mirror", "split", "oneway"];
  var STEPS = 100;
  var EXACT = 1e-12;                         // rad
  var STEEPEST = Math.cos(80 * Math.PI / 180);   // light flatter to the face than this misses most of it
  var SAME_WAY = 1e-6;                       // 1 − cos: 1.4 mrad; a beam cut at the glass's edge bends a little
  var ALSO = 0.01;                           // a beam weaker than this share of the strongest is not counted

  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function minus(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
  function unit(a) { var size = Math.hypot(a.x, a.y); return { x: a.x / size, y: a.y / size }; }
  function directionOf(a) { return Math.atan2(a.y, a.x); }

  function byId(parts, id) {
    return parts.filter(function (part) { return part.id === id; })[0] || null;
  }

  // The face that reflects, in the part's own frame.
  function mirrorFace(part) {
    return O.parts.build(part.settings === undefined ? { kind: part.kind } : { kind: part.kind, settings: part.settings })
      .faces.filter(function (face) { return REFLECTS.indexOf(face.type) !== -1; })[0];
  }

  // A part's middle on the table: of its face for a mirror on a stage.
  function middleOf(part) {
    var u = 0;
    if (part.kind === "stageMirror") u = mirrorFace(part).a.u;
    return { x: part.x + u * Math.cos(part.angle), y: part.y + u * Math.sin(part.angle) };
  }

  // Where the light `ray` ({ start, dir }) meets the face with the part
  // turned to this angle, and which way the face looks there: { point,
  // normal (towards the front), aside (from the face's middle, m) }, or null
  // when it passes beside it.
  function meet(part, face, angle, ray) {
    var axis = { x: Math.cos(angle), y: Math.sin(angle) };
    var across = { x: -axis.y, y: axis.x };
    var met = face.shape === "arc" ? meetArc(part, face, axis, ray) : meetFlat(part, face, axis, ray);
    if (met) met.aside = dot(minus(met.point, part), across);
    return met;
  }

  function meetFlat(part, face, axis, ray) {
    var on = { x: part.x + face.a.u * axis.x, y: part.y + face.a.u * axis.y };
    var lean = dot(ray.dir, axis);
    if (Math.abs(lean) < 1e-9) return null;
    var far = dot(minus(on, ray.start), axis) / lean;
    return { point: { x: ray.start.x + far * ray.dir.x, y: ray.start.y + far * ray.dir.y }, normal: axis };
  }

  function meetArc(part, face, axis, ray) {
    var centre = { x: part.x + face.centre.u * axis.x, y: part.y + face.centre.u * axis.y };
    var hollow = face.centre.u > 0;
    var hits = O.surfaces.hitCircle(ray.start, ray.dir, centre, face.radius).filter(function (hit) {
      return dot(minus(hit.point, centre), axis) * (hollow ? -1 : 1) > 0;      // the glass's side of the circle
    });
    if (!hits.length) return null;
    // Where the ray crosses that side twice, the place nearer the glass.
    function fromPost(hit) { return Math.hypot(hit.point.x - part.x, hit.point.y - part.y); }
    hits.sort(function (a, b) { return fromPost(a) - fromPost(b); });
    var out = unit(minus(hits[0].point, centre));
    return { point: hits[0].point, normal: hollow ? { x: -out.x, y: -out.y } : out };
  }

  // The angle that sends the ray to the place `to` (null: back along
  // itself), or the word why there is none.
  function solve(part, face, ray, to) {
    var back = { x: -ray.dir.x, y: -ray.dir.y };
    var angle = directionOf(to ? wayBetween(back, unit(minus(to, part))) : back);
    for (var i = 0; i < STEPS; i++) {
      var met = meet(part, face, angle, ray);
      if (!met) return "misses";
      var wanted = to ? wayBetween(back, unit(minus(to, met.point))) : back;
      if (dot(wanted, back) < STEEPEST) return "behind";
      var turn = Math.atan2(met.normal.x * wanted.y - met.normal.y * wanted.x, dot(met.normal, wanted));
      angle += turn;
      if (Math.abs(turn) < EXACT) return Math.abs(met.aside) <= face.clear ? angle : "misses";
    }
    return "misses";
  }

  // Halfway between two directions: how a mirror looks that sends light
  // that came from one of them to the other.
  function wayBetween(a, b) {
    var sum = { x: a.x + b.x, y: a.y + b.y };
    if (Math.hypot(sum.x, sum.y) < 1e-9) return { x: -a.y, y: a.x };
    return unit(sum);
  }

  // The beams that arrive on the part from elsewhere, the strongest first;
  // not its own light on a second visit, which moves as it turns. When it
  // stands edge on and none falls on it, those that pass so close to its
  // post that they will once it is turned.
  function arriving(segments, part) {
    var on = lightFor(segments, part.id, function (segment) { return segment.finish.partId === part.id; });
    if (on.length) return on;
    var clear = mirrorFace(part).clear;
    return lightFor(segments, part.id, function (segment) {
      var to = minus(part, segment.start);
      var ahead = dot(to, segment.dir);
      return segment.medium === "air" && ahead > 0 && ahead < segment.length &&
        Math.abs(to.x * segment.dir.y - to.y * segment.dir.x) < clear;
    });
  }

  function lightFor(segments, id, comes) {
    return segments.filter(function (segment) {
      if (!comes(segment)) return false;
      for (var i = segment.parent; i !== -1; i = segments[i].parent) {
        if (segments[i].finish.partId === id) return false;
      }
      return segment.source !== id;
    }).sort(function (a, b) { return b.power - a.power; });
  }

  function answer(says, angle, several, stopsAt) {
    return { says: says, angle: angle, several: several, stopsAt: stopsAt };
  }

  function at(params) {
    var where = "OpticsEngine.aim.at";
    check.params(where, params, ["parts", "bounds", "rods", "id", "target"]);
    var part = byId(params.parts, params.id);
    var target = byId(params.parts, params.target);
    if (!part || KINDS.indexOf(part.kind) === -1) check.fail(where, "id must be a part that can be aimed.");
    if (!target || target === part) check.fail(where, "target must be another part of the table.");

    var segments = O.trace.run({ parts: params.parts, bounds: params.bounds, rods: params.rods }).segments;
    var light = arriving(segments, part);
    if (!light.length) return answer("noLight", null, false, null);
    var ray = light[0];
    var several = light.some(function (other) {
      return other.power > ALSO * ray.power && dot(other.dir, ray.dir) < 1 - 1e-6;
    });
    var from = ray.parent === -1 ? ray.source : segments[ray.parent].finish.partId;
    var back = from === target.id;
    var found = solve(part, mirrorFace(part), ray, back ? null : middleOf(target));
    if (typeof found === "string") return answer(found, null, several, null);
    var angle = (found % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);

    // The table with the mirror turned: where its light goes really.
    var turned = params.parts.map(function (one) { return one === part ? Object.assign({}, one, { angle: angle }) : one; });
    var after = O.trace.run({ parts: turned, bounds: params.bounds, rods: params.rods }).segments;
    var goes = reflectedLight(after, part, angle, ray, back ? null : middleOf(target));
    if (goes === "stopped") return answer("misses", null, several, null);
    if (goes === null) return answer("through", angle, several, null);
    var ends = goes.finish.partId;
    return answer(back ? "back" : "aimed", angle, several, ends !== null && ends !== target.id ? ends : null);
  }

  // The same light in the new table, after the mirror: the piece it
  // reflects, null when it reflects none, "stopped" when the mirror's own
  // mount is in the way.
  function reflectedLight(segments, part, angle, ray, to) {
    // The pieces of it that end on the mirror: a beam whose edge is cut off
    // goes the last bit to the glass as a new piece.
    var same = [];
    segments.forEach(function (segment, index) {
      if (segment.finish.partId !== part.id || segment.source !== ray.source || segment.sample !== ray.sample) return;
      if (dot(segment.dir, ray.dir) < 1 - SAME_WAY) return;
      var starts = Math.hypot(segment.start.x - ray.start.x, segment.start.y - ray.start.y) < 1e-9;
      if (starts || same.indexOf(segment.parent) !== -1) same.push(index);
    });
    var point = meet(part, mirrorFace(part), angle, ray).point;
    var way = to ? unit(minus(to, point)) : { x: -ray.dir.x, y: -ray.dir.y };
    var goes = segments.filter(function (segment) {
      return same.indexOf(segment.parent) !== -1 && segment.medium === "air" && dot(segment.dir, way) > 1 - SAME_WAY;
    })[0];
    if (goes) return goes.finish.partId === part.id ? "stopped" : goes;
    return same.some(function (index) { return segments[index].finish.kind === "optic"; }) ? null : "stopped";
  }

  O.aim = Object.freeze({ KINDS: KINDS, at: at });
})(this);
