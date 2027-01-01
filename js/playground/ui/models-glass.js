// More of the playground's parts as 3D models: glass, colours and polarization.
//
// An ES module, read by models.js, which builds these parts like its own:
//   BUILDERS   part id → function (kit) → a THREE.Group (models.js says how
//              it stands: y = 0 the table, the optic at BEAM_HEIGHT, x = 0)
//   BOXES      part id → its box on the table, like models.js's SATELLITES
//   GROWS      the ids of the round parts whose whole head grows with `size`
//   materials  the materials only these parts need, added to the kit;
//              their colours come from finishes.js
//
// A part that shows a setting puts a function in its group's
// userData.handles.show: it gets the settings, and returns true when the
// part's size changed.

export const BUILDERS = {
};

export const BOXES = {
};

export const GROWS = [];

// make: { standard(colour, metalness, roughness), glass(colour, opacity),
//         lit(colour), glowing(colour, opacity) }
export function materials(make) {
  return {};
}
