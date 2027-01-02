// The optics playground's 3D table (stages P1, P1b, P2, P6; docs/playground-plan.md).
//
// An ES module, imported by js/playground/page.js only when the playground
// first comes on screen, so three.js (vendor/three, found through the import
// map in index.html) is downloaded only then.
//
//   createScene({ host, view, reducedMotion, label, powerLabel, shootLabel, area, noteText, polarization, dark, ruler, rulerText, onPick, onMove, onLetGo, onRemove, onStep, onBeam })
//     → { setView(name), setTable(parts), addPart(part), removePart(id), updatePart(id, settings, page),
//         movePart(id, place), freeSpot(kind), freeSpotBeside(id), ghost(kind, pointer), showLight(light),
//         sendPhoton(photon), flash(id), select(id, piece), setPolarization(on), setDark(on), setRuler(on), picture(), pin(element, point), destroy(), canvas }
//   makePictures([{ id, kind, settings }], size) → { id: data URL }, one picture for each
//     of the drawer's tiles
//   paintScreen, paintCamera (light.js), paintSpectrum (spectrum.js): for
//   page.js's pictures; newPicture, addDot, paintPicture (photon-picture.js)
//   nextId(kind, ids) (place.js): a new part's id, for page.js
//   defaultBox(part) → { x, y, angle } or null: where a part's box stands beside it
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
//   (a perspective camera 15–75° above the table, turned by dragging).
// - setTable(parts) puts a setup's parts on the table (stage P6; the
//   parts as OpticsEngine.trace.run takes them: { id, kind, x, y, angle,
//   settings }, in the table's frame, and, for a part with a box on the
//   table (stage P7: a source's supply, the meter's console, the camera's
//   monitor), box: { x,
//   y, angle }, its place, with a cable laid between them;
//   defaultBox(part) gives the place a setup puts it); updatePart(id,
//   settings) shows a change of settings on its model and its box. A
//   click on a part (no drag) calls onPick(id); on a source's button,
//   onPick(id, { piece, control: "power" }); over the button of a source
//   that is off a "Turn on" label (powerLabel, HTML) does the same. A
//   single-photon source shot by hand (page: { auto: false }) has a
//   "Shoot" label (shootLabel) over its red trigger while it is on; either
//   one calls onPick(id, { piece, control: "shoot" });
//   select(id, piece) outlines the chosen part (piece "part") or its box
//   ("box") in red.
// - Moving (stage P8): a part or a box is dragged along the table, its
//   post snapped to the holes (a box to 5 mm; Shift: free), inside `area`
//   (the traced area, less 3 cm); its cable follows, and pulls the box
//   along once stretched; the knob on the red ring turns it in 5° steps.
//   onMove(id, { part, box }, done) reports the places as it moves and at
//   the drop (done: true); a drop where it would stand on another piece
//   (its footprint, measured from its model) puts it back. The arrows and
//   [ ] do the same from the keyboard; Esc calls onLetGo(), Enter
//     onStep(1) and Shift + Enter onStep(-1): the next part or the one before. movePart(id,
//   place) moves a part from the page.
// - Adding and removing (stage P9): addPart(part) and removePart(id) put
//   one part (with its box and cable) on the table or take it off;
//   freeSpot(kind) is the free hole nearest the view's middle where a new
//   part of that kind fits, its box beside it ({ x, y, angle, box } or
//   null); ghost(kind, pointer) shows a see-through one under the pointer
//   (a tile dragged onto the board) and gives { place, free } (null off
//   the board; ghost(null) hides it). Delete or Backspace on the canvas
//   calls onRemove(id) for the chosen part.
// - showLight({ segments, screens, meters, cameras }) draws the trace's
//   beams (light.js), each screen's picture on its card ({ id, canvas }: on
//   both faces, as on a thin translucent screen, so it shows from either
//   side), each meter's reading on its display ({ id, text }), each
//   camera's or spectrometer's picture on its box ({ id, canvas }), counters ({ id, lit })
//   keeps a photon detector's lamp lit while ordinary light is on it, rods
//   ({ id, lit }) shows a pumped rod's own light, and pumps ({ a rod's id:
//   "lamp", "laser" or "current" }) is how bright its laser may get
//   (light.js FULL).
//   Between them the camera glides (at once for reduced motion).
// - Single photons (stage P10): sendPhoton({ points, lam, onArrive }) sends
//   one glowing dot along the table's points ({ x, y }, at the beam's
//   height), slowed down to PHOTON.speed, and calls onArrive() at the end;
//   flash(id) lights a photon detector's lamp for a moment (a click).
// - The notes (models.js "note" and three more) lie flat: they move in 5 mm
//   steps, off the holes, and keep clear of other parts' bases too. Their
//   writing and looks are the part's page (page.js), painted by note.js;
//   noteText(page) (an option) gives the words to write.
// - The beams' polarization: setPolarization(on) draws the marks along them
//   (arrows.js); the option `polarization` is how it starts.
// - The room's lights: setDark(on) turns them off or on, in a short fade (at
//   once for reduced motion); the option `dark` is how it starts. Only the
//   room's light changes (LIT, UNLIT): what gives light of its own, the beams,
//   the screens' pictures, the displays and the lit buttons, stays as bright,
//   and the beams glow (light.js). Nothing of the traced light changes.
// - Reading a beam: a click (no drag) where no part is, on a beam or a few
//   pixels beside it, calls onBeam(what, point) (beam-pick.js readBeam; the
//   point on the table) after onLetGo(). pin(element, point) keeps the page's
//   label at that point of the beam as the view moves, a small ring on the
//   beam itself; pin(null) lets it go.
// - Frames are drawn on demand only: after a drag, a zoom, a resize,
//   while photons fly or during a glide. The canvas carries data-running="true" only while a
//   glide is moving, as the laser page's canvases do while they run.
// - destroy() frees everything, the WebGL context too (a page has only
//   about 16 of them, and a language switch rebuilds the page).

import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";
import { FINISHES } from "./finishes.js";
import {
  createKit, disposeKit, buildPart, buildBox, disposePart, updatePart as showSettings, showGlow, lightBulb, shapeNote, paperMaterial, BEAM_HEIGHT,
  SCREEN_HALF_THICKNESS, SATELLITES
} from "./models.js";
import {
  besidePart, cablePath, sideOf, onHole, onStep, clampToArea, overlaps, withinReach, turnTowards, nextId, freeHoleNear, rulerCatch, measured, frameTop, frameAngled } from "./place.js";
import { createArrows } from "./arrows.js";
import { beamAt, readBeam } from "./beam-pick.js";
import { createLight, paintScreen, paintCamera, paintMeter, photonTexture } from "./light.js";
import { paintSpectrum } from "./spectrum.js";
import { newPicture, addDot, paintPicture } from "./photon-picture.js";
import { paintNote, lettersFor } from "./note.js";

export { createClicks } from "./click-sound.js";
export { paintScreen, paintCamera, paintSpectrum, newPicture, addDot, paintPicture, nextId };

// Where a part's box stands when a setup puts the part down (stage P7):
// beside it, as models.js's SATELLITES says; null for a part with no box.
export function defaultBox(part) {
  const satellite = SATELLITES[part.kind];
  return satellite ? besidePart(part, satellite.offset) : null;
}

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
// The first view's work area, and how far the view's middle may go: over
// the whole table, where parts may stand (the owner: anywhere), short of
// its edge.
const WORK = Object.freeze({ length: 1.5, width: 1.1, roamX: 4.4, roamZ: 2.4 });

const ANGLED = Object.freeze({
  fov: 35,
  polar: THREE.MathUtils.degToRad(55),    // 35° above the table
  azimuth: THREE.MathUtils.degToRad(18),
  minPolar: THREE.MathUtils.degToRad(15), // 75° above the table
  maxPolar: THREE.MathUtils.degToRad(75), // 15° above it (the owner's choice)
  radius: 1.45
});

// Moving things (stage P8).
// The room's light with its lamps on and off: how strong the ceiling's soft
// light, its weak lamp and the parts' reflections are, and the colours.
const LIT = Object.freeze({ soft: 2.2, lamp: 0.6, reflections: 0.5, light: FINISHES.ceiling, below: FINISHES.bounced, room: FINISHES.room, card: FINISHES.card });
const UNLIT = Object.freeze({ soft: 0.2, lamp: 0.12, reflections: 0.09, light: FINISHES.nightLight, below: FINISHES.nightLight, room: FINISHES.night, card: FINISHES.cardNight });
const FADE_SECONDS = 0.6;
const PICTURE_RATIO = 2;      // a saved picture has at least this many pixels to one of the page's

const FRAME = Object.freeze({ gap: 18, nearest: 0.6 });   // pixels kept free round a table in sight; how near the view comes, of its first distance
const AREA_MARGIN = 0.03;    // m: pieces stay this far inside the traced area
const BOX_STEP = 0.005;      // m: a box's grid (a part's posts snap to the holes)
const TURN_STEP = THREE.MathUtils.degToRad(5);
const SOCKET_LEAD = 0.03;     // m: a cable rises this far out of its socket before it bends away
const CABLE_REACH = 0.75;    // how far a box may be from its part, in cable lengths (the rest hangs and bends)
const RING = Object.freeze({ min: 0.035, margin: 0.012, width: 0.005, knob: 0.011 });
const BEAM_SLACK = Object.freeze({ mouse: 6, touch: 14 });   // pixels beside a beam that still click it
const FINGER = 10;            // pixels beside a part that a finger still presses
const PIN = Object.freeze({ gap: 14, edge: 6 });            // pixels from a beam to its label, and from the label to the board's edge
const TAG_LIFT = 0.012;       // m above a source's button: where its "Turn on" label points
// Single photons (stage P10), slowed down a great deal so the eye can follow them.
// The dot is drawn with the beams, before the parts' glass, and keeps its
// depth where it shows (alphaTest): a mount's ring hides it and a plate in
// front of it lies over it, so it is seen going through the parts.
const PHOTON = Object.freeze({ speed: 0.6, pixels: 12 });    // m of table a second of screen time; the dot's size
const FLASH_MS = 260;         // a photon detector's lamp after a click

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
    canvas.setAttribute("role", "application");   // a screen reader leaves the keys to it
    canvas.setAttribute("aria-label", options.label);
  }
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(FINISHES.room);
  scene.fog = new THREE.Fog(FINISHES.room, FOG_NEAR, FOG_FAR);
  // Even, matte light (the owner's choice: no shine on the table): a soft
  // light from the whole ceiling and a weak one from above, a little to the
  // side, so the holes' rims read. The steel is matte, so nothing mirrors.
  const soft = new THREE.HemisphereLight(LIT.light, LIT.below, LIT.soft);
  scene.add(soft);
  const ceiling = new THREE.DirectionalLight(LIT.light, LIT.lamp);
  ceiling.position.set(0.6, 3, 0.9);
  scene.add(ceiling);

  // The room's soft reflections, for the parts' metal and glass only: the
  // table is matte (Lambert), which does not take them.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = environment;
  scene.environmentIntensity = LIT.reflections;

  const brush = makeBrushTexture();
  scene.add(makeTable(brush));

  const kit = createKit();
  let table = emptyTable();
  scene.add(table.group);
  const marker = makeMarker();
  scene.add(marker.group);
  // A part being dragged in from the drawer: its model, see-through.
  const ghostLook = new THREE.MeshBasicMaterial({ color: FINISHES.selection, transparent: true, opacity: 0.4, depthWrite: false });
  let ghostPart = null;        // { kind, group }
  const footprints = {};       // by kind: { part, box } (box null without one)
  const area = insideArea(options.area);
  const light = createLight();
  scene.add(light.group);
  const arrows = createArrows();
  scene.add(arrows.group);
  let polarization = !!options.polarization;
  let pieces = [];             // the beams drawn (light.js piecesOf)
  let darkness = 0;            // 0 with the room's lights on, 1 off, between in the fade
  let dimming = null;          // the fade: { from, to, start }
  const ruler = makeRuler();   // { on, from, to, element, line, text }
  let pinned = null;           // { element, dot, point }: the label on a beam
  let selected = null;
  let selectedPiece = "part";
  // Photons on their way (sendPhoton) and the photon detectors' lamps.
  let photons = [];            // { sprite, points, lengths, total, travelled, onArrive }
  let photonClock = 0;
  const photonLooks = new Map();     // by wavelength: { texture, material }
  const bulbs = {};            // by part id: { steady, until }

  // ----- Cameras and controls -----

  const perspective = new THREE.PerspectiveCamera(ANGLED.fov, 1, 0.01, 30);
  const orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 30);
  orthographic.up.set(0, 0, -1);          // the table's far side at the top of the screen

  const angledControls = new OrbitControls(perspective, canvas);
  angledControls.minPolarAngle = ANGLED.minPolar;
  angledControls.maxPolarAngle = ANGLED.maxPolar;
  angledControls.minDistance = 0.25;
  angledControls.maxDistance = 3.0;
  angledControls.screenSpacePanning = false;   // a pan slides along the table
  angledControls.zoomToCursor = true;          // what is under the pointer or the fingers stays there

  const topControls = new OrbitControls(orthographic, canvas);
  topControls.enableRotate = false;
  topControls.minZoom = 0.6;
  topControls.maxZoom = 25;
  topControls.zoomToCursor = true;
  topControls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  topControls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };

  // Where each view starts: the first one over the work area; then, for
  // every table put on (frameTable), so that all of it is in sight.
  let homes = null;            // { angled: { x, z, radius }, top: { x, z, half } }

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
    const time = performance.now();
    if (glide) moveGlide(time);
    if (dimming) moveDimming(time);
    const flying = movePhotons(time);
    const flashing = showBulbs(time);
    renderer.render(scene, camera);
    placeTags();
    placePinned();
    placeRuler();
    if (glide || dimming || flying || flashing) requestRender();
    canvas.setAttribute("data-running", glide || dimming || flying ? "true" : "false");
  }

  // ----- Single photons (stage P10) -----

  // How much of the table one pixel covers at a place: a photon's dot is
  // the same size on screen however near or far it is.
  function worldPerPixel(position) {
    if (camera.isOrthographicCamera) return (camera.top - camera.bottom) / camera.zoom / height;
    const distance = camera.position.distanceTo(position);
    return 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / height;
  }

  function photonLook(lam) {
    const key = Math.round(lam * 1e12);
    if (!photonLooks.has(key)) {
      const texture = photonTexture(lam);
      const material = new THREE.SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.15 });
      photonLooks.set(key, { texture: texture, material: material });
    }
    return photonLooks.get(key).material;
  }

  // One photon along a path of the table's points ({ x, y }, at the beam's
  // height); onArrive() when it gets to the end.
  function sendPhoton(photon) {
    if (destroyed || !photon.points || photon.points.length < 2) return;
    const points = photon.points.map(function (point) { return new THREE.Vector3(point.x, BEAM_HEIGHT, -point.y); });
    const lengths = [0];
    for (let i = 1; i < points.length; i += 1) lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
    const sprite = new THREE.Sprite(photonLook(photon.lam));
    sprite.position.copy(points[0]);
    sprite.renderOrder = -1;
    scene.add(sprite);
    if (!photons.length) photonClock = performance.now();
    photons.push({ sprite: sprite, points: points, lengths: lengths, total: lengths[lengths.length - 1], travelled: 0, onArrive: photon.onArrive });
    requestRender();
  }

  function movePhotons(time) {
    if (!photons.length) return false;
    const dt = Math.min(0.05, Math.max(0, (time - photonClock) / 1000));
    photonClock = time;
    const arrived = [];
    photons = photons.filter(function (photon) {
      photon.travelled += PHOTON.speed * dt;
      if (photon.travelled >= photon.total) {
        scene.remove(photon.sprite);
        arrived.push(photon);
        return false;
      }
      let i = 1;
      while (photon.lengths[i] < photon.travelled) i += 1;
      const share = (photon.travelled - photon.lengths[i - 1]) / Math.max(1e-9, photon.lengths[i] - photon.lengths[i - 1]);
      photon.sprite.position.lerpVectors(photon.points[i - 1], photon.points[i], share);
      photon.sprite.scale.setScalar(worldPerPixel(photon.sprite.position) * PHOTON.pixels);
      return true;
    });
    arrived.forEach(function (photon) {
      if (photon.onArrive) photon.onArrive();
    });
    return photons.length > 0;
  }

  function dropPhotons() {
    photons.forEach(function (photon) { scene.remove(photon.sprite); });
    photons = [];
  }

  // A photon detector clicks: its lamp flashes.
  function flash(id) {
    if (destroyed || !table.byId[id]) return;
    if (!bulbs[id]) bulbs[id] = { steady: false, until: 0 };
    bulbs[id].until = performance.now() + FLASH_MS;
    requestRender();
  }

  // Each lamp lit while ordinary light is on it or just after a click;
  // true while a flash still has to go out.
  function showBulbs(time) {
    let flashing = false;
    Object.keys(bulbs).forEach(function (id) {
      const group = table.byId[id];
      if (!group) return;
      const lit = bulbs[id].steady || bulbs[id].until > time;
      if (bulbs[id].until > time) flashing = true;
      lightBulb(group, lit);
    });
    return flashing;
  }

  // A pan stops short of the table's edge: the middle of the view stays
  // within WORK.roam of the middle.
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
    light.setViewHeight(h);
    arrows.setViewHeight(h);
    perspective.aspect = w / h;
    perspective.updateProjectionMatrix();
    fitOrthographic();
    if (!glide) placeFog(1);
    // Drawn at once, not on the next frame: a resized canvas is blank, and
    // the observer runs after layout but before the page is painted, so the
    // board never shows empty (it flickered as the footer came up and
    // page.js's fitBoard made it shorter on each scroll).
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    step();
  }

  const watcher = new ResizeObserver(resize);
  watcher.observe(host);

  // ----- The two views -----

  function topDistance(fov, half) {
    return half / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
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

  function angledHome() {
    return homes ? homes.angled : { x: 0, z: 0, radius: angledRadius() };
  }

  function topHome() {
    return homes ? homes.top : { x: 0, z: 0, half: topHalfHeight() };
  }

  function angledPose() {
    const home = angledHome();
    return pose(ANGLED.polar, ANGLED.azimuth, home.radius, new THREE.Vector3(home.x, 0, home.z));
  }

  // Everything on the table, beside what covers the board (options.covered:
  // { left, right, top, bottom } in pixels), for both views; an empty table
  // has the first view. Parts far apart (metres) do not all fit.
  function findHomes() {
    const points = [];
    table.group.updateMatrixWorld(true);
    Object.keys(table.byId).forEach(function (id) {
      [table.byId[id], table.boxById[id]].forEach(function (piece) {
        if (!piece) return;
        const box = new THREE.Box3().setFromObject(piece);
        [box.min.x, box.max.x].forEach(function (x) {
          [0, box.max.y].forEach(function (y) {
            [box.min.z, box.max.z].forEach(function (z) { points.push([x, y, z]); });
          });
        });
      });
    });
    homes = null;
    if (!points.length) return;
    const covered = options.covered ? options.covered() : { left: 0, right: 0, top: 0, bottom: 0 };
    const gap = FRAME.gap;
    const free = {
      left: 2 * (covered.left + gap) / width - 1, right: 1 - 2 * (covered.right + gap) / width,
      bottom: 2 * (covered.bottom + gap) / height - 1, top: 1 - 2 * (covered.top + gap) / height
    };
    if (free.right - free.left < 0.2 || free.top - free.bottom < 0.2) return;
    const aspect = width / height;
    const top = frameTop({ points: points, free: free, aspect: aspect, least: FRAME.nearest * topHalfHeight() });
    const angled = frameAngled({
      points: points, free: free, aspect: aspect, polar: ANGLED.polar, azimuth: ANGLED.azimuth,
      fov: THREE.MathUtils.degToRad(ANGLED.fov), nearest: FRAME.nearest * ANGLED.radius, farthest: angledControls.maxDistance
    });
    top.half = Math.min(top.half, topHalfHeight() / topControls.minZoom);
    [top, angled].forEach(function (home) {
      home.x = THREE.MathUtils.clamp(home.x, -WORK.roamX, WORK.roamX);
      home.z = THREE.MathUtils.clamp(home.z, -WORK.roamZ, WORK.roamZ);
    });
    homes = { angled: angled, top: top };
  }

  // A new table: the view goes where all of it is in sight, at once.
  function frameTable() {
    if (destroyed) return;
    findHomes();
    glide = null;
    canvas.setAttribute("data-running", "false");
    if (view === "top") useTop();
    else useAngled(angledPose(), ANGLED.fov);
    requestRender();
  }

  // The fog belongs to the angled view: from straight above every part of
  // the table is as far from the camera, so fog would only grey it all.
  function useFog(on) {
    scene.fog = on ? new THREE.Fog(scene.background) : null;
    placeFog(1);
  }

  // back: how far the camera stands back, 1 in the angled view. On a narrow
  // board that view is from farther away (angledRadius), and the fog begins
  // as much farther off, or it would grey the parts. In the dark the room
  // begins farther off too, or it would swallow them.
  function placeFog(back) {
    if (!scene.fog) return;
    const farther = Math.max(angledRadius() / ANGLED.radius, angledHome().radius / ANGLED.radius, 1 + darkness);
    scene.fog.near = FOG_NEAR * back * farther;
    scene.fog.far = FOG_FAR * back * farther;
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
    const home = topHome();
    orthographic.zoom = topHalfHeight() / home.half;
    fitOrthographic();
    orthographic.position.set(home.x, TOP_HEIGHT, home.z);
    topControls.target.set(home.x, 0, home.z);
    orthographic.lookAt(home.x, 0, home.z);
    topControls.enabled = true;
    angledControls.enabled = false;
    topControls.update();
  }

  // The camera glides from where the perspective camera is to the other
  // view, as one move of its angles, distance, target and lens.
  function startGlide(to) {
    findHomes();                            // parts may have moved since
    let from;
    if (camera === orthographic) {
      // From the top: start right above what is seen now, with the narrow lens.
      from = { polar: 1e-4, azimuth: 0, radius: topDistance(TOP_FOV, topHalfHeight() / orthographic.zoom), target: topControls.target.clone(), fov: TOP_FOV };
    } else {
      const offset = new THREE.Vector3().subVectors(perspective.position, angledControls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      from = { polar: spherical.phi, azimuth: spherical.theta, radius: spherical.radius, target: angledControls.target.clone(), fov: perspective.fov };
    }
    const above = topHome();
    const beside = angledHome();
    const goal = to === "top"
      ? { polar: 1e-4, azimuth: 0, radius: topDistance(TOP_FOV, above.half), target: new THREE.Vector3(above.x, 0, above.z), fov: TOP_FOV }
      : { polar: ANGLED.polar, azimuth: ANGLED.azimuth, radius: beside.radius, target: new THREE.Vector3(beside.x, 0, beside.z), fov: ANGLED.fov };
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
    const back = radius / angledHome().radius;
    placeFog(back);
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
      findHomes();
      if (next === "top") useTop();
      else useAngled(angledPose(), ANGLED.fov);
      requestRender();
      return;
    }
    startGlide(next);
  }

  // ----- Choosing, moving and turning a part -----
  //
  // A press on a part or its box and a move of more than 5 px drags it
  // along the table (a post snaps to the holes, a box to 5 mm; Shift: free,
  // to 0.1 mm); a press on the knob of the red ring turns it (5° steps;
  // Shift: free). A press on the empty table moves the view, as before. A
  // press and release without moving is a click: it chooses the part, or
  // presses a source's button. The pointerdown listener is on the host in
  // the capture phase, so it runs before OrbitControls' own on the canvas
  // and can turn the controls off for a drag.

  const raycaster = new THREE.Raycaster();
  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let pressed = null;          // { x, y, pointerId, target: { id, piece, control } | null }
  let drag = null;             // { id, piece, turning, grab, start: { part, box }, blocked }
  let hover = null;            // the last pointer position waiting for its cursor (one raycast a frame)

  function aim(event) {
    const box = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -((event.clientY - box.top) / box.height) * 2 + 1
    ), camera);
  }

  // What is under the pointer: the knob, or the nearest thing belonging to
  // a part (a screen's picture does not, nor a cable: one lying across its
  // box must not hide the box): { id, piece, control }.
  function touchedBy(event) {
    aim(event);
    if (marker.group.visible && raycaster.intersectObject(marker.knob, false).length) {
      return { id: selected, piece: selectedPiece, control: "turn" };
    }
    const hits = raycaster.intersectObject(table.group, true).filter(function (hit) {
      return hit.object.userData.partId && hit.object.userData.piece !== "cable";
    });
    if (!hits.length) return null;
    const data = hits[0].object.userData;
    return { id: data.partId, piece: data.piece || "part", control: data.control || null };
  }

  // The same for a press: a finger is less exact than a mouse, and a part
  // may be 10 px wide on a phone, so what is just beside it counts too.
  function pressedOn(event) {
    let found = touchedBy(event);
    for (let i = 0; i < 8 && !found && event.pointerType === "touch"; i += 1) {
      const angle = i * Math.PI / 4;
      found = touchedBy({
        clientX: event.clientX + FINGER * Math.cos(angle),
        clientY: event.clientY + FINGER * Math.sin(angle)
      });
    }
    return found;
  }

  // The beam under the pointer, or a few pixels beside it (beam-pick.js), or null.
  function beamUnder(event) {
    if (glide || !pieces.length) return null;
    aim(event);
    const ray = raycaster.ray;
    return beamAt({
      pieces: pieces,
      origin: [ray.origin.x, -ray.origin.z, ray.origin.y],
      toward: [ray.direction.x, -ray.direction.z, ray.direction.y],
      perPixel: function (x, y) { return worldPerPixel(new THREE.Vector3(x, BEAM_HEIGHT, -y)); },
      slack: event.pointerType === "touch" ? BEAM_SLACK.touch : BEAM_SLACK.mouse
    });
  }

  // The point of the table under the pointer, in the table's frame.
  function tablePointAt(event) {
    aim(event);
    const point = raycaster.ray.intersectPlane(tablePlane, new THREE.Vector3());
    return point ? { x: point.x, y: -point.z } : null;
  }

  function placeOf(group) {
    return { x: group.position.x, y: -group.position.z, angle: group.rotation.y };
  }

  function pieceGroup(id, piece) {
    return piece === "box" ? table.boxById[id] : table.byId[id];
  }

  function placesOf(id) {
    const boxGroup = table.boxById[id];
    return { part: placeOf(table.byId[id]), box: boxGroup ? placeOf(boxGroup) : null };
  }

  function reachOf(id) {
    return SATELLITES[table.byId[id].userData.kind].length * CABLE_REACH;
  }

  function piece(group) {
    const data = group.userData;
    return Object.assign(placeOf(group), { footprint: data.footprint, outline: data.outline, flat: data.flat });
  }

  // Do two pieces stand on each other? With a sticky note one of them, all
  // of the other counts, its base plate too: the note lies flat under it.
  function clash(a, b) {
    if (!a.flat && !b.flat) return overlaps(a, b);
    const whole = function (one) { return Object.assign({}, one, { footprint: one.outline || one.footprint }); };
    return overlaps(whole(a), whole(b));
  }

  // A post goes from hole to hole, a box or a sticky note anywhere, in 5 mm.
  function offHoles(id, which) {
    return which === "box" || !!table.byId[id].userData.flat;
  }

  // Does a part or its box stand on another piece (or on each other)?
  function blocked(id) {
    const mine = [table.byId[id], table.boxById[id]].filter(Boolean).map(piece);
    const others = [];
    Object.keys(table.byId).forEach(function (other) {
      if (other === id) return;
      others.push(piece(table.byId[other]));
      if (table.boxById[other]) others.push(piece(table.boxById[other]));
    });
    if (mine.length === 2 && clash(mine[0], mine[1])) return true;
    return mine.some(function (a) {
      return others.some(function (b) { return clash(a, b); });
    });
  }

  // Put a piece at a place: its box pulled along by the cable (or held
  // within its reach), the cable laid again, the ring moved with it.
  function moveTo(id, piece, place) {
    const group = table.byId[id];
    const boxGroup = table.boxById[id];
    if (piece === "box" && boxGroup) {
      stand(boxGroup, withinReach(placeOf(group), place, reachOf(id)));
    } else {
      stand(group, place);
      if (boxGroup) stand(boxGroup, withinReach(place, placeOf(boxGroup), reachOf(id)));
    }
    if (boxGroup) layCable(id);
    showMarker();
  }

  function controlsOn() {
    if (glide) return;          // the glide's end turns its view's controls on
    if (camera === orthographic) topControls.enabled = true;
    else angledControls.enabled = true;
  }

  function onPointerDown(event) {
    if (event.target !== canvas || pressed) return;
    if (ruler.on && event.button === 0 && !glide) {
      pressed = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, target: null, measuring: true };
      ruler.from = rulerPointAt(event);
      ruler.to = null;
      angledControls.enabled = false;
      topControls.enabled = false;
      try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* as below */ }
      requestRender();
      return;
    }
    const target = glide || event.button !== 0 ? null : pressedOn(event);
    pressed = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, target: target };
    if (!target || !pieceGroup(target.id, target.piece)) return;
    angledControls.enabled = false;           // this press is ours: a click, a drag or a turn
    topControls.enabled = false;
    try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* an old browser: the drag still works over the canvas */ }
  }

  function startDrag(event) {
    const target = pressed.target;
    const group = pieceGroup(target.id, target.piece);
    const point = tablePointAt(event);
    if (!group || !point) return;
    const place = placeOf(group);
    drag = {
      id: target.id,
      piece: target.piece,
      turning: target.control === "turn",
      grab: { dx: place.x - point.x, dy: place.y - point.y },
      start: placesOf(target.id),
      blocked: false
    };
    canvas.style.cursor = "grabbing";
  }

  function moveDrag(event) {
    const point = tablePointAt(event);
    if (!point) return;
    const free = event.shiftKey;
    const place = placeOf(pieceGroup(drag.id, drag.piece));
    if (drag.turning) {
      place.angle = turnTowards(place, point, free ? 0 : TURN_STEP);
    } else {
      const snap = function (value) {
        if (free) return onStep(value, 1e-4);
        return offHoles(drag.id, drag.piece) ? onStep(value, BOX_STEP) : onHole(value, TABLE.pitch);
      };
      const moved = clampToArea({ x: point.x + drag.grab.dx, y: point.y + drag.grab.dy, angle: place.angle }, area);
      place.x = snap(moved.x);
      place.y = snap(moved.y);
    }
    moveTo(drag.id, drag.piece, place);
    drag.blocked = blocked(drag.id);
    showMarker();
    if (options.onMove) options.onMove(drag.id, placesOf(drag.id), false);
    requestRender();
  }

  // The drop: on a taken place everything goes back where it was.
  function endDrag() {
    const id = drag.id;
    if (drag.blocked) {
      stand(table.byId[id], drag.start.part);
      if (table.boxById[id]) {
        stand(table.boxById[id], drag.start.box);
        layCable(id);
      }
    }
    drag = null;
    canvas.style.cursor = "";
    showMarker();
    if (options.onMove) options.onMove(id, placesOf(id), true);
    requestRender();
  }

  function onPointerMove(event) {
    if (pressed && event.pointerId === pressed.pointerId) {
      if (pressed.measuring) {
        ruler.to = rulerPointAt(event) || ruler.to;
        requestRender();
        return;
      }
      if (!drag && pressed.target && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 5) startDrag(event);
      if (drag) moveDrag(event);
      return;
    }
    if (pressed || ruler.on || event.pointerType === "touch") return;
    // The cursor shows what a press would do, one raycast a frame.
    if (!hover) {
      requestAnimationFrame(function () {
        if (destroyed || !hover || pressed || ruler.on) {
          hover = null;
          return;
        }
        const target = touchedBy(hover);
        const onBeam = !target && beamUnder(hover);
        hover = null;
        const button = onBeam || (target && (target.control === "power" || target.control === "shoot"));
        canvas.style.cursor = button ? "pointer" : target ? "grab" : "";
      });
    }
    hover = { clientX: event.clientX, clientY: event.clientY };
  }

  function onPointerUp(event) {
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    if (pressed.measuring) {
      pressed = null;
      controlsOn();
      return;
    }
    const target = pressed.target;
    const moved = Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y);
    pressed = null;
    if (drag) endDrag();
    else if (target && moved <= 5 && target.control !== "turn" && options.onPick) {
      options.onPick(target.id, { piece: target.piece === "box" ? "box" : "part", control: target.control });
    } else if (!target && moved <= 5 && event.button === 0 && !glide) {
      // A click on the empty table lets the chosen part go; on a beam, it
      // also reads the beam.
      const beam = beamUnder(event);
      if (options.onLetGo) options.onLetGo();
      if (beam && options.onBeam) options.onBeam(readBeam(pieces, beam), beam.point);
    }
    controlsOn();
  }

  function onPointerCancel(event) {
    if (!pressed || event.pointerId !== pressed.pointerId) return;
    pressed = null;
    if (drag) {
      drag.blocked = true;        // put back where it was
      endDrag();
    }
    controlsOn();
  }

  // The keyboard, on the canvas with a part chosen: the arrows move it one
  // hole (Shift: 1 mm) along the table's x and y, [ and ] turn it 5°
  // (counterclockwise, clockwise), Esc lets it go, Delete or Backspace
  // takes it off the table.
  function onKeyDown(event) {
    if (event.key === "Escape") {
      if (ruler.on) return;                   // page.js puts the ruler away
      if (selected && options.onLetGo) options.onLetGo();
      return;
    }
    // The next part on the table, or with Shift the one before.
    if (event.key === "Enter" && !drag) {
      event.preventDefault();
      if (options.onStep) options.onStep(event.shiftKey ? -1 : 1);
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && selected && !drag) {
      event.preventDefault();
      if (options.onRemove) options.onRemove(selected);
      return;
    }
    if (!selected || glide || drag || !pieceGroup(selected, selectedPiece)) return;
    const loose = offHoles(selected, selectedPiece);
    const step = event.shiftKey ? 0.001 : (loose ? BOX_STEP : TABLE.pitch);
    const moves = { ArrowLeft: [-step, 0, 0], ArrowRight: [step, 0, 0], ArrowUp: [0, step, 0], ArrowDown: [0, -step, 0], "[": [0, 0, TURN_STEP], "]": [0, 0, -TURN_STEP] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const place = placeOf(pieceGroup(selected, selectedPiece));
    const next = clampToArea({ x: place.x + move[0], y: place.y + move[1], angle: place.angle + move[2] }, area);
    if (!event.shiftKey && !loose && move[2] === 0) {
      next.x = onHole(next.x, TABLE.pitch);
      next.y = onHole(next.y, TABLE.pitch);
    }
    drag = { id: selected, piece: selectedPiece, start: placesOf(selected), blocked: false };
    moveTo(selected, selectedPiece, next);
    drag.blocked = blocked(selected);
    endDrag();
  }

  host.addEventListener("pointerdown", onPointerDown, true);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("keydown", onKeyDown);
  canvas.tabIndex = 0;

  // The red outline round the chosen piece: a rounded rectangle round its
  // whole footprint (a pill round a long laser, a circle round a small
  // part, a square round a sticky note), with its knob at the end its light
  // goes out (grey while it stands on another piece).
  function showMarker() {
    const group = selected ? pieceGroup(selected, selectedPiece) : null;
    marker.group.visible = !!group;
    if (!group) return;
    const f = group.userData.outline || group.userData.footprint;
    const cx = (f.minX + f.maxX) / 2;
    const cy = (f.minY + f.maxY) / 2;
    const hx = Math.max(RING.min, (f.maxX - f.minX) / 2 + RING.margin);
    const hy = Math.max(RING.min, (f.maxY - f.minY) / 2 + RING.margin);
    const key = [cx, cy, hx, hy, !!group.userData.flat].join(" ");
    if (marker.key !== key) {
      marker.ring.geometry.dispose();
      marker.ring.geometry = outlineGeometry(cx, cy, hx, hy, RING.width, group.userData.flat ? RING.margin : Infinity);
      marker.knob.position.set(cx + hx, 0, -cy);
      marker.key = key;
    }
    marker.group.position.set(group.position.x, 0.0006, group.position.z);
    marker.group.rotation.y = group.rotation.y;
    marker.material.color.set(drag && drag.blocked ? FINISHES.blocked : FINISHES.selection);
  }

  // ----- "Turn on" and "Shoot" labels -----
  // Over the button of each source (or ruby rod's lamp) that is off, a small red label (HTML,
  // css/playground.css) that turns it on too: so a visitor sees what to
  // press. Over the trigger of a photon source that is on and shot by
  // hand, one that sends a photon. Placed again after every frame.
  const tags = {};             // by part id: the label's element
  const TAG_WORDS = { power: options.powerLabel, shoot: options.shootLabel };

  function makeTag(id) {
    const tag = document.createElement("button");
    tag.type = "button";
    tag.hidden = true;
    tag.addEventListener("click", function () {
      if (options.onPick) options.onPick(id, { piece: "box", control: tag.getAttribute("data-control") });
    });
    host.appendChild(tag);
    tags[id] = tag;
    return tag;
  }

  function dropTag(id) {
    if (!tags[id]) return;
    if (tags[id].parentNode) tags[id].parentNode.removeChild(tags[id]);
    delete tags[id];
  }

  // What the label over a box is for now, and the button it points at:
  // { control, mesh }, or null for no label.
  function tagFor(boxGroup) {
    const handles = boxGroup.userData.handles || {};
    if (handles.cap && boxGroup.userData.on === false) return { control: "power", mesh: handles.cap.mesh };
    if (handles.trigger && boxGroup.userData.byHand) return { control: "shoot", mesh: handles.trigger };
    return null;
  }

  function placeTags() {
    Object.keys(tags).forEach(function (id) {
      if (!table.boxById[id]) dropTag(id);
    });
    Object.keys(table.boxById).forEach(function (id) {
      const boxGroup = table.boxById[id];
      const wanted = tagFor(boxGroup);
      if (!wanted || !TAG_WORDS[wanted.control]) {
        if (tags[id]) tags[id].hidden = true;
        return;
      }
      const tag = tags[id] || makeTag(id);
      if (tag.getAttribute("data-control") !== wanted.control) {
        tag.setAttribute("data-control", wanted.control);
        tag.className = "playground-power" + (wanted.control === "shoot" ? " playground-power--shoot" : "");
        tag.textContent = TAG_WORDS[wanted.control];
      }
      const point = wanted.mesh.getWorldPosition(new THREE.Vector3());
      point.y += TAG_LIFT;
      point.project(camera);
      const seen = !glide && point.z < 1 &&
        Math.abs(point.x) < 1 && Math.abs(point.y) < 1;
      tag.hidden = !seen;
      if (!seen) return;
      tag.style.left = ((point.x + 1) / 2 * width) + "px";
      tag.style.top = ((1 - point.y) / 2 * height) + "px";
    });
  }

  // ----- The label on a beam -----

  function pin(element, point) {
    if (pinned) {
      pinned.element.hidden = true;
      if (pinned.dot.parentNode) pinned.dot.parentNode.removeChild(pinned.dot);
      pinned = null;
    }
    if (!element) return;
    const dot = document.createElement("span");
    dot.className = "playground-beam-dot";
    host.appendChild(dot);
    pinned = { element: element, dot: dot, point: new THREE.Vector3(point.x, BEAM_HEIGHT, -point.y) };
    placePinned();
  }

  // Above its point, or below it near the board's top, and always whole on
  // the board; away while the view glides or the point is out of it.
  function placePinned() {
    if (!pinned) return;
    const at = pinned.point.clone().project(camera);
    const seen = !glide && at.z < 1 && Math.abs(at.x) < 1 && Math.abs(at.y) < 1;
    pinned.element.hidden = !seen;
    pinned.dot.hidden = !seen;
    if (!seen) return;
    const x = (at.x + 1) / 2 * width;
    const y = (1 - at.y) / 2 * height;
    const wide = pinned.element.offsetWidth;
    const tall = pinned.element.offsetHeight;
    const left = Math.max(PIN.edge, Math.min(width - wide - PIN.edge, x - wide / 2));
    const above = y - PIN.gap - tall;
    pinned.element.style.left = left + "px";
    pinned.element.style.top = (above >= PIN.edge ? above : y + PIN.gap) + "px";
    pinned.dot.style.left = x + "px";
    pinned.dot.style.top = y + "px";
  }

  function select(id, piece) {
    selected = id || null;
    selectedPiece = piece === "box" && selected && table.boxById[selected] ? "box" : "part";
    showMarker();
    requestRender();
  }

  // A part put somewhere by the page (the card's "Turned" row).
  // piece "box": the part's box (turned from the card while it is chosen).
  function movePart(id, place, piece) {
    if (destroyed || !table.byId[id]) return;
    moveTo(id, piece === "box" ? "box" : "part", place);
    requestRender();
  }

  // ----- The parts on the table -----

  // Each part's own pictures and displays (textures, materials, planes),
  // freed with the table.
  function clearTable() {
    scene.remove(table.group);
    disposePart(table.group);
    table.extras.forEach(function (thing) { thing.dispose(); });
    table = emptyTable();
    scene.add(table.group);
  }

  // Each piece stands at its place on the table: (x, y) → three's (x, 0, −y).
  function stand(group, place) {
    group.position.set(place.x, 0, -place.y);
    group.rotation.y = place.angle || 0;
    group.updateMatrixWorld(true);
  }

  // A cable's ends on the table (scene frame), from its part's and box's places.
  function cableEnds(id) {
    const group = table.byId[id];
    const boxGroup = table.boxById[id];
    const satellite = SATELLITES[group.userData.kind];
    const end = function (holder, where) {
      return {
        at: holder.localToWorld(new THREE.Vector3().fromArray(where.at)).toArray(),
        dir: new THREE.Vector3().fromArray(where.dir).transformDirection(holder.matrixWorld).toArray()
      };
    };
    return { from: end(group, satellite.part), to: end(boxGroup, satellite.box) };
  }

  // The side a cable first bows to: away from where its part's light goes.
  function firstSide(id) {
    const ends = cableEnds(id);
    const ahead = new THREE.Vector3(1, 0, 0).transformDirection(table.byId[id].matrixWorld).toArray();
    return sideOf(ends.from.at, ends.to.at, ahead);
  }

  // The cable from a part to its box, laid again whenever either moves
  // (place.js cablePath; the old tube freed).
  function layCable(id) {
    const group = table.byId[id];
    const boxGroup = table.boxById[id];
    const cable = table.cableById[id];
    if (!group || !boxGroup || !cable) return;
    const satellite = SATELLITES[group.userData.kind];
    const ends = cableEnds(id);
    const from = ends.from;
    const to = ends.to;
    const points = cablePath({
      from: from.at, fromDir: from.dir, to: to.at, toDir: to.dir, toLead: SOCKET_LEAD,
      length: satellite.length, radius: satellite.radius, side: cable.side,
      over: [{ place: placeOf(boxGroup), footprint: boxGroup.userData.footprint, top: satellite.top }]
    });
    const curve = new THREE.CatmullRomCurve3(points.map(function (point) { return new THREE.Vector3().fromArray(point); }));
    const geometry = new THREE.TubeGeometry(curve, 96, satellite.radius, 8, false);
    if (cable.mesh) {
      cable.mesh.geometry.dispose();
      cable.mesh.geometry = geometry;
      return;
    }
    cable.mesh = new THREE.Mesh(geometry, kit[satellite.jacket]);
    cable.mesh.userData.partId = id;
    cable.mesh.userData.piece = "cable";
    table.group.add(cable.mesh);
  }

  // What a box's labels need to know: is its source on, is it shot by hand?
  function noteButtons(boxGroup, settings, page) {
    boxGroup.userData.on = !(settings && settings.on === false);
    if (page) boxGroup.userData.byHand = page.auto === false;
  }

  // One part on the table, with its box and the cable between them.
  function addPiece(part) {
    const group = buildPart(part.kind, kit);
    group.userData.kind = part.kind;
    group.traverse(function (object) { object.userData.partId = part.id; });
    showSettings(group, part.kind, part.settings);
    if (group.userData.flat) writeNote(group, part.page);
    measurePart(group);
    stand(group, part);
    table.group.add(group);
    table.byId[part.id] = group;
    if (!part.box || !SATELLITES[part.kind]) return;
    const boxGroup = buildBox(part.kind, kit);
    boxGroup.userData.kind = part.kind;
    boxGroup.userData.footprint = measureFootprint(boxGroup, 0);
    boxGroup.traverse(function (object) {
      object.userData.partId = part.id;
      object.userData.piece = "box";
    });
    stand(boxGroup, part.box);
    showSettings(boxGroup, part.kind, part.settings);
    noteButtons(boxGroup, part.settings, part.page);
    table.group.add(boxGroup);
    table.boxById[part.id] = boxGroup;
    table.cableById[part.id] = { mesh: null, side: firstSide(part.id) };
    layCable(part.id);
  }

  function setTable(parts) {
    if (destroyed) return;
    clearTable();
    dropPhotons();
    ruler.from = null;                        // it measured the table before
    ruler.to = null;
    Object.keys(bulbs).forEach(function (id) { delete bulbs[id]; });
    parts.forEach(addPiece);
    light.show([]);
    select(selected, selectedPiece);
  }

  function addPart(part) {
    if (destroyed || table.byId[part.id]) return;
    addPiece(part);
    requestRender();
  }

  // A screen's picture or a box's display, freed.
  function dropExtra(group, key) {
    const extra = group.userData[key];
    if (!extra) return;
    if (extra.mesh) group.remove(extra.mesh);
    extra.dispose();
    table.extras = table.extras.filter(function (other) { return other !== extra; });
    delete group.userData[key];
  }

  // A part off the table: its model, box and cable, and its picture or display.
  function removePart(id) {
    if (destroyed || !table.byId[id]) return;
    const cable = table.cableById[id];
    [table.byId[id], table.boxById[id], cable && cable.mesh].forEach(function (thing) {
      if (!thing) return;
      table.group.remove(thing);
      disposePart(thing);
      dropExtra(thing, "picture");
      dropExtra(thing, "display");
      dropExtra(thing, "writing");
    });
    delete table.byId[id];
    delete table.boxById[id];
    delete table.cableById[id];
    delete bulbs[id];
    if (selected === id) select(null);
    requestRender();
  }

  // ----- Where a new part may go (stage P9) -----

  // A kind's footprints, its part's and its box's: from one on the table,
  // or measured once from a model built for it.
  function footprintsOf(kind) {
    if (footprints[kind]) return footprints[kind];
    const group = buildPart(kind, kit);
    const prints = { part: measureFootprint(group, BASE_TOP), outline: measureFootprint(group, 0), flat: group.userData.flat, box: null };
    disposePart(group);
    if (SATELLITES[kind]) {
      const boxGroup = buildBox(kind, kit);
      prints.box = measureFootprint(boxGroup, 0);
      disposePart(boxGroup);
    }
    footprints[kind] = prints;
    return prints;
  }

  // A new part's place and its box's (beside it, inside the area).
  // A new mirror is put down at 45°, its face to light coming along +x
  // (the way every new source points): at 0° that light met its back.
  const START_ANGLE = {
    mirror: 3 * Math.PI / 4, stageMirror: 3 * Math.PI / 4, partMirror: 3 * Math.PI / 4, dichroic: 3 * Math.PI / 4,
    oneWayMirror: 3 * Math.PI / 4, curvedMirror: 3 * Math.PI / 4
  };

  function turnedFor(kind, place) {
    return Object.assign({}, place, { angle: START_ANGLE[kind] || 0 });
  }

  function withBox(kind, place) {
    const satellite = SATELLITES[kind];
    const box = satellite ? clampToArea(besidePart(place, satellite.offset), area) : null;
    return { x: place.x, y: place.y, angle: place.angle, box: box };
  }

  // Would a new part of this kind (and its box) stand clear of everything?
  // prints: its footprints, when they are not a new one's (a wider lens).
  function fits(kind, place, prints) {
    prints = prints || footprintsOf(kind);
    const spot = withBox(kind, place);
    const mine = [Object.assign({ footprint: prints.part, outline: prints.outline, flat: prints.flat }, place)];
    if (spot.box) mine.push(Object.assign({ footprint: prints.box }, spot.box));
    if (mine.length === 2 && clash(mine[0], mine[1])) return false;
    const others = [];
    Object.keys(table.byId).forEach(function (id) {
      [table.byId[id], table.boxById[id]].forEach(function (group) {
        if (group) others.push(piece(group));
      });
    });
    return !mine.some(function (a) {
      return others.some(function (b) { return clash(a, b); });
    });
  }

  // The point of the table in the middle of what is in sight; on a phone
  // that is above the new part's card, which opens along the bottom.
  function middleInSight() {
    const covered = options.covered ? options.covered(true) : { top: 0, bottom: 0 };
    const box = canvas.getBoundingClientRect();
    return tablePointAt({
      clientX: box.left + box.width / 2,
      clientY: box.top + (covered.top + box.height - covered.bottom) / 2
    });
  }

  function freeSpot(kind) {
    if (destroyed) return null;
    const target = (camera === orthographic ? topControls : angledControls).target;
    const middle = middleInSight() || { x: target.x, y: -target.z };
    const place = freeHoleNear(middle, TABLE.pitch, area, function (one) { return fits(kind, turnedFor(kind, one)); });
    return place ? withBox(kind, turnedFor(kind, place)) : null;
  }

  // The nearest place to a part on the table where another just like it has
  // room, turned the same way: { x, y, angle, box }, or null.
  function freeSpotBeside(id) {
    const group = table.byId[id];
    if (destroyed || !group) return null;
    const kind = group.userData.kind;
    const boxGroup = table.boxById[id];
    // flat: clear of the other parts' base plates too (clash), so the copy
    // stands apart and is not taken for the same part.
    const prints = {
      part: group.userData.footprint, outline: group.userData.outline, flat: true,
      box: boxGroup ? boxGroup.userData.footprint : null
    };
    const from = placeOf(group);
    const turned = function (place) { return { x: place.x, y: place.y, angle: from.angle }; };
    const place = freeHoleNear(from, TABLE.pitch, area, function (one) { return fits(kind, turned(one), prints); });
    return place ? withBox(kind, turned(place)) : null;
  }

  function hideGhost() {
    if (!ghostPart || !ghostPart.group.visible) return;
    ghostPart.group.visible = false;
    requestRender();
  }

  // A see-through part under the pointer (a tile dragged onto the board):
  // red where it may go, grey where it would stand on another piece.
  function ghost(kind, pointer) {
    if (destroyed) return null;
    const box = canvas.getBoundingClientRect();
    const over = pointer && pointer.clientX >= box.left && pointer.clientX <= box.right &&
      pointer.clientY >= box.top && pointer.clientY <= box.bottom;
    const point = kind && over && !glide ? tablePointAt(pointer) : null;
    if (!point) {
      hideGhost();
      return null;
    }
    if (!ghostPart || ghostPart.kind !== kind) {
      if (ghostPart) {
        scene.remove(ghostPart.group);
        disposePart(ghostPart.group);
      }
      const group = buildPart(kind, kit);
      group.traverse(function (object) {
        if (object.isMesh) object.material = ghostLook;
        if (object.userData.shade) object.visible = false;      // a note's shadow
      });
      ghostPart = { kind: kind, group: group };
      scene.add(group);
    }
    const near = clampToArea({ x: point.x, y: point.y, angle: 0 }, area);
    const place = turnedFor(kind, { x: onHole(near.x, TABLE.pitch), y: onHole(near.y, TABLE.pitch) });
    const free = fits(kind, place);
    stand(ghostPart.group, place);
    ghostPart.group.visible = true;
    ghostLook.color.set(free ? FINISHES.selection : FINISHES.blocked);
    requestRender();
    return { place: withBox(kind, place), free: free };
  }

  // page: the settings the page keeps, not the engine (a photon source's auto).
  function updatePart(id, settings, page) {
    const group = table.byId[id];
    if (!group) return;
    if (group.userData.flat) {
      if (writeNote(group, page)) {
        measurePart(group);
        showMarker();
      }
      requestRender();
      return;
    }
    if (showSettings(group, group.userData.kind, settings)) {
      dropExtra(group, "picture");      // a screen's picture had the old size: the next showLight draws it
      measurePart(group);
      showMarker();             // the red outline round its new size
    }
    if (table.boxById[id]) {
      showSettings(table.boxById[id], group.userData.kind, settings);
      noteButtons(table.boxById[id], settings, page);
    }
    requestRender();
  }

  // A note's size, paper and writing (note.js). True if its size
  // changed.
  function writeNote(group, page) {
    const resized = shapeNote(group, page);
    if (resized) dropExtra(group, "writing");       // its picture had the old size
    let writing = group.userData.writing;
    if (!writing) {
      const canvas = document.createElement("canvas");
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const look = paperMaterial({ map: texture });
      writing = { canvas: canvas, texture: texture, dispose: function () { texture.dispose(); look.dispose(); } };
      group.userData.writing = writing;
      group.userData.handles.paper.material = look;
      table.extras.push(writing);
    }
    const text = options.noteText ? options.noteText(page) : page.text;
    const note = Object.assign({}, page, { kind: group.userData.kind, text: text });
    writing.said = note;
    paintNote(writing.canvas, note);
    writing.texture.needsUpdate = true;
    // Its letters may still be on their way: written again once they are here.
    const letters = lettersFor(text || "");
    if (letters) {
      letters.then(function () {
        if (group.userData.writing !== writing || writing.said !== note) return;
        paintNote(writing.canvas, note);
        writing.texture.needsUpdate = true;
        requestRender();
      }).catch(function () {});          // no font: the browser's own letters stay
    }
    return resized;
  }

  // A screen's picture: a quad over each face of its card, its texture
  // the page's canvas. Made again only when the card or the canvas has
  // changed its size (updatePart drops it).
  function screenPicture(group, canvas) {
    const old = group.userData.picture;
    if (old && old.canvas === canvas) {
      old.texture.needsUpdate = true;
      return;
    }
    dropExtra(group, "picture");
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const look = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    // The face's X runs along w (the model's −z), Z up; a hair off the card.
    const card = group.userData.handles.card.userData.card;
    const x = SCREEN_HALF_THICKNESS + 0.0002;
    const w = card.width / 2;
    const bottom = BEAM_HEIGHT - card.height / 2;
    const top = BEAM_HEIGHT + card.height / 2;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      -x, bottom, w, -x, bottom, -w, -x, top, -w, -x, top, w,
      x, bottom, w, x, bottom, -w, x, top, -w, x, top, w
    ], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const meshPicture = new THREE.Mesh(geometry, look);
    meshPicture.renderOrder = 5;
    const picture = {
      canvas: canvas, mesh: meshPicture, texture: texture,
      dispose: function () { texture.dispose(); look.dispose(); geometry.dispose(); }
    };
    group.userData.picture = picture;
    group.add(meshPicture);
    table.extras.push(picture);
  }

  // The display on a box (the meter's console, the camera's monitor): a
  // canvas shown on its top face, filtered for slanted views.
  function displayOn(group, canvas) {
    const face = group.userData.handles.display;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const look = new THREE.MeshBasicMaterial({ map: texture });
    // On the top face only (a box's faces: +x, −x, +y, −y, +z, −z); its
    // thin sides keep the display's plain glass.
    const plain = face.material;
    face.material = [plain, plain, look, plain, plain, plain];
    const display = { canvas: canvas, texture: texture, text: null, dispose: function () { texture.dispose(); look.dispose(); } };
    group.userData.display = display;
    table.extras.push(display);
    return display;
  }

  // The meter's reading, drawn large (1024 × 880, the display's 7 × 6 cm)
  // so it stays sharp close up.
  function meterDisplay(group, text) {
    let display = group.userData.display;
    if (!display) {
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = 880;
      display = displayOn(group, canvas);
    }
    if (display.text === text) return;
    display.text = text;
    paintMeter(display.canvas, text);
    display.texture.needsUpdate = true;
  }

  // The camera's picture on its monitor, the spectrometer's on its box: the
  // page's canvas, always one size.
  function monitorPicture(group, canvas) {
    const display = group.userData.display || displayOn(group, canvas);
    display.texture.needsUpdate = true;
  }

  // New dots on a photon camera's monitor, between two traces.
  function showPicture(id, canvas) {
    const monitor = destroyed ? null : table.boxById[id];
    if (!monitor) return;
    monitorPicture(monitor, canvas);
    requestRender();
  }

  function showLight(seen) {
    if (destroyed) return;
    const screens = {};
    Object.keys(table.byId).forEach(function (id) { if (table.byId[id].userData.kind === "screen") screens[id] = true; });
    pieces = light.show(seen.segments || [], seen.pumps, screens);
    arrows.show(polarization ? pieces : []);
    (seen.screens || []).forEach(function (one) {
      const group = table.byId[one.id];
      if (group) screenPicture(group, one.canvas);
    });
    (seen.meters || []).forEach(function (one) {
      const holder = table.boxById[one.id];            // the reading is on the meter's console
      if (holder) meterDisplay(holder, one.text);
    });
    (seen.cameras || []).forEach(function (one) {
      const monitor = table.boxById[one.id];
      if (monitor) monitorPicture(monitor, one.canvas);
    });
    (seen.rods || []).forEach(function (one) {
      const rod = table.byId[one.id];
      if (rod) showGlow(rod, one.lit);
    });
    (seen.counters || []).forEach(function (one) {
      if (!bulbs[one.id]) bulbs[one.id] = { steady: false, until: 0 };
      bulbs[one.id].steady = !!one.lit;
    });
    requestRender();
  }

  // ----- The ruler (page.js's button) -----
  //
  // While it is out, a press on the board and a drag measures along the
  // table, from place to place: an end goes to the middle of a part it is on
  // or near (where its light meets it or starts), or to a hole near it
  // (place.js rulerCatch); with Shift, exactly where the pointer is. Parts
  // are then not chosen or dragged. The line and its number are HTML over
  // the canvas, placed after every frame; the line stays until the next
  // press, a new table, or the ruler is put away.
  function setRuler(on) {
    ruler.on = !!on;
    ruler.from = null;
    ruler.to = null;
    canvas.style.cursor = on ? "crosshair" : "";
    requestRender();
  }

  function rulerPointAt(event) {
    const point = tablePointAt(event);
    if (!point) return null;
    const inside = clampToArea(point, area);
    if (event.shiftKey) return { x: onStep(inside.x, 1e-4), y: onStep(inside.y, 1e-4) };
    const touched = touchedBy(event);
    if (touched && touched.piece !== "box" && !table.byId[touched.id].userData.flat) return placeOf(table.byId[touched.id]);
    const middles = Object.keys(table.byId).filter(function (id) {
      return !table.byId[id].userData.flat;
    }).map(function (id) { return placeOf(table.byId[id]); });
    return rulerCatch(inside, middles, TABLE.pitch);
  }

  function makeRuler() {
    const element = document.createElement("div");
    element.className = "playground-ruler";
    element.hidden = true;
    const line = document.createElement("div");
    line.className = "playground-ruler__line";
    const text = document.createElement("span");
    text.className = "playground-ruler__text playground-new";
    element.appendChild(line);
    element.appendChild(text);
    host.appendChild(element);
    return { on: false, from: null, to: null, element: element, line: line, text: text };
  }

  function placeRuler() {
    const found = ruler.from && ruler.to ? measured(ruler.from, ruler.to) : null;
    const ends = found && found.distance > 1e-6 && !glide ? [ruler.from, ruler.to].map(function (end) {
      return new THREE.Vector3(end.x, 0, -end.y).project(camera);
    }) : [];
    ruler.element.hidden = ends.length === 0 || ends.some(function (end) { return end.z >= 1; });   // behind the viewer
    if (ruler.element.hidden) return;
    const x = ends.map(function (end) { return (end.x + 1) / 2 * width; });
    const y = ends.map(function (end) { return (1 - end.y) / 2 * height; });
    ruler.line.style.left = x[0] + "px";
    ruler.line.style.top = y[0] + "px";
    ruler.line.style.width = Math.hypot(x[1] - x[0], y[1] - y[0]) + "px";
    ruler.line.style.transform = "rotate(" + Math.atan2(y[1] - y[0], x[1] - x[0]) + "rad)";
    ruler.text.textContent = options.rulerText(found.distance, found.angle);
    ruler.text.style.left = (x[0] + x[1]) / 2 + "px";
    ruler.text.style.top = (y[0] + y[1]) / 2 + "px";
  }

  // ----- A picture to keep -----

  // The table as it is seen now, as a PNG (a promise of a Blob, null if the
  // browser cannot): without the page's buttons and labels, which are HTML,
  // and without the chosen part's ring. Twice as fine as the screen's own
  // pixels where those are coarse. The canvas does not keep its picture
  // after a frame, so it is drawn and read in one go, then drawn again as
  // it was before the screen shows it.
  function picture() {
    const ratio = renderer.getPixelRatio();
    marker.group.visible = false;
    if (ratio < PICTURE_RATIO) renderer.setPixelRatio(PICTURE_RATIO);
    renderer.render(scene, camera);
    const made = new Promise(function (resolve) { canvas.toBlob(resolve, "image/png"); });
    if (ratio < PICTURE_RATIO) renderer.setPixelRatio(ratio);
    showMarker();
    renderer.render(scene, camera);
    return made;
  }

  function setPolarization(on) {
    if (destroyed) return;
    polarization = !!on;
    arrows.show(polarization ? pieces : []);
    requestRender();
  }

  // ----- The room's lights -----

  // 0: on, as the table always looked; 1: off. Only a little bluish light is
  // left then, enough to work by.
  function dimRoom(amount) {
    darkness = amount;
    const mix = function (key) { return LIT[key] + (UNLIT[key] - LIT[key]) * amount; };
    const blend = function (colour, key) { colour.set(LIT[key]).lerp(new THREE.Color(UNLIT[key]), amount); };
    soft.intensity = mix("soft");
    ceiling.intensity = mix("lamp");
    scene.environmentIntensity = mix("reflections");
    blend(soft.color, "light");
    blend(soft.groundColor, "below");
    blend(ceiling.color, "light");
    blend(scene.background, "room");
    blend(kit.card.color, "card");
    if (scene.fog) scene.fog.color.copy(scene.background);
    if (!glide) placeFog(1);               // a glide sets its own, each frame
    light.setDark(amount);
    arrows.setDark(amount);
  }

  function moveDimming(time) {
    const k = Math.min(1, (time - dimming.start) / (FADE_SECONDS * 1000));
    dimRoom(dimming.from + (dimming.to - dimming.from) * k * k * (3 - 2 * k));
    if (k >= 1) dimming = null;
  }

  function setDark(on) {
    if (destroyed) return;
    const to = on ? 1 : 0;
    if (reducedMotion) dimRoom(to);
    else dimming = { from: darkness, to: to, start: performance.now() };
    requestRender();
  }

  // ----- Start -----

  dimRoom(options.dark ? 1 : 0);
  setRuler(options.ruler);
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
    host.removeEventListener("pointerdown", onPointerDown, true);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("keydown", onKeyDown);
    angledControls.dispose();
    topControls.dispose();
    clearTable();
    dropPhotons();
    photonLooks.forEach(function (look) { look.texture.dispose(); look.material.dispose(); });
    light.dispose();
    scene.remove(light.group);
    arrows.dispose();
    scene.remove(arrows.group);
    pin(null);
    if (ruler.element.parentNode) ruler.element.parentNode.removeChild(ruler.element);
    disposeKit(kit);
    ghostLook.dispose();
    scene.traverse(function (object) {
      if (object.geometry) object.geometry.dispose();
      if (object.material) {
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(function (material) { material.dispose(); });
      }
    });
    brush.dispose();
    environment.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    Object.keys(tags).forEach(dropTag);
    live -= 1;
  }

  return {
    setView: setView, setTable: setTable, frameTable: frameTable, addPart: addPart, removePart: removePart, updatePart: updatePart,
    movePart: movePart, freeSpot: freeSpot, freeSpotBeside: freeSpotBeside, ghost: ghost, showLight: showLight, showPicture: showPicture, sendPhoton: sendPhoton, flash: flash,
    select: select, setPolarization: setPolarization, setDark: setDark, setRuler: setRuler, picture: picture, pin: pin, destroy: destroy, canvas: canvas
  };
}

function emptyTable() {
  // byId: each part's group; boxById: its box, if it has one; cableById:
  // { mesh, side } of the cable between them; extras: pictures and displays.
  return { group: new THREE.Group(), byId: {}, boxById: {}, cableById: {}, extras: [] };
}

// The red outline round the chosen piece and its knob for turning (one
// material, grey while the piece stands on another).
function makeMarker() {
  const material = new THREE.MeshBasicMaterial({ color: FINISHES.selection });
  const ring = new THREE.Mesh(new THREE.BufferGeometry(), material);
  const knob = new THREE.Mesh(new THREE.CircleGeometry(RING.knob, 32).rotateX(-Math.PI / 2), material);
  const group = new THREE.Group();
  group.add(ring);
  group.add(knob);
  group.visible = false;
  return { group: group, ring: ring, knob: knob, material: material, key: "" };
}

// A flat outline on the table (y = 0, in a piece's own frame: x along it,
// y to its left, three's −z): a rounded rectangle round (cx, cy) with half
// sizes hx, hy, `width` wide, its corners as round as `corner` (m) or, if
// that is more than there is room for, as the shorter side allows.
function outlineGeometry(cx, cy, hx, hy, width, corner) {
  const round = function (path, grow) {
    const ax = hx + grow;
    const ay = hy + grow;
    const r = Math.min(ax, ay, corner + grow);
    path.moveTo(cx + ax, cy - ay + r);
    path.lineTo(cx + ax, cy + ay - r);
    path.absarc(cx + ax - r, cy + ay - r, r, 0, Math.PI / 2, false);
    path.lineTo(cx - ax + r, cy + ay);
    path.absarc(cx - ax + r, cy + ay - r, r, Math.PI / 2, Math.PI, false);
    path.lineTo(cx - ax, cy - ay + r);
    path.absarc(cx - ax + r, cy - ay + r, r, Math.PI, 1.5 * Math.PI, false);
    path.lineTo(cx + ax - r, cy - ay);
    path.absarc(cx + ax - r, cy - ay + r, r, 1.5 * Math.PI, 2 * Math.PI, false);
    return path;
  };
  const shape = round(new THREE.Shape(), width / 2);
  shape.holes.push(round(new THREE.Path(), -width / 2));
  return new THREE.ShapeGeometry(shape, 24).rotateX(-Math.PI / 2);
}

// The area a piece may be put in: the whole table top (the engine's
// setups.LIGHT_BOUNDS, from the page), less a margin.
function insideArea(bounds) {
  const b = bounds || { xMin: -WORK.length / 2, xMax: WORK.length / 2, yMin: -WORK.width / 2, yMax: WORK.width / 2 };
  return { xMin: b.xMin + AREA_MARGIN, xMax: b.xMax - AREA_MARGIN, yMin: b.yMin + AREA_MARGIN, yMax: b.yMax - AREA_MARGIN };
}

// What a piece covers on the table, in its own frame (x along it, y to its
// left), measured once from its model standing at the middle: a part's
// meshes that rise above its base plate (so parts may stand closer than
// their bases' length, as posts on the holes do), a box's whole body; less
// a millimetre, so pieces may touch.
const BASE_TOP = 0.015;

// A part's footprint (what it stands on, for the overlaps) and outline
// (all of it, for the red ring), in its own frame: measured where it
// stands, with its place taken off for a moment.
function measurePart(group) {
  const position = group.position.clone();
  const turn = group.rotation.y;
  const parent = group.parent;
  if (parent) parent.remove(group);
  group.position.set(0, 0, 0);
  group.rotation.y = 0;
  group.userData.footprint = measureFootprint(group, group.userData.flat ? 0 : BASE_TOP);
  group.userData.outline = measureFootprint(group, 0);
  group.position.copy(position);
  group.rotation.y = turn;
  if (parent) parent.add(group);
  group.updateMatrixWorld(true);
}

function measureFootprint(group, above) {
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  const piece = new THREE.Box3();
  group.traverse(function (object) {
    if (!object.isMesh || object.userData.shade) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    piece.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
    if (piece.max.y > above) bounds.union(piece);
  });
  if (bounds.isEmpty()) return { minX: -0.01, maxX: 0.01, minY: -0.01, maxY: 0.01 };
  return { minX: bounds.min.x + 0.001, maxX: bounds.max.x - 0.001, minY: -bounds.max.z + 0.001, maxY: -bounds.min.z - 0.001 };
}

// ----- The drawer's pictures -----

// One small picture of each part, seen from the front and a little above,
// on a clear background. Made with one renderer of its own, freed at once.
const PICTURE_TURN = -0.9;      // rad: the part turned so its face and side both show

const FLAT_TURN = -0.2;

// The notes in the drawer have something written on them, the same in every language.
const SAMPLES = Object.freeze({
  note: { text: "E=hν" },
  notePage: { text: "c = λν" },
  noteTape: { text: "λ=h/p" },
  noteArrow: { text: "HeNe", colour: "pink" }
});

function sampleNote(group, kind) {
  const canvas = document.createElement("canvas");
  paintNote(canvas, Object.assign({ kind: kind }, SAMPLES[kind]));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const look = paperMaterial({ map: texture });
  group.userData.handles.paper.material = look;
  return { dispose: function () { texture.dispose(); look.dispose(); } };
}

export function makePictures(tiles, size) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = environment;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 2.0));
  const light = new THREE.DirectionalLight(0xffffff, 1.0);
  light.position.set(1, 2, 1.5);
  scene.add(light);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  const kit = createKit();
  const pictures = {};
  try {
    tiles.forEach(function (tile) {
      const part = buildPart(tile.kind, kit);
      if (tile.settings) showSettings(part, tile.kind, tile.settings);
      // The slit, the double slit and the pinhole differ only in their
      // opening, too small to see in so small a picture: drawn larger there.
      const handles = part.userData.handles || {};
      if (handles.slitLine) {
        handles.slitLine.scale.set(1, 1.6, 1.8);
        handles.pinholeDot.scale.set(1, 3, 3);
        handles.slitPair.scale.set(1, 1.6, 1.8);
        handles.slitPair.children.forEach(function (one, i) { one.position.z = (i - 0.5) * 0.002; });
      }
      const flat = !!part.userData.flat;           // a note: seen from above, with a word on it
      const writing = flat ? sampleNote(part, tile.kind) : null;
      // fromFront: seen as the light meets it, so that its letter can be read.
      part.rotation.y = flat ? FLAT_TURN : PICTURE_TURN + (part.userData.fromFront ? Math.PI : 0);
      scene.add(part);
      // Framed on the optic and its mount: the post and base below are
      // the same on every part, so only their top shows.
      const bounds = new THREE.Box3().setFromObject(part);
      if (!flat) bounds.min.y = Math.max(bounds.min.y, BEAM_HEIGHT - 0.045);
      const middle = bounds.getCenter(new THREE.Vector3());
      const extent = bounds.getSize(new THREE.Vector3());
      const radius = 0.5 * Math.max(extent.x, extent.y, extent.z) * (flat ? 0.95 : 1.25);
      const distance = radius / Math.tan(THREE.MathUtils.degToRad(15));
      camera.position.copy(middle).add(new THREE.Vector3(0.15, flat ? 1.3 : 0.25, 1).normalize().multiplyScalar(distance));
      camera.lookAt(middle);
      renderer.render(scene, camera);
      pictures[tile.id] = renderer.domElement.toDataURL("image/png");
      scene.remove(part);
      disposePart(part);
      if (writing) writing.dispose();
    });
  } finally {
    disposeKit(kit);
    environment.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return pictures;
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
