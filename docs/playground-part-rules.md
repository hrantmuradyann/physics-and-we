# Optics playground: the rules every part follows

These rules decide whether the light on the table is right. The owner set them on 2026-12-31. They apply to every part on the table now and to **every part added later**. Before you add a part, read this file. When it's done, go through the checklist at the end and write its tests.

The physics behind the rules is in `docs/playground-physics.md` §4 and §7. The code is in `js/playground/engine/trace.js` (`interact`, `outlineOf`, `pastPart`, `throughOpening`, `cutTo`) and `js/playground/engine/parts.js` (`build`, `reachOf`, `SIZES`).

## 1. Light outside a part goes on past it

A beam can be wider than the part it meets. The part does not stop or bend the whole beam. The light that misses the part goes on in a straight line, unchanged, as if the part were not there.

The owner's words, first about a lens: "part of it should go through the lens, and part of it should go as it goes, like there is nothing on its road". Then: "should work for everything".

How it works (`pastPart` in trace.js):
- Every part, light sources too, has a **reach**: how far its faces go across its axis. `build()` in parts.js works it out from the faces (`reachOf`).
- Seen along the beam, the part counts as a disc of that radius round its centre. A light source's housing is long, so it counts as a tube (`tube`, its length): a disc from the front, a long rectangle from the side (`outlineOf` in trace.js).
- The share of the beam outside that outline is 1 − `shareOnTube(reach, middle, cos θ, offset, wh, wv)`; for a disc this is `shareInHole(reach, offset, wh, wv)`. That share goes on as a new beam with the same direction, width and wavefront. The new beam skips this part's faces (`skip`).
- Nothing is added when less than 10⁻³ of the beam is outside the disc (`CLIP`).
- The light that went past keeps the part's **shadow** (`shadows` on the beam, `lit` its share outside them): it is dark where the part stood, in units of the beam's own width, so the shadow grows and shrinks with the beam. A second part right behind the first gets no light in that shadow, and the light round a part does not interfere with the light through it. Every share of a beam must be taken with its shadows: pass `arrived.shadows` to `shareInHole`, `shareInBox` or `shareOnTube` and divide by `arrived.lit`.

For a new part, there is nothing extra to write, as long as its faces are its real size: the optic's faces and its metal outline (`body()`, rule 4). The reach comes from them.

At first light sources were left out of this rule, and a laser stopped a whole wide beam on its front (the owner found it the same day: "why light isnt passing? fix this sort of things"). No part is left out now. A new part that is long, as a laser is, gives its length as `tube` in `build()`.

Two things use the same outline (`finish.outline` and `finish.share` on the segment):
- The spot where light stops is drawn no bigger than the part (`spotOf` in light.js).
- The board's notes ("Some light goes back into the laser") count only the light that fell on the part.

## 2. An optic acts only on the light that falls on its opening

The light that falls on an optic's clear opening is the only light the optic works on. The rest is split up:

- **In the opening:** the middle of the beam is bent, reflected, polarized or filtered.
- **On the metal:** the ring that lands on the mount between the opening and the edge of the part is stopped.
- **Outside the part:** the light goes on past it (rule 1).

How it works (`throughOpening` in trace.js):
- Each optic face has `clear`, the radius of its opening in m.
- The opening is a disc facing along the part's axis. A window in the side of a cage (the cubes, the prism) has `cage: true`, and its disc faces whichever side the light comes through.
- Seen at an angle θ, the disc is an ellipse, a·cos θ wide and a high. So the share that gets through is `shareInHole(a, |offset| / cos θ, wh / cos θ, wv)`. A mirror at 45° therefore takes less of the beam's width than one facing it square on.
- The beam that goes on is the fitted Gaussian of physics doc §9 (`cutTo`, the same code the iris uses).
- The opening is kept on the beam for the diffraction behind it. `detect.js` takes it as a round hole of the same area, radius a·√cos θ.
- Nothing changes when more than 1 − 10⁻³ of the beam is inside the opening.

For a new part:
- Give `clear` to every face where light can enter the optic from the air. That includes faces the light usually meets from inside, if it can also reach them from outside: the plate splitter's back face, or the flat face of a lens that is turned round.
- Apertures (iris, slit, pinhole) and detectors get **no** `clear`. They work out the light they take themselves (`aperture()` in trace.js, and `detect.js`). Only rule 1 applies to them.

## 3. Only light that comes from somewhere else is cut

Every beam a part sends on remembers that part (`came`). Rules 1 and 2 apply only to light that arrives from somewhere else. So a beam inside a lens or a cube is not cut a second time by the same part, and neither is a beam leaving the plate splitter.

A beam that comes back to the same part after passing other parts is cut again, which is correct.

For a new part, there is nothing to write. But never make beams outside `interact()`.

## 4. Metal stops light

This rule dates from stage P10.
- Seen from above at the beam's height, every mount, cage and housing is a rectangle of metal walls (`body()` in parts.js). The walls have round holes only where the light goes in and out, as in the part's 3D model.
- The walls reach 0.5 mm past the optic's face (`LIP`). So a beam running exactly along a face meets a wall.
- **No light is ever drawn through metal.** A part that light crosses at an angle needs a mount that leaves that way open, in the engine and in the 3D model alike. The plate splitter stood in a mirror's thick two-plate mount until 2026-12-31, and at 45° its light ran through the back plate (the owner: "this beamsplitter plates design is bad, light goes through it"); it is now in a ring no deeper than its glass.
- A mirror's back is solid metal (`mirrorBack`). A detector's housing stops light coming from behind it.

For a new part: its faces end with a `body({ … })` that matches its 3D model. Test that light sent along the part, edge on, is stopped.

## 5. Round optics have a size

Every round optic has a **Diameter** slider on its card, in cm, and starts at 1 inch (25.4 mm). Its mount grows with it, and a shorter post keeps the optic's middle at the beam's height.

| Part | Size range | Why it stops there |
|---|---|---|
| lens | 10–100 mm | also no wider than `lensMaxDiameter(focal)` = 0.99·2R_s, since its curved face is part of a sphere of radius R_s = \|f\|(n − 1) |
| mirror, plate splitter, ND filter, slit/pinhole mount | 10–75 mm | a bigger mount would no longer stand on a post above the table |
| polarizer, half-wave plate, quarter-wave plate | 10–50 mm | a rotation mount is the widest mount for its optic |

What a new round optic needs:
- **Engine:** a `size` in `DEFAULTS` (INCH) and a range in `SIZES`; `readSettings` then checks it. `facesOf` scales the optic and its mount by k = size / INCH. The lens is different: its glass radius is size/2, its ring is 3.8 mm round the glass, and the glass stays centred where it was, so no focus moves.
- **Page:** put `SIZE` in the kind's `CONTROLS` in page.js. `controlsFor` fills in the minimum, maximum and steps from the engine's `SIZES`.
- **3D model:** add the kind to `GROWS` in models.js. Its head (everything but the post) is then scaled about the beam's height and stands on a new post. If the optic gets wider but no thicker, as the plate splitter does, set `sameDepth` on its group. A model that has to change shape with its size is made from the size instead (as `lensAssembly` is), and `updatePart` returns true so the scene measures the part again.
- **Tests:** `site.test.js` checks that every kind in `SIZES` has the `SIZE` row and is in `GROWS` (or is the lens).

Not sized, on purpose:
- the mirror on the moving stage (the stage would have to grow too);
- the iris (it has its own opening slider, up to 25 mm);
- the cubes and the prism (in cages);
- the grating, the detectors and the light sources.

## 6. Narrow beams in wide holes

Every share of a beam through a hole or a slit comes from `G.shareInHole` or `G.shareInSlit`. Never add up a hole in coarse steps of your own.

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
- They interfere as far as three things allow: their paths differ by less than the light stays in step (`sources.js`, each source's spectrum), their polarizations are not at right angles, and they lie on top of each other.

What a new part needs, so that this stays right:
- Its beams come from `onward()` or `reflected()` in trace.js, which carry the phase path, the group delay, the Jones matrix and the beam's width. A part that delays the light must add to both paths. A mirror face uses `reflected()`, which also swaps the beam's left and right.
- Its Jones matrices keep the phases between its outputs. A lossless splitter's matrix must be unitary (§5 of the physics doc): otherwise light is made or lost where two beams meet. What is on each side of its coating sets the phase of a reflection (`polar.splitter`): the same glass on both sides, a quarter wave from either side; air and glass, half a wave from the air and none from the glass.
- A new light source gives its real spectrum in `SOURCES`, from a measurement if there is one.
- **Test:** put it in one arm of an interferometer and check that the outputs still add up to the light that went in.

## 10. The ready setups stay clean

When a rule changes what a ready setup shows, fix the setup the way a lab would, not the rule.

For example, the lamp's beam is about 14 mm wide at the slit in the prism setup. Some of it went round a 1-inch slit mount and washed white light over the spectrum. The fix was to give the slit a 2-inch mount (`size: 50.8e-3` in setups.js).

In the Michelson, half of the light comes back to the laser through the spreading lens. With the lens 15 cm away, that light was 5 cm in radius at the laser and most of it went round it. The fix was to put the laser 2 cm behind the lens, where the light still falls on the laser's front.

## The parts now

The reach comes from `build()`, the opening from the faces' `clear`, both in mm at the default size. A sized part's numbers grow by k = size / 25.4 mm. For the lens, the opening is size/2 and the reach is size/2 + 3.8 mm.

| Part | Reach | Opening (`clear`) | Size |
|---|---|---|---|
| HeNe (tube 300 long) | 22.2 | none | — |
| green, violet, single-photon source (tubes 73, 40, 45 long) | 12.7 | none | — |
| lamp (tube 98 long) | 15.3 | none | — |
| mirror | 19 | 12.7 | 10–75 |
| mirror on a stage | 19 | 12.7 | — |
| plate splitter | 16.5 | 12.7 (both faces) | 10–75 |
| cube splitter, polarizing cube | 20.5 | 15.5, cage window | — |
| polarizer, λ/2, λ/4 | 27 | 11 | 10–50 |
| lens | 16.5 | 12.7 | 10–100 |
| iris | 21.9 | none (its own sums) | — |
| slit / pinhole | 16.5 | none (its own sums) | 10–75 |
| ND filter | 16.5 | 11.5 | 10–75 |
| prism | 20.5 | 15.5, cage window | — |
| grating | 17.5 | 12.5 | — |
| screen | 30 | none (detector) | — |
| power meter | 16.5 | none (detector) | — |
| camera | 21 | none (detector) | — |
| photon detector | 17 | none (detector) | — |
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

- A part counts as a disc as seen along the beam: its reach for rule 1, its opening for rule 2. A square cage counts as a disc of half its side.
- A beam whose middle misses a part passes it whole, even if the beam's edge overlaps the part.
- A beam whose middle hits a part's metal stops there. Only its light outside the part's reach goes on.
- A beam that is cut goes on as a fitted Gaussian, not with its true cut profile. A detector behind it still shows the diffraction from the hole, as it does behind an iris.
- Everything is in one horizontal plane. The part's reach is also how far it goes up and down (a disc).

## Checklist for a new part

1. Its faces are its real size, and its `body()` matches its 3D model (rules 4 and 1).
2. Every optic face light can reach from the air has `clear`; a window in a cage side also has `cage: true` (rule 2).
3. If it is a round optic: a `size` in `DEFAULTS`, a range in `SIZES`, the faces scaled by k, `SIZE` in its `CONTROLS`, and the kind in `GROWS` (rule 5).
4. Tests in `tests/playground/trace.test.js`:
   - a beam wider than the part: the beam that goes past runs straight on with 1 − the share inside its reach, and the middle is cut to the share inside its opening (tilted too, if the part can be turned);
   - a beam that fits: one beam on, uncut;
   - light sent along the part, edge on, stops;
   - if it is used at an angle: light crosses it that way from every side, at every size, with nothing lost on the metal;
   - if sized: a size past its maximum is refused.
5. `node --test` passes. This includes "the part rules hold for every part" in `trace.test.js`, which checks every part on its own: a reach, `clear` on every optic face light can meet from the air, and a 1-inch default size. "A wide beam goes on past every part, from every side" sends a wide beam at every part, turned six ways. It also includes the ready setups in `setups.test.js` (rule 10).
6. In one arm of an interferometer, its light still adds up right (rule 9; `detect.test.js` has a Michelson and a Mach–Zehnder to copy).
7. Update physics doc §11, `CLAUDE.md` and the table above.
