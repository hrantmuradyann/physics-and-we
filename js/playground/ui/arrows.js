// The marks that show a beam's polarization (docs/playground-physics.md §5):
// how its electric field swings, drawn standing across the beam, as the field
// does. An ES module, imported by scene.js.
//
//   const arrows = createArrows();      // add arrows.group to the scene
//   arrows.show(pieces);                // light.js piecesOf(...); [] for none
//   arrows.setViewHeight(px);           // the canvas's height in CSS pixels
//   arrows.setDark(amount);             // 0 with the lights on, 1 off: the white marks dimmer
//   arrows.dispose();
//   figureOf(J, dir)                    // one mark in the table's frame, pure numbers (tested)
//   placesOf(pieces)                    // where the marks go (tested)
//
// - Linear light: a double-headed arrow. Circular or elliptical light: the
//   curve the field's tip runs along, with two heads showing which way.
//   Unpolarized light: a star, the same in every direction. Partly polarized
//   light: both, each as long as its share of the light makes its field.
// - A vertical arrow seen from straight above is a dot, and a circle a
//   line: the figures stand in space, not as signs facing the viewer. But an
//   arrow is drawn flat, turned about its own line towards the viewer, and its
//   heads get smaller as it points at the viewer: solid cones ran into each
//   other then and looked like a dart (the owner, 2027-01-02).
// - Beams too faint to see get none; the way single photons go does, though
//   no beam is drawn there (light.js isSeen).
// - Every mark is drawn to the same size whatever the beam's power.
// - A mark takes the light's polarization along the way through the air; none
//   are drawn inside glass.

import * as THREE from "three";
import { BEAM_HEIGHT } from "./models.js";
import { FINISHES } from "./finishes.js";
import { radii, isSeen } from "./light.js";

const SIZE = 0.02;             // m: half the length of a linear mark
const MIN_PIXELS = 9;          // and at least this on the screen
const SPACING = 0.05;          // m between the marks along a beam
const MOST = 400;              // about the most marks on the table: then they stand farther apart
const ALIKE = 0.3;             // of two polarizations: how far apart their Stokes parameters (S/S₀) may be
const SHORTEST = 0.004;        // m: a shorter gap between two parts gets no mark
const CLOSE = 0.02;            // m: marks of different beams keep this far apart
const FADES = 0.75;            // m: none on the end of a beam that fades out at the table's edge
// Of a mark's own half length:
const SHAFT = 0.08;            // a stroke's radius
const HEAD = Object.freeze({ length: 0.42, radius: 0.22 });
const STAR = 0.6;              // a star's arrows are this much thinner, or they would run together
const OUTLINE = 0.04;          // the dark edge round every stroke
const TURN_POINTS = 32;        // points along an ellipse
const SIDES = 6;               // a turning stroke's sides
const DOT = 0.15;              // the radius of the dot an arrow becomes, seen from its end
const DOT_SIDES = 16;
const SMALLEST = 0.4;          // a head's size, seen from its end

// ----- One mark -----

// The figure of the coherency matrix J of light going along dir ({ x, y }, a
// unit vector), its points in the table's frame (x, y, z up) from the beam's
// middle, in units of a linear mark's half length:
//   [{ points: [[x, y, z], ...], closed, thin, heads: [{ at, along }] }]
// thin: how thick it is drawn, against an arrow on its own.
// An ellipse's points follow one another as the field's tip does in time.
export function figureOf(J, dir) {
  const named = window.OpticsEngine.polar.named(J);
  const strokes = [];
  // A place across the beam, a along h = ẑ × k̂ and b along v = ẑ, in space.
  const inSpace = function (a, b) { return [-dir.y * a, dir.x * a, b]; };
  const along = function (angle, half) { return inSpace(half * Math.cos(angle), half * Math.sin(angle)); };
  const arrow = function (angle, half, thin) {
    const tip = along(angle, half);
    const tail = along(angle, -half);
    strokes.push({
      points: [tail, tip], closed: false, thin: thin,
      heads: [{ at: tip, along: along(angle, 1) }, { at: tail, along: along(angle, -1) }]
    });
  };

  const polarized = named.shape === "unpolarized" ? 0 : (named.partly ? named.degree : 1);
  if (polarized < 1) {
    // Unpolarized light swings as strongly one way as another: half its
    // power along each of two axes, so its field is √½ of the whole.
    const half = Math.sqrt((1 - polarized) / 2);
    for (let i = 0; i < 4; i += 1) arrow(named.azimuth + i * Math.PI / 4, half, STAR);
  }
  if (polarized > 0 && named.shape === "linear") arrow(named.azimuth, Math.sqrt(polarized), 1);
  if (polarized > 0 && named.shape !== "linear") {
    strokes.push(turning(named, Math.sqrt(polarized), inSpace));
  }
  return strokes;
}

// The curve the tip of a turning field runs along: half axes cos χ and
// |sin χ|, from h towards v when χ > 0 (counterclockwise for someone looking
// into the beam), the other way when χ < 0.
function turning(named, size, inSpace) {
  const long = size * Math.cos(named.ellipticity);
  const short = size * Math.sin(named.ellipticity);        // its sign is the turning sense
  const c = Math.cos(named.azimuth);
  const s = Math.sin(named.azimuth);
  const across = function (x, y) { return inSpace(x * c - y * s, x * s + y * c); };
  const points = [];
  for (let i = 0; i < TURN_POINTS; i += 1) {
    const phase = 2 * Math.PI * i / TURN_POINTS;
    points.push(across(long * Math.cos(phase), short * Math.sin(phase)));
  }
  // The heads sit on the curve's flat sides, where the field's tip runs along
  // the long axis (at phase 90° backwards, at 270° forwards), each reaching
  // half its length on.
  const ahead = HEAD.length / 2;
  return {
    points: points, closed: true, thin: 1,
    heads: [
      { at: across(-ahead, short), along: across(-1, 0) },
      { at: across(ahead, -short), along: across(1, 0) }
    ]
  };
}

// ----- Where the marks go -----

// [{ x, y, dir, J }], on the table, for the pieces that show.
export function placesOf(pieces) {
  const P = window.OpticsEngine.polar;
  const beams = pieces.filter(function (piece) {
    const segment = piece.segment;
    return segment.medium === "air" && segment.length > SHORTEST && isSeen(piece, radii(segment, 0));
  }).map(function (piece) {
    const segment = piece.segment;
    // A built laser's light going there and back is one piece: its marks are
    // those of the stronger way.
    const sameWay = piece.members.filter(function (one) {
      return one.segment.dir.x * segment.dir.x + one.segment.dir.y * segment.dir.y > 0;
    });
    const length = segment.finish.kind === "leaves" ? Math.max(segment.length - FADES, segment.length / 2) : segment.length;
    return { piece: piece, length: length, J: P.sum(sameWay.map(function (one) { return one.segment.J; })) };
  });
  const total = beams.reduce(function (sum, beam) { return sum + beam.length; }, 0);
  const spacing = Math.max(SPACING, total / MOST);
  // The strongest first: where beams run together, the others' marks give way.
  beams.sort(function (a, b) { return b.piece.power - a.piece.power; });

  const places = [];
  beams.forEach(function (beam) {
    const segment = beam.piece.segment;
    const count = Math.max(1, Math.round(beam.length / spacing));
    const step = beam.length / count;
    const own = [];
    const at = function (z) {
      return { x: segment.start.x + segment.dir.x * z, y: segment.start.y + segment.dir.y * z, dir: segment.dir, J: beam.J };
    };
    const inTheWay = function (place) {
      return places.find(function (other) { return Math.hypot(place.x - other.x, place.y - other.y) < CLOSE; });
    };
    for (let i = 0; i < count; i += 1) {
      const z = (i + 0.5) * step;
      if (!isSeen(beam.piece, radii(segment, z))) continue;
      let place = at(z);
      const other = inTheWay(place);
      if (other) {
        // Another beam's mark is there. One that shows the same is enough for
        // both (the colours behind a prism, a beam and its reflection); else
        // half a step on, between two of them, so each shows in turn.
        if (i === count - 1 || showsTheSame(place, other)) continue;
        place = at(z + step / 2);
        if (inTheWay(place)) continue;
      }
      own.push(place);
    }
    places.push.apply(places, own);
  });
  return places;
}

// Two beams along much the same line whose fields swing much the same way in
// space. Light coming back has its h the other way round, so the same swing
// has the opposite S₂ and S₃ there.
function showsTheSame(a, b) {
  const ways = a.dir.x * b.dir.x + a.dir.y * b.dir.y;
  if (Math.abs(ways) < 0.9) return false;
  const P = window.OpticsEngine.polar;
  const one = P.stokes(a.J);
  const other = P.stokes(b.J);
  const back = ways < 0 ? -1 : 1;
  return [1, back, back].every(function (sign, i) {
    return Math.abs(one[i + 1] / one[0] - sign * other[i + 1] / other[0]) < ALIKE;
  });
}

// ----- Drawing -----

// Every vertex is the mark's middle on its beam (position) and its offset from
// there in units of SIZE. A turning mark's stroke is a round tube: swell is
// which way its outline grows. Arrows and heads are flat: axis is the way the
// head points, flat the vertex's place on the picture from there (along the
// axis as it is seen, across it), flatSwell its outline's, and kind what it
// belongs to (see VERTEX).
const TUBE = 0;
const ON_CURVE = 1;            // a head on a turning mark
const ON_ARROW = 2;            // an arrow's head, or the end of its shaft
const AS_DOT = 3;              // the dot

function buildGeometry(places) {
  const position = [];
  const offset = [];
  const swell = [];
  const axes = [];
  const flat = [];
  const flatSwell = [];
  const kind = [];
  const index = [];

  function vertex(centre, at, out) {
    position.push(centre.x, centre.y, centre.z);
    offset.push(at.x, at.y, at.z);
    swell.push(out.x, out.y, out.z);
    axes.push(0, 0, 0);
    flat.push(0, 0);
    flatSwell.push(0, 0);
    kind.push(TUBE, 1);
    return position.length / 3 - 1;
  }

  function flatVertex(centre, at, axis, place, grows, what, thin) {
    position.push(centre.x, centre.y, centre.z);
    offset.push(at.x, at.y, at.z);
    swell.push(0, 0, 0);
    axes.push(axis.x, axis.y, axis.z);
    flat.push(place[0] * thin, place[1] * thin);
    flatSwell.push(grows[0], grows[1]);
    kind.push(what, thin);
    return position.length / 3 - 1;
  }

  // A ring of vertices round `at`, across `axis`.
  function ring(centre, at, axis, radius) {
    const side = new THREE.Vector3(0, 1, 0);
    if (Math.abs(axis.y) > 0.9) side.set(1, 0, 0);
    const a = new THREE.Vector3().crossVectors(axis, side).normalize();
    const b = new THREE.Vector3().crossVectors(axis, a);
    const first = position.length / 3;
    for (let s = 0; s < SIDES; s += 1) {
      const angle = 2 * Math.PI * s / SIDES;
      const out = a.clone().multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
      vertex(centre, at.clone().addScaledVector(out, radius), out);
    }
    return first;
  }

  function tube(first, second) {
    for (let s = 0; s < SIDES; s += 1) {
      const next = (s + 1) % SIDES;
      index.push(first + s, first + next, second + s, first + next, second + next, second + s);
    }
  }

  // A flat head with its point at `tip`. The outline's corners are where the
  // edges meet once each is moved out by 1. Gives back where a shaft joins it.
  function flatHead(centre, tip, axis, what, thin) {
    const long = HEAD.length;
    const wide = HEAD.radius;
    const slant = Math.hypot(long, wide);
    const corner = (slant + wide) / long;
    index.push(
      flatVertex(centre, tip, axis, [0, 0], [slant / wide, 0], what, thin),
      flatVertex(centre, tip, axis, [-long, wide], [-1, corner], what, thin),
      flatVertex(centre, tip, axis, [-long, -wide], [-1, -corner], what, thin)
    );
    return [
      flatVertex(centre, tip, axis, [-long, SHAFT], [-1, 1], what, thin),
      flatVertex(centre, tip, axis, [-long, -SHAFT], [-1, -1], what, thin)
    ];
  }

  function dot(centre, axis, thin) {
    const middle = new THREE.Vector3();
    const first = flatVertex(centre, middle, axis, [0, 0], [0, 0], AS_DOT, thin);
    for (let s = 0; s < DOT_SIDES; s += 1) {
      const angle = 2 * Math.PI * s / DOT_SIDES;
      const out = [Math.cos(angle), Math.sin(angle)];
      flatVertex(centre, middle, axis, [DOT * out[0], DOT * out[1]], out, AS_DOT, thin);
      index.push(first, first + 1 + s, first + 1 + (s + 1) % DOT_SIDES);
    }
  }

  places.forEach(function (place) {
    const centre = inScene([place.x, place.y, BEAM_HEIGHT]);
    figureOf(place.J, place.dir).forEach(function (stroke) {
      const heads = stroke.heads.map(function (head) {
        return flatHead(centre, inScene(head.at), inScene(head.along).normalize(), stroke.closed ? ON_CURVE : ON_ARROW, stroke.thin);
      });
      if (stroke.closed) {
        const points = stroke.points.map(inScene);
        const rings = points.map(function (point, i) {
          const before = points[(i + points.length - 1) % points.length];
          const after = points[(i + 1) % points.length];
          return ring(centre, point, after.clone().sub(before).normalize(), SHAFT * stroke.thin);
        });
        rings.forEach(function (first, i) { tube(first, rings[(i + 1) % rings.length]); });
      } else {
        // The shaft, from head to head. The other head looks the other way,
        // so its left is this one's right.
        const one = heads[0];
        const other = heads[1];
        index.push(one[0], one[1], other[0], one[0], other[0], other[1]);
        dot(centre, inScene(stroke.heads[0].along).normalize(), stroke.thin);
      }
    });
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("offset", new THREE.Float32BufferAttribute(offset, 3));
  geometry.setAttribute("swell", new THREE.Float32BufferAttribute(swell, 3));
  geometry.setAttribute("axis", new THREE.Float32BufferAttribute(axes, 3));
  geometry.setAttribute("flatPlace", new THREE.Float32BufferAttribute(flat, 2));
  geometry.setAttribute("flatSwell", new THREE.Float32BufferAttribute(flatSwell, 2));
  geometry.setAttribute("kind", new THREE.Float32BufferAttribute(kind, 2));
  geometry.setIndex(index);
  return geometry;
}

// From the table's (x, y, z up) to three's (x, z, −y).
function inScene(point) {
  return new THREE.Vector3(point[0], point[2], -point[1]);
}

// As light.js: a mark is at least minPixels pixels long each way. `seen` is
// the axis as the picture shows it, its length 1 from the side and 0 from its
// end. The outline lies a little behind every mark, so it only shows round them.
const VERTEX = [
  "attribute vec3 offset;",
  "attribute vec3 swell;",
  "attribute vec3 axis;",
  "attribute vec2 flatPlace;",
  "attribute vec2 flatSwell;",
  "attribute vec2 kind;",                // what it is, and how thin
  "uniform float viewHeight;",
  "uniform float size;",
  "uniform float minPixels;",
  "uniform float outline;",
  "void main() {",
  "  bool perspective = projectionMatrix[2][3] == -1.0;",
  "  vec4 centre = modelViewMatrix * vec4(position, 1.0);",
  "  float perPixel = 2.0 / (projectionMatrix[1][1] * viewHeight);",
  "  if (perspective) perPixel *= -centre.z;",
  "  float big = max(size, minPixels * perPixel);",
  "  vec4 at = modelViewMatrix * vec4(position + (offset + swell * outline) * big, 1.0);",
  "  if (kind.x > 0.5) {",
  "    vec3 points = mat3(modelViewMatrix) * axis;",
  "    vec2 seen = points.xy;",
  "    if (perspective) seen -= points.z * at.xy / at.z;",
  "    float side = length(seen);",
  "    vec2 along = side > 0.001 ? seen / side : vec2(0.0, axis.y < 0.0 ? -1.0 : 1.0);",
  "    vec2 place = flatPlace * clamp(1.5 * side, " + SMALLEST.toFixed(2) + ", 1.0);",
  "    vec2 edge = flatSwell * outline;",
  "    if (kind.x > 2.5) {",              // the dot goes as the arrow turns to the side
  "      float round = clamp(1.5 - 4.0 * side, 0.0, 1.0);",
  "      place = flatPlace * round;",
  "      edge *= round;",
  "    } else if (kind.x > 1.5) {",       // the two heads never run into each other
  "      place.x += max(0.0, " + (SMALLEST * HEAD.length).toFixed(3) + " * kind.y - side * length(offset));",
  "    }",
  "    place = (place + edge) * big;",
  "    at.xy += along * place.x + vec2(-along.y, along.x) * place.y;",
  "  }",
  "  if (outline > 0.0) {",
  "    float behind = at.z - 0.3 * big;",
  "    if (perspective) at.xy *= behind / at.z;",
  "    at.z = behind;",
  "  }",
  "  gl_Position = projectionMatrix * at;",
  "}"
].join("\n");

const FRAGMENT = [
  "uniform vec3 colour;",
  "void main() {",
  "  gl_FragColor = vec4(colour, 1.0);",
  "}"
].join("\n");

// The shader writes what the screen shows, so a colour is taken as it is.
function asShown(colour) {
  return new THREE.Color().setStyle(colour, THREE.LinearSRGBColorSpace);
}

function material(colour, outline, viewHeight) {
  return new THREE.ShaderMaterial({
    uniforms: {
      viewHeight: viewHeight,
      size: { value: SIZE },
      minPixels: { value: MIN_PIXELS },
      outline: { value: outline },
      colour: { value: asShown(colour) }
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,           // only to be drawn after the beams (renderOrder)
    side: THREE.DoubleSide
  });
}

export function createArrows() {
  const group = new THREE.Group();
  const viewHeight = { value: 600 };
  // The outline is the same shape a little bigger, and behind it.
  const looks = [
    material(FINISHES.fieldEdge, OUTLINE, viewHeight),
    material(FINISHES.field, 0, viewHeight)
  ];
  let meshes = [];

  function clear() {
    meshes.forEach(function (mesh) { group.remove(mesh); });
    if (meshes.length) meshes[0].geometry.dispose();
    meshes = [];
  }

  function show(pieces) {
    clear();
    const places = placesOf(pieces);
    if (!places.length) return;
    const geometry = buildGeometry(places);
    looks.forEach(function (look, i) {
      const mesh = new THREE.Mesh(geometry, look);
      mesh.frustumCulled = false;          // the shader moves the vertices
      mesh.renderOrder = -0.9 + 0.1 * i;   // after the beams, before the parts' glass
      group.add(mesh);
      meshes.push(mesh);
    });
  }

  function setViewHeight(pixels) {
    if (pixels > 0) viewHeight.value = pixels;
  }

  function setDark(amount) {
    looks[1].uniforms.colour.value.copy(asShown(FINISHES.field)).lerp(asShown(FINISHES.fieldNight), amount);
  }

  function dispose() {
    clear();
    looks.forEach(function (look) { look.dispose(); });
  }

  return { group: group, show: show, setViewHeight: setViewHeight, setDark: setDark, dispose: dispose };
}
