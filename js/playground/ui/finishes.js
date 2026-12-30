// The playground's physical finishes: the colours of real metal, paint and
// glass, so they are written out here, in this one file (the one exception to
// "never hard-code a colour" for js/playground/, like js/laser/ui/materials.js
// for the laser). Everything else on the page takes the site's CSS variables.
//
// An ES module: js/playground/ui/scene.js imports it.

export const FINISHES = Object.freeze({
  steel: "#b8bdc3",          // the table's satin stainless top
  steelStreakLight: "#e4e7ea",
  steelStreakDark: "#7d838a",
  holeDark: "#1b1d20",       // inside an M6 hole
  holeRim: "#8d9399",        // the hole's countersunk rim
  tableSide: "#1c1e21",      // the table's black painted sides
  floor: "#3a3d42",
  room: "#2a2d32"            // the dim lab around the table
});
