/* No two surfaces of a 3D model at the same depth, one over the other: the
   graphics card cannot tell which is in front and draws a flickering star or
   stripes (the owner saw it on the entangled photon source, 2027-01-02). Rays
   are sent at every part and its box from six sides; where the first two
   surfaces a ray meets are nearer to each other than NEAR and of different
   materials, they fight. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./part-checks.js");

const NEAR = 2e-5;             // m
const STEP = 1.9e-3;           // m between two rays
const ENOUGH = 3;              // rays: fewer is an edge met by chance

function fights(THREE, group) {
  group.updateMatrixWorld(true);
  const meshes = [];
  const shows = (one) => { for (let up = one; up; up = up.parent) if (!up.visible) return false; return true; };
  group.traverse((one) => { if (one.isMesh && shows(one)) meshes.push({ mesh: one, box: new THREE.Box3().setFromObject(one) }); });
  const whole = new THREE.Box3().setFromObject(group);
  const caster = new THREE.Raycaster();
  const found = {};
  const axes = ["x", "y", "z"];
  axes.forEach((axis, a) => {
    const [u, v] = axes.filter((one) => one !== axis);
    for (let p = whole.min[u] + 0.31e-3; p < whole.max[u]; p += STEP) {
      for (let q = whole.min[v] + 0.37e-3; q < whole.max[v]; q += STEP) {
        const near = meshes.filter(({ box }) => box.min[u] <= p && box.max[u] >= p && box.min[v] <= q && box.max[v] >= q).map((one) => one.mesh);
        if (near.length < 2) continue;
        for (const way of [1, -1]) {
          const from = new THREE.Vector3();
          from[u] = p;
          from[v] = q;
          from[axis] = way > 0 ? whole.min[axis] - 0.1 : whole.max[axis] + 0.1;
          const dir = new THREE.Vector3().setComponent(a, way);
          caster.set(from, dir);
          const hits = caster.intersectObjects(near, false);
          if (hits.length < 2 || hits[1].distance - hits[0].distance > NEAR) continue;
          if (hits[0].object.material === hits[1].object.material) continue;
          const key = (way > 0 ? "+" : "-") + axis + " at " + hits[0].point[axis].toFixed(4) + " m";
          found[key] = (found[key] || 0) + 1;
        }
      }
    }
  });
  return Object.keys(found).filter((key) => found[key] >= ENOUGH).map((key) => key + ": " + found[key] + " rays");
}

test("no two surfaces of a model lie at the same depth", async () => {
  const { THREE, models, kit } = await load();
  const problems = [];
  models.PART_IDS.forEach((id) => {
    fights(THREE, models.buildPart(id, kit)).forEach((one) => problems.push(id + " " + one));
    if (models.SATELLITES[id]) fights(THREE, models.buildBox(id, kit)).forEach((one) => problems.push(id + "'s box " + one));
  });
  assert.deepEqual(problems, []);
});
