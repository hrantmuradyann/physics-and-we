// The optics playground's 3D table (stage P1; docs/playground-plan.md).
//
// An ES module, imported by js/playground/page.js only when the playground
// first comes on screen, so three.js (vendor/three, found through the import
// map in index.html) is downloaded only then.
//
//   createScene({ host, view, reducedMotion }) → { setView(name), destroy() }
//
// - The scene is in metres: the table top is the plane y = 0, the table's
//   x along three's x, its y along three's −z. Optics will sit 0.1 m up.
// - Two views: "top" (an orthographic camera straight down) and "angled"
//   (a perspective camera 30–45° above the table, turned by dragging).
//   Between them the camera glides (at once for reduced motion).
// - Frames are drawn on demand only: after a drag, a zoom, a resize or
//   during a glide. The canvas carries data-running="true" only while a
//   glide is moving, as the laser page's canvases do while they run.
// - destroy() frees everything, the WebGL context too (a page has only
//   about 16 of them, and a language switch rebuilds the page).

import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";
import { FINISHES } from "./finishes.js";

// A stainless optical table top: M6 holes on a 25 mm grid, 12.5 mm from the
// edges (48 × 36 holes), black painted sides.
export const TABLE = Object.freeze({
  length: 1.2,
  width: 0.9,
  thickness: 0.21,
  pitch: 0.025,
  edge: 0.0125,
  hole: 0.0062,          // an M6 tapped hole, as it looks from above
  rim: 0.0085            // with its countersink
});

const ANGLED = Object.freeze({
  fov: 35,
  polar: THREE.MathUtils.degToRad(55),    // 35° above the table
  azimuth: THREE.MathUtils.degToRad(18),
  minPolar: THREE.MathUtils.degToRad(45), // 45° above the table
  maxPolar: THREE.MathUtils.degToRad(60), // 30° above it
  radius: 1.85
});

const TOP_FOV = 10;          // the glide narrows the lens so the end meets the orthographic view
const GLIDE_SECONDS = 0.9;
const MARGIN = 1.06;         // a little room round the table in the top view
const PIXELS_PER_MM = 2;     // the table's texture

let live = 0;
export function liveCount() {
  return live;
}

export function createScene(options) {
  const host = options.host;
  const reducedMotion = !!options.reducedMotion;
  let view = options.view === "top" ? "top" : "angled";

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  live += 1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.setAttribute("data-running", "false");
  if (options.label) {
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", options.label);
  }
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FINISHES.room);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = environment;
  scene.environmentIntensity = 0.8;

  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(0.8, 2.4, 1.2);
  scene.add(sun);

  const textures = makeTableTextures();
  scene.add(makeTable(textures));
  scene.add(makeFloor());

  // ----- Cameras and controls -----

  const perspective = new THREE.PerspectiveCamera(ANGLED.fov, 1, 0.01, 30);
  const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  orthographic.up.set(0, 0, -1);          // the table's far edge at the top of the screen

  const angledControls = new OrbitControls(perspective, canvas);
  angledControls.minPolarAngle = ANGLED.minPolar;
  angledControls.maxPolarAngle = ANGLED.maxPolar;
  angledControls.minDistance = 0.35;
  angledControls.maxDistance = 6;
  angledControls.screenSpacePanning = false;   // a pan slides along the table

  const topControls = new OrbitControls(orthographic, canvas);
  topControls.enableRotate = false;
  topControls.minZoom = 1;
  topControls.maxZoom = 12;
  topControls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  topControls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };

  let camera = null;
  let width = 1;
  let height = 1;
  let frame = 0;
  let glide = null;
  let destroyed = false;

  function requestRender() {
    if (frame || destroyed) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      step();
    });
  }

  function step() {
    if (destroyed) return;
    if (glide) moveGlide(performance.now());
    renderer.render(scene, camera);
    if (glide) requestRender();
  }

  angledControls.addEventListener("change", requestRender);
  topControls.addEventListener("change", requestRender);

  // ----- Sizes -----

  function topHalfHeight() {
    const aspect = width / height;
    return Math.max(TABLE.width / 2, TABLE.length / 2 / aspect) * MARGIN;
  }

  function fitOrthographic() {
    const half = topHalfHeight();
    const aspect = width / height;
    orthographic.top = half;
    orthographic.bottom = -half;
    orthographic.left = -half * aspect;
    orthographic.right = half * aspect;
    orthographic.updateProjectionMatrix();
  }

  function resize() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;                   // a hidden page keeps its last size
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    perspective.aspect = w / h;
    perspective.updateProjectionMatrix();
    fitOrthographic();
    requestRender();
  }

  const watcher = new ResizeObserver(resize);
  watcher.observe(host);

  // ----- The two views -----

  function topDistance(fov) {
    return topHalfHeight() / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  }

  // The perspective camera's place on a sphere round the target.
  function pose(polar, azimuth, radius, target) {
    const offset = new THREE.Vector3().setFromSphericalCoords(radius, polar, azimuth);
    return { position: target.clone().add(offset), target: target.clone() };
  }

  // Further back on a narrow (portrait) screen, so the whole table fits.
  function angledRadius() {
    return ANGLED.radius * Math.max(1, 1.5 / (width / height));
  }

  function angledPose() {
    return pose(ANGLED.polar, ANGLED.azimuth, angledRadius(), new THREE.Vector3(0, 0, 0));
  }

  function useAngled(place, fov) {
    camera = perspective;
    perspective.fov = fov;
    perspective.updateProjectionMatrix();
    perspective.position.copy(place.position);
    angledControls.target.copy(place.target);
    perspective.lookAt(place.target);
    angledControls.enabled = true;
    topControls.enabled = false;
    angledControls.update();
  }

  function useTop() {
    camera = orthographic;
    orthographic.zoom = 1;
    fitOrthographic();
    orthographic.position.set(0, topDistance(TOP_FOV), 0);
    topControls.target.set(0, 0, 0);
    orthographic.lookAt(0, 0, 0);
    topControls.enabled = true;
    angledControls.enabled = false;
    topControls.update();
  }

  // The camera glides from where the perspective camera is to the other
  // view, as one move of its angles, distance, target and lens.
  function startGlide(to) {
    let from;
    if (camera === orthographic) {
      // From the top: start right above the table, with the narrow lens.
      from = { polar: 1e-4, azimuth: 0, radius: topDistance(TOP_FOV), target: new THREE.Vector3(), fov: TOP_FOV };
    } else {
      const offset = new THREE.Vector3().subVectors(perspective.position, angledControls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      from = { polar: spherical.phi, azimuth: spherical.theta, radius: spherical.radius, target: angledControls.target.clone(), fov: perspective.fov };
    }
    const goal = to === "top"
      ? { polar: 1e-4, azimuth: 0, radius: topDistance(TOP_FOV), target: new THREE.Vector3(), fov: TOP_FOV }
      : { polar: ANGLED.polar, azimuth: ANGLED.azimuth, radius: angledRadius(), target: new THREE.Vector3(), fov: ANGLED.fov };
    // Turn the short way round.
    let turn = goal.azimuth - from.azimuth;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    goal.azimuth = from.azimuth + turn;

    camera = perspective;
    angledControls.enabled = false;
    topControls.enabled = false;
    glide = { from: from, to: goal, view: to, start: performance.now() };
    canvas.setAttribute("data-running", "true");
    requestRender();
  }

  function moveGlide(now) {
    const k = Math.min(1, (now - glide.start) / (GLIDE_SECONDS * 1000));
    const e = k * k * (3 - 2 * k);           // ease in and out
    const a = glide.from;
    const b = glide.to;
    const mix = function (p, q) { return p + (q - p) * e; };
    // The distance changes with the lens, so the table stays the same size.
    const fov = mix(a.fov, b.fov);
    const radius = mix(a.radius * Math.tan(THREE.MathUtils.degToRad(a.fov) / 2), b.radius * Math.tan(THREE.MathUtils.degToRad(b.fov) / 2)) /
      Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const target = a.target.clone().lerp(b.target, e);
    const place = pose(mix(a.polar, b.polar), mix(a.azimuth, b.azimuth), radius, target);
    perspective.fov = fov;
    perspective.updateProjectionMatrix();
    perspective.position.copy(place.position);
    perspective.lookAt(target);
    if (k >= 1) {
      const done = glide.view;
      glide = null;
      canvas.setAttribute("data-running", "false");
      if (done === "top") useTop();
      else useAngled(place, ANGLED.fov);
    }
  }

  function setView(name) {
    const next = name === "top" ? "top" : "angled";
    if (destroyed || (next === view && !glide)) return;
    view = next;
    if (reducedMotion) {
      glide = null;
      if (next === "top") useTop();
      else useAngled(angledPose(), ANGLED.fov);
      requestRender();
      return;
    }
    startGlide(next);
  }

  // ----- Start -----

  camera = perspective;
  resize();
  if (view === "top") useTop();
  else useAngled(angledPose(), ANGLED.fov);
  step();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    watcher.disconnect();
    angledControls.dispose();
    topControls.dispose();
    scene.traverse(function (object) {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(function (material) { material.dispose(); });
      }
    });
    textures.forEach(function (texture) { texture.dispose(); });
    environment.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    live -= 1;
  }

  return { setView: setView, destroy: destroy, canvas: canvas };
}

// ----- The table -----

// Two pictures of the top, one pixel per half millimetre: its colour (brushed
// steel with the holes) and its relief (the holes sunk in), for the bump map.
function makeTableTextures() {
  const w = Math.round(TABLE.length * 1000 * PIXELS_PER_MM);
  const h = Math.round(TABLE.width * 1000 * PIXELS_PER_MM);
  const px = 1000 * PIXELS_PER_MM;          // pixels per metre

  const colour = document.createElement("canvas");
  colour.width = w;
  colour.height = h;
  const c = colour.getContext("2d");
  c.fillStyle = FINISHES.steel;
  c.fillRect(0, 0, w, h);
  // Brushed along the table's length: thin streaks, a little lighter or darker.
  for (let i = 0; i < 9000; i += 1) {
    const y = Math.random() * h;
    const x = Math.random() * w;
    const length = 40 + Math.random() * 600;
    c.globalAlpha = 0.04 + Math.random() * 0.08;
    c.strokeStyle = Math.random() < 0.5 ? FINISHES.steelStreakLight : FINISHES.steelStreakDark;
    c.lineWidth = 0.5 + Math.random();
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + length, y);
    c.stroke();
  }
  c.globalAlpha = 1;

  const relief = document.createElement("canvas");
  relief.width = w;
  relief.height = h;
  const r = relief.getContext("2d");
  r.fillStyle = "#ffffff";
  r.fillRect(0, 0, w, h);

  const columns = Math.round((TABLE.length - 2 * TABLE.edge) / TABLE.pitch) + 1;
  const rows = Math.round((TABLE.width - 2 * TABLE.edge) / TABLE.pitch) + 1;
  for (let i = 0; i < columns; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      const x = (TABLE.edge + i * TABLE.pitch) * px;
      const y = (TABLE.edge + j * TABLE.pitch) * px;
      c.fillStyle = FINISHES.holeRim;
      circle(c, x, y, TABLE.rim / 2 * px);
      c.fillStyle = FINISHES.holeDark;
      circle(c, x, y, TABLE.hole / 2 * px);
      r.fillStyle = "#808080";
      circle(r, x, y, TABLE.rim / 2 * px);
      r.fillStyle = "#000000";
      circle(r, x, y, TABLE.hole / 2 * px);
    }
  }

  const map = new THREE.CanvasTexture(colour);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(relief);
  bump.anisotropy = 8;
  return [map, bump];
}

function circle(context, x, y, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fill();
}

function makeTable(textures) {
  const top = new THREE.MeshStandardMaterial({
    map: textures[0],
    bumpMap: textures[1],
    bumpScale: 1.5,
    metalness: 0.85,
    roughness: 0.42
  });
  const side = new THREE.MeshStandardMaterial({ color: FINISHES.tableSide, metalness: 0.1, roughness: 0.75 });
  const geometry = new THREE.BoxGeometry(TABLE.length, TABLE.thickness, TABLE.width);
  // BoxGeometry's faces: +x, −x, +y (the top), −y, +z, −z.
  const mesh = new THREE.Mesh(geometry, [side, side, top, side, side, side]);
  mesh.position.y = -TABLE.thickness / 2;
  return mesh;
}

function makeFloor() {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.MeshStandardMaterial({ color: FINISHES.floor, roughness: 0.95, metalness: 0 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.85;
  return floor;
}
