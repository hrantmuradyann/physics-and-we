# Optics playground: the plan

The second lab: a realistic optical table where visitors build setups from real-looking parts. Physics: `docs/playground-physics.md`. **Every part, now and later, follows `docs/playground-part-rules.md`** (the owner's rules for how light meets a part; read it before adding one).

## Decisions (owner, 2026-12-30)

- 3D with three.js, vendored in `vendor/three/` (like KaTeX: no npm, no build step, a README with version and sha256), downloaded only when the playground first comes on screen.
- One big view with a Top / Angled switch; the camera glides between them.
- Looks first: page and table, then every part's model; then the physics engine; then light on the table.
- Branch `feature/playground`. One commit per stage; never push without asking.
- **Placing, dragging, turning and deleting parts** was left out of P0–P6; the owner asked for it after P6 (2026-12-30), and it is stages P7–P9 below. Until P9, visitors load ready setups and change settings.
- The owner's wishes for P7–P8 (2026-12-30): the light sources look a little different and get a button to turn them on, like the power meter, whose head is joined to a console on the table by a cable; and each such box can be moved, its cable following smoothly.

Decided by me: name "Optics playground", hidden route `?view=playground`, reached from a second banner on the Labs page; a stainless optical table top 1200 × 900 mm with M6 holes on a 25 mm grid; beam height 100 mm; parts look like Thorlabs hardware, but no logo or brand name on the site.

## The parts (the first 19; all of them now: the table in `docs/playground-part-rules.md`)

Sources: HeNe 632.8 nm, green 532 nm, violet 405 nm, white lamp. Mirrors and splitters: mirror, mirror on a translation stage, plate splitter, cube splitter, polarizing cube. Polarization: polarizer, λ/2, λ/4. Lenses and apertures: lens (f from the catalogue list), iris, slit / pinhole, ND filter. Colour: prism, grating. Detectors: screen, power meter, camera, beam block. Each optic comes on its post, post holder and base. Numbers: physics doc §11.

## Page layout

```
┌ page head: eyebrow · "Optics playground" · one-line lead ─────────────┐
├──────────────┬─────────────────────────────────────┬──────────────────┤
│ PARTS        │        [ Top | Angled ]             │ SELECTED PART    │
│ by group     │        the table (three.js)         │ name, what it    │
│              │                                     │ does, settings,  │
│              │                                     │ readouts         │
├──────────────┴─────────────────────────────────────┴──────────────────┤
│ READY SETUPS: Malus's law · λ/2 + PBS · Beam expander · Michelson ·   │
│ Prism spectrum · Grating orders · Single slit · Pinhole filter        │
└───────────────────────────────────────────────────────────────────────┘
```

Three columns from 1100 px; below that the inspector drops under the view; under 640 px the parts are a sideways strip under the view. Words in `data/playground.json` (hy, en; the Armenian drafted and marked for the owner).

## Files

```
sections/playground.html, data/playground.json, css/playground.css
data/site.json                       + hidden route "playground"
sections/labs.html, data/labs.json   + a second banner; images/playground-banner.svg
vendor/three/                        three.module.min.js (+ three.core.min.js), OrbitControls, RoomEnvironment, LICENSE, README
js/playground/engine/                physics, global OpticsEngine, the laser engine's rules (plain scripts, SI, frozen, no DOM/clock/random)
  complex.js glass.js gauss.js polar.js surfaces.js sources.js parts.js trace.js detect.js
js/playground/ui/                    drawing (three), no physics
  finishes.js (physical colours: the one colour-literal exception) models.js scene.js beams.js inspector.js
js/playground/page.js                section:ready / view:shown for "playground"; loads three once; builds, tears down
tests/playground/*.test.js           Node runner, reusing tests/laser/helpers.js; tests/playground/mutations.js
```

Reused: `LaserEngine.check`, `constants`, `units`; `LaserUI.materials.beam` and `readable`; `LaserUI.format`; `Content.bind`; the router's `view:shown`; the mutation checker.

Gotchas: WebGL contexts are limited (about 16 a page), so every rebuild disposes the renderer and calls `forceContextLoss()`; frames are drawn on demand only, with `data-running` as on the laser page.

## Recipe

Each stage follows `docs/laser-plan.md` §3 (scope card, doc audit, tests first, mutation check, review, docs, one commit), with this file for the scope cards and `feature/playground` for the commit.

## Traps written down in P0

| # | Trap | Rule |
|---|---|---|
| G1 | Siegman's q uses e^(+iωt): the sign of Im(1/q) flips | Use the physics doc's e^(−iωt) form everywhere |
| G2 | Books differ on the sign of r_p | r_h = Hecht's r_∥ with h = ẑ × k̂; test the normal and grazing limits |
| G3 | A part passed from its back | its axis is seen at 180° − θ; test the λ/4 isolator |
| G4 | "Left" and "right" circular differ between books | name the turning sense only |
| G5 | Fresnel t on a power-normalised beam | use √(n′cos θ′/(n cos θ))·t |
| G6 | Reflection as A = D = −1 | keep A = D = +1 (a false ±i otherwise) |
| G7 | The first plan said the cube needs a compensator | the plate does; the cube is balanced |
| G8 | λ/2 + PBS with vertical input | transmitted is sin²2θ, not cos²2θ |
| G9 | λf/πw = 49.7 µm is a far-field estimate | exact 49.36 µm at 98.51 mm |
| G10 | Grating K and the entrance ghost | count the face's Fresnel loss once |
| G11 | Diode modules' divergence, polarization, linewidth not found | marked as assumptions; since 2026-12-31 the spectra are measured ones of two similar laser pointers (physics doc §6) |

## Stages

| Stage | What | What the owner sees |
|---|---|---|
| **P0** ✅ | this file and the physics doc | the physics, to read |
| **P1** ✅ | page, route, banner, vendored three; the steel table, lighting, Top / Angled with the glide, orbiting, render on demand, teardown | an empty, real-looking table in both views |
| P2 ✅ | `finishes.js`, `models.js`: all 22 parts (the 19 rows, the detectors four) in a showroom on the table; the parts drawer with thumbnails; clicking a part shows it in the inspector | every part, to judge the look |
| P3 ✅ | engine core: complex, glass, gauss, polar, surfaces | tests only |
| P4 ✅ | tracer and every part's optics | tests only |
| P5 ✅ | detectors: interference, coherence, diffraction, meter, camera, screen | tests only |
| P6 ✅ | light on the table: beams and spots, settings and readouts, detector images, the eight ready setups | the playground working |
| P7 ✅ | the sources' new look: each source has its own box on the table (the HeNe's supply, the diode lasers' drivers, the lamp's housing; the meter's console moved out of its model), joined by a cable (`ui/place.js` `cablePath`: it falls to the table, bows with its slack, never flips sides), with a push button that turns the light on and off | each source with its box and cable; the light turned on and off by its button |
| P8 ✅ | moving and turning: drag a part or a box (snapped to the holes; Shift free), its cable following and pulling the box along when stretched; a knob on the red ring turns it (5° steps); a part may not stand on another; the light follows the drag live (the detectors' pictures at the drop when slow); the keyboard moves and turns the chosen part | any setup rearranged by hand |
| P9 ✅ | adding, removing, keeping: a tile adds a part (dragged onto the board, or a click puts it at the free hole nearest the view's middle; a new source starts off); Remove in the card and Delete; Undo (30 steps); Clear the table; the table kept in localStorage; at most 40 parts | an empty table filled from the parts list |
| P10 ✅ | single photons: a single-photon source (its box and a yellow single-mode fibre) and a photon detector with a lamp that flashes at each click; the photons fly as dots along the light's path; the clicks counted on the card; a ready setup for BB84 (a sender and a receiver, no names) | BB84: the plates set alike, one lamp flashes; set unlike, either, half and half |
| 2027-01-02 ✅ | fifteen new parts, ten setups, eight challenges, handy tools (Status, "The night of 2 January 2027") | everything new is on green |
| later | see the end of "The night of 2 January 2027" | |

## Status

P0–P10 done (2026-12-30). Below: what came after, the newest first.

### The night of 2 January 2027

Everything new is painted green on the page until the owner asks for "normal" (`NEW` in page.js). The physics is in `docs/playground-physics.md` §16 (slits, slides, photons) and §17 (glass, colours, polarization). All Armenian words are drafts, for the owner to check.

| No. | What | Simplified |
|---|---|---|
| 1 | **Double slit:** a third shape of the slit part, with the distance between the slits. Setup `doubleSlit` | the light behind two slits is drawn as one beam; a second slit standing in the stripes does not see them |
| 2 | **Photon camera:** each photon leaves a dot, drawn by the exact light on the sensor. Setup `photonSlit` | every photon on the sensor leaves a dot, and there are no false dots; the room's light is left out |
| 3 | **Slide with the letter F:** images, blur and shadows come from the light's matrix, not from a lens formula. Setup `lensImage` | lenses blur nothing at their edges |
| 4 | **Gas lamp, colour filters, spectrometer.** Setup `gases` | each gas has only its strong visible lines, all equally wide; the lamp's 2 mW is an assumption |
| 5 | **Glass block, right-angle prism, curved mirror, cylindrical lens.** Setup `brewster` | the cylindrical lens has two positions only, upright and lying, because a beam has one width across and one up and down |
| 6 | **Laser of any colour, sugar-water tube, Faraday rotator.** Setup `sugar`. An optical isolator and a laser that runs one way round a ring come out by themselves | sugar turns light in proportion to its amount; the magnet's field is the same all through the crystal; nothing absorbs |
| 7 | **Entangled photon source:** a pair of photons, one out of each end, and the list of pairs on its card. Setups `entangled`, `eraser` | one pair at a time, none lost in the source; two photons of a pair that meet on one splitter do not leave together, as real ones would (Hong–Ou–Mandel) |
| 8 | **Doubling crystal:** 1064 nm becomes 532 nm, also between a laser's mirrors. Setup `green`. An Nd:YAG laser with the crystal between its mirrors gives no green until a polarizer stands there too: it takes the polarization the crystal leaves alone | no heat and no absorption; green made on two ways through is added as power; only 1064 nm works |
| C | **Calcite crystal:** two beams out of one, two letters out of one. Setup `calcite` | the second beam goes left or right, never up or down, because all light runs at one height |
| 9 | **See the polarization:** arrows, circles and stars along the beams; a click on a beam reads its light | all marks are one size, so they say nothing about strength |
| 10 | **Lights off:** the room goes dark and the beams glow | the glow is a look, not computed scattering |
| 11 | **Handy tools:** ruler, Duplicate, Redo, Save a picture, Copy link. A link holds the whole table, after the `#`, so it never reaches the server | changing a part's default setting changes what old links show |
| 12 | **Eight challenges.** Each goal looks only at the light that arrives, so any way that works is right | |
| Aim | **Aim at a part,** on a mirror's card: the angle is found on the mirror's real face and then checked by a trace | for the strongest beam only |
| Sound | **Photon sound:** a soft click for each photon detected, a pitch for each detector, off to begin with | at most 30 clicks a second |
| 13 | **An audit:** `audit.test.js` works the physics out by other ways than the engine's; `random-tables.test.js` throws every part together. They found, among others, a sliver of light made stronger, infrared made by the grating and metal beside a laser's light that cost nothing. All repaired | |

Left out on purpose:
- **A Q-switch and pulses.** The light on the table is steady. Everything that reads it (beams, cards, screens, the laser search) works out one steady state, and a pulse of 10 ns would need a clock of its own. The laser lab shows Q-switching.
- **An optical fibre.** What a fibre lets in depends on its core, its angle and the beam's shape, and it bends out of the table's plane. Here a beam is a straight line at one height.

Left for later: white-light fringes as a ready setup, two photons meeting on a splitter (Hong–Ou–Mandel), a mutation check for the playground.

### 30 and 31 December 2026

Two new mirrors (2026-12-31, the owner: "mirror that let light go through one side, and from other reflects, mirror that lets only some light go through and reflects the rest"):
- `partMirror`: the plate splitter's glass and ring with its own share reflected, a slider from 10 to 90 %.
- `oneWayMirror`: an ideal optical isolator with an arrow on top (physics doc §4). A mirror that does it for every polarization would make light, so it has an axis: 90° for the red and green lasers, 0° for the violet one and the photon source. Light across the axis is absorbed; the first version let it through the other way, and the green laser's impure 1 % showed as a beam.
- Between two half-mirrors each round trip's beam is a little wider. `detect.beams` left those 1.5 times wider than the first out of the wave sum, so up to a quarter of the light was lost or made; now a beam joins when it runs with any of them.
- `part-checks.js` also lights a splitter or a one-way mirror from both sides at once (a Mach–Zehnder's second splitter).
- The Armenian of their words is a draft, for the owner to check.

Four wishes about the detectors and the photon source (2026-12-31, the owner):
- "on slit and pinhole its only on one side, on other its solid metal": the light line and dot that stand for the opening lay on the foil's back only; they now go right through it. The light always went through both ways. `part-checks.js` missed it because it skips that foil; it now looks for the opening from both sides.
- "to the camera, add screen that will be placed horizontally, with image that camera gets on it": a flat monitor lying on the table, 16 × 12 cm like the sensor's 4 : 3, joined by a cable (`SATELLITES.camera`); the same picture as on the card.
- "on single photon source add option to choose how frequently it shoots photons, and switch between auto shooting, and click to shoot 1 time": 0.5 to 20 a second, or "Shoots by itself" off and one photon for each click on the card's button or on the red trigger of its box, which has a "Shoot" label. Kept by the page (`part.page.auto`, `rate`), as the chances don't depend on it.
- "add option to increase viewing screen size in two ways, length and width": the card's width and height. Light past it goes past a rectangle, not a disc. The card is held from behind, so nothing covers its front.
- Found on the way: choosing a screen with no light on it threw an error (its close-up was at NaN); it now shows a dark screen.
- The Armenian of the new words is a draft, for the owner to check.

Every part checked (2026-12-31, the owner: "I need this to be checked"): `tests/playground/part-checks.js` compares the engine's light with each part's 3D model (docs/playground-part-rules.md, "The check"). Its first run found, and these are fixed:
- the green and violet lasers' bodies stood in front of where their light starts;
- a part counted as a flat disc from every side, so a thin beam on a mount's corner went on past it; now it is as deep as it is (`from`, `to` in parts.js);
- the grating's flat face reflected 4 % of the light and still passed all of it;
- the camera's sensor was drawn 6 mm, the polarizer's and wave plates' glass 4 mm and the grating 1.5 mm from where the light meets them;
- light crossed the inside of mounts at a slant (holes and cage windows have walls now), and lens rings' lips stood in the light;
- a 10 mm plate splitter's ring cut light at 45° (its smallest size is 15 mm now); wide mounts' posts went 2 mm below the table top.

Interference everywhere (2026-12-31, the owner: "why is interference happening only on the setup you've built?"):
- The adding up of waves was right with every part, but the page hid it. Beams were drawn, and their power read, one by one, as if they never cancelled; the screen's brightness was set to its own brightest place on a 4-decade log scale, so a dark output looked bright; and its points were too coarse for fine rings.
- Now: `detect.beams` adds up light on the same way before it is drawn or read; `paintScreen` measures brightness against the light without interference, on the eye's cube-root scale; the picture is 240 × 300 points with finer fringes averaged; the card has a close-up in a dark room (`detect.closeUp`) and a sentence on why it is bright, dark or striped (`detect.meeting`, words `meeting.*`). Plain mirrors give rings when one stands a hole further than the other (a tilt screw and a slide along the axis stood on the mirrors' cards for an hour; the owner had them and the stage's fine screw removed).
- Engine details put right with it: the green and violet lasers' coherence from a measurement (arXiv:2611.26878; the same day the owner asked for ideal lasers instead, in step at any distance), white light interfering at equal arms, the shadow a part leaves in the light that goes past it, left and right swapped by a mirror, light on opposite sides of a screen kept apart, the meter's fringes counted inside its own disc.
- Every source's picture takes 3 ms in Chrome for a Michelson, about 50 ms for the prism's 31 colours.

P10 notes:
- Engine: `sources.SOURCES.photonSource` (2 photons a second, horizontal, 632.8 nm; its power is their energy a second), `parts` "photonSource" (housing like the violet module's; no `laserFront`: light back into it is no safety note) and "photonDetector" (a thin detector face `counter`, its Ø8 mm window, the rest its housing), `detect.counter({ hits })` → `{ chances: [{ source, chance }], light, lit }` (the meter's sum, `powerInDisc`, shared with it). The setup "bb84": the source, a λ/2 plate (the sender's), 0.5 m of free table, a λ/2 plate (the receiver's), the polarizing cube, a detector on each of its outputs. The cube reflects 5 % of horizontal light, so with the plates set alike about 1 photon in 20 clicks the wrong detector.
- Page: every 0.5 s while the page is on screen, each single-photon source that is on sends a photon (`photonTick`, a plain `setInterval`, stopped on teardown and when the page leaves the screen); `pickDetector` draws the detector that clicks by the engine's chances, `photonPath` the trace's segments to it (or, for a lost photon, to a place where its light ends, by the light that ends there); the scene flies a dot along them at 0.6 m/s (`sendPhoton`, a sprite of a fixed size on screen) and the detector's lamp flashes when it arrives (`flash`; at once for reduced motion). The card counts the clicks and the photons sent, from 0 again whenever the chances change, and gives the chance of a click; parts the photons reach say what share of them gets there. Angle sliders of the polarizer and the wave plates move in half degrees (22.5°). After the owner's look: every angle slider has marks, every 45° (the polarizer, the turn on the table) or 22.5° (the half- and quarter-wave plates): ticks under it, a drag within 2° of a mark snaps to it (the arrow keys still step by half a degree), and ‹ › beside the value jump from mark to mark. The beams and the photon's dot are now drawn before the parts' glass (the dot keeps its depth where it shows; the beams keep none, which drew their pieces' overlaps as dots): before, they were drawn after the glass (the dot over everything), so the light seemed to pass over the plates; now a mount's ring hides it and a plate in front of it lies over it, and it is seen going through. A mirror put down at 0° faced +x, so a laser beside it on its left lit its back (its mount) and the light stopped: a new mirror (and the stage's) is now put down at 135°, its face to light along +x, steering it across the table, and when over 1 % of the light falls on a mirror's back (the tracer's finish `mirror-back`) the board says to turn it round. Then the owner asked for three more: a click on the empty table lets the chosen part go (as Esc does); on a wide screen the board gets shorter as the footer comes up, so it stays whole between the header and the footer (`fitBoard`); and a search box over the parts shows only those with every word typed in their name, text or group. After that: light no longer passes through any part's metal (the engine has each mount's, cage's and housing's outline, `body()`; a mirror turned 90° on the beam's line stops it, a detector stops light from behind); the kinematic mount was rebuilt as real ones are (the mirror's face flush with the front plate where the light meets it, so the beams meet on it with no gap; a 2 mm gap to a solid metal back plate; the post under both plates), and the grating's frame got its opening. Light also runs on to the edge of the whole 10 × 6 m table top (`setups.LIGHT_BOUNDS`; it stopped at the edge of the parts' 1.5 × 1.1 m area, a short beam), fading over its last 1.5 m into the room's fog. The meter's console: with it chosen, the card's "Turned on the table" turns the console (it turned the head); its reading is drawn four times sharper (1024 × 880, anisotropic filtering), on the display's top face only; its socket moved to the far end past the display, so the cable no longer lies across the reading. The ready setups cut to the owner's four (2026-12-31): Malus's law, the Michelson, the prism's spectrum and BB84; λ/2 + PBS, the beam expander, the grating's orders, the single slit, the pinhole filter and "Every part" are gone (their physics checks stay in setups.test.js as plain tables, `TABLES`; `BOX_PLACES` is empty). The owner's looks the same day: the iris's leaves are twelve separate blades (`openIris` in models.js), and the HeNe is black, as a real one, with a yellow warning label and brass screws on its front. Crossed polarizers looked as if they let light through: the engine passes tPass·tBlock = 3.5 × 10⁻⁵ of the laser, as real ones do, but the beams' log scale reached six powers of ten down, so that still showed; light.js now draws nothing under 10⁻⁴ of a source's own power (`LEFT_OVER`, fading in up to 10⁻²), which leaves the lamp's colours, Malus's law and the reflections as they were. A lens's focal length is written in cm ("10 cm", "−2.5 cm"), and the board's bottom right corner says "2.5 cm between holes" (top left on a phone), both the owner's wish. The screen went up and down during a search (a shorter list made the page shorter, the browser pulled the scroll back, the footer came up and the board shrank): on a wide screen the stage is now exactly a screen high and the parts scroll inside their own column, its search box pinned at the top, so the board never moves. The board also flickered as the footer came up and it was made shorter (a resized canvas is blank until drawn, and it was drawn on the next frame): scene.js now draws at once on a resize; and then, the owner's wish, the playground has no footer at all (hidden while the page is on screen) and the page is exactly a screen high, so `fitBoard` went. Parts may stand anywhere on the 10 × 6 m table (the scene's `area` is `setups.LIGHT_BOUNDS`, the pans reach 0.6 m short of its edge, `freeHoleNear` searches in growing squares), and a lens splits a beam wider than its glass: the middle through it, the light outside its mount ring on past it, the ring stopped (`overfilled` in trace.js; `shareInHole` now integrates a narrow beam over its own height). Then a lens got its diameter on the card (10–100 mm, 1 inch by default, no wider than its focal length allows: `lensMaxDiameter`, `fitLens`), so a bigger lens takes a wider beam whole; its ring, outline and 3D model grow with it (the ring at the glass's rim, the glass where it was, so no focus moved). Then, the owner: "should work for everything": every part but a source lets the light outside it go on past (its `reach`), an optic with a clear opening acts on the middle cut to it (`throughOpening`), and every round optic has a size on its card (the mirror, the plate splitter, the polarizer, both wave plates, the ND filter, the slit's mount; `SIZES`; their models scale about the beam's height on a new post, models.js `GROWS`). The prism setup's slit got a 2-inch mount, as the lamp's 14 mm beam went round a 1-inch one onto the spectrum. Then the sources too (the owner saw a wide beam stop on a laser's front): their housings count as tubes (`outlineOf` in trace.js, `gauss.shareOnTube`), a spot is drawn no bigger than the part it lands on (`spotOf` in light.js), the notes count only the light on the part (`finish.share`), light spread very wide fades out (`SPREAD`), and the Michelson's laser stands 2 cm behind its lens, so the light that comes back falls on its front.
- Found on the way: the meter's head, the camera and the beam block faced away from the light (their faces were at +x; the light comes along +x); now their faces are at −x and the meter's cable leaves its back. The meter's display lost the minus of "10⁻³" (the site's font has no superscript minus): the exponent is now drawn small and raised.

P9 notes:
- A tile adds a part: a click at the free hole nearest the view's middle (`scene.freeSpot`, place.js `freeHoleNear`: the nearest hole inside the area where the part and its box, beside it, stand clear of everything), or, with a mouse or a pen, dragged onto the board: a see-through part follows the pointer on the table, red where it may go, grey where it would stand on another (`scene.ghost`); a drop on a taken place says so. A finger on the list still scrolls it. A new part gets `nextId` (mirror, mirror2, …) and its default settings, a source starts off, and it is chosen at once. At most 40 parts ("the table is full").
- Remove in the card, or Delete/Backspace on the board; Clear the table under the eye (an empty table says how to add parts); Undo beside it, or Ctrl/Cmd + Z: the table before each placing (add, move, turn, remove, clear, a setup loaded) is kept, 30 at most; a settings change is not a step of its own.
- The table is kept in localStorage `playground-table-1` and comes back on the next visit; a saved table with an unknown part, bad numbers or settings the engine refuses is dropped for the first setup. Once the visitor places a part, no setup button stays pressed and its "try" line goes.
- The tiles no longer choose a part (`notes.notOnTable` and `data-playground-inspect-absent` went); the parts' list says a click or a drag adds one. The board's hints are shorter (no zoom), so they fit a phone in two lines.
- After the owner's look (2026-12-30): the red ring is now an outline round the whole part, bases included (a pill round the HeNe, still a circle round a small part), its knob at the end the light goes out; a source that is off has a red "Turn on" label over its button, with a ring pulsing out of it (still for reduced motion), that presses the button too and goes once the light is on.
- Checked in the browser: the table cleared, a HeNe and a screen dragged in, a mirror clicked in, the HeNe's button pressed and its light on the screen, Delete and Ctrl+Z, Clear and Undo, a rebuild (one canvas), and a reload that keeps the table.

Laser notes (2026-12-31; physics in playground-physics.md §14 and §15):
- The owner: "put ruby crystal so it'll be possible to construct laser", then the same day "i dont want ruby be in same category as light sources, like its just a crystal ... flashlight and ruby to be separate ... add other gain mediums such as nd:yag, HeNe ... add laser types that are needed to pump those". So two groups of parts: "Laser media" (ruby rod, Nd:YAG rod, helium-neon tube) and "Pumps" (flashlamp, pump lasers of 808 and 532 nm), with a dichroic mirror among the mirrors and the partly reflecting mirror up to 99 %, which the tube needs.
- A rod has no button: it is pumped by whatever stands there. The flashlamp pumps every rod beside it, best in the next row of holes and parallel; a pump laser is an ordinary beam, and the rod takes in what really goes into it. The tube has its own supply, with its current on its card.
- The lamp stays on until it is turned off (the owner: "make the ruby flashlight stay on forever when I turn it on"), and the beam answers at once to a turned mirror or a weaker lamp. First it was a flash, its 2 ms pulse shown 2500 times slower with a chart (commit 0425cb9); that code is gone.
- A pumped rod always gives out light (the owner: "it will not be laser, but light will exist"): faint, thin and nearly straight, the same with one mirror or none; strong only when the mirrors make a laser. Its brightness follows its power over the whole slider, each medium on its own scale (`light.js`, `FULL`).
- But not where much stronger light runs the same way: a ruby pumped with green light showed its red glow (0.5 µW) over the green left over (14 mW), an olive beam, and past a 99 % mirror the red alone (the owner: "this is bug"). Now light 100 times stronger hides the glow, and beams of two sources that run together get one colour, their light added up: a lasing ruby with green left over is orange (`outshone`, `colourTogether` in light.js; test in rods.test.js).
- The card of a rod says in one sentence whether it lases, or what is missing (`laser.*` in data/playground.json, `verdictOf` in page.js). Turning a lamp or a pump laser on opens the card of the rod it pumps.
- A table saved before, whose ruby still had its lamp in it, gets a flashlamp beside the rod, set the same (`lampOfOldRuby` in page.js).
- `engine/ruby.js` and `trace.cavity` are gone: `media.js`, `pumping.js`, `lasers.js`, `rods.js` do their work for every medium. ruby's numbers did not change.
- A curved mirror was thought of for the tube, and left out that day (it came on 2027-01-02): two flat ones within about 20 cm of its middle make it lase.
- The ready setup "Four lasers" (the owner: "4 different on 1 board, ruby with flash, ruby with pump, HeNe, Nd:YAG, side by side") took the place of the ruby laser alone, which is its back row. All dark until turned on; no card opens with it, so the whole table shows. `BOX_PLACES` in page.js puts its meter's console where the view shows it.
- The dichroic mirror has two kinds (`passes`): "pump" (violet, the pump goes in through it) and "laser" (amber, after the output mirror: green goes back, only red comes out; the owner's wish).
- Speed, found with the four lasers on: every echo of the gas tube's glow was diffracted at its bore, and a screen's picture took up to 11 s; a glow is not a single wave, so `clipped()` in detect.js leaves it out. The balance of a ruby's light looks its list up by halving (pumping.js).
- Left for later: a Q-switch (left out since, see above), frequency doubling (done on 2027-01-02).

Sticky notes (2026-12-31, the owner: "something like sticky note. it has to look beautiful, with option to write few things on them, size should be realistic … use those sticky notes in four lasers, to say which is which"):
- Real sizes (3 × 3, 5 × 3, 6 × 4 inches), four paper colours, a near edge that curls up, a soft painted shadow (the scene has no real ones). The writing takes the largest letters that fit. It was in a handwriting font at first; then the owner asked for "very very clear" text, and, of plain bold Noto Sans, "I want it to look like written from hand with some marker". So: a marker font the computer has (Marker Felt on a Mac; Noto Sans for Armenian, which no such font has), letter by letter, each a little turned and moved, with thick round strokes, near-black, up to 1.3 times taller (the slanted view flattens it), and the texture is read a little sharper than usual (`paperMaterial`).
- Light never meets a note, so it is the page's and the scene's alone: not in the engine's `KINDS`, never in a trace. Moving one or writing on it traces nothing.
- It lies flat, so it keeps clear of the other parts' base plates too (other parts may stand base over base). `tests/playground/note.test.js` checks that no setup's note lies under a part or a box.

More kinds of note (2026-12-31, the owner: "add other types of notes, I need 3-4 types"): with the sticky note, a notebook page (A7, A6; squares, lines or plain; torn spiral holes, taped at its far corners), a strip of lab tape (1, 1.5 and 2 inch rolls, torn ends) and a sticky arrow (pointing right or left, so its words stay the right way up). All in `NOTES` of `ui/note.js`: a new kind is an entry there with its painting, a builder in models.js, its `CONTROLS` and its place in `HELP_GROUPS.note` in page.js, and its words.
- What is not paper is left clear on the canvas, so every sheet stays a rectangle. That makes the paper see-through to three.js, which draws such things in order: the notes come before the light (`renderOrder` −6 to −4), or they would cover a beam above them.

Lasers on any table (2026-12-31, the owner: "I need the physics, the fundamental to be right, then it doesn't matter how I construct things … write some code to check this with every new part we will add"; physics doc §15):
- Until then `trace.cavity` sent one beam out of each end of the rod and counted what came back as the same beam. It was right for two mirrors that face the rod and wrong for much else: a ring never lased, a lens between the mirrors counted as loss, a mirror turned by 0.01° ended the laser, a turned rod or a splitter was judged by one ray.
- Now `engine/lasers.js` finds every way light takes from rod to rod, follows the best loops as waves (`engine/waves.js`), and lets light and ions settle together, for all rods on the table at once.
- A wide beam does with every part what its thin beams do (`throughWindows`), also where the part stands beside the beam's middle.
- The checks for every part, new ones too: `beside` and `laser` (`tests/playground/laser-checks.js`), on tables thrown together at random.
- Cost: the prism's setup, the heaviest, takes 17 ms to trace in a browser's engine (7 before), a table's loops 10 to 35 ms, worked out again only when a part moves.

P8 notes:
- `ui/place.js`: `onHole` (a post on the nearest hole's centre, (i + ½)·25 mm), `onStep` (a box on 5 mm), `clampToArea` (inside the traced area less 3 cm), `overlaps` (two turned rectangles, the separating-axis test; touching is not overlapping), `withinReach` (a box held within its cable's reach, 0.75 m, of its part: a part dragged away pulls its box, a box cannot be dragged further), `turnTowards` (the knob's angle, in 5° steps). `cablePath` takes `over` (the box: over its footprint the cable lies on its top, past its edge it slopes down within 2 cm) and `toLead` (it rises 3 cm out of a socket before it bends): every box's socket is now on its top, so the cable never runs through its box.
- `ui/scene.js`: a press on a part or a box and a move of more than 5 px drags it on the table plane (the press is caught on the host in the capture phase, before OrbitControls, which is turned off for the drag; the pointer is captured); a press on the empty table pans and orbits as before. Shift places freely (0.1 mm). The red ring is sized to the chosen piece's footprint (measured once from its model, the part's base left out) with a knob on the side its light goes out; dragging the knob turns it. A drop on another piece goes back to where the drag started; while over one the ring is grey (`FINISHES.blocked`). Cables are not picked, so one lying across its box does not hide the box. Keys on the canvas (it takes the focus): arrows a hole (Shift 1 mm), `[` and `]` 5°, Esc lets go. Cursor: grab, grabbing, pointer over a button. New options `area`, `onMove(id, places, done)`, `onLetGo`; `movePart(id, place)`.
- `page.js`: the card's "Turned on the table" row (`TURNED`, the angle control on `part.angle`); a move writes the places into the table and traces it again; during a drag only the beams are redrawn when the last full run (detectors, meter, camera) took over 30 ms (the prism's and the pinhole's), the rest at the drop.
- Checked in the browser: the console dragged round the meter's head (the cable bends smoothly, lies over the console, never flips sides), the HeNe dragged away pulling its supply, the polarizer turned to 45° by its knob and by keys, a drop on the meter's head refused, the Michelson's arm mirror dragged out of the beam and back one hole further, the angled view, and at 375 px a finger drag on a part (and on the empty table, which pans).

P7 notes:
- `ui/models.js` `SATELLITES`: for each part with a box (hene, green, violet, lamp, meter) its box's builder, its place beside the part (`offset`, in the part's frame), the cable's two ends (a point and the way it leaves) and its length, thickness and jacket (the lamp's fibre orange). `buildBox(kind, kit)`; the button, its ring and the "light out" lamp light up through `updatePart` from `settings.on` (the button pressed in while on). The meter's console and the lamp's housing are no longer in their parts' groups. Every box is lower than the beam, so the light passes over it; the engine does not know about boxes or cables.
- `ui/place.js` (new, no three, tested in Node by `tests/playground/place.test.js`): `besidePart`, `cablePath` (a cubic from end to end, pulled down onto the table and bowed sideways by its slack, h = √(3c(L − c)/8), at most 10 cm; both grow as sin²(πt), so it still leaves each end along its direction), `sideOf` (the first bow away from the part's light).
- `ui/scene.js`: a part with a box is two pieces on the table and a cable laid between them (`layCable`, again whenever either moves); a click on a button calls `onPick(id, { control: "power" })`; the meter's reading is drawn on its console. `defaultBox(part)` gives a box's place.
- `page.js`: `part.box` (`{ x, y, angle }` in the table's frame) given once the scene's module is here (`giveBoxes`); `BOX_PLACES` moves a box where the place beside its part is in the way (the λ/2 setup's turned meter, the showroom's rows); a button press toggles the source's `on` and the card's switch follows.

P6 notes:
- `engine/setups.js`: the eight ready setups and "Every part" (the P2 showroom, the sources off), each part on a hole of the 25 mm grid, `chosen` the part whose card opens; `tests/playground/setups.test.js` traces each one and checks what it is for (Malus, the λ/2's share between the cube's two meters, ×4, the Michelson's rings and one fringe per λ/2 of travel, the 31 colours in order on the screen, the grating's ±24 mm, the slit's 6.3 mm, the pinhole's 86 %). Its ids are those of `setups.items` in data/playground.json.
- The engine is now in index.html (after js/laser/engine/check.js, in ENGINE_FILES' order, before page.js; site.test.js checks it).
- `ui/light.js`: the beams are tubes at their true 1/e² width, never thinner than about a pixel (widened in the vertex shader by the camera's distance), with a 3 px glow round thin ones; the lamp's wavelengths that run together are one white beam until a prism or a grating parts them; a beam's strength goes with its power over its width on a log scale (haze seen side-on), so wide weak ghosts do not show; a spot where light stops; light leaving the table fades out. Screens: the image as an eye sees it (adapting to the brightest place, 4 decades, log), on both faces of the card (as on a thin translucent screen). The camera: grey counts. The meter's console shows its reading.
- `models.js`: the moving pieces (`updatePart`): the stage's carriage, a rotation mount's ring and optic (with an index mark), the lens's shape from its focal length and its side, the iris's leaves, the slit or the pinhole. `SCREEN_CARD` is the card's size, shared with the picture.
- `page.js`: the table lives outside the build (a language switch keeps it); a change of a setting traces it again at most once a frame. The card: the part's settings (switch, angle, design, focal length from the catalogue, flip, iris, slit or pinhole, OD, the stage's micrometer (and a fine screw, until 2026-12-31), the camera's exposure) and what reaches it (power, width, polarization in words; the meter's reading; the screen's or the camera's picture, with an overexposed note). A tile of a part the setup does not have says so. Notes on the board when over 1 % of the light leaves the table or goes back into a laser. The setups are buttons at the top of the parts' column, with a line on what to try. On a phone the card is a strip along the board's bottom.
- The engine's one change: the lamp keeps its divergence through a hole (its M² falls with its width) and is not diffracted (physics doc §9).
- The Armenian of the new words (setups' "try" lines, controls, readouts, notes) is a draft, for the owner to check.

P5 notes:
- `detect.js`: `image({ hits, grid })` (the irradiance on a detector's face, one layer per source and wavelength sample; the screen's picture in P6 is drawn from it), `meter({ hits })`, `camera({ hits, grid, exposure })`, `coherence({ kind, delay })`. `table.js` was dropped: `trace.run` and `detect` are what P6 calls.
- The face's X runs along its `along` direction (now on every hit); the page mirrors the picture when it is seen from the other side.
- Diffraction by the midpoint rule with a points budget, and the sharp shadow where the integral would cost too much (physics doc §9). The meter's interference terms are closed-form overlaps, so fringes finer than any grid cannot alias into its reading.
- The trace now records what P5 needs: the source's kind and the face's direction on each hit, and the hole's centre and the amplitude factors on each aperture. The shares of a beam through a hole moved from trace.js to gauss.js (`shareInSlit`, `shareInHole`), for the meter too.
- The camera's pixels count the real 3.45 µm pixel's light whatever the grid's spacing, so P6 can show a coarser picture with true exposure.

P4 notes:
- `sources.js`, `parts.js`, `trace.js`. A part is built in its own frame (u along its axis, w to its left, from its post), as faces with a type; the tracer turns them onto the table and follows every source's beams breadth-first. One table, one call: `trace.run({ parts, bounds })`.
- Simple on purpose: thin parts (polarizer, wave plates, filter, apertures, detectors) are planes with no thickness, so they add no phase or group path and ignore their tilt; an optic passes its whole beam if the central ray is inside its clear aperture and stops it on the mount if not, so only the iris, slit and pinhole clip a beam; a grating's orders keep their efficiency, not the grooves' phase across the face; the plate splitter has no wedge, so its back face's ghost is not made (it is AR-coated anyway).
- The wave plate's common delay (the P3 note) is left out with its thickness: thin parts add no path. A visible effect needs a plate in one arm of an interferometer only, and then it is a constant shift of the fringes.
- An equilateral prism meets the beam head on at about −30° (the doc's minimum deviation at 62.8° on the first face); unturned, the light hits the second face past the critical angle.
- After a hard aperture the beam goes on as the doc's fitted Gaussian; each hit carries the aperture and the ABCD matrices from it to the detector, for P5's diffraction.

P3 notes:
- `js/playground/engine/` = `complex.js`, `glass.js`, `gauss.js`, `polar.js`, `surfaces.js`: plain scripts adding to the global `OpticsEngine`, the laser engine's rules (tests/playground/engine-rules.test.js; the forbidden-words checker now lives in tests/laser/helpers.js for both). They use `LaserEngine.check` for the functions that take physical values; the arithmetic the tracer calls in its inner loop (complex numbers, `gauss.propagate`/`multiply`, `polar.transform`/`power`/`stokes`/`ellipse`, the hit and direction functions) does not check its inputs.
- Not in index.html yet: nothing on the page uses the engine before P6, which adds the `<script>` lines (after js/laser/engine/check.js).
- A surface's or mirror's shape is passed as its curvature c = 1/R_s (0 for flat), so a flat face needs no infinite radius.
- A wave plate's matrix is diag(1, e^(iΓ)) turned to its axis; its common delay goes into the phase path with the glass (P4).
- The doc's TIR phase difference was 39.48°; the closed formula and the engine give 39.47° (fixed in the doc).
- No mutation check for the playground (the owner: educational, keep it simple); the tests check the doc's §12 values directly.

P2 notes: the drawer shows a picture of each part with its name under it (the owner's wish); the beamsplitter cubes sit in cage cubes (the owner's photo); the angled view tilts 15–75° (the owner's choice, was 30–45°); the parts' metal takes RoomEnvironment's reflections, the table stays matte. The models are first drafts from primitives, to refine with the owner. After the owner's review the inspector column went: the board is bigger, pinned as the page scrolls, and the chosen part's name and words are a card in its corner (P6 put the settings and readouts in that card).

P1 notes:
- three.js 0.188 ships no minified build: `three.module.js` + `three.core.js` are about 430 KB gzipped, downloaded only when the playground first comes on screen.
- The site is English-only at the moment (`SUPPORTED_LANGS` in `js/main.js`), so the language-switch rebuild was checked by firing `lang:changed`: one canvas after three rebuilds.
- P1b (the owner's review, 2026-12-30): the page head removed; the Top/Angled switch is now an eye button on the view; the table is 10 × 6 m and fades into the room, so it looks endless; the holes are drawn in the shader, sharp at any zoom; no shine or reflections (matte steel, even light). The hint fits the view shown.

## Verification (UI stages)

`node --test` passes. In the browser: opens from the Labs banner and a direct URL; both views and the glide work; works at 375 px; no console errors; scrolling away stops rendering; two language switches leave one renderer; three is downloaded once; the laser lab and the other labs still work.
