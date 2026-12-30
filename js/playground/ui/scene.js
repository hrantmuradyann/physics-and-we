// The optics playground's 3D table (stages P1, P1b; docs/playground-plan.md).
//
// An ES module, imported by js/playground/page.js only when the playground
// first comes on screen, so three.js (vendor/three, found through the import
// map in index.html) is downloaded only then.
//
//   createScene({ host, view, reducedMotion, label }) → { setView(name), destroy(), canvas }
//
// - The scene is in metres: the table top is the plane y = 0, the table's
//   x along three's x, its y along three's −z. Optics will sit 0.1 m up.
// - The table is very big (10 × 6 m) and fades into the dim room, so it
//   looks endless; the camera never gets near its edge.
// - Its M6 holes are drawn by the graphics card from their exact size, not
//   from a picture, so they stay sharp at any zoom: a dark bore with its
//   thread, a chamfered rim, and far away a faint even grey (no shimmer).
// - Matte, evenly lit: no shine or reflections on the table (the owner's
//   choice, 2026-12-30).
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
import { FINISHES } from "./finishes.js";

// A stainless optical table top: M6 holes on a 25 mm grid, the first row
// 12.5 mm from the edge. Its half length and half width are whole numbers
// of the pitch, so the holes sit at (n + ½)·pitch from the middle.
export const TABLE = Object.freeze({
  length: 10.0,
  width: 6.0,
  thickness: 0.3,
  pitch: 0.025,
  hole: 0.0030,          // the bore's radius (M6: 6 mm across)
  chamfer: 0.0042,       // the countersink's outer radius
  thread: 0.001          // M6 coarse thread pitch, 1 mm
});

// The part of the table a visitor works on: what the views frame, and how
// far a pan may take the middle of the view.
const WORK = Object.freeze({ length: 1.2, width: 0.9, roamX: 1.6, roamZ: 0.7 });

const ANGLED = Object.freeze({
  fov: 35,
  polar: THREE.MathUtils.degToRad(55),    // 35° above the table
  azimuth: THREE.MathUtils.degToRad(18),
  minPolar: THREE.MathUtils.degToRad(45), // 45° above the table
  maxPolar: THREE.MathUtils.degToRad(60), // 30° above it
  radius: 1.6
});

const TOP_FOV = 10;          // the glide narrows the lens so the end meets the orthographic view
const TOP_HEIGHT = 1.5;      // the orthographic camera's height (it sees the same from any height)
const GLIDE_SECONDS = 0.9;
const FOG_NEAR = 1.3;        // the table fades into the room from here (m from the camera)
const FOG_FAR = 3.4;
const BRUSH_TILE = 0.3;      // one brushed-steel picture covers 0.3 m of the table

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
  scene.fog = new THREE.Fog(FINISHES.room, FOG_NEAR, FOG_FAR);
  // Even, matte light (the owner's choice: no shine on the table): a soft
  // light from the whole ceiling and a weak one from above, a little to the
  // side, so the holes' rims read. The steel is matte, so nothing mirrors.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 2.2));
  const ceiling = new THREE.DirectionalLight(0xffffff, 0.6);
  ceiling.position.set(0.6, 3, 0.9);
  scene.add(ceiling);

  const brush = makeBrushTexture();
  scene.add(makeTable(brush));

  // ----- Cameras and controls -----

  const perspective = new THREE.PerspectiveCamera(ANGLED.fov, 1, 0.01, 30);
  const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  orthographic.up.set(0, 0, -1);          // the table's far side at the top of the screen

  const angledControls = new OrbitControls(perspective, canvas);
  angledControls.minPolarAngle = ANGLED.minPolar;
  angledControls.maxPolarAngle = ANGLED.maxPolar;
  angledControls.minDistance = 0.25;
  angledControls.maxDistance = 2.4;
  angledControls.screenSpacePanning = false;   // a pan slides along the table

  const topControls = new OrbitControls(orthographic, canvas);
  topControls.enableRotate = false;
  topControls.minZoom = 0.6;
  topControls.maxZoom = 25;
  topControls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  topControls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };

  let camera = perspective;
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

  // A pan stops before the table's far parts: the middle of the view stays
  // within WORK.roam of the middle, so the edge is never in sight.
  function keepOnTable(controls, cam) {
    const t = controls.target;
    const x = THREE.MathUtils.clamp(t.x, -WORK.roamX, WORK.roamX);
    const z = THREE.MathUtils.clamp(t.z, -WORK.roamZ, WORK.roamZ);
    if (x !== t.x || z !== t.z || t.y !== 0) {
      const shift = new THREE.Vector3(x - t.x, -t.y, z - t.z);
      t.add(shift);
      cam.position.add(shift);
    }
  }

  angledControls.addEventListener("change", function () {
    keepOnTable(angledControls, perspective);
    requestRender();
  });
  topControls.addEventListener("change", function () {
    keepOnTable(topControls, orthographic);
    requestRender();
  });

  // ----- Sizes -----

  function topHalfHeight() {
    const aspect = width / height;
    return Math.max(WORK.width / 2, WORK.length / 2 / aspect);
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

  // Further back on a narrow (portrait) screen, so the work area fits.
  function angledRadius() {
    return ANGLED.radius * Math.max(1, 1.5 / (width / height));
  }

  // The perspective camera's place on a sphere round the target.
  function pose(polar, azimuth, radius, target) {
    const offset = new THREE.Vector3().setFromSphericalCoords(radius, polar, azimuth);
    return { position: target.clone().add(offset), target: target.clone() };
  }

  function angledPose() {
    return pose(ANGLED.polar, ANGLED.azimuth, angledRadius(), new THREE.Vector3(0, 0, 0));
  }

  // The fog belongs to the angled view: from straight above every part of
  // the table is as far from the camera, so fog would only grey it all.
  function useFog(on) {
    scene.fog = on ? new THREE.Fog(FINISHES.room, FOG_NEAR, FOG_FAR) : null;
  }

  function useAngled(place, fov) {
    camera = perspective;
    useFog(true);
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
    useFog(false);
    orthographic.zoom = 1;
    fitOrthographic();
    orthographic.position.set(0, TOP_HEIGHT, 0);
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
    useFog(true);                           // moved back with the camera in moveGlide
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
    const halfTan = function (fov) { return Math.tan(THREE.MathUtils.degToRad(fov) / 2); };
    // The distance changes with the lens, so the table stays the same size.
    const fov = mix(a.fov, b.fov);
    const radius = mix(a.radius * halfTan(a.fov), b.radius * halfTan(b.fov)) / halfTan(fov);
    const target = a.target.clone().lerp(b.target, e);
    const place = pose(mix(a.polar, b.polar), mix(a.azimuth, b.azimuth), radius, target);
    perspective.fov = fov;
    perspective.updateProjectionMatrix();
    perspective.position.copy(place.position);
    perspective.lookAt(target);
    // The fog stays as far behind the middle of the view as the camera is far from it.
    const back = radius / angledRadius();
    scene.fog.near = FOG_NEAR * back;
    scene.fog.far = FOG_FAR * back;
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
    brush.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    live -= 1;
  }

  return { setView: setView, destroy: destroy, canvas: canvas };
}

// ----- The table -----

// Satin stainless steel is brushed in one direction: fine streaks along the
// table, a little lighter or darker. One small picture, repeated; it gives
// the steel's faint streaks.
function makeBrushTexture() {
  const size = 512;
  const picture = document.createElement("canvas");
  picture.width = size;
  picture.height = size;
  const c = picture.getContext("2d");
  c.fillStyle = FINISHES.steel;
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < 2600; i += 1) {
    const y = Math.random() * size;
    const x = Math.random() * size;
    const length = 30 + Math.random() * 260;
    c.globalAlpha = 0.05 + Math.random() * 0.1;
    c.strokeStyle = Math.random() < 0.5 ? FINISHES.steelStreakLight : FINISHES.steelStreakDark;
    c.lineWidth = 0.6 + Math.random() * 0.8;
    // Drawn twice, a picture's width apart, so the streaks run on across the repeats.
    for (const shift of [0, -size]) {
      c.beginPath();
      c.moveTo(x + shift, y);
      c.lineTo(x + shift + length, y);
      c.stroke();
    }
  }
  c.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(picture);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(TABLE.length / BRUSH_TILE, TABLE.width / BRUSH_TILE);
  texture.anisotropy = 8;
  return texture;
}

// The holes, written into three's own steel material: each pixel works out
// how far it is from the nearest hole's centre, in metres on the table.
function addHoles(material) {
  material.onBeforeCompile = function (shader) {
    shader.uniforms.holePitch = { value: TABLE.pitch };
    shader.uniforms.holeRadius = { value: TABLE.hole };
    shader.uniforms.chamferRadius = { value: TABLE.chamfer };
    shader.uniforms.threadPitch = { value: TABLE.thread };
    shader.uniforms.holeDark = { value: new THREE.Color(FINISHES.holeDark) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vTable;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTable = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", [
        "#include <common>",
        "varying vec2 vTable;",
        "uniform float holePitch;",
        "uniform float holeRadius;",
        "uniform float chamferRadius;",
        "uniform float threadPitch;",
        "uniform vec3 holeDark;"
      ].join("\n"))
      .replace("#include <color_fragment>", [
        "#include <color_fragment>",
        // The distance to the nearest hole's centre (holes at (n + 1/2)·pitch).
        "vec2 holeOffset = (fract(vTable / holePitch) - 0.5) * holePitch;",
        "float holeDistance = length(holeOffset);",
        "float pixelSize = max(fwidth(vTable.x), fwidth(vTable.y));",
        "float edge = max(fwidth(holeDistance), 1e-7);",
        "float inHole = 1.0 - smoothstep(holeRadius - edge, holeRadius + edge, holeDistance);",
        "float inChamfer = (1.0 - smoothstep(chamferRadius - edge, chamferRadius + edge, holeDistance)) - inHole;",
        // Inside the bore: dark, its thread showing as fine rings, darker towards the middle.
        "float thread = 0.5 + 0.5 * sin(6.2831853 * holeDistance / threadPitch);",
        "float threadSeen = 1.0 - smoothstep(0.15 * threadPitch, 0.5 * threadPitch, pixelSize);",
        "vec3 bore = holeDark * (0.55 + 0.45 * holeDistance / holeRadius) * (1.0 + 0.6 * threadSeen * (thread - 0.5));",
        // The chamfer: a bright ring towards the light, darker towards the bore.
        "float slope = (holeDistance - holeRadius) / (chamferRadius - holeRadius);",
        "vec3 rim = diffuseColor.rgb * (0.55 + 0.35 * slope);",
        "vec3 holed = mix(diffuseColor.rgb, rim, inChamfer);",
        "holed = mix(holed, bore, inHole);",
        // Far away a hole is smaller than a pixel: an even grey of the same share, so the grid does not shimmer.
        "float share = 3.14159265 * chamferRadius * chamferRadius / (holePitch * holePitch);",
        "vec3 even = mix(diffuseColor.rgb, holeDark, 0.75 * share);",
        "float far = smoothstep(0.9 * holeRadius, 2.6 * holeRadius, pixelSize);",
        "diffuseColor.rgb = mix(holed, even, far);"
      ].join("\n"))
      ;
  };
}

function makeTable(brush) {
  // Lambert: matte, no highlight at all.
  const top = new THREE.MeshLambertMaterial({ map: brush });
  addHoles(top);
  const side = new THREE.MeshLambertMaterial({ color: FINISHES.tableSide });
  const geometry = new THREE.BoxGeometry(TABLE.length, TABLE.thickness, TABLE.width);
  // BoxGeometry's faces: +x, −x, +y (the top), −y, +z, −z.
  const mesh = new THREE.Mesh(geometry, [side, side, top, side, side, side]);
  mesh.position.y = -TABLE.thickness / 2;
  return mesh;
}
