/* ============================================================================
   part-checks.js — is a playground part right? Its physics, its design, and
   whether light goes through it where it should and nowhere else.

   The owner's wish (2026-12-31): every new part is checked. These checks run
   by themselves in `node --test` for EVERY part in the engine's KINDS
   (part-checks.test.js), so a new part is checked as soon as it is added.
   To read a report of one part, or of all:

     node tests/playground/part-checks.js bsPlate
     node tests/playground/part-checks.js

   How: a thin laser beam is sent at the part from every side, in many places
   across it, and the engine traces it. Each piece of light is then compared
   with the part's 3D MODEL (js/playground/ui/models.js), the one the board
   shows. The engine and the model are written apart, so a mistake in one of
   them shows here. The checks, `check(tools, kind)`:

     listed      the engine, the 3D models and data/playground.json have it
     stands      the model stands on the table, its optic at the beam's
                 height; its box, if it has one, is lower than the beam
     metal       no light is drawn through the model's metal: from outside,
                 or on its way out of a source
     nothing     light stops, turns or is split only where the model shows
                 something, never in empty air
     works       light down the middle reaches the optic, and light crosses a
                 beam splitter or a one-way mirror at 45° from all four sides;
                 an opening too fine to cut into the model shows from both
     energy      no face sends on more light than it gets, narrow or wide
     waves       in one arm of an interferometer the light going out stays the
                 same in all, whatever the phase: none is made, none is lost.
                 A splitter or a one-way mirror also gets light from both
                 sides at once

   in light as wide as the part or wider, a lamp's and two lasers', from every
   side (shade-checks.js, shade-checks.test.js), `checkShade(tools, kind)`:

     jumps       moved and turned in small steps, the light past it changes
                 little by little (`jumpProblems`)
     shade       behind the part's metal, its clamps and its post it is dark,
                 and nowhere else (the owner, 2027-01-02: "this is fundamental
                 law")

   and, without the model, on tables thrown together at random
   (laser-checks.js, laser-checks.test.js), `checkInLight(O, kind)`:

     beside      anywhere in a wide beam, the part does with it what it does
                 with the thin beams the wide one is made of
     laser       with the part anywhere in a ruby rod's light, turned any
                 way, and mirrors to send the light back, a laser is there
                 exactly when the light comes back strong enough

   What code cannot see is on the checklist in docs/playground-part-rules.md.
   ========================================================================== */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const nodeModule = require("node:module");
const { pathToFileURL } = require("node:url");
const laser = require("../laser/helpers.js");
const { loadEngine, DEG } = require("./helpers.js");
const { laserProblems, besideProblems } = require("./laser-checks.js");
const { shadeProblems, jumpProblems } = require("./shade-checks.js");

// vendor/ is read from the real repo: the mutation check does not copy it.
const THREE_FILE = path.join(__dirname, "..", "..", "vendor", "three", "three.module.js");
const MODELS_FILE = path.join(laser.ROOT, "js", "playground", "ui", "models.js");
const WORDS_FILE = path.join(laser.ROOT, "data", "playground.json");

const FAR = 0.6;               // m: the laser stands this far from the part
const TOUCH = 1.5e-3;          // m: how deep in the model's surface light may begin and end
const SLIVER = 0.6e-3;         // m: metal or a gap narrower than this, seen from its side, does not count
const EDGE = 1.5e-3;           // m: about the thin beam's own size: this near an edge, some of it goes past
const SHOWN = 1e-4;            // of the source: weaker light is not drawn (light.js LEFT_OVER)
const TURNS = 24;              // the directions, 15° apart
const PLACES = 13;             // the places across the part
// The rays through the model run a hair above the beam's height: exactly at
// it they meet the round pieces' edges, where three.js may find nothing.
const ABOVE = 0.13e-3;

// ----- Loading -----

// The models are ES modules that import "three" by the page's import map;
// here the same name leads to the same file. Their one picture (a scale)
// is drawn on a canvas, which Node does not have.
async function load() {
  const hooks = nodeModule.registerHooks({
    resolve: function (name, context, next) {
      if (name === "three") return { url: pathToFileURL(THREE_FILE).href, shortCircuit: true };
      return next(name, context);
    }
  });
  const THREE = await import(pathToFileURL(THREE_FILE).href);
  const models = await import(pathToFileURL(MODELS_FILE).href);
  hooks.deregister();

  const nothing = function () {};
  const before = globalThis.document;
  globalThis.document = {
    createElement: function () {
      const context = {};
      ["fillRect", "beginPath", "closePath", "moveTo", "lineTo", "stroke", "fill", "translate"].forEach(function (name) { context[name] = nothing; });
      return { getContext: function () { return context; } };
    }
  };
  const kit = models.createKit();
  globalThis.document = before;
  // A ray meets a surface from inside too.
  Object.keys(kit).forEach(function (key) {
    if (kit[key].isMaterial) kit[key].side = THREE.DoubleSide;
  });

  const O = loadEngine();
  const words = JSON.parse(fs.readFileSync(WORDS_FILE, "utf8"));
  return { O: O, THREE: THREE, models: models, kit: kit, words: words };
}

// ----- The settings a part is tried with -----

function settingsOf(O, kind) {
  const list = [{}];
  if (O.sources.KINDS.includes(kind)) return [{ on: false }];
  const range = O.parts.SIZES[kind];
  if (range) {
    const widest = kind === "lens" || kind === "cylinderLens" ? O.parts.lensMaxDiameter(0.1) : range.max;
    list.push({ size: range.min }, { size: widest });
  }
  if (kind === "lens") list.push({ focal: -0.05 }, { focal: 0.05, flip: true });
  if (kind === "cylinderLens") list.push({ curved: "up" }, { focal: -0.05 }, { focal: 0.05, curved: "up", size: 0.05 }, { focal: -0.05, curved: "up" });
  if (kind === "curvedMirror") list.push({ focal: -0.05 }, { focal: 0.05, size: O.parts.SIZES.curvedMirror.max }, { focal: 1 });
  if (kind === "glassBlock") list.push({ glass: "nsf11" });
  if (kind === "stageMirror") list.push({ travel: 12e-3 });
  if (kind === "iris") list.push({ diameter: 5e-3 });
  if (kind === "ball") list.push({ diameter: O.parts.BALL.min }, { diameter: O.parts.BALL.max });
  if (kind === "slit") {
    const apart = O.parts.SLITS.separation;
    list.push({ shape: "pinhole" }, { shape: "double" });
    list.push({ shape: "double", separation: apart.min, width: O.parts.slitMaxWidth(apart.min) }, { shape: "double", separation: apart.max, width: 500e-6 });
  }
  // The screen's card at its smallest, its widest and its highest.
  if (kind === "screen") {
    const card = O.parts.SCREEN_SIZES;
    list.push({ width: card.width.min, height: card.height.min });
    list.push({ width: card.width.max, height: card.height.min });
    list.push({ width: card.width.min, height: card.height.max });
  }
  if (kind === "partMirror") list.push({ refl: 0.1 }, { refl: 0.99 });
  if (kind === "dichroic") list.push({ line: O.parts.DICHROIC_LINES[0] }, { line: O.parts.DICHROIC_LINES[0], passes: "laser" });
  if (kind === "sugarTube") list.push({ length: 0.1, sugar: 80 }, { sugar: 0 });
  if (kind === "faraday") list.push({ design: 532 * 1e-9 }, { design: 1064 * 1e-9 });
  if (kind === "calcite") list.push({ side: "right" });
  if (kind === "colourFilter") list.push({ colour: "green" }, { colour: "blue" });
  // A laser rod as short as it gets, and one on a single post.
  if (kind === "ruby" || kind === "ndYag") list.push({ length: O.media.get(kind).length.min }, { length: 0.02 });
  // Its axis across the laser's polarization, and halfway: it splits the light.
  if (kind === "oneWayMirror") list.push({ theta: 0 }, { theta: 45 * DEG });
  return list;
}

function nameOf(settings) {
  const keys = Object.keys(settings);
  if (!keys.length) return "as it comes";
  return keys.map(function (key) { return key + " " + settings[key]; }).join(", ");
}

// ----- The model -----

// The part's model as it stands on the board, and a ray through it from one
// point of the table to another at the beam's height: metal(from, to) gives
// every metal surface on the way, [{ distance, slope, spread }] (slope: how
// squarely the ray meets it, 1 for straight on; spread: how far such a piece
// may lie from the engine's plane, TOUCH unless the model says more), and
// touches(point, dir) says whether
// anything at all is there, glass too: a surface near it, or the point is
// inside a piece (the ray out of it crosses that piece's surface an odd
// number of times).
function modelOf(tools, kind, settings, build) {
  const THREE = tools.THREE;
  const group = (build || tools.models.buildPart)(kind, tools.kit);
  if (!build) tools.models.updatePart(group, kind, Object.assign({}, tools.O.parts.DEFAULTS[kind], settings));
  group.updateMatrixWorld(true);
  const all = [];
  const metal = [];
  group.traverse(function (object) {
    if (!object.isMesh || !visible(object)) return;
    all.push(object);
    // hasOpening: a foil with a slit too fine to model (models.js).
    if (!object.material.transparent && !object.userData.hasOpening) metal.push(object);
  });
  const caster = new THREE.Raycaster();
  function surfaces(meshes, from, to) {
    // The table's (x, y) is three's (x, height, −y); the part is at the
    // middle and not turned here: the light is turned instead.
    const height = tools.models.BEAM_HEIGHT + ABOVE;
    const start = new THREE.Vector3(from.x, height, -from.y);
    const way = new THREE.Vector3(to.x, height, -to.y).sub(start);
    caster.near = 0;
    caster.far = way.length();
    if (caster.far < 1e-9) return [];
    way.normalize();
    caster.set(start, way);
    return caster.intersectObjects(meshes, false).map(function (hit) {
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      return {
        distance: hit.distance, slope: Math.abs(normal.dot(way)), piece: hit.object.id,
        opening: hit.object.userData.opening === true,
        spread: hit.object.userData.spread || TOUCH
      };
    });
  }
  return {
    box: new THREE.Box3().setFromObject(group, true),
    fineOpening: all.some(function (object) { return object.userData.hasOpening; }),
    all: function (from, to) { return surfaces(all, from, to); },
    metal: function (from, to) { return surfaces(metal, from, to); },
    touches: function (point, dir) {
      const reachOut = 3 * TOUCH;
      if (surfaces(all, movedAlong(point, dir, -reachOut), movedAlong(point, dir, reachOut)).length) return true;
      const crossings = {};
      surfaces(all, point, movedAlong(point, dir, FAR)).forEach(function (surface) {
        crossings[surface.piece] = (crossings[surface.piece] || 0) + 1;
      });
      return Object.keys(crossings).some(function (piece) { return crossings[piece] % 2 === 1; });
    },
    dispose: function () { tools.models.disposePart(group); }
  };
}

function visible(object) {
  for (let o = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}

// ----- The light -----

// The laser sent at a part standing at the middle, from `turn` (rad), its
// beam passing `aside` (m) from the part's middle.
function shine(O, kind, settings, turn, aside) {
  const dir = { x: Math.cos(turn), y: Math.sin(turn) };
  return O.trace.run({
    parts: [
      { id: "laser", kind: "hene", x: -FAR * dir.x - aside * dir.y, y: -FAR * dir.y + aside * dir.x, angle: turn },
      { id: "part", kind: kind, x: 0, y: 0, angle: 0, settings: settings }
    ],
    bounds: O.setups.LIGHT_BOUNDS
  });
}

// The stretch of a piece of light that lies within `near` of the middle, or null.
function nearPart(segment, near) {
  const d = segment.dir;
  const s = segment.start;
  const along = -(s.x * d.x + s.y * d.y);
  const past = Math.hypot(s.x + along * d.x, s.y + along * d.y);
  if (past > near) return null;
  const half = Math.sqrt(near * near - past * past);
  const from = Math.max(0, along - half);
  const to = Math.min(segment.length, along + half);
  if (to <= from) return null;
  return { from: movedAlong(s, d, from), to: movedAlong(s, d, to), length: to - from };
}

function movedAlong(point, dir, distance) {
  return { x: point.x + distance * dir.x, y: point.y + distance * dir.y };
}

function millimetres(point) {
  return "(" + (point.x * 1e3).toFixed(1) + ", " + (point.y * 1e3).toFixed(1) + ") mm";
}

// ----- The checks -----

// Where a piece of light runs through the model's metal, or null. It may
// begin and end TOUCH deep in a surface (measured straight into it), as the
// engine's faces are planes and the model's pieces have a thickness.
function throughMetal(model, piece, dir) {
  function deepIn(aside) {
    return model.metal(movedAside(piece.from, dir, aside), movedAside(piece.to, dir, aside)).find(function (surface) {
      const fromStart = surface.distance * surface.slope;
      const toEnd = (piece.length - surface.distance) * surface.slope;
      return fromStart > surface.spread && toEnd > surface.spread;
    });
  }
  const deep = deepIn(0);
  if (!deep || !deepIn(SLIVER) || !deepIn(-SLIVER)) return null;
  return movedAlong(piece.from, dir, deep.distance);
}

function movedAside(point, dir, aside) {
  return { x: point.x - aside * dir.y, y: point.y + aside * dir.x };
}

// Light against the model: "metal" and "nothing".
function lightAgainstModel(tools, kind, settings, model) {
  const O = tools.O;
  const built = O.parts.build({ kind: kind, settings: settings });
  const size = Math.hypot(built.reach, Math.max(Math.abs(built.from), Math.abs(built.to)));
  const near = size + 0.03;
  const hasHole = built.faces.some(function (face) { return face.type === "aperture"; });
  const through = [];
  const empty = [];

  function look(result, where) {
    const sent = result.segments[0].power;
    result.segments.forEach(function (segment, index) {
      if (segment.power < SHOWN * sent) return;
      const piece = nearPart(segment, near);
      if (!piece) return;
      const metal = throughMetal(model, piece, segment.dir);
      if (metal) {
        // Light that went on past the part keeps the middle of the whole
        // beam: right if that is at the part's very edge.
        const wentPast = segment.shadows.length > 0;
        if (!wentPast || !atAnEdge(model, piece, segment.dir)) {
          through.push(where + (wentPast ? "goes on past it, through metal at " : "drawn through metal at ") + millimetres(metal));
        }
      }
      if (segment.finish.partId !== "part") return;
      // Light goes through an iris's or a slit's opening: nothing is there.
      if (hasHole && segment.finish.kind === "optic") return;
      // Nor is it in a slot between two pieces of the part, where most of a
      // thin beam goes on and only its edge is cut.
      const slot = index + ":gap";
      if (result.segments.some(function (next) { return next.parted.some(function (cut) { return cut.indexOf(slot) === 0; }); })) return;
      // A beam whose middle passes beside the part leaves the light of its
      // edge there: the part is that far to the side.
      const seen = segment.finish.outline;
      const beside = Math.max(0, Math.abs(seen.centre) - seen.across) * Math.sign(seen.centre);
      const there = [beside, beside + SLIVER, beside - SLIVER].some(function (aside) {
        return model.touches(movedAside(segment.end, segment.dir, aside), segment.dir);
      });
      if (!there) {
        empty.push(where + segment.finish.kind + " in empty air at " + millimetres(segment.end));
      }
    });
  }

  for (let i = 0; i < TURNS; i++) {
    const turn = i * 2 * Math.PI / TURNS;
    for (let j = 0; j < PLACES; j++) {
      // Not evenly to a round number, so no ray runs exactly along a wall.
      const aside = size * 1.1 * (2 * j / (PLACES - 1) - 1) + 0.21e-3;
      look(shine(O, kind, settings, turn, aside),
        nameOf(settings) + ", light at " + Math.round(turn / DEG) + "°, " + (aside * 1e3).toFixed(1) + " mm aside: ");
    }
  }
  if (O.sources.KINDS.includes(kind)) {
    look(O.trace.run({ parts: [{ id: "part", kind: kind, x: 0, y: 0, angle: 0 }], bounds: O.setups.LIGHT_BOUNDS }), "its own light: ");
  }
  return { through: through, empty: empty };
}

// Is one side of the light, a beam's width away, clear of the model?
function atAnEdge(model, piece, dir) {
  return [EDGE, -EDGE].some(function (aside) {
    return model.metal(movedAside(piece.from, dir, aside), movedAside(piece.to, dir, aside)).length === 0;
  });
}

// A face that both reflects light and lets it through, used at 45°.
function isSplitter(face) {
  return face.type === "split" || face.type === "oneway";
}

// Light down the middle of the part's front must reach its optic, not its
// mount; a splitter is used at 45°, from all four sides.
function worksProblems(O, kind, settings) {
  if (O.sources.KINDS.includes(kind)) return [];
  const faces = O.parts.build({ kind: kind, settings: settings }).faces;
  // The flashlamp has no optic: it is there for the light it gives a rod.
  if (faces.every(function (face) { return face.type === "stop"; })) return [];
  const splits = faces.some(isSplitter);
  const caged = faces.some(function (face) { return face.cage; });
  const front = faces.some(function (face) { return face.type === "mirror"; }) ? 180 : 0;
  let turns = [front];
  if (splits) turns = caged ? [0, 90, 180, 270] : [45, 135, 225, 315];
  const problems = [];
  turns.forEach(function (degrees) {
    const result = shine(O, kind, settings, degrees * DEG, 0);
    const where = nameOf(settings) + ", light at " + degrees + "° down the middle ";
    const first = result.segments[0].finish.kind;
    if (["optic", "detected", "absorbed"].indexOf(first) === -1) problems.push(where + "is " + first);
    const lost = result.segments.some(function (segment) {
      return splits && segment.finish.partId === "part" && segment.finish.kind === "stopped";
    });
    if (lost) problems.push(where + "falls on the mount");
  });
  return problems;
}

// A slit or a pinhole is too fine to cut into the model's foil: it is drawn
// as a light line or dot, a double slit as two lines. Light goes through it
// both ways, so across the middle, from the front and from behind, there must
// be as many openings to see as the engine's foil has, not solid foil (the
// owner found that, 2026-12-31).
function openingProblems(O, model, kind, settings) {
  if (!model.fineOpening) return [];
  const hole = O.parts.build({ kind: kind, settings: settings }).faces.find(function (face) { return face.type === "aperture"; });
  const wanted = hole.open ? hole.open.length : 1;
  const problems = [];
  [[-1, "the front"], [1, "behind"]].forEach(function (side) {
    let count = 0;
    let before = false;
    for (let y = -4e-3; y <= 4e-3; y += 0.1e-3) {
      const seen = model.all({ x: side[0] * 0.1, y: y }, { x: -side[0] * 0.1, y: y });
      const open = seen.length > 0 && seen[0].opening;
      if (open && !before) count += 1;
      before = open;
    }
    if (count !== wanted) problems.push(nameOf(settings) + ", from " + side[1] + ": " + count + " openings to see, not " + wanted);
  });
  return problems;
}

// No face sends on more than it gets, for a thin beam and a very wide one.
function energyProblems(O, kind, settings) {
  const problems = [];
  function look(result, where) {
    const sentOn = result.segments.map(function () { return 0; });
    result.segments.forEach(function (segment) {
      if (segment.parent >= 0) sentOn[segment.parent] += segment.power;
    });
    result.segments.forEach(function (segment, i) {
      if (sentOn[i] > segment.power * (1 + 1e-9)) {
        problems.push(nameOf(settings) + ", " + where + ": " + (100 * sentOn[i] / segment.power).toFixed(2) + " % of the light goes on");
      }
    });
  }
  for (let i = 0; i < TURNS; i++) {
    const turn = i * 2 * Math.PI / TURNS;
    look(shine(O, kind, settings, turn, 0), "light at " + Math.round(turn / DEG) + "°");
    look(O.trace.run({
      parts: [
        { id: "laser", kind: "hene", x: -1.5, y: 0, angle: 0 },
        { id: "spread", kind: "lens", x: -1.4, y: 0, angle: 0, settings: { focal: -0.02, size: 12e-3 } },
        { id: "part", kind: kind, x: 0, y: 0, angle: turn, settings: settings }
      ],
      bounds: O.setups.LIGHT_BOUNDS
    }), "wide light, turned " + Math.round(turn / DEG) + "°");
  }
  return problems;
}

// The part in one arm of a Michelson (a beam splitter is the Michelson's own
// splitter instead), the other arm's mirror moved by parts of a wave: all
// the light that ends somewhere, added up. A splitter also brings the two
// arms of a Mach–Zehnder together, so light meets it from both sides at once
// (a one-way mirror that sent both the same way would make light there).
function waveProblems(O, kind, settings) {
  const faces = O.parts.build({ kind: kind, settings: settings }).faces;
  const splits = faces.some(isSplitter);
  const caged = faces.some(function (face) { return face.cage; });
  const middle = splits
    ? [{ id: "part", kind: kind, x: 0, y: 0, angle: caged ? 0 : 135 * DEG, settings: settings }]
    : [{ id: "cube", kind: "bsCube", x: 0, y: 0, angle: 0 }, { id: "part", kind: kind, x: 0.15, y: 0, angle: 0, settings: settings }];
  const laserHere = { id: "laser", kind: "hene", x: -0.3, y: 0, angle: 0 };
  function michelson(step) {
    return [laserHere].concat(middle, [
      { id: "arm1", kind: "mirror", x: 0.3, y: 0, angle: Math.PI },
      { id: "arm2", kind: "mirror", x: 0, y: 0.3 + step * 632.8e-9 / 8, angle: -Math.PI / 2 },
      { id: "card", kind: "screen", x: 0, y: -0.3, angle: Math.PI / 2 }
    ]);
  }
  function machZehnder(step) {
    return [
      laserHere,
      { id: "cube", kind: "bsCube", x: 0, y: 0, angle: 0 },
      { id: "arm1", kind: "mirror", x: 0.3, y: 0, angle: 135 * DEG },
      { id: "arm2", kind: "mirror", x: 0, y: 0.3 + step * 632.8e-9 / 4, angle: -45 * DEG },
      { id: "part", kind: kind, x: 0.3, y: 0.3, angle: caged ? 0 : 135 * DEG, settings: settings }
    ];
  }
  const problems = wavesIn(O, michelson, nameOf(settings));
  return splits ? problems.concat(wavesIn(O, machZehnder, nameOf(settings) + ", lit from both sides")) : problems;
}

// All the light that comes out of an interferometer, table(step) its parts
// with one arm longer by step quarters of a wave: it must stay the same.
function wavesIn(O, table, name) {
  const totals = [0, 1, 2, 3].map(function (step) {
    const result = O.trace.run({ parts: table(step), bounds: O.setups.LIGHT_BOUNDS });
    return O.detect.beams({ segments: result.segments }).reduce(function (sum, beam) {
      return result.segments[beam.index].finish.kind === "optic" ? sum : sum + beam.power;
    }, 0);
  });
  const most = Math.max.apply(null, totals);
  const least = Math.min.apply(null, totals);
  const sent = O.sources.SOURCES.hene.power;
  const problems = [];
  if (most > sent * (1 + 1e-9)) problems.push(name + ": " + (100 * most / sent).toFixed(2) + " % of the light comes out");
  if (most - least > 2e-3 * sent) {
    problems.push(name + ": between " + (100 * least / sent).toFixed(2) + " and " + (100 * most / sent).toFixed(2) + " % comes out as the phase turns");
  }
  return problems;
}

function listedProblems(tools, kind) {
  const problems = [];
  if (!tools.O.parts.KINDS.includes(kind)) problems.push("not in the engine's KINDS (parts.js)");
  if (!tools.models.PART_IDS.includes(kind)) problems.push("no 3D model: not in PART_IDS (models.js)");
  const items = tools.words.parts.groups.flatMap(function (group) { return group.items; });
  const item = items.find(function (one) { return one.id === kind; });
  if (!item) problems.push("no words in data/playground.json");
  else {
    ["name", "text"].forEach(function (key) {
      ["hy", "en"].forEach(function (lang) {
        if (!item[key] || !item[key][lang]) problems.push("no " + key + " in " + lang);
      });
    });
  }
  return problems;
}

function standsProblems(tools, kind, settings, model) {
  const problems = [];
  const height = tools.models.BEAM_HEIGHT;
  const name = nameOf(settings) + ": ";
  if (Math.abs(model.box.min.y) > 1e-3) problems.push(name + "its lowest point is " + (model.box.min.y * 1e3).toFixed(1) + " mm from the table");
  if (model.box.max.y < height) problems.push(name + "it does not reach the beam's height");
  return problems;
}

function boxProblems(tools, kind) {
  if (!tools.models.SATELLITES[kind]) return [];
  const box = tools.models.buildBox(kind, tools.kit);
  const top = new tools.THREE.Box3().setFromObject(box).max.y;
  tools.models.disposePart(box);
  return top < tools.models.BEAM_HEIGHT - 0.02 ? [] : ["its box is " + (top * 1e3).toFixed(0) + " mm high: the beam would run into it"];
}

// All the checks of one part: [{ id, says, problems: [text] }].
// build: another model instead of models.js's own (the checker's own test).
function check(tools, kind, build) {
  const O = tools.O;
  const listed = listedProblems(tools, kind);
  const found = { stands: [], metal: [], nothing: [], works: [], energy: [], waves: [] };
  if (!listed.length) {
    found.stands = boxProblems(tools, kind);
    settingsOf(O, kind).forEach(function (settings) {
      const model = modelOf(tools, kind, settings, build);
      found.stands = found.stands.concat(standsProblems(tools, kind, settings, model));
      const light = lightAgainstModel(tools, kind, settings, model);
      found.works = found.works.concat(openingProblems(tools.O, model, kind, settings));
      model.dispose();
      found.metal = found.metal.concat(light.through);
      found.nothing = found.nothing.concat(light.empty);
      found.works = found.works.concat(worksProblems(O, kind, settings));
      found.energy = found.energy.concat(energyProblems(O, kind, settings));
      found.waves = found.waves.concat(waveProblems(O, kind, settings));
    });
  }
  return [
    { id: "listed", says: "the engine, the 3D models and the words have it", problems: listed },
    { id: "stands", says: "it stands on the table, its optic in the beam", problems: found.stands },
    { id: "metal", says: "no light is drawn through its metal", problems: found.metal },
    { id: "nothing", says: "light stops and turns only where something is", problems: found.nothing },
    { id: "works", says: "light down its middle reaches the optic", problems: found.works },
    { id: "energy", says: "no face sends on more light than it gets", problems: found.energy },
    { id: "waves", says: "in an interferometer no light is made or lost", problems: found.waves }
  ];
}

// Is it dark behind the part in wide light? With each of its settings, or
// with these only; turns: from how many sides; build: another model.
function checkShade(tools, kind, options) {
  const problems = [];
  const turns = options && options.turns;
  const build = options && options.build || tools.models.buildPart;
  (options && options.settings || settingsOf(tools.O, kind)).forEach(function (settings) {
    const group = build(kind, tools.kit);
    tools.models.updatePart(group, kind, Object.assign({}, tools.O.parts.DEFAULTS[kind], settings));
    problems.push(...shadeProblems(tools, kind, settings, group, turns).map(function (text) { return nameOf(settings) + ", " + text; }));
    tools.models.disposePart(group);
  });
  return [{ id: "shade", says: "behind its metal it is dark, whatever the light, and nowhere else", problems: problems }];
}

// Moved and turned in small steps, does it let light past it all of a sudden?
function checkJumps(O, kind) {
  const problems = [];
  settingsOf(O, kind).forEach(function (settings) { problems.push(...jumpProblems(O, kind, settings)); });
  return [{ id: "jumps", says: "moved and turned in small steps, it never lets light past all of a sudden", problems: problems }];
}

// The part on tables thrown together at random: the same kind of list.
function checkInLight(O, kind) {
  const beside = [];
  const lasers = [];
  settingsOf(O, kind).forEach(function (settings) {
    const named = function (text) { return nameOf(settings) + ", " + text; };
    beside.push(...besideProblems(O, kind, settings).map(named));
    lasers.push(...laserProblems(O, kind, settings).problems.map(named));
  });
  return [
    { id: "beside", says: "a wide beam does what its thin beams do", problems: beside },
    { id: "laser", says: "between mirrors, a laser exactly when a real one would be", problems: lasers }
  ];
}

module.exports = { load: load, check: check, checkShade: checkShade, checkInLight: checkInLight, settingsOf: settingsOf };

// ----- Run by hand: a report -----

async function report(kinds) {
  const tools = await load();
  const wanted = kinds.length ? kinds : Array.from(tools.O.parts.KINDS);
  let wrong = 0;
  wanted.forEach(function (kind) {
    console.log("\n" + kind);
    const known = tools.O.parts.KINDS.includes(kind);
    check(tools, kind).concat(known ? checkShade(tools, kind).concat(checkJumps(tools.O, kind)) : [], known ? checkInLight(tools.O, kind) : []).forEach(function (one) {
      console.log((one.problems.length ? "  ✗ " : "  ✓ ") + one.says);
      one.problems.slice(0, 5).forEach(function (text) { console.log("      " + text); });
      if (one.problems.length > 5) console.log("      and " + (one.problems.length - 5) + " more");
      if (one.problems.length) wrong += 1;
    });
  });
  console.log(wrong ? "\n" + wrong + " checks failed." : "\nAll right.");
  console.log("Then look at the part yourself: the checklist in docs/playground-part-rules.md.");
  process.exitCode = wrong ? 1 : 0;
}

if (require.main === module) report(process.argv.slice(2));
