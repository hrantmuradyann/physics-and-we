// The light on the optical table (stage P6; docs/playground-plan.md): the
// beams and the spots where they land, drawn from the engine's trace, and
// the pictures the detectors show.
//
// An ES module, imported by scene.js (the beams) and, through scene.js, by
// js/playground/page.js (the pictures).
//
//   const light = createLight();        // add light.group to the scene
//   light.show(segments);               // OpticsEngine.trace.run(...).segments
//   light.setViewHeight(px);            // the canvas's height in CSS pixels
//   light.dispose();
//   paintScreen(canvas, image);         // OpticsEngine.detect.image(...): as an eye sees it
//   paintCamera(canvas, shot);          // OpticsEngine.detect.camera(...): grey counts
//   paintMeter(canvas, text);           // the meter's display
//
// - A beam is a tube at its true 1/e² radius (from the segment's beam
//   parameters, so a focus is drawn as one), but never thinner than about
//   a pixel on screen: the vertex shader widens it by its distance from
//   the camera. A faint, wider halo round it reads as a little haze.
// - Its colour is its wavelength's (LaserUI.materials.beam), its
//   strength grows with the log of its power. The lamp's 31 wavelengths
//   that run together are drawn as one beam of their mixed colour, so its
//   light is white until a prism or a grating parts it. How strongly a beam
//   shows goes, on a log scale, with its power over its width: haze seen
//   from the side glows with the light it scatters across the beam, so a
//   beam spread wide by a lens is fainter than a thin one, a focus bright,
//   and a weak wide ghost does not show. And light under LEFT_OVER.none of
//   its own source's power does not show at all, fading in up to
//   LEFT_OVER.full: crossed polarizers pass 3.5 × 10⁻⁵ of a laser, and
//   that must look dark (the owner, 2026-12-31), while the lamp's colours,
//   each a 31st of it, keep their look.
// - Light that lands on something it cannot pass makes a spot there.
// - Light leaving the table fades out over its last FADE metres.
// - Everything is one geometry (two meshes: halo and core), rebuilt on
//   each show(): a few hundred segments at most.

import * as THREE from "three";
import { BEAM_HEIGHT } from "./models.js";
import { FINISHES } from "./finishes.js";

const CORE = Object.freeze({ minPixels: 1.1, widen: 1, strength: 1 });
const HALO = Object.freeze({ minPixels: 3.2, widen: 1, strength: 0.22 });   // a glow round a thin beam only
const SIDES = 8;               // a tube's sides
const SAMPLES = 24;            // places along a segment where its width is worked out
const SPOT_SIDES = 20;
const SPOT_PIXELS = 1.6;       // a spot is at least this much wider than its beam's core
const FADE = 1.5;              // m: the light runs on to the table's far edge (setups.LIGHT_BOUNDS)
const BRIGHT = 20;             // W/m: power over width, a little over the HeNe's 6 W/m
const FAINT = 1e-5;            // W/m: and below this a beam does not show
const LEFT_OVER = Object.freeze({ none: 1e-4, full: 1e-2 });   // shares of the source's power
const SPOT_KINDS = ["stopped", "mirror-back", "absorbed", "into-laser", "detected"];
const SAME_PLACE = 1e-4;       // m: the lamp's wavelengths closer than this run together

// ----- Colours -----

function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function toLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function toDisplay(c) {
  return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

// The light's colour from its wavelength, as linear red, green, blue.
const colourCache = new Map();
export function colourOf(lam) {
  const key = Math.round(lam * 1e12);
  if (!colourCache.has(key)) {
    const materials = window.LaserUI && window.LaserUI.materials;
    const hex = materials ? materials.beam(lam).color : "#ffffff";
    colourCache.set(key, hexToRgb(hex).map(toLinear));
  }
  return colourCache.get(key);
}

// A mix of linear colours weighted by power, brought to full brightness
// and back to display values.
function mixed(sum) {
  const top = Math.max(sum[0], sum[1], sum[2], 1e-30);
  return sum.map(function (c) { return toDisplay(c / top); });
}

// From the power, the beam's true 1/e² radius r and the share of its
// source's power it still carries.
function strengthOf(power, r, share) {
  const perWidth = power / (2 * Math.max(r, 1e-6));
  const k = Math.log10(perWidth / FAINT) / Math.log10(BRIGHT / FAINT);
  const left = Math.log10(share / LEFT_OVER.none) / Math.log10(LEFT_OVER.full / LEFT_OVER.none);
  return 0.9 * Math.min(1, Math.max(0, k)) * Math.min(1, Math.max(0, left));
}

// ----- The beams' geometry -----

// From the table's (x, y) to three's (x, beam height, −y).
function place(point) {
  return new THREE.Vector3(point.x, BEAM_HEIGHT, -point.y);
}

// The segments to draw: the lamp's wavelengths that run together merged
// into one piece of their summed power and mixed colour.
function piecesOf(segments) {
  const pieces = [];
  const byPlace = new Map();
  const round = function (v) { return Math.round(v / SAME_PLACE); };
  // Each source's power: the sum of its first segments (the lamp's 31).
  const sourcePower = new Map();
  segments.forEach(function (segment) {
    if (segment.parent === -1) sourcePower.set(segment.source, (sourcePower.get(segment.source) || 0) + segment.power);
  });
  segments.forEach(function (segment) {
    if (!(segment.length > 0) || !(segment.power > 0)) return;
    const key = segment.source + ":" + round(segment.start.x) + ":" + round(segment.start.y) + ":" +
      round(segment.end.x) + ":" + round(segment.end.y);
    const colour = colourOf(segment.lam);
    let piece = byPlace.get(key);
    if (!piece) {
      piece = { segment: segment, power: 0, colour: [0, 0, 0] };
      byPlace.set(key, piece);
      pieces.push(piece);
    }
    piece.power += segment.power;
    for (let i = 0; i < 3; i += 1) piece.colour[i] += colour[i] * segment.power;
    if (segment.power > piece.segment.power) piece.segment = segment;
  });
  pieces.forEach(function (piece) {
    const total = sourcePower.get(piece.segment.source);
    piece.share = total > 0 ? piece.power / total : 1;
  });
  return pieces;
}

// The beam's 1/e² radius on one axis a distance z along its segment (the
// reduced q̂ moves on by z/n in glass of index n).
function radiusAt(segment, q, m2, z) {
  const describe = window.OpticsEngine.gauss.describe;
  const n = segment.n;
  return describe({ q: { re: q.re + z / n, im: q.im }, lam: segment.lam, m2: m2, n: n }).w;
}

// The tube is round: the mean of the two axes.
function radii(segment, z) {
  const h = radiusAt(segment, segment.qStart.h, segment.m2.h, z);
  const v = radiusAt(segment, segment.qStart.v, segment.m2.v, z);
  return 0.5 * (h + v);
}

function buildGeometry(pieces) {
  const position = [];
  const across = [];
  const around = [];
  const radius = [];
  const tint = [];
  const fade = [];
  const index = [];
  const up = new THREE.Vector3(0, 1, 0);

  function vertex(centre, side, a, b, r, colour, alpha, axial, from, to) {
    position.push(centre.x, centre.y, centre.z);
    across.push(side.x, side.y, side.z);
    around.push(a, b);
    radius.push(r);
    tint.push(colour[0], colour[1], colour[2], alpha);
    fade.push(axial, from, to);
  }

  pieces.forEach(function (piece) {
    const segment = piece.segment;
    const start = place(segment.start);
    const end = place(segment.end);
    const axis = new THREE.Vector3().subVectors(end, start);
    const length = axis.length();
    axis.normalize();
    const side = new THREE.Vector3().crossVectors(axis, up).normalize();
    const colour = mixed(piece.colour);
    const leaves = segment.finish.kind === "leaves";
    const from = leaves ? Math.max(0, length - FADE) : 1e9;
    const to = leaves ? length : 2e9;
    const first = position.length / 3;
    for (let k = 0; k <= SAMPLES; k += 1) {
      const z = length * k / SAMPLES;
      const centre = start.clone().addScaledVector(axis, z);
      const r = radii(segment, z);
      const alpha = strengthOf(piece.power, r, piece.share);
      for (let s = 0; s < SIDES; s += 1) {
        const angle = 2 * Math.PI * s / SIDES;
        vertex(centre, side, Math.cos(angle), Math.sin(angle), r, colour, alpha, z, from, to);
      }
    }
    for (let k = 0; k < SAMPLES; k += 1) {
      for (let s = 0; s < SIDES; s += 1) {
        const a = first + k * SIDES + s;
        const b = first + k * SIDES + (s + 1) % SIDES;
        index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES);
      }
    }
    // A spot where it lands: a disc across the beam, at its width there.
    if (SPOT_KINDS.indexOf(segment.finish.kind) !== -1) {
      const r = radii(segment, length) * SPOT_PIXELS;
      const alpha = strengthOf(piece.power, r / SPOT_PIXELS, piece.share);
      const middle = position.length / 3;
      vertex(end, side, 0, 0, 0, colour, alpha, 0, 1e9, 2e9);
      for (let s = 0; s < SPOT_SIDES; s += 1) {
        const angle = 2 * Math.PI * s / SPOT_SIDES;
        vertex(end, side, Math.cos(angle) * SPOT_PIXELS, Math.sin(angle) * SPOT_PIXELS, r, colour, alpha, 0, 1e9, 2e9);
      }
      for (let s = 0; s < SPOT_SIDES; s += 1) {
        index.push(middle, middle + 1 + s, middle + 1 + (s + 1) % SPOT_SIDES);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute("across", new THREE.Float32BufferAttribute(across, 3));
  geometry.setAttribute("around", new THREE.Float32BufferAttribute(around, 2));
  geometry.setAttribute("radius", new THREE.Float32BufferAttribute(radius, 1));
  geometry.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 4));
  geometry.setAttribute("fade", new THREE.Float32BufferAttribute(fade, 3));
  geometry.setIndex(index);
  return geometry;
}

// ----- The beams' material -----

// The vertex is the beam's centre (position), pushed out across it by its
// radius, but at least minPixels pixels: a pixel is 2/(P₁₁·height) of the
// view at distance 1 for a perspective camera (times the distance), and
// that much of the view for an orthographic one.
const VERTEX = [
  "attribute vec3 across;",
  "attribute vec2 around;",
  "attribute float radius;",
  "attribute vec4 tint;",
  "attribute vec3 fade;",
  "uniform float viewHeight;",
  "uniform float minPixels;",
  "uniform float widen;",
  "uniform float strength;",
  "varying vec4 vTint;",
  "void main() {",
  "  vec4 centre = modelViewMatrix * vec4(position, 1.0);",
  "  float perPixel = 2.0 / (projectionMatrix[1][1] * viewHeight);",
  "  if (projectionMatrix[2][3] == -1.0) perPixel *= -centre.z;",
  "  float r = max(radius * widen, minPixels * perPixel * length(around));",
  "  vec2 unit = length(around) > 0.0 ? normalize(around) : vec2(0.0);",
  "  vec3 offset = (across * unit.x + vec3(0.0, 1.0, 0.0) * unit.y) * r;",
  "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + offset, 1.0);",
  "  float fading = 1.0 - smoothstep(fade.y, fade.z, fade.x);",
  "  vTint = vec4(tint.rgb, tint.a * strength * fading);",
  "}"
].join("\n");

const FRAGMENT = [
  "varying vec4 vTint;",
  "void main() {",
  "  gl_FragColor = vTint;",
  "}"
].join("\n");

function material(look, viewHeight) {
  return new THREE.ShaderMaterial({
    uniforms: {
      viewHeight: viewHeight,
      minPixels: { value: look.minPixels },
      widen: { value: look.widen },
      strength: { value: look.strength }
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

export function createLight() {
  const group = new THREE.Group();
  const viewHeight = { value: 600 };            // shared by both materials
  const halo = material(HALO, viewHeight);
  const core = material(CORE, viewHeight);
  // The beams are drawn before the parts' glass, so a plate, a lens or a
  // cube lies over the light and a mount's metal hides it: the light is
  // seen going through them (drawn after the glass, it looked as if it
  // passed over every part). They keep no depth of their own: written,
  // the tube's overlapping pieces showed as bright dots along the beam.
  let meshes = [];

  function clear() {
    meshes.forEach(function (mesh) {
      group.remove(mesh);
    });
    if (meshes.length) meshes[0].geometry.dispose();
    meshes = [];
  }

  function show(segments) {
    clear();
    const pieces = piecesOf(segments || []);
    if (!pieces.length) return;
    const geometry = buildGeometry(pieces);
    [halo, core].forEach(function (look, i) {
      const mesh = new THREE.Mesh(geometry, look);
      mesh.frustumCulled = false;        // the shader moves the vertices
      mesh.renderOrder = -2 + i;         // before the parts' glass
      group.add(mesh);
      meshes.push(mesh);
    });
  }

  function setViewHeight(pixels) {
    if (pixels > 0) viewHeight.value = pixels;
  }

  function dispose() {
    clear();
    halo.dispose();
    core.dispose();
  }

  return { group: group, show: show, setViewHeight: setViewHeight, dispose: dispose };
}

// ----- A single photon (stage P10) -----

// Its glowing dot: a small picture, nearly white in its middle, fading out
// in the light's own colour (scene.js draws it as a sprite).
export function photonTexture(lam) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const rgb = colourOf(lam).map(function (c) { return Math.round(255 * toDisplay(c)); });
  const paler = rgb.map(function (c) { return Math.round(c + (255 - c) * 0.7); });
  const rgba = function (values, alpha) { return "rgba(" + values.join(",") + "," + alpha + ")"; };
  const glow = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, rgba(paler, 1));
  glow.addColorStop(0.25, rgba(rgb, 1));
  glow.addColorStop(0.55, rgba(rgb, 0.45));
  glow.addColorStop(1, rgba(rgb, 0));
  context.fillStyle = glow;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// ----- The detectors' pictures -----

// How an eye sees a screen: it adapts to the brightest place (but not
// below EYE_FLOOR W/m², a dim spot stays dim) and sees EYE_DECADES powers of
// ten below it, on a log scale; the colour is the light's own, its
// brightest places turning white.
const EYE_FLOOR = 50;
const EYE_DECADES = 4;

export function paintScreen(canvas, image) {
  const nx = image.xs.length;
  const nz = image.zs.length;
  if (canvas.width !== nx) canvas.width = nx;
  if (canvas.height !== nz) canvas.height = nz;
  const context = canvas.getContext("2d");
  const picture = context.createImageData(nx, nz);
  const total = new Float64Array(nx * nz);
  const sums = new Float64Array(3 * nx * nz);
  image.layers.forEach(function (layer) {
    const colour = colourOf(layer.lam);
    layer.irradiance.forEach(function (value, i) {
      total[i] += value;
      sums[3 * i] += value * colour[0];
      sums[3 * i + 1] += value * colour[1];
      sums[3 * i + 2] += value * colour[2];
    });
  });
  let peak = 0;
  total.forEach(function (value) { peak = Math.max(peak, value); });
  const reference = Math.max(peak, EYE_FLOOR) * Math.pow(10, -EYE_DECADES);
  const scale = Math.log10(1 + Math.pow(10, EYE_DECADES));
  for (let j = 0; j < nz; j += 1) {
    const row = nz - 1 - j;               // the picture's top is the highest z
    for (let i = 0; i < nx; i += 1) {
      const k = j * nx + i;
      const out = 4 * (row * nx + i);
      const seen = total[k] > 0 ? Math.log10(1 + total[k] / reference) / scale : 0;
      if (seen <= 0) continue;
      const colour = mixed([sums[3 * k], sums[3 * k + 1], sums[3 * k + 2]]);
      const white = Math.max(0, (seen - 0.85) / 0.15) * 0.6;
      picture.data[out] = 255 * (colour[0] + (1 - colour[0]) * white);
      picture.data[out + 1] = 255 * (colour[1] + (1 - colour[1]) * white);
      picture.data[out + 2] = 255 * (colour[2] + (1 - colour[2]) * white);
      picture.data[out + 3] = 255 * Math.min(1, seen);
    }
  }
  context.putImageData(picture, 0, 0);
}

// A monochrome camera's picture: its 10-bit counts as greys.
export function paintCamera(canvas, shot) {
  const nx = shot.xs.length;
  const nz = shot.zs.length;
  if (canvas.width !== nx) canvas.width = nx;
  if (canvas.height !== nz) canvas.height = nz;
  const context = canvas.getContext("2d");
  context.fillStyle = FINISHES.cameraDark;
  context.fillRect(0, 0, nx, nz);
  const picture = context.getImageData(0, 0, nx, nz);
  for (let j = 0; j < nz; j += 1) {
    const row = nz - 1 - j;
    for (let i = 0; i < nx; i += 1) {
      const grey = 255 * shot.counts[j * nx + i] / 1023;
      const out = 4 * (row * nx + i);
      picture.data[out] = grey;
      picture.data[out + 1] = grey;
      picture.data[out + 2] = grey;
    }
  }
  context.putImageData(picture, 0, 0);
}

// The meter's display: its reading in glowing digits.
export function paintMeter(canvas, text) {
  const context = canvas.getContext("2d");
  context.fillStyle = FINISHES.display;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = FINISHES.displayText;
  context.textAlign = "center";
  context.textBaseline = "middle";
  const big = Math.round(canvas.height * 0.3);
  const small = Math.round(big * 0.62);
  const font = function (px) { return "600 " + px + "px 'Noto Sans', sans-serif"; };
  // "2.97 × 10⁻³ W" → "2.97 × 10", "−3" raised and smaller, " W": the
  // site's font has no superscript minus (it was left out: "10³").
  const parts = /^(.*?)([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)(.*)$/.exec(text);
  if (!parts) {
    context.font = font(big);
    context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width * 0.92);
    return;
  }
  const exponent = Array.from(parts[2]).map(function (c) { return "−0123456789"["⁻⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(c)]; }).join("");
  context.font = font(big);
  const before = context.measureText(parts[1]).width;
  const after = context.measureText(parts[3]).width;
  context.font = font(small);
  const raised = context.measureText(exponent).width;
  const total = before + raised + after;
  const squeeze = Math.min(1, canvas.width * 0.92 / total);
  const middle = canvas.height / 2;
  context.save();
  context.translate(canvas.width / 2, middle);
  context.scale(squeeze, squeeze);
  context.textAlign = "left";
  let x = -total / 2;
  context.font = font(big);
  context.fillText(parts[1], x, 0);
  x += before;
  context.font = font(small);
  context.fillText(exponent, x, -big * 0.32);
  x += raised;
  context.font = font(big);
  context.fillText(parts[3], x, 0);
  context.restore();
}
