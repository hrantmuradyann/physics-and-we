# Optics playground: the rules every part follows

These rules decide whether the light on the table is right. The owner set them on 2026-12-31. They apply to every part on the table now and to **every part added later**. Before you add a part, read this file. When it's done, go through the checklist at the end and write its tests.

**Every part is checked by code** (the owner, 2026-12-31: "I need this to be checked"). Run it while you build a part:

```
node tests/playground/part-checks.js mirror     # one part
node tests/playground/part-checks.js            # all of them
```

It also runs in `node --test` for every part in the engine's list, so a wrong part cannot get through. What it checks, and what only a person can see, is under "The check" near the end.

The notes to write on (sticky note, notebook page, lab tape, arrow) are the only things on the table that are not parts in this sense: they lie flat, 10 cm under the beams, so light never meets them. The engine does not know them (`optics` in page.js keeps them out of every trace), and these rules do not touch them.

The physics behind the rules is in `docs/playground-physics.md` §4 and §7. The numbers of each part are in its §11, §16 and §17. The code is in `js/playground/engine/trace.js` (`interact`, `outlineOf`, `pastPart`, `throughWindows`, `cutTo`) and `js/playground/engine/parts.js` (`build`, `extentOf`, `SIZES`).

## 1. Light outside a part goes on past it

A beam can be wider than the part it meets. The part does not stop or bend the whole beam. The light that misses the part goes on in a straight line, unchanged, as if the part were not there.

The owner's words, first about a lens: "part of it should go through the lens, and part of it should go as it goes, like there is nothing on its road". Then: "should work for everything".

How it works (`pastPart` in trace.js):
- Every part, light sources too, has a **reach**, how far its faces go across its axis. `build()` in parts.js works it out from the faces (`extentOf`).
- Seen along the beam, the part counts as a round tube as wide as its walls are from there: a disc from the front, a rectangle from the side, both at an angle (`outlineOf` in trace.js). A part with flat sides and a height of its own is a rectangle from every side: the screen's card, as wide and as high as it is set, the glass block, the right-angle prism and the calcite (`halfHeight` from `build()`, null for every other part). Until 2026-12-31 only the sources did, and every other part was a flat disc from all sides: a thin beam on the corner of a mirror's mount went on as if the mount were not there. The check found it.
- The share of the beam outside that outline is 1 − `shareOnTube(reach, middle, cos θ, offset, wh, wv)`; for a disc this is `shareInHole(reach, offset, wh, wv)`. That share goes on as a new beam with the same direction, width and wavefront. The new beam skips this part's faces (`skip`).
- Nothing is added when less than 10⁻³ of the beam is outside the disc (`CLIP`).
- A part small in a very wide beam takes less than 10⁻³ of it. It still gets its light and leaves its shadow wherever the light is bright enough to be drawn (`tooLittle`).
- The light that went past keeps the part's **shadow** (`shadows` on the beam, `lit` its share outside them; none when all of the light went through a gap inside the part's outline, as beside a prism's glass): it is dark where the part stood, in units of the beam's own width, so the shadow grows and shrinks with the beam. A second part right behind the first gets no light in that shadow, and the light round a part meets the light through it only at the shadow's edge. The shadow's edge is not sharp (2027-01-02, `shadow.js`, physics doc §9): a laser's light makes fringes there and a bright dot in the middle behind something round, a lamp's shadow is blurred. Every share of a beam must be taken with its shadows: use `onTube` or `inBox` in trace.js and divide by `arrived.lit`.

**Behind a part it is dark** (the owner, 2027-01-02: "there should be solid foundation - if there is some part, light doesnt go through it"). Until then the light past a part was drawn as if it had no shadow in it, and only the head of a part counted, not its clamps, post and foot. Now every part is made of **solids** (boxes, tubes and standing discs at their real size, `outlines.js`), and the light that goes past loses what falls on each of them, in the place where that piece stands. The page draws the shadows too (rule 8).

Three things follow:
- Light that goes through a gap in a part (between a cage's windows, in the 2 mm slot of a mirror's mount) is a beam of its own, as wide as the gap. It is not the whole beam.
- The pieces a part cuts a beam into (through its opening, past it, through a gap) never have light in the same place, near or far. Each remembers which piece it is (`parted`, `pieceOf` in trace.js), and `detect.beams` never takes two of them for one beam. Without that, an iris opened to 25 mm lost the light round its mount.
- A part that is moved or turned a little changes the light behind it a little. A jump means a fault.

For a new part: its faces at their real size, the optic's and the metal outline's (`body()`, rule 4), give the reach. Then its solids in `outlines.js`: where its posts stand (`POSTS`), its clamps and whatever else can stand in a wide beam (`CLAMPS`, or `CLAMPS_SET` when a setting changes them), and `BODIES` if its body is more than one simple solid. The `shade` check says what is missing.

At first light sources were left out of this rule, and a laser stopped a whole wide beam on its front (the owner found it the same day: "why light isnt passing? fix this sort of things"). No part is left out now.

Two things use the same outline (`finish.outline` and `finish.share` on the segment):
- The spot where light stops is drawn no bigger than the part, or than the face it lands on (`finish.spot`, `spotOf` in light.js).
- The board's notes ("Some light goes back into the laser") count only the light that fell on the part.

## 2. An optic acts only on the light that falls on its opening

The light that falls on an optic's clear opening is the only light the optic works on. The rest is split up:

- **In the opening:** the middle of the beam is bent, reflected, polarized or filtered.
- **On the metal:** the ring that lands on the mount between the opening and the edge of the part is stopped.
- **Outside the part:** the light goes on past it (rule 1).

How it works (`throughWindows` in trace.js):
- Rays across the beam find the stretches of it that get through the optic, all of a stretch by the same way. Each stretch goes on as a beam of its own, with its share of the light. A cube turned by 30° in a wide beam sends light off in three directions, as it does with the thin beams the wide one is made of.
- The part need not stand in the beam's middle. Whatever part of the beam falls on it, the part works on (`partBeside`, `meetBeside`).
- Each optic face has `clear`, the radius of its opening in m.
- The opening is a disc facing along the part's axis. A window in the side of a cage (the cubes, the prism) has `cage: true`, and its disc faces whichever side the light comes through.
- Seen at an angle θ, the disc is an ellipse, a·cos θ wide and a high. So the share that gets through is `shareInHole(a, |offset| / cos θ, wh / cos θ, wv)`. A mirror at 45° therefore takes less of the beam's width than one facing it square on.
- The beam that goes on is the fitted Gaussian of physics doc §9 (`cutTo`, the same code the iris uses).
- The opening is kept on the beam for the diffraction behind it. `detect.js` takes it as a round hole of the same area, radius a·√cos θ.
- Nothing changes when more than 1 − 10⁻³ of the beam is inside the opening.

For a new part:
- Give `clear` to every face where light can enter the optic from the air. That includes faces the light usually meets from inside, if it can also reach them from outside: the plate splitter's back face, or the flat face of a lens that is turned round.
- Glass that stands free, with no mount round it (the glass block, the right-angle prism, the calcite), has rectangular sides: give each face `high`, half its height, and `clear`, half its width; `build()` gives the part a `halfHeight`. The light is then cut to a rectangle.
- Apertures (iris, slit, two slits, pinhole, slide) and detectors get **no** `clear`. They work out the light they take themselves (`aperture()` in trace.js, and `detect.js`). Only rule 1 applies to them.

## 3. Only light that comes from somewhere else is cut

Every beam a part sends on remembers that part (`came`). Rules 1 and 2 apply only to light that arrives from somewhere else. So a beam inside a lens or a cube is not cut a second time by the same part, and neither is a beam leaving the plate splitter.

A beam that comes back to the same part after passing other parts is cut again, which is correct.

For a new part, there is nothing to write. But never make beams outside `interact()`.

## 4. Metal stops light

This rule dates from stage P10.
- Seen from above at the beam's height, every mount, cage and housing is a rectangle of metal walls (`body()` in parts.js). The walls have round holes only where the light goes in and out, as in the part's 3D model.
- The walls reach 0.5 mm past the optic's face (`LIP`). So a beam running exactly along a face meets a wall.
- A hole right through a mount has its own wall, as deep as the mount, so light that goes in at a slant stops where it meets the metal inside. The cage's windows have theirs too.
- A part that is not one plain block is several `body()`s, as its model is: the two plates of a mirror's mount with the gap between them, a rotation mount's two rings, a small laser's tube, holder and cable end.
- **No light is ever drawn through metal.** A part that light crosses at an angle needs a mount that leaves that way open, in the engine and in the 3D model alike. The plate splitter stood in a mirror's thick two-plate mount until 2026-12-31, and at 45° its light ran through the back plate (the owner: "this beamsplitter plates design is bad, light goes through it"); it is now in a ring no deeper than its glass.
- A mirror's back is solid metal (`mirrorBack`). A detector's housing stops light coming from behind it.

For a new part: its faces end with a `body({ … })` that matches its 3D model to about a millimetre. The check compares the two from 24 directions.

## 5. Round optics have a size

Every round optic has a **Diameter** slider on its card, in cm, and starts at 1 inch (25.4 mm). Its mount grows with it, and a shorter post keeps the optic's middle at the beam's height.

| Part | Size range | Why it stops there |
|---|---|---|
| lens, cylindrical lens | 10–100 mm | also no wider than `lensMaxDiameter(focal)` = 0.99·2R_s, since its curved face is part of a sphere of radius R_s = \|f\|(n − 1) |
| mirror, curved mirror, ND filter, colour filter, slit/pinhole mount, slide | 10–75 mm | a bigger mount would no longer stand on a post above the table |
| plate splitter, partly reflecting mirror, dichroic mirror, one-way mirror | 15–75 mm | the same; under 15 mm a plate's ring would cut light that crosses its 5 mm of glass at 45° |
| polarizer, half-wave plate, quarter-wave plate | 10–50 mm | a rotation mount is the widest mount for its optic |

What a new round optic needs:
- **Engine:** a `size` in `DEFAULTS` (INCH) and a range in `SIZES`; `readSettings` then checks it. `facesOf` scales the optic and its mount by k = size / INCH. The two lenses are different: the glass radius is size/2, its ring is 3.8 mm round the glass, and the glass stays centred where it was, so no focus moves.
- **Page:** put `SIZE` in the kind's `CONTROLS` in page.js. `controlsFor` fills in the minimum, maximum and steps from the engine's `SIZES`.
- **3D model:** add the kind to `GROWS` in the file its model is in (models.js, models-light.js or models-glass.js). Its head (everything but the post) is then scaled about the beam's height and stands on a new post. If the optic gets wider but no thicker, as the plate splitter does, set `sameDepth` on its group. A model that has to change shape with its size is made from the size instead (as `lensAssembly` is), and `updatePart` returns true so the scene measures the part again.
- **Tests:** `site.test.js` checks that every kind in `SIZES` has the `SIZE` row and is in `GROWS` (or is one of the two lenses).

Not sized, on purpose:
- the mirror on the moving stage (the stage would have to grow too);
- the iris (it has its own opening slider, up to 25 mm);
- the cubes and the prism (in cages);
- the small ball (its diameter is its own slider, 1–10 mm, `BALL` in parts.js);
- the glass block, the right-angle prism, the calcite, the doubling crystal, the sugar-water tube and the Faraday rotator (one size each; a wide beam goes past them);
- the grating, the detectors and the light sources. The screen isn't round: it has a **Width** (4–50 cm) and a **Height** (4–16 cm) of its own (`SCREEN_SIZES` in parts.js; the owner's wish, 2026-12-31). The beam is 10 cm above the table and the card's middle is at the beam, so a higher one would reach the table.

## 6. Narrow beams in wide holes

Every share of a beam through a hole or a slit comes from `G.shareInHole` or `G.shareInSlit` (two slits: the sum of each one's). Never add up a hole in coarse steps of your own.

`shareInHole` adds up over the beam's own height (±6w) when the beam is much smaller than the hole. Steps over the whole hole missed a narrow beam: an iris opened to 25 mm let only 77 % of the HeNe through, when it should be 100 %.

## 7. Parts can stand anywhere on the table

Parts can stand anywhere on the 10 × 6 m table top.
- The tracer runs on `setups.LIGHT_BOUNDS`, and the scene's area for placing parts is the same.
- A new part must not assume it stands near the middle of the table, or near the ready setups' parts (`setups.BOUNDS`).

## 8. What is drawn follows the engine

The board draws no light under 10⁻⁴ of its source's power, and fades it in up to 10⁻² (`LEFT_OVER` in light.js). Crossed polarizers pass 3.5 × 10⁻⁵ of the laser, as real ones do, so they look dark.
- If light after a new part should look dark, check that the engine gives less than 10⁻⁴ there.
- If it should show, check that it stays above that.

Light spread very wide also fades (`SPREAD` in light.js): the share of its own colour's power, divided by the beam's width. It is full from 1 per metre and gone at 0.1 per metre. So a cone fades out as it opens, and the last 0.4 % of a laser's light going round a housing does not show. Don't raise `FAINT` for this instead: the colours behind the prism are just as weak in watts, and they went out with it.

## 9. Light that comes together adds as waves

Interference works with every part, not only in the ready setups (the owner, 2026-12-31: "if distances are equal in michelson interferometer, or phases of light, interference should happen").
- Two pieces of one source's light on the same way are one beam, added as waves (`detect.beams`). The board draws that sum, and the cards read it. Where the light cancels there is no beam, and the light is found at the other output.
- On a detector they add point by point (`detect.image`), and its card says in words why the place is bright, dark or striped (`detect.meeting`; the words are `meeting` in data/playground.json).
- **Lasers are ideal** (the owner, 2026-12-31): a beam never gets weaker just because it went some distance. It loses no power on the way and stays in step with itself for ever. It gets fainter only where it gets wider, and loses power only in the parts it meets.
- Beams interfere as far as three things allow: white light's paths must be equal to about a thousandth of a millimetre (a laser's may differ by any distance), their polarizations are not at right angles, and they lie on top of each other.

What a new part needs, so that this stays right:
- Its beams come from `onward()` or `reflected()` in trace.js, which carry the phase path, the group delay, the Jones matrix and the beam's width. A part that delays the light must add to both paths. A mirror face uses `reflected()`, which also swaps the beam's left and right.
- Its Jones matrices keep the phases between its outputs. A lossless splitter's matrix must be unitary (§5 of the physics doc): otherwise light is made or lost where two beams meet. What is on each side of its coating sets the phase of a reflection (`polar.splitter`): the same glass on both sides, a quarter wave from either side; air and glass, half a wave from the air and none from the glass.
- Two ways in must not share one way out unless the light in them is at right angles. A mirror that passed all light from one side and reflected all light from the other would send both out together, up to twice what came in. The one-way mirror (`polar.oneWay`) is an optical isolator instead: it works for light polarized along its axis, turns what it reflects by 90°, and absorbs the rest.
- A new laser has the spectrum `ONE_COLOUR` in `SOURCES`; only a lamp has a band (`"band"`) or lines (`"lines"`).
- A medium that turns the polarization on the way through it says so in `build().filling`: `turn(lam)` when it turns the same whichever way the light runs (sugar), `alongTurn(lam)` when light coming back turns the opposite way in its own frame (the magnet). Never take the transpose of the way there for the way back: it is wrong for the magnet.
- A face that reflects some of the light must let that much less through. The grating's flat face did not until 2026-12-31: it reflected 4 % and still passed all of it.
- **Test:** the check puts it in one arm of an interferometer (a splitter: as its splitter) and adds up the outputs.

## 10. The ready setups stay clean

When a rule changes what a ready setup shows, fix the setup the way a lab would, not the rule.

For example, the lamp's beam was about 14 mm wide at the slit in the prism setup. Some of it went round a 1-inch slit mount and washed white light over the spectrum. The fix was to give the slit a 2-inch mount (`size: 50.8e-3` in setups.js).

In the Michelson, half of the light comes back to the laser through the spreading lens. With the lens 15 cm away, that light was 5 cm in radius at the laser and most of it went round it. The fix was to put the laser 2 cm behind the lens, where the light still falls on the laser's front.

## 11. A laser wherever a real table would have one

The owner (2026-12-31): "I need the physics, the fundamental to be right, then it doesn't matter how I construct things. If in a real lab there will be a laser, I need it to be here as well. Don't focus on things to work only if the setup is 'right'."

- The engine knows no right setup. It follows the light out of a rod's ends through whatever stands there and asks whether it comes back and grows (`js/playground/engine/lasers.js`, physics doc §15). Never write a condition such as "a mirror on each side".
- A new part needs nothing extra for this, as long as its faces and Jones matrices are right: the laser finds its way through the part with the same tracer as every other light. The one exception is a part whose loss grows with the light: `rods.js` works the laser and the doubling crystal out together.
- A new kind of face must also be known to `wayThrough` in trace.js, which follows one ray through a part, or a wide beam on it is cut wrongly. The check `beside` finds that.
- **Test:** the checks `beside` and `laser` put the part anywhere in a wide beam and anywhere between a laser's mirrors, turned any way.

## The parts now

The reach comes from `build()`, the opening from the faces' `clear`, both in mm at the default size. A sized part's numbers grow by k = size / 25.4 mm. For the two lenses, the opening is size/2 and the reach is size/2 + 3.8 mm.

| Part | Reach | Opening (`clear`) | Size |
|---|---|---|---|
| HeNe (315 long with its cable's end) | 22.2 | none | — |
| green, violet, single-photon source (81, 48, 48 long) | 16.5, their holder | none | — |
| laser of any colour (68 long with its fibre's end) | 16.5, its holder | none | — |
| entangled photon source (70 long, its middle at the post) | 14 | none | — |
| lamp (106 long) | 15.3 | none | — |
| gas lamp (100 long with its cable's end; the tube above and below its block is not in the beam's plane) | 16 | none | — |
| mirror | 19 | 12.7 | 10–75 |
| mirror on a stage | 19 | 12.7 | — |
| curved mirror | 19 | 12.7 | 10–75 |
| partly reflecting mirror | 16.5 | 12.7 (both faces) | 15–75 |
| one-way mirror | 16.5 | 12.7 | 15–75 |
| plate splitter | 16.5 | 12.7 (both faces) | 15–75 |
| cube splitter, polarizing cube | 20.5 | 15.5, cage window | — |
| polarizer, λ/2, λ/4 | 27 | 11 | 10–50 |
| sugar-water tube (201 long, or 101) | 15, its end caps | 10 (both windows) | — |
| Faraday rotator (40 long) | 22, its magnet | 5 (both ends) | — |
| calcite crystal (28 long) | 17.35, its leaning sides | 12.5 wide, 10 high (both faces) | — |
| doubling crystal (oven 18 long) | 15, its oven | 1 (both ends of the crystal) | — |
| lens | 16.5 | 12.7 | 10–100 |
| cylindrical lens | 16.5 | 12.7 | 10–100 |
| iris | 21.85 | none (its own sums) | — |
| slit, two slits, pinhole | 16.5 | none (its own sums) | 10–75 |
| slide (the letter F) | 16.5 | none (its own sums) | 10–75, the letter stays 4 × 6 mm |
| small ball | its own radius, 0.5–5 (1.5 to begin with), from every side; the glass it is glued to does nothing, its clamp is below the light | none | — (the ball itself 1–10) |
| ND filter | 16.5 | 11.5 | 10–75 |
| colour filter | 16.5 | 11.5 | 10–75 |
| prism | 20.5 | 15.5, cage window | — |
| right-angle prism | 20.5, its clamp's bar (and 12.5 up and down) | its whole sides, 25 or 35.4 wide, 25 high | — |
| glass block | 40 (and 25 up and down) | its whole sides, 80 or 40 wide, 50 high | — |
| grating | 17.5 | 12.5 | — |
| dichroic mirror | 16.5 | 12.7 (both faces) | 15–75 |
| ruby rod, Nd:YAG rod (1 mm longer than the crystal, 5–75) | 11, the rings that hold it | 3 (both ends) | — |
| helium-neon tube (301 long) | 12.5 | 1.2, its bore (both ends) | — |
| flashlamp (111 long with its cable's end) | 6 | none | — |
| pump laser 808 nm, 532 nm (115, 175 long) | 16, 18 | none | — |
| screen | 30, half its width (and 37.5 up and down) | none (detector) | width 40–500, height 40–160 |
| power meter | 16.5 | none (detector) | — |
| spectrometer (41 long with its fibre's end) | 11 | none (detector, 5) | — |
| camera | 20.9 | none (detector) | — |
| photon detector | 17 | none (detector) | — |
| photon camera (180 long with its cable's end) | 50 | none (detector, 14) | — |
| beam block | 20 | none (absorbs) | — |

The numbers that decide it all:

| Name | Value | Where | Meaning |
|---|---|---|---|
| `CLIP` | 10⁻³ | trace.js | a beam is cut, or light goes past, only above this share |
| `MIN_SHARE` | 10⁻⁶ | trace.js | light under this share of its source is not traced |
| `LEFT_OVER` | 10⁻⁴, 10⁻² | light.js | no light drawn below the first share of its source; full strength from the second |
| `SPREAD` | 0.1, 1 per m | light.js | the same for the share of its own colour's power over the beam's width |
| `LIP` | 0.5 mm | parts.js | how far the metal reaches past an optic's face |

## Simplified on purpose

- For rule 1 a part counts as one round tube round all of it. A square cage seen from the front counts as a disc of half its side, and light that would pass close beside a small laser's thin tube, inside its holder's radius, counts as stopped.
- A wide beam that gets through a part in several stretches goes on as that many Gaussian beams, each with the power, the middle and the width of its stretch. A stretch with under 10⁻³ of the beam is dropped (`CLIP`).
- A beam that is cut goes on as a fitted Gaussian, not with its true cut profile. A detector behind it still shows the diffraction from the hole, as it does behind an iris.
- Everything is in one horizontal plane. The part's reach is also how far it goes up and down, but for the parts with a height of their own (the screen, the glass block, the right-angle prism, the calcite).

## The check

`tests/playground/part-checks.js` sends a thin laser beam at the part from 24 directions, in 13 places across it, at each of its sizes and shapes. It compares every piece of light with the part's **3D model**, the one the board shows. The engine and the model are written apart, so a mistake in either one shows.

| Check | What it finds | A mistake it would have caught |
|---|---|---|
| `listed` | the engine, the 3D models and the words all have the part | a part without words |
| `stands` | it stands on the table with its optic at the beam's height; its box is lower than the beam | a wide mount's post 2 mm below the table top |
| `metal` | no light is drawn through its metal, from outside or on its way out of a source | the plate splitter in a mirror's mount; the green laser, drawn with its body in front of where its light starts |
| `nothing` | light stops, turns or splits only where the model shows something | the polarizer's glass drawn 4 mm from where it works |
| `works` | light down the middle reaches the optic; a splitter or a one-way mirror takes light at 45° from all four sides; a slit's, two slits' or a pinhole's opening shows from the front and from behind, as many as the engine has | a 10 mm plate splitter, too narrow for its thickness; the slit, drawn on one side of its foil only |
| `energy` | no face sends on more light than it gets, narrow beam or wide | the grating's flat face |
| `waves` | in an interferometer the light going out stays the same in all, whatever the phase; a splitter or a one-way mirror is also lit from both sides at once | a splitter without its phase; a one-way mirror that works for every polarization |

All the mistakes in the last column but the first and the last were really on the table until 2026-12-31. `part-checks.test.js` makes some of them again on purpose, to see that the check still catches them.

Two more put the part in light as wide as it is or wider: a lamp's, a red laser's and a violet laser's spread by a lens (`tests/playground/shade-checks.js`, 2027-01-02):

| Check | What it finds | A mistake it would have caught |
|---|---|---|
| `shade` | from 12 sides, in the middle of the light and beside it: behind the model's metal, clamps and post it is dark, and nowhere else. Every triangle of the 3D model is thrown along the light's rays onto the plane behind | white light that went on behind a mirror, a Faraday rotator and a beam block as if they were not there |
| `jumps` | moved across the light in steps of 1.25 mm and turned in steps of 3°, the part lets more or less light past it little by little | a mirror that lost its shadow when the light's middle was right in the slot of its mount |

It allows 2.5 mm along the edges, 0.8 % of the light behind metal and 2.5 % in shadow with nothing in front: the solids are boxes and tubes round the real shapes, each taken flat where it stands.

Two more need no model. They put the part on tables thrown together at random, the same ones each time (`tests/playground/laser-checks.js`; `part-checks.js <part>` reports them too):

| Check | What it finds | A mistake it would have caught |
|---|---|---|
| `beside` | the part anywhere in a wide beam, turned any way: as much light through it, on its metal and past it as for 81 thin beams side by side | a cube that did with all of a wide beam what it does with its middle |
| `laser` | the part anywhere in a ruby rod's light, turned any way, and a mirror wherever light comes out: a laser from the lamp on that thin beams say it needs, and none where no light comes back | an engine that lost the polarization on the way round, or gave up where a splitter takes half the light |

Two things the `laser` check allows for (2027-01-02): a part that bends light only up and down (a cylindrical lens) is left to `lasers.test.js`, like a lens; and light that comes back by a second, faint way (round inside a glass block) may add its amplitude to the main one, so the lamp may be that much weaker.

For more tables than the tests use: `node tests/playground/laser-checks.js bsCube 50`.

**All parts together** (2027-01-02): `random-tables.test.js` puts random parts from the engine's whole list, with random settings, on 60 tables, always the same ones. Nothing may throw, no light may come from nowhere, and every answer must be a number. A new part takes part by itself. For other tables: `node tests/playground/random-tables.test.js 500`.

It allows 1.5 mm where light begins and ends in a surface, and leaves out slivers under 0.6 mm. A model piece that needs more says so: `userData.spread` (the iris's tilted blades) or `userData.hasOpening` (the slit's foil, whose slit is too fine to cut; the light line that stands for the slit has `userData.opening` and must show on both sides).

**What the code cannot see**, so a person looks at it in the browser, in the angled and the top view:

- It looks like the real thing, and its picture in the parts list shows its useful side.
- The beam meets the glass in the middle, and it is easy to see where the light goes in and comes out.
- Nothing hides the beam that a visitor needs to see.
- With each of its settings moved to both ends, the model still fits together: nothing floats, nothing sticks through.
- Its numbers are those of a real part (a maker's data sheet, in the physics doc §11), and the effect it shows is the right one: work out one case by hand or from a textbook and put it in the tests.

## Checklist for a new part

Before any code, write down what a textbook or a data sheet says the part must do, as numbers. They become its tests. Never copy a test's number from what the code prints.

**The engine**
1. Its kind in `KINDS` and `DEFAULTS` in parts.js. Its faces are its real size, and its `body()` matches its 3D model (rules 4 and 1). Its post, clamps and other solids in `outlines.js`, so it is dark behind all of it (rule 1).
2. Every optic face light can reach from the air has `clear`; a window in a cage side also has `cage: true`; a side of free-standing glass also has `high` (rule 2).
3. A round optic: a `size` in `DEFAULTS`, a range in `SIZES`, the faces scaled by k (rule 5).
4. A new kind of face: what it does in trace.js, and `wayThrough` there too (rule 11).
5. A light source: its numbers in `SOURCES` in sources.js. The page adds every part with an `on` setting turned off.
6. A mirror-like part, with one reflecting face towards its front: its kind in `KINDS` in aim.js, so "Aim at a part" works on it, and in `SETTINGS` in aim.test.js. A test fails if only one of the two has it.

**The model**
7. Its builder in `BUILDERS` in models-light.js or models-glass.js (the older parts are in models.js). Its box on the table, if it has one, in `BOXES`. A round optic in `GROWS`.

**The page**
8. Its settings in `CONTROLS` in page.js, `SIZE` among them for a round optic. A source, mirror or laser medium also in `HELP_GROUPS`, so it shares their "?" words.
9. Its id in `NEW` in page.js, which paints it green, as long as the owner wants to see what is new. A new setting of an old part goes there as `"slit.separation"`.

**The words** (data/playground.json, Armenian and English)
10. Its name and its text, in the group where a visitor would look for it.
11. Every setting on its card has a "?" with words that say very simply what changing it does (the owner's wish, 2026-12-31): `help`, for this part alone where the general words do not fit (`diameter-lens`). A setting's name says what it is ("Polarization angle", not "Angle"). `site.test.js` fails for a setting without words.

**The checks**
12. Each setting that changes its shape or its light in `settingsOf` in part-checks.js. The part checks, `beside`, `laser` and the random tables all take their settings from there, and what is not in it is not checked. If the part is used at an angle other than head on or 45°, add that to `worksProblems`.
13. `node tests/playground/part-checks.js <part>` says "All right." Then look at the part in the browser for what the code cannot see ("The check" above).
14. Tests of what it does to the light, against the numbers from the start, in `trace.test.js` or a file of its own. Also:
   - a beam wider than the part: the beam that goes past runs straight on with 1 − the share inside its reach, and the middle is cut to the share inside its opening (tilted too, if the part can be turned);
   - a beam that fits: one beam on, uncut;
   - if sized: a size past its maximum is refused.
15. `node --test` passes. The tests that run for every part by themselves:
   - `part-checks.test.js` and `laser-checks.test.js`: the checks above;
   - `trace.test.js`: a reach, `clear` on every optic face light can meet from the air, 1 inch to begin with, and a wide beam that goes on past the part, turned six ways;
   - `random-tables.test.js`, `table.test.js` (a shared link keeps the part and its settings), `site.test.js` (words, help, sizes);
   - `setups.test.js`: the ready setups (rule 10).

**The docs**
16. The physics doc: §11, a part of §16 or §17 with what is simplified, and its worked numbers in §12. The table above. `CLAUDE.md`.
