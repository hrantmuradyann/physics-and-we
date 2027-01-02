// The playground's physical finishes: the colours of real metal, paint and
// glass, so they are written out here, in this one file (the one exception to
// "never hard-code a colour" for js/playground/, like js/laser/ui/materials.js
// for the laser). Everything else on the page takes the site's CSS variables.
//
// An ES module: js/playground/ui/scene.js and light.js import it. The
// light's own colours come from its wavelength (LaserUI.materials.beam).

export const FINISHES = Object.freeze({
  steel: "#8f959c",          // the table's satin stainless top, a mid grey as in a real lab
  steelStreakLight: "#b9bec4",
  steelStreakDark: "#62686f",
  holeDark: "#1b1d20",       // inside an M6 hole
  holeRim: "#8d9399",        // the hole's countersunk rim
  tableSide: "#1c1e21",      // the table's black painted sides
  floor: "#3a3d42",
  room: "#2a2d32",           // the dim lab around the table
  ceiling: "#ffffff",        // its soft light from above,
  bounced: "#8a8f96",        // and what the floor sends back up
  night: "#04060b",          // the same room with the lights off,
  nightLight: "#7f9fe6",     // the little bluish light left in it,
  cardNight: "#5d606b",      // a white card beside its bright picture, to an eye used to the dark,
  fieldNight: "#a9b6cf",     // and the polarization marks in it, paler than white

  // The parts (js/playground/ui/models.js)
  anodized: "#1e1f22",       // black anodized aluminium
  anodizedEdge: "#2c2e32",   // a machined edge or a second anodized piece
  blackOxide: "#141416",     // cap screws, set screws
  rubber: "#111113",         // cables
  postSteel: "#c9ced3",      // stainless posts
  silver: "#c4c7cb",         // micrometers, bezels
  brass: "#b08d57",          // adjuster tips
  laserBody: "#131416",      // the HeNe's tube, black gloss paint
  warningLabel: "#f2c524",   // its yellow laser-warning label
  label: "#e8e6df",          // a small white label
  irisBlade: "#6c717a",      // an iris's blued steel blades
  lampBody: "#3a3f47",       // the lamp's housing
  mirrorCoat: "#e6e8ea",     // protected silver
  halfMirrorCoat: "#c9b7a0", // a 50:50 coating, faintly gold
  glass: "#e8f2f4",          // clear glass, faintly green at its edges
  thickGlass: "#a9d3c8",     // a thick block of it, seen through its length: greener
  polarizerGlass: "#4d4660", // a sheet polarizer, grey-violet
  ndGlass: "#3d3f42",        // absorptive grey glass
  quartz: "#eef4f8",
  pbsCoat: "#a9c7d8",        // a polarizing cube's coated diagonal
  grating: "#b9b6d6",        // a grating's faint rainbow sheen
  ruby: "#d3123f",           // the ruby rod, its chromium's pink-red
  rubyGlow: "#ff2a1f",       // its own red light while it is pumped
  // The gas lamp's tube, by its gas, and the colour filters' glass.
  gases: Object.freeze({ hydrogen: "#ff5f9e", helium: "#ffb98a", neon: "#ff5420", sodium: "#ffb300", mercury: "#a9d0ff" }),
  sugarWater: "#f3dfae",     // sugar dissolved in water, as clear syrup: a little golden
  ktp: "#dfe9ee",            // the doubling crystal, clear as glass
  calcite: "#eef0ea",        // a clear crystal of it, a little milky
  copper: "#b87346",         // what holds and warms it
  tgg: "#e9d9b4",            // the Faraday rotator's crystal, nearly clear
  filters: Object.freeze({ red: "#c8101c", green: "#0e8f3c", blue: "#1536b8" }),
  spectrumDark: "#08090c",   // the spectrometer's display
  spectrumGrid: "#23272e",
  spectrumText: "#eef1f4",
  ndYag: "#c9a9dc",          // the Nd:YAG rod, its neodymium's pale lilac
  neon: "#ff5a2e",           // the helium-neon tube's glow, orange-pink
  xenon: "#dfe9ff",          // the flashlamp's light, blue-white
  dichroic: "#a884cf",       // a dichroic coating's violet sheen: it lets the pump's light in
  dichroicLaser: "#d9a24a",  // and the other kind's, amber: it lets the laser's light out
  pumpBody: "#7d848c",       // the infrared pump laser's grey housing
  foil: "#6f7378",           // the slit's blackened steel foil
  card: "#f2f1ec",           // the viewing screen's white card
  display: "#0e2a1e",        // the meter's dark display
  displayText: "#9df2c0",    // its glowing digits
  cameraDark: "#000000",     // an unlit camera pixel
  cameraFull: "#ffffff",     // one with far too much light
  coolBody: "#a3a9ae",       // the photon camera's big housing, pale grey paint
  sensor: "#3a3550",         // a sensor's face
  aperture: "#050506",       // a dark opening
  engraving: "#e8e8e8",      // white engraved scales
  fibre: "#e2762e",          // a fibre patch cable's orange jacket
  singleMode: "#e8c020",     // a single-mode fibre's yellow jacket (the photon source's)
  bulbOff: "#ece6d4",        // the photon detector's small lamp, unlit glass
  bulbOn: "#ffcf4a",         // lit, warm yellow
  supply: "#2a2c30",         // a source's box, dark painted steel
  button: "#c6c9cd",         // its push button's light grey cap
  trigger: "#b8261f",        // the photon source's trigger, a red cap
  pairGlow: "#8a63ff",       // the ultraviolet light in the pair source's crystal, as its faint violet shine
  powerOff: "#26302a",       // the button's ring, unlit
  powerOn: "#3be070",        // lit green while the light is on
  emissionOff: "#3a3020",    // the "light out" lamp, unlit
  emissionOn: "#ffb11f",     // lit amber
  // Sticky notes: the paper where it is glued down, plain, and where it
  // rises to the light; the pen's blue-black ink; the soft shadow under it.
  notes: Object.freeze({
    yellow: Object.freeze({ dark: "#f3d84a", plain: "#fae264", light: "#fff08a" }),
    pink: Object.freeze({ dark: "#f08bb0", plain: "#f79cbd", light: "#ffb6d0" }),
    blue: Object.freeze({ dark: "#7cc3ea", plain: "#90d0f2", light: "#abdff9" }),
    green: Object.freeze({ dark: "#a6d665", plain: "#b5e177", light: "#c9ee93" })
  }),
  // A notebook's page, white or cream, with its printed lines; lab tape
  // (masking tape, and painter's blue and green); the clear tape on a page.
  pages: Object.freeze({
    white: Object.freeze({ dark: "#e9ebee", plain: "#f4f5f6", light: "#fdfdfc", rule: "#a9c3dc" }),
    cream: Object.freeze({ dark: "#ece2c8", plain: "#f5edd8", light: "#fcf6e6", rule: "#c9b48f" })
  }),
  tapes: Object.freeze({
    masking: Object.freeze({ dark: "#d9c795", plain: "#e8d9ac", light: "#efe3bd" }),
    white: Object.freeze({ dark: "#dcdedf", plain: "#eeefee", light: "#f7f7f5" }),
    blue: Object.freeze({ dark: "#5f9fd0", plain: "#78b3df", light: "#8bc1e8" }),
    green: Object.freeze({ dark: "#7db877", plain: "#93c98c", light: "#a5d69e" })
  }),
  clearTape: "#f6f1dc",
  ink: "#05070d",            // a black marker
  pen: "#0a2478",            // a blue ballpoint, on a notebook's page
  noteShadow: "#000000",
  field: "#ffffff",          // the marks of a beam's polarization (arrows.js),
  fieldEdge: "#14213a",      // with a dark navy edge, to show on the light and on the steel
  selection: "#d40000",      // the ring round the part chosen (the site's red)
  blocked: "#9aa0a6"         // the ring while the part would stand on another (stage P8)
});
