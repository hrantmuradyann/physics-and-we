# three.js (vendored)

The 3D library the optics playground (`?view=playground`, `js/playground/`) draws
its table and parts with. Not written for this site: do not edit these files.

- Version: **0.188.0**, from the npm registry tarball
  https://registry.npmjs.org/three/-/three-0.188.0.tgz
  (sha512 `GaivmqgAanchd5Jcw3qV2BY6HwWjkJsYDIuG7MHFNAiVFqrJJjgUtZR+wfCNNIfoWb7pFGcI5nywzfeyvCamYg==`,
  the registry's own integrity value), downloaded 2026-12-30 with the owner's permission.
  No npm install: the files were copied out of the tarball by hand.
- Kept:
  - `three.module.js` and `three.core.js` (from `build/`; this version ships no minified copies);
  - `addons/OrbitControls.js` and `addons/RoomEnvironment.js` (from `examples/jsm/`).
- sha256 of the kept files:
  - `three.core.js` d1b39908842386771ba74ea324af1e0e9778f9c3667a95fb2e4bef07038519a7
  - `three.module.js` 39285d39d35cc2200d6f702a4ecdd72289ee905fdc47efee823b3b254221e25d
  - `addons/OrbitControls.js` 8801a6fbfe0775849c8f2abb0708c102517168520a777ee91c7770d8fa03de01
  - `addons/RoomEnvironment.js` e44bf6e0fcf425225219489c421210da35231931e3b829dfcf6f1d5851595389
- The addons import from `'three'`: the import map in `index.html` points that name here.
- Licence: MIT, see `LICENSE` (from the same tarball).

To update: download a newer tarball the same way, replace these files, update this
list, and check the playground in the browser.
