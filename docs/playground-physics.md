# Optics playground: the physics

The physics spec for the second lab, the optics playground (hidden route `?view=playground`). 30 Dec 2026; §16 and §17 came on 2 Jan 2027.
Architecture and stages: `docs/playground-plan.md`.

Sources: Born & Wolf, *Principles of Optics*; Hecht, *Optics*; Saleh & Teich, *Fundamentals of Photonics*; Siegman, *Lasers*, ch. 15–17, 20; Kogelnik & Li, Appl. Opt. 5, 1550 (1966); Collins, JOSA 60, 1168 (1970); Schott glass data (via the refractiveindex.info database); Malitson, JOSA 55, 1205 (1965); Ghosh, Opt. Commun. 163, 95 (1999); Thorlabs product pages (read 2026-12-30). Thorlabs part numbers appear only in `docs/` as sources: the site itself uses generic names.

## 0. What is modelled

Visitors put real-looking parts on an optical table. Light is traced from each source through the parts to the detectors. Each piece of light carries:

| Layer | What | Section |
|---|---|---|
| Geometry | the central ray, traced exactly (Snell, reflection) in the horizontal plane | 1 |
| Glass | n(λ) and the group index n_g(λ) from Sellmeier formulas | 2 |
| Beam | an astigmatic Gaussian beam about the central ray (q_h, q_v) | 3 |
| Surfaces | Fresnel, coatings, splitters, gratings, apertures | 4 |
| Polarization | Jones matrices and the source's coherency matrix | 5 |
| Sources | the lasers, the lamps, the photon sources | 6 |
| Tracing | the beam tree and its limits | 7 |
| Interference | fields added on detectors, coherence from the spectrum | 8 |
| Diffraction | the Collins integral after hard apertures | 9 |
| Detectors | screen, camera, power meter, spectrometer, photon detector and camera, beam block | 10 |
| Parts | the numbers of every part; worked values; what is simplified | 11, 12, 13 |
| Laser media | rods, tube and pumps; does the table make a laser | 14, 15 |
| Light's fine detail | two slits, the slide's letter, single and entangled photons | 16 |
| Glass and colours | gas lines, filters, bare glass, curved mirrors, turned polarization, green light, calcite | 17 |

### Conventions (fixed once; every engine file follows them)

- SI units everywhere.
- Time dependence e^(−iωt); a wave travels as e^(+ikz). A phase path ℓ = Σ n·L gives the factor e^(i k₀ ℓ), k₀ = 2π/λ₀.
- Table frame: x along the table, y across it, z up. Every optic's centre is at the beam height, 100 mm, so every beam stays in the horizontal plane.
- Each beam has the transverse basis **h = ẑ × k̂** (horizontal) and **v = ẑ** (vertical); (h, v, k̂) is right-handed. Every plane of incidence is horizontal, so h = p and v = s everywhere.
- Angles of polarization parts: measured from h towards v, which is counterclockwise for an observer looking into the beam. The HeNe's vertical light is at 90°.
- A part passed from its back sees its own axis at **180° − θ** (h flips with k̂). With the same θ on the way back, a λ/4 + mirror isolator does not work; with 180° − θ it turns vertical into horizontal, as in the lab.
- Handedness is named by turning sense only: S₃ = 2 Im(E_h* E_v) > 0 means counterclockwise for an observer looking into the beam. Books disagree on "left" and "right"; the code never uses those words.
- Beam parameter: 1/q = 1/R + i M²λ₀/(π n w²) (the e^(−iωt) form; Siegman's books use e^(+iωt) and the opposite sign of the imaginary part). A beam at distance z after its waist has q = z − i z_R.
- Reduced form: q̂ = q/n, and a length d of glass is B = d/n.
- Amplitudes are power-normalised: |E_h|² + |E_v|² is the beam's power in W, and each transverse profile u is normalised to ∫|u|² = 1.

### Symbols and code names

| Symbol | Meaning | Unit | Code name |
|---|---|---|---|
| λ₀ | vacuum wavelength | m | `lam` |
| n, n_g | refractive index, group index n − λ dn/dλ | — | `n`, `ng` |
| q_h, q_v | beam parameters per axis | m | `qh`, `qv` |
| w, w₀, z_R | 1/e² radius, waist radius, Rayleigh range | m | `w`, `w0`, `zR` |
| R_w | wavefront radius of curvature | m | `Rw` |
| M² | beam quality per axis | — | `m2h`, `m2v` |
| r, t | amplitude reflection and transmission | — | `r`, `t` |
| R, T | power reflectance and transmittance | — | `refl`, `trans` |
| R_s, c | radius of a surface (positive: centre after the surface), and its curvature c = 1/R_s (0: flat; a mirror's is positive when concave) | m, m⁻¹ | `radius`, `curvature` |
| θ, θ′ | angles of incidence and refraction | rad | `theta`, `thetaOut` |
| E, J | Jones vector, coherency matrix ⟨E E†⟩ | √W, W | `E`, `J` |
| M | accumulated Jones matrix of a path | — | `jones` |
| Γ | retardance φ_e − φ_o | rad | `retard` |
| ℓ, τ_g | phase path, group delay | m, s | `opl`, `tg` |
| γ(τ) | normalised coherence function | — | `coherence` |
| d, m, η_m | grating period, order, efficiency | m, —, — | `period`, `order`, `efficiency` |
| OD | optical density | — | `od` |

## 1. Geometry

- A part is data: `{ kind, x, y, angle, settings }` in m and rad. Its optics are surfaces in its own frame: flat segments, circular arcs, the cube's diagonal. Each surface has a type: refract (AR-coated or uncoated), reflect, coated split, polarizing split, absorb, diffract, hard aperture.
- The mount's body is a blocking surface: a beam that misses the clear aperture stops on the metal and leaves a spot there.
- The central ray is traced exactly: Snell's law at every surface, so a beam that hits a lens off centre is steered, as in the lab. Aberrations show only in the central ray's path; the Gaussian about it is paraxial.

## 2. Glass

Sellmeier: n² − 1 = Σ B_i λ²/(λ² − C_i), λ in µm.

| Glass | Used in | B₁, B₂, B₃ | C₁, C₂, C₃ (µm²) | Source |
|---|---|---|---|---|
| N-BK7 | lenses, cube, windows | 1.03961212, 0.231792344, 1.01046945 | 0.00600069867, 0.0200179144, 103.560653 | Schott |
| N-SF11 | prism | 1.73759695, 0.313747346, 1.89878101 | 0.013188707, 0.0623068142, 155.23629 | Schott |
| N-SF1 | polarizing cube | 1.60865158, 0.237725916, 1.51530653 | 0.0119654879, 0.0590589722, 135.521676 | Schott |
| UV fused silica | plate splitter | 0.6961663, 0.4079426, 0.8974794 | 0.0684043², 0.1162414², 9.896161² | Malitson 1965 |
| Ruby (sapphire, n_o) | laser rod | 1.4313493, 0.65054713, 5.3414021 | 0.0726631², 0.1193242², 18.028251² | Malitson & Dodge 1972 |
| YAG | laser rod | 2.28200, 3.27644 | 0.01185, 282.734 | Zelmon, Small, Page 1998 |
| Water, 20 °C | sugar-water tube | 0.5684027565, 0.1726177391, 0.02086189578, 0.1130748688 | 0.005101829712, 0.01821153936, 0.02620722293, 10.69792721 | Daimon & Masumura 2007 |
| TGG | Faraday rotator | 2.74186 | 0.024496 | one term through 1.98 (633 nm) and 1.95 (1064 nm) |
| Calcite, n_o | calcite crystal | n² = 1.73358749 + 0.96464345λ²/(λ² − 1.94325203×10⁻²) + 1.82831454λ²/(λ² − 120) | | Ghosh 1999 |
| Calcite, n_e | calcite crystal | n² = 1.35859695 + 0.82427830λ²/(λ² − 1.06689543×10⁻²) + 0.14429128λ²/(λ² − 120) | | Ghosh 1999 |
| KTP, n_z (light along its axis) | doubling crystal | n² = 4.59423 + 0.06206/(λ² − 0.04763) + 110.80672/(λ² − 86.12171) | | Kato & Takaoka 2002 |
| KTP, n_y (across it) | doubling crystal | n² = 3.45018 + 0.04341/(λ² − 0.04597) + 16.98825/(λ² − 39.43799) | | Kato & Takaoka 2002 |
| Quartz, n_o | wave plates | n² = 1.28604141 + 1.07044083λ²/(λ² − 1.00585997×10⁻²) + 1.10202242λ²/(λ² − 100) | | Ghosh 1999 |
| Quartz, n_e | wave plates | n² = 1.28851804 + 1.09509924λ²/(λ² − 1.02101864×10⁻²) + 1.15662475λ²/(λ² − 100) | | Ghosh 1999 |

B270 (grating substrate) is tabulated only: 1.5341 (435.8 nm), 1.5251 (546.1), 1.5230 (587.6), 1.5207 (643.8).

Worked values (n / n_g):

| | 405 nm | 532 nm | 587.6 nm | 632.8 nm |
|---|---|---|---|---|
| N-BK7 | 1.53020 / 1.5820 | 1.51947 / 1.5489 | 1.51680 / 1.5414 | 1.51509 / 1.5368 |
| N-SF11 | 1.84213 / 2.1011 | 1.79482 / 1.9097 | 1.78472 / 1.8745 | 1.77860 / 1.8543 |
| UV fused silica | 1.46958 | 1.46071 | 1.45846 | 1.45702 |
| quartz n_e − n_o | 0.009542 | 0.009191 | 0.009102 | 0.009045 |

The n at 587.6 nm matches Schott's catalogue n_d (1.51680, 1.78472, 1.71736).

## 3. The beam

- Each segment has an astigmatic Gaussian with q_h and q_v. Its principal axes are always h and v, because every tilt is in the horizontal plane.
- **M² is used only for the lamp.** All three lasers are single-spatial-mode (HeNe TEM₀₀ > 95 %; the diode modules "single-spatial-mode output"), so M² = 1. How the lamp's light (M² ≫ 1) interferes with itself is in §8.
- ABCD law per axis: q̂₂ = (A q̂₁ + B)/(C q̂₁ + D). Matrices in reduced form:
  - free space or glass of length d: [[1, d/n], [0, 1]];
  - curved surface at normal incidence, n → n′: C = −(n′ − n)/R_s;
  - **oblique curved surface (Coddington)**, with P = (n′cos θ′ − n cos θ)/R_s:
    - sagittal (v): [[1, 0], [−P, 1]];
    - tangential (h): [[cos θ′/cos θ, 0], [−P/(cos θ cos θ′), cos θ/cos θ′]];
    - a flat surface is the same with P = 0. That anamorphic factor cos θ′/cos θ is what widens or narrows a beam in a prism or at a grating;
  - curved mirror at incidence θ: C_h = −2/(R_s cos θ), C_v = −2 cos θ/R_s.
- Reflection makes a mirror image in the tangential plane. Gaussians are even, so q keeps A = D = +1 (A = D = −1 would put a false ±i into the amplitude factor).
- Amplitude and Gouy phase per axis: each element multiplies the amplitude by 1/√(A + B/q̂) (q̂ before the element). The product over elements equals the factor of the whole matrix. Through a focus it gives the Gouy phase, −π/2 per axis.
- Because amplitudes are power-normalised, a Fresnel transmission enters as √(n′cos θ′/(n cos θ))·t, so |·|² = T. Multiplying t alone into a power-normalised beam would count the cos ratio twice.

## 4. Surfaces

- **Uncoated glass: Fresnel** (Hecht's form, in our basis r_h = r_∥, r_v = r_⊥):
  - r_v = (n cos θ − n′cos θ′)/(n cos θ + n′cos θ′), r_h = (n′cos θ − n cos θ′)/(n cos θ′ + n′cos θ);
  - t_v = 2n cos θ/(n cos θ + n′cos θ′), t_h = 2n cos θ/(n cos θ′ + n′cos θ);
  - T = (n′cos θ′/(n cos θ))|t|², and R + T = 1;
  - past the critical angle, cos θ′ = +i√(sin²θ′ − 1) (the evanescent wave decays), which gives |r| = 1 and the TIR phases.
  - A perfect conductor's limit gives r_h = +1, r_v = −1, the ideal mirror below.
- **AR-coated faces** (lenses, cubes, wave plates, polarizer, the plate's back) reflect and lose nothing (in reality < 0.5 % per face). Ghosts come only from uncoated faces: prism, ND filters, the grating's substrate.
- **Mirror:** √R·diag(1, −1), R = 0.99 for s and p (broadband dielectric, R_avg > 99 % at 400–750 nm). Circular light changes its turning sense, and two mirrors bring it back.
- **Coated splitters:** reflection s·diag(√R_h, −√R_v), transmission diag(√T_h, √T_v), where s is the reflection's phase:
  - a cube has the same glass on both sides of its coating, so s = i (a quarter wave) from either side. A Michelson's screen is bright at equal arms;
  - a plate has air on one side and glass on the other: s = 1 from the air (half a wave lost, like a mirror), s = −1 from the glass (nothing lost). At equal optical paths a Michelson's screen is dark and the light goes back to the laser.

  With R + T = 1 both are unitary for each axis, so a Michelson's two outputs add up to its input. A real coating of many layers can lie between the two cases; these are the textbook ones.
- **Partly reflecting mirror:** the plate splitter's form with R_h = R_v = R, set on its card from 10 to 99 % (80 % at first), T = 1 − R. Two of them facing each other are a resonator: T is 1 in step and ((1 − R)/(1 + R))² out of step for a plane wave. The page's beam spreads, so its rounds do not quite match and the peak is lower the more of them count: with the 0.5 mm beam and the mirrors 20 mm apart 0.99 at 80 %, 0.97 at 90 %, 0.92 at 95 %, 0.77 at 98 % and 0.61 at 99 %; turning one mirror by 0.02° leaves 0.15, 0.07, 0.03, 0.01 and 0.003 of it. All rounds are counted (§7), so what comes through and what comes back together are what came in.
- **One-way mirror** (an ideal optical isolator, for every colour and angle): light polarized along its axis θ goes through from the back (matrix e e†) and is reflected from the front with its polarization turned by 90° (e⊥ e†); light polarized across the axis is absorbed.
  - Why not a mirror that does it for all light: light passing from the back and light reflected from the front leave by the same way. With the same polarization they would add as waves, up to twice the power that came in. At right angles they cannot, so one polarization can be served, no more.
  - What does it in a lab: the Faraday effect. A crystal in a magnet turns light the same way round whichever way it goes, so between polarizers light gets through one way only. Real isolators are a tube a few centimetres long, made for one colour; ours is a thin plate. The "one-way" windows of police stations are something else: a partly reflecting mirror between a bright room and a dark one.
- **Polarizing cube:** the same form with T_p = 0.95, R_p = 0.05, T_s = 0.0009, R_s = 0.9991 (spec: T_p > 90 %, R_s > 95 %, T_p:T_s > 1000:1, the reflected port only 20:1 to 100:1).
- **ND filter (absorbing glass):** total T = 10^(−OD), including both uncoated faces; inside, T_i = 10^(−OD)/(1 − R₀)². OD is taken as flat over 400–700 nm.
- **Grating** (transmission, 300 grooves/mm, flat entrance, grooved exit):
  - n_out sin θ_m = n_in sin θ_i + mλ/d;
  - tangential ABCD diag(cos θ_m/cos θ_i, cos θ_i/cos θ_m);
  - efficiency (scalar blaze) η_m = K(λ)·sinc²(m − λ_B/λ), λ_B ≈ (n − 1)d tan α = 550 nm for the 17.5° grooves;
  - K(λ) is set so η₁ matches the maker's measured first-order curve (≈ 0.42 at 405 nm, 0.74 at 532 nm, 0.66 at 633 nm), and stays as at the nearest of these below 405 and above 633 nm (first order 0.30 at 1064 nm). The maker's K includes the flat face's Fresnel loss, and that face takes its loss itself when the light crosses it (its 4 % ghost is traced), so at the grooves the traced efficiency is η_m/(1 − R₀); what is left is not traced;
  - no polarization dependence (the maker calls it "relatively polarization-insensitive").
- **Hard apertures** (iris, slit, pinhole): the power through a centred round hole of radius a is 1 − e^(−2a²/w²); off centre, a numerical integral (over the beam's own height ±6w when that is less than the hole: steps over the whole hole miss a narrow beam). The field behind is §9.
- **A beam wider than a part** (the owner, 2026-12-31, first for a lens, then "for everything"; the rules for every part, now and later, with the checklist for a new one: `docs/playground-part-rules.md`): every part reaches a distance R across its axis (its mount, cage or housing). It is a tube of that radius and of length L, from its first face to its last: seen at an angle θ to its axis, a rectangle L·sin θ wide between two round ends R·cos θ wide, 2R high (a disc from the front). The share of the beam outside it goes on past the part with its beam unchanged. An optic with a clear opening of radius a (a lens's glass, a mirror, the plate splitter, a polarizer's or wave plate's window, the ND filter, the grating; a cube's or the prism's cage window) acts only on the middle: the opening is a disc facing along the part's axis (a cage's window: the side the light comes through), seen at θ an ellipse a·cos θ wide and a high, so its share is the round hole's with the beam's width and offset divided by cos θ, and the beam goes on fitted to it (§9; the detectors take it as a round hole of the same area, radius a√cos θ). The metal between stops the rest. Nothing changes when more than 1 − 10⁻³ of the beam is inside the opening. An aperture (iris, slit, pinhole) and a detector do their own sums for the middle; only the light outside them goes past.
- **Sizes**: a round optic's diameter is set on its card, 1 inch by default (the owner's wish, 2026-12-31), its mount k = size/1 inch times as big: a lens 10–100 mm (its glass at most 0.99 of 2R_s, as its curved face is part of a sphere of radius R_s = |f|(n − 1); its ring 3.8 mm round the glass), a mirror, the plate splitter, the ND filter and the slit's mount 10–75 mm (the partly reflecting and one-way mirrors, like the plate splitter, from 15 mm), the polarizer and wave plates 10–50 mm (a rotation mount is the widest for its optic, and the biggest must still stand on a post above the table).

## 5. Polarization

- Element at axis angle θ: T(θ) = R(θ)·T₀·R(−θ), R(θ) = [[cos θ, −sin θ], [sin θ, cos θ]].
- **Polarizer:** T₀ = diag(√T_pass, √T_block), T_block = T_pass/ER, no relative phase. Film polarizer, from the maker's typical curves:

  | λ (nm) | 400 | 450 | 500 | 550 | 600 | 650 | 700 |
  |---|---|---|---|---|---|---|---|
  | T_pass | 0.45 | 0.80 | 0.855 | 0.825 | 0.79 | 0.795 | 0.84 |
  | ER | 250 | 1200 | 6500 | 17500 | 17500 | 18000 | 18500 |

- **Wave plates** (zero-order quartz): T₀ = diag(e^(iφ_o), e^(iφ_e)), the fast (o) axis at θ. Γ(λ) = 2π(n_e − n_o)(λ)·d_eff/λ, with d_eff set so Γ = π (λ/2) or π/2 (λ/4) at the design wavelength. So a 633 nm λ/2 plate used at 532 nm has Γ = 1.21π. Retardance error (< λ/300) is left out. Design wavelengths offered: 405, 532, 633 nm.
- **Coherency matrix** of a source: J₀ = ⟨E E†⟩. Polarized: E E†; HeNe 500:1 vertical: (P/501)·diag(1, 500); unpolarized lamp: (P/2)·I.
- A path's power is tr(M J₀ M†); its Stokes parameters come from M J₀ M†.

**The marks on the beams** ("See the polarization", `ui/arrows.js`). The beam's coherency matrix is split into a fully polarized part p·P and an unpolarized part (1 − p)·P, p the degree of polarization. The polarized part is drawn as the curve its field runs along, E(t) = cos χ cos φ along the azimuth ψ and sin χ sin φ across it, φ growing with time: a double arrow for χ = 0, a circle of radius √½ of that arrow's half length for χ = ±45°. It is drawn in space, along h = ẑ × k̂ and v = ẑ, so a vertical field seen from straight above is a dot. The unpolarized part is a star of four double arrows of half length √((1 − p)/2), since half its power lies along any direction. Under p = 0.1 only the star is drawn and from 0.9 only the curve, as the card's words say it. The size does not show the power.

**The label on a clicked beam** (`ui/beam-pick.js`) gives the light at the point of its axis nearest to the line of sight: the power running that way, and 2w(z), the mean of the two axes, as on the cards.

## 6. Sources

| Source | Model of | λ | Power | Beam | Polarization | Spectrum (coherence) |
|---|---|---|---|---|---|---|
| HeNe laser | HNL050LB | 632.8 nm | 5.0 mW | waist w₀ = 0.405 mm at the output (Ø0.81 mm, 1.0 mrad full: 2λ/(πw₀) = 0.995 mrad) | vertical, 500:1 | one perfect colour: in step at any distance |
| Green laser | CPS532 (DPSS) | 532 nm | 4.5 mW | Ø3.5 mm round, M² = 1 | vertical, 100:1 (assumed) | one perfect colour |
| Violet laser | CPS405 (diode) | 405 nm | 4.5 mW | 3.8 (v) × 1.8 (h) mm, M² = 1 | along the short axis, h, 100:1 (assumed) | one perfect colour |
| Infrared laser (`infrared`) | a continuous Nd:YAG laser | 1064 nm | 0.1–2 W, 1 to begin with | w₀ = 0.5 mm (assumed), M² = 1 | vertical, 300:1 | one perfect colour |
| Pump laser, 808 nm | an ideal beam; real modules are fibre-coupled diodes | 808 nm | 1–30 W, 20 to begin with | w₀ = 0.5 mm, M² = 1 | vertical, 100:1 | one perfect colour |
| Pump laser, 532 nm | a strong DPSS laser | 532 nm | 1–18 W, 15 to begin with | w₀ = 0.2 mm, M² = 1 | vertical, 100:1 | one perfect colour |
| Laser of any colour (`tunable`) | a supercontinuum (white) laser with a filter that picks one colour, at the end of a fibre | 400–700 nm, set by the visitor | 3 mW at every colour (assumed) | w₀ = 0.5 mm, M² = 1 | vertical, 500:1 | one perfect colour (a real one's line is some nm wide) |
| White lamp | SLS201L + collimator | 400–700 nm, 31 samples | 60 mW in all; 7.2 % (4.3 mW) in 400–700 nm | 1/e² radius w₀ = 7 mm, which fills the collimator's Ø24 mm lens (0.3 % of it would lie outside), 2.0° half divergence, so M²(λ) = θπw₀/λ (≈ 1400 at 550 nm) | unpolarized | blackbody 2796 K; each sample a slice 10 nm wide: \|γ\| = ½ at 1 µm |
| Gas lamp | a discharge tube (a spectrum tube) behind the white lamp's collimator | its gas's lines in 400–700 nm, §17 | 2 mW in the visible (assumed) | as the white lamp: w₀ = 7 mm, 2.0° half divergence | unpolarized | each line 0.01 nm wide, \|γ\| = ½ at about 1.3 cm (546 nm) |
| Single-photon source (stage P10) | an ideal one, behind a fibre collimator | 632.8 nm (so the kit's red wave plates fit) | 2 photons a second to begin with (slowed down so each can be seen; the visitor sets 0.5–20, or shoots them one by one, and the chances stay the same): 2hc/λ = 6.3×10⁻¹⁹ W | w₀ = 0.5 mm | horizontal, 1000:1 | one perfect colour |
| Entangled photon source | a crystal in a tube, one photon out of each end (§16) | 632.8 nm, both | 2 pairs a second to begin with; each of the two beams as strong as the single-photon source's | w₀ = 0.5 mm | each alone unpolarized | one perfect colour |

Divergence and polarization of the two diode modules are not on the maker's current page; those numbers are assumptions.

**The lasers are ideal** (the owner, 2026-12-31: "make that laser beam do not get weaker just cause it went some distance ... ideal model"). A beam loses no power on its way, and its light stays in step with itself for ever, so interference is as strong at any path difference. A beam gets fainter only where it gets wider, and loses power only in the parts it meets. Real lasers have several modes, so their fringes fade as the paths differ: a HeNe with 3 modes 435 MHz apart has contrast ½ at 17 cm and none at 34 cm; two pointers measured in "Coherence Lengths of Laser Pointers" (arXiv:2611.26878) have 12.4 cm (green, DPSS) and 1.0 cm (a diode). The engine used those numbers until this change.

The single-photon source is traced like a laser: its beam's power is its photons' energy a second, so it is far too faint for the screen, the camera or the meter. What its light does at each place is the chance that a photon gets there.

## 7. Tracing

- From each source and each spectral sample (lasers: one, at the centre λ; the lamp: 31, 400–700 nm in 10 nm steps, weighted by Planck at 2796 K), the tracer finds the nearest surface hit. That surface returns the child beams (transmitted, reflected, orders, ghosts), each with its ray, q's, Jones matrix, phase path, group delay and power.
- **A beam is more than its central ray.** The ray finds the parts straight ahead, but a part that stands in the beam beside the ray gets the light that falls on it too. Where a beam is wider than a part, or than one face of it, 24 rays across it find the stretches that get through the part's optic, all of a stretch by the same way (`throughWindows`). Each stretch goes on as a beam of its own, with the light that is in it: its power, its middle and its width (twice the standard deviation of the light between its edges). The metal stops the rest, and what is outside the part goes on past it. `tests/playground/laser-checks.js` compares this with 81 thin beams side by side, for every part, anywhere in the beam and turned any way.
- **How little light still counts.** A part takes its light and leaves its shadow where the share on it is over 10⁻³ of the beam, or where the light there is over 3·10⁻³ as bright as in the beam's middle (1.7 w, the edge of the beam as it is drawn), however small the part is. So a 1 mm ball in a 10 cm beam has its shadow too.
- Limits: at most 64 interactions on a path, stop below 10⁻⁶ of the source's power, at most 2000 segments in all.
- **Light going round and round** (`rounds.js`, 2027-01-02). Between two partly reflecting mirrors of 99 % hundreds of rounds count. When a beam comes back to the face it left, on the same way, and its round has only flat faces and keeps its polarization, all rounds to come are worked out at once: the middle by reflection and refraction, the amplitude c^j (c is what one round leaves, a complex number), q growing by the same length each round, and the share inside the nearest edge of an optic. It stops at 5·10⁻⁴ of the amplitude (at most 1200 rounds). The tracer then follows at most 80 of them, for one round each. A round left out is shared among the four chosen ones nearest to it (Lagrange's interpolation of amplitude and phase), so a chosen beam stands for its neighbours and its own power means little: `detect.js` adds them as waves. Lamplight, in step for a micrometre only, is added as powers, in blocks of rounds. Checked in `rounds.test.js` against a sum over every round: within 0.003 for 50 to 99 %, on and off the peak, mirrors turned by 0.005° to 0.1°, and the rings of a focused beam.
- A round with a lens, a curved mirror or a wave plate in it is not worked out like that. Laser light in it is followed for up to 512 interactions. If more than 1 % of the amplitude would be left then, the n-th of N rounds is taken at 1 − n/N: broken off at once the sum can give out more than came in, faded like this it cannot (it is the mean of the sums broken off after 1, 2, … N rounds, Fejér's; its power is never above the full sum's highest). A very sharp resonance of that kind is then too low and too wide, and up to 10 to 15 % of the light is missing at 95 %.
- A beam that leaves the table or goes back into a laser is flagged (the page shows a safety note; feedback into the laser is not modelled).
- Every part's metal stops light (stage P10, after the owner found a beam passing through a mirror turned edge on): seen from above at the beam's height, each mount, cage and housing is a rectangle of metal walls with round holes only where the light goes in and out, as its 3D model is (`parts.js`, `body()`). It reaches 0.5 mm past each optic's face, so a beam running exactly along a face meets a wall. A mirror's back is a solid plate (the page says so: "mirror-back"); a detector's housing behind its face stops light from behind it.

## 8. Interference and coherence

- On a detector face, each arriving beam is its astigmatic Gaussian, evaluated in face coordinates (x = s cos α, plus the tilt's phase k₀ s sin α), with its curvature, Gouy phase and phase path, and a factor √cos α so the face's irradiance integrates to the beam's power.
- Intensity for beams a, b from the same laser:

  I = Σ_a tr(M_a J₀ M_a†)|u_a|² + 2 Re Σ_(a<b) tr(G_ab M_a J₀ M_b†)·u_a u_b*·γ(τ_ab)

  with G_ab = diag(k̂_a·k̂_b, 1) (h vectors of two beams meet at their angle) and τ_ab the difference of group delays. Different sources, different samples of the lamp, and light on opposite sides of the face add as intensities.
- **Temporal coherence:** the lasers are ideal (§6), γ = 1 for any delay. For the lamp γ(τ) follows from its spectrum (Wiener–Khinchin): each sample is a slice of its band, whose envelope dies away with the group delay; the carrier comes from the phase path.
- **Spatial coherence:** lasers are fully coherent. The lamp's beam is in step with itself across only σ = w/√(M⁴ − 1) (a Gaussian Schell-model beam, M⁴ = (M²)²; about 5 µm), so two copies of it lying s apart interfere by e^(−s²/2σ²), and not at all when a mirror has turned one of them left to right (`swaps`).
- **White light** therefore interferes only at equal arms: each 10 nm sample has fringes of its own, and together they wash out within a couple of micrometres of path. The interferometer must also be well lined up: 0.1 mrad of tilt is enough to lose them.
- **Light on the same way** (`detect.beams`): two pieces of one source's light that run along the same line, after a beam splitter has brought them together, are one beam. Its coherency matrix is J = Σ_ab M_a J₀ M_b†·γ_ab·∫u_a u_b*, its power tr J. The page draws and reads these sums, so an output where the light cancels has no beam. A Michelson's or a Mach–Zehnder's outputs together hold all the light that went in, less what the parts absorb.
- **Fringes finer than a picture's points** are averaged over each point's cell: the cross term gets sin(u)/u, 2u being the turn of its phase across the cell, along each axis. Without it, fine rings showed false patterns.
- **Equal arms give no rings.** The two beams then have the same curvature, so the whole spot is evenly bright or dark. Rings need a path difference (and a lens, to curve the waves enough to see), straight stripes a tilt: λ/(2·tilt) apart. This holds for every mirror, on a stage or not.
- A plate splitter makes one Michelson arm pass its glass three times and the other once, so equal distances are not equal optical paths (the plate adds about 5.7 mm of path at 45°, which decides whether the middle is bright or dark), and white light needs a compensator plate. A cube is balanced: both arms cross 4 × 12.7 mm of glass.

## 9. Diffraction at hard apertures

- The field behind a slit, pinhole or small iris is the **Collins integral** of the clipped beam through the ABCD system from the aperture to the detector, per axis:

  u₂(x₂) = (iλ₀B)^(−1/2) ∫ u₁(x₁) exp[iπ(A x₁² − 2x₁x₂ + D x₂²)/(λ₀B)] dx₁

  (reduced A, B, D). Lenses between the aperture and the detector are included, so a lens gives the far-field pattern at its focus.
- The kernel separates in h and v, so:
  - a slit is a product of two 1-D integrals (closed form with the complex error function, or quadrature);
  - a round aperture is a 1-D integral over one axis of the closed-form integral over the other.
- The engine (stage P5) does both by the midpoint rule over the part of the hole the light reaches (within 3w of the beam's centre), with at least 4 points per fringe of the kernel's fastest phase out to where the pattern is followed (the geometric image plus 5 zeros of a slit as wide as the light). A round hole is two matrix products, about 2×10⁷ operations at most for a 200 × 200 picture. The points needed are about 16 times the Fresnel number a²/(λB) plus 40, so where that would pass the budget (2048 points across a slit, 256 per axis of a round hole: a hole close to the detector, Fresnel number over about 125 for a slit, 13 for a round hole), the detector shows the hole's sharp shadow on the beam carried on, as geometric optics gives it. A hole passing more than 99.99 % of the beam is not diffracted.
- Only one hard aperture on a path is diffracted exactly: the last slit or pinhole, with the light of earlier ones taken as their fitted Gaussian. The edge of a wide round opening (an iris, lens or mirror more than 0.5 mm in radius) that cuts less of the light than the hole before it leaves that hole's pattern and cuts its edge off as a sharp shadow (§16).
- The lamp (M² ≫ 1) is not diffracted: its light is incoherent across the hole, so the hole's sharp shadow, blurred by the beam's own spread, is what a detector sees. Behind a hole it keeps its divergence: its M² falls with its width, M²·w_new/w (at least 1), so a slit narrows the lamp's beam without making it parallel (stage P6). A wide opening (over 0.5 mm in radius: an iris, a filter's or a lens's edge) takes away only the outside of such light and leaves its middle as bright as it was, so the Gaussian that goes on has w_h·w_v·share as the product of its radii, not the laser's best fit, which is up to 2.5 times brighter in the middle (2027-01-02; before, two grey filters that pass 63 % made a meter read 43 % more). A meter behind one or two such openings agrees with single rays within 15 %, behind three irises (15, 20 and 10 mm) it read 37 % too little.
- **Shadows** (2027-01-02; `shadow.js`, `tests/playground/shadow.test.js`). A part that stands in a wider beam leaves a shadow in the light that goes on past it, and that shadow is worked out as a wave too, for every part. Textbook (Hecht §10.3, Born & Wolf §8.7): at the edge of a straight shadow there is 1/4 of the light, the first bright fringe beside it has 1.37 times as much, 1.217 Fresnel widths √(λB/2M) away (B the way, M how much bigger the shadow is than the part); and in the very middle behind a round obstacle it is as bright as with nothing in the way (**Poisson's spot**), as the light from all round the edge arrives in step, with brightness J₀²(2πaρ/(λL)) round it: dark first at ρ = 0.383 λL/a. In a Gaussian beam of radius w at the obstacle the middle has e^(−2a²/w²) of the light.
  - What is missing behind a part is the light that fell on it (Babinet), so the field is the whole beam's less the Collins integral over the part's outline. With the Fresnel number N = a²M/(λB) up to 12 that integral is added up row by row; above, where it would take too many points, its form for a big N is used: the plain shadow, the Fresnel integral of a straight edge from the nearest place of the edge, the wave from the farthest place, and near a round shadow's middle the waves from all round the edge. Against Huygens' waves added up one by one both are within 4 % of the field in the beam's middle (usually 1 %). Rings finer than a picture's cells are averaged over them.
  - The matrices from the part onward are kept with the shadow, so a lens behind it makes its image, sharp and without a spot, and a mirror turns it round.
  - Of a part in another's shadow only what was still lit counts; the factors of several shadows are multiplied, which is exact when one is far from the other's edge. A beam keeps the 40 that matter most, so the last of many parts in a row is as dark behind as the first.
  - A share of the light (in a meter's disc, a lens, a hole) uses the waves only where the opening's edge lies in the fringes: elsewhere they only move light about inside it or outside it.
  - **Lamp light** is not one wave: no fringes and no spot, only a blurred shadow. Each place is lit through a Gaussian patch of the part's plane, as wide as the lamp's spread of angles makes it, and gets the share of it beside the outline.
  - A part's outline is the disc, tube or rectangle of §4, in the plane where the light meets it (a ball's: in its middle). Its clamps, post, base and, for a part that is not one simple shape, the pieces of its body are solids of their own (`outlines.js`), each a rectangle or a tube in the plane where it stands, above or below the beam too (`rise`: how far the shadow's middle is above the beam's). Up to 12 a part. A beam's share on each is taken outside all the others, so none of the light is stopped twice.
  - **A part cuts a beam into pieces that stay apart.** The light through its opening, past it and through a gap in it have no place in common there. The overlap ∫u_a u_b* of two fields stays the same as they travel, so it is 0 everywhere behind: their powers add and they never count as one beam, though each is carried on as a Gaussian whose tails seem to overlap. On a screen behind, where their light does spread over one another, the fields are added (§8).
  - Two beams with different shadows, from two arms of an interferometer, meet only where both are lit: their cross term is multiplied by the share of the product of their Gaussians outside all the shadows, over √(lit_a·lit_b).
- The beam drawn after an aperture goes on as the Gaussian with the largest overlap with the clipped field, carrying all the transmitted power. For a uniformly lit round hole of radius a that is w = 0.892a (81.5 % overlap); for a slit of width b, w = 0.505b (89 %).

## 10. Detectors

- **Screen** (white card): shows the irradiance as an eye would: brightness as CIE lightness (a cube root), against the brightest place there would be without interference, so a dark fringe or a dark output looks dark, in the light's colours (the laser page's `materials.beam(λ)`). Its card shows a square of it close up (`detect.closeUp`), 2 mm to 6 cm wide. Behind a prism or a grating each sample of the lamp is spread over the slice it stands for, half way to the samples beside it.
- **Camera** (like CS165MU): 1440 × 1080 pixels of 3.45 µm (4.97 × 3.73 mm), 10-bit, full well 11 000 e⁻, exposure 0.040 ms – 26.8 s, no noise in the model. Electrons = energy on the pixel / hν × QE(λ); QE: 52.5 % (405 nm), 65.4 (450), 68.7 (500), 69.5 (550), 67.2 (600), 59.5 (650), 49.6 (700). It saturates: a bare 5 mW HeNe gives 1.8×10⁷ e⁻ on its centre pixel in 40 µs, 1700× full well, so it needs OD ≥ 3.3, as in the lab.
- **Power meter** (S120C-like Si head): the irradiance integrated over its Ø9.5 mm aperture, from 50 nW up, ±3 %; a real head stops at 50 mW, this one has no upper limit (the owner's wish, 2026-12-31), so a ruby laser's light is read too. The lamp is traced only in 400–700 nm, so the meter misses its near infrared. In the engine each beam counts its share inside the disc, and two beams' interference term is their Gaussians' overlap integral when both are whole inside the disc (closed form), else a sum over the disc, point by point; behind a round hole the meter counts the fitted Gaussian, behind a slit or two the true pattern, summed over the disc (§16).
- Light below 10⁻⁶ of its source is not traced (§7), so no detector sees it: the meter's range starts at 10⁻⁵ of a laser's power anyway.
- **Beam block:** absorbs and shows the spot.
- **Spectrometer** (a fibre spectrometer: a Ø10 mm collecting lens, a fibre, a box with a display): how much light of each colour comes in, §17.
- **Photon detector** (stage P10; an ideal single-photon counter): a Ø8 mm window. For a single-photon source, the chance that it clicks for one photon is the share of the source's light in the window, worked out like the meter's (interference included). A photon is not split: of all the detectors, at most one clicks for each photon, drawn at random by those chances (the page does that; the engine uses no random numbers); the rest are lost. Its lamp flashes at a click and stays lit while more than 1 pW of an ordinary source's light is in the window.
- **Photon camera** (§16): a 13.3 mm sensor on which each single photon leaves one dot.

## 11. The parts (reference values)

| Part | Modelled on | Numbers used |
|---|---|---|
| Mirror | BB1-E02 in a kinematic mount | Ø1", R = 0.99 at 0–45° |
| Mirror on a stage | the same on MT1-type stage | 12.7 mm travel, 10 µm per division |
| Plate splitter | BSW10, in a ring as deep as its glass | Ø1", 5 mm UV fused silica (as thick at every size), 30′ wedge, R_s = 0.6, R_p = 0.4 (within 50 ± 8 % and \|R_s − R_p\| < 35 %; our choice), lossless |
| Partly reflecting mirror | the 10:90 to 90:10 plates of the same family, in the same ring; above 90 % a laser's output mirror | Ø1", 5 mm UV fused silica, R set from 10 to 99 %, the same for h and v (a real coating's differ a little at 45°), lossless |
| Dichroic mirror | a laser's pump mirror, in the same ring | Ø1", 5 mm UV fused silica, R = 0.99 above its edge, all light well below it through (or the other way round, by its setting), at every angle, §14 |
| One-way mirror | a free-space optical isolator, as a thin plate in a ring magnet | Ø1", ideal: no loss along its axis, nothing the wrong way (real ones pass about 90 %, and 10⁻³ to 10⁻⁴ the wrong way) |
| Cube splitter | BS013 | 1" N-BK7, R = T = 0.47 (coating absorbs ~6 %) |
| Polarizing cube | PBS251 | 1" N-SF1, §4 |
| Polarizer | LPVISE100-A | §5 |
| λ/2, λ/4 | WPH10M-, WPQ10M- (405, 532, 633) | zero-order quartz, §5 |
| Lens | LA1xxx / LC1xxx, N-BK7, AR | R_s = f(n − 1) at 587.6 nm; f = 25.3 … 996.7 mm (plano-convex), −50, −75, −100 mm (plano-concave); real thickness |
| Iris | ID25 | Ø1.4–25 mm |
| Slits | mounted slits | 5–500 µm wide, 3 mm long; two of them 0.1–1 mm apart, middle to middle (§16) |
| Slide | a black plate with an open letter F | 4 × 6 mm, strokes 1.2 mm (§16) |
| Pinholes | P25D, P50D, P100D | 25, 50, 100 µm |
| ND filters | NE-A series, uncoated | OD 0.1–4.0 |
| Curved mirror | protected silver, as the mirror | R = 99 %; f = R/2 = 50, 100, 200, 500, 1000 mm concave, −50, −100, −250 mm convex; §17 |
| Cylindrical lens | N-BK7, plano-cylindrical, round, AR | the lens's numbers, curved one way only; §17 |
| Glass block | N-BK7 or N-SF11, polished, no coating | 40 × 80 mm, 50 mm high; §17 |
| Right-angle prism | N-BK7, no coating | legs 25 mm, 25 mm high; §17 |
| Colour filters | the red, green and blue glass or coated filters of a colour set | Ø1", 3.5 mm thick, §17 |
| Sugar-water tube | a polarimeter's tube on two posts | 1 or 2 dm long, Ø20 mm inside, 0–80 g of sugar in 100 ml, §17 |
| Faraday rotator | a TGG crystal in a ring magnet | 45° at 532, 632.8 or 1064 nm, Ø10 mm opening, magnet Ø44 × 40 mm, §17 |
| Doubling crystal | PPKTP in a small oven | 10 mm long, period 9.02 µm, d = 2/π × 14.9 pm/V, Ø2 mm opening, oven 30 × 30 × 18 mm, §17 |
| Calcite crystal | a cleaved piece, as beam displacers are | 28 mm from face to face, 25 × 20 mm, axis 44.6° from the faces' normal and level, §17 |
| Gas lamp | a spectrum tube in a block behind a Ø1" collimator | tube 21 cm high, 92 mm from the block's back to the lens, §17 |
| Prism | PS853 | equilateral N-SF11, 25 mm, uncoated |
| Grating | GT25-03 | 300 /mm, 17.5°, B270, §4 |
| Ruby rod, Nd:YAG rod | small laser rods, each in two rings on posts | Ø6 mm, 5–75 mm long, ends AR-coated, §14 |
| Helium-neon tube | a tube with a window at each end, no mirrors | 30 cm long, a Ø2.4 mm bore, §14 |
| Flashlamp | a xenon tube in an open holder | 75 mm long, 1–200 kW, always on (a real one flashes), §14 |
| Detectors | screen, CS165MU, S120C, beam block, a fibre spectrometer (head Ø22 mm, 25 mm deep) | §10, §17; the screen's card 60 × 75 mm, set from 40 to 500 mm wide and from 40 to 160 mm high |

## 12. Test values

| Check | Value |
|---|---|
| N-BK7 at 632.8 nm: Brewster, critical angle, normal reflection | 56.57°, 41.30°, 4.194 % |
| N-BK7 at 45°, 632.8 nm | R_s 9.557 %, R_p 0.914 %, R + T = 1 |
| TIR at 45° inside N-BK7 | \|r\| = 1, phase difference 39.47° |
| Plano-convex R_s 51.5 mm, 3.6 mm thick | EFL 99.65 mm, BFL 97.28 mm (maker 99.7, 97.3) |
| HeNe focused by a thin f = 100 mm lens at its waist | w = 49.36 µm at 98.51 mm (far-field estimate λf/πw: 49.7 µm) |
| Expander 50 + 200 mm | width ×4, divergence ÷4 |
| Gouy phase through a focus | π/2 per axis |
| Prism minimum deviation, N-SF11 | 65.57° at 632.8 nm (maker 65.5°), 67.64° at 532, 74.16° at 405; per face at that angle R_s 29.4 %, R_p 0.10 % |
| Grating 300 /mm, normal incidence, first order | 10.94° (632.8 nm), 9.18° (532), 6.98° (405) |
| Slit 100 µm, 1 m, 632.8 nm | first zero at 6.33 mm |
| Two slits 250 µm apart, 40 µm wide, 1 m, 632.8 nm | stripes 2.53 mm apart, one slit's first zero at 15.8 mm (§16) |
| The F through f = 100 mm, 150 mm before and 300 mm behind it | an image 2 times as large, upside down and swapped (§16) |
| Pinhole 50 µm | first dark ring at 1.22λ/D = 15.4 mrad |
| Michelson | one fringe per λ/2 = 316.4 nm; lossless outputs add up to the input; plain mirrors at equal arms 4.37 mW on the screen, one λ/4 further 0 |
| Two partly reflecting mirrors, R = 0.8, 5 cm apart | between 1.2 % and 93 % through (the HeNe's beam spreads, so not quite 100 %), all of it out one way or the other |
| Mach–Zehnder, equal arms | 4.37 mW out of one side, 0 out of the other; a λ/2 plate at 45° in one arm: 2.19 mW each |
| A mirror tilted 1 mrad, 532 nm | stripes 0.266 mm apart |
| Two beams crossing at α | fringe period λ/(2 sin(α/2)) (36.3 µm at 1°) |
| Malus, λ/2, λ/4 | cos²; λ/2 at θ turns by 2θ; λ/4 at 45° on vertical: S₃ = +1; vertical through λ/2 turned t, then a PBS: transmitted sin²2t |
| λ/4 at 45° + mirror + back | vertical comes back horizontal |
| Lamp | 7.2 % of its power in 400–700 nm; focus radius θf = 3.5 mm at f = 100 mm |
| Plate splitter offset (5 mm, 45°, 632.8 nm) | 1.57 mm |
| Gas lamp behind the 300 /mm grating, hydrogen's four lines | 11.36°, 8.39°, 7.48°, 7.07° |
| Sodium's two lines in an interferometer | contrast down to ⅓ at 0.29 mm of path, back at 0.59 mm, gone at 6 cm |
| Colour filters at 405, 532, 632.8 nm | red 10⁻⁴, 10⁻⁴, 0.90; green 10⁻⁴, 0.75, 10⁻⁴; blue 0.75, 10⁻⁴, 10⁻⁴ |
| Glass block, 40 mm, turned 30°, 45°, 60° (N-BK7); 45° (N-SF11) | the beam comes out 7.89, 13.36, 20.71 mm aside; 16.03 mm |
| Bare N-BK7 at 632.8 nm (n = 1.51509) | 4.194 % head on; at 45° 9.56 % upright, 0.914 % level; Brewster 56.57°, there 15.45 % and 0 |
| Right-angle prism | (1 − 0.0419)² = 91.8 % turned by 90°, or sent back parallel; the long face leaks from 5.60° of turning on, one way |
| Curved mirror, turned by θ | 1/(f cos θ) across, cos θ/f up and down |
| Cylindrical lens, f = 50 mm, the HeNe | a line 25.0 µm by 0.405 mm (1/e² radii), 46.8 mm behind its flat face |
| Sugar, 50 g in 100 ml, 2 dm | turns 589 nm by 66.5°, 700 nm by 46°, 400 nm by 156°, clockwise (§17) |
| Faraday rotator at its own colour | 45°; with a mirror behind it 90° (§17) |
| Doubling, 1 W at 1064.13 nm along the axis, a 21 µm focus | 1.34 % green (measured 1.28 %); half of the best at 2.96° of turning (§17) |
| Calcite, 28 mm, 590 nm | the second beam 6.24° aside inside, 3.06 mm at the far face (§17) |
| Entangled photons, two polarizers | both pass: ½cos²(θ₁ − θ₂) of the pairs, times the polarizers' own loss; CHSH S = 2√2 (§16) |
| `gases` setup, hydrogen on the screen | 656 and 410 nm 64 mm apart, each line 1.7–2.1 mm wide |

## 13. Stated approximations

- All beams stay in one horizontal plane.
- Gaussians are paraxial about an exactly traced central ray.
- Lasers are ideal: one perfect colour, in step at any distance (§6).
- Coated faces reflect nothing; mirrors have no s–p phase.
- The one-way mirror is thin, lossless along its axis, and works for every colour and angle.
- Light between two partly reflecting mirrors: an edge takes its share of a round without diffraction, and with a lens, a curved mirror or a wave plate between them the rounds fade out after some hundred (§7). A laser's own cavity is worked out another way (§15) and is not affected.
- A part's shadow is made of boxes and tubes round its real shape, each taken flat in the plane where it stands; two small things in a row in one narrow beam are only roughly right (up to twice the light in the second one's shadow). The page draws the five biggest shadows of a beam; the screens and detectors have them all (§9).
- The grating's efficiencies are scalar and polarization-free.
- The lamp is traced only in 400–700 nm.
- The gas lamp gives only its gas's strong lines in 400–700 nm, all equally wide, their strengths rough (§17).
- The sugar-water tube's windows and the Faraday rotator's crystal are coated and absorb nothing; the magnet's field is the same all through the crystal (§17).
- The spectrometer is equally sensitive to every colour; the green and blue filters stop infrared (§17).
- A rod's laser light has one shape at each of its ends, the one that loses least on its way round; the rod's round edge counts as a square of the same area (§15).
- Ruby makes level light a tenth as much stronger as upright light. The tenth is an assumption (§15). Nd:YAG and the gas treat both alike.
- The doubling crystal works for one beam at a time: green light made in several passes is added as power, and its green is not counted as a pump for a ruby. Nothing in it absorbs light or heats up (§17).
- The calcite's optic axis is always level, so its second beam goes left or right, never up or down; its faces are coated and its sides ground (§17).
- A beam behind two slits or the slide is drawn, and met by the next part, as one Gaussian; every photon is found by a perfect detector; pairs of photons come one at a time (§16).
- No noise, heating, other nonlinear effects or feedback into a laser (but a laser medium between the table's mirrors is one, §14).

## 14. The laser media and their pumps: lasers the visitor builds

The visitor stands a laser medium between two mirrors and pumps it. The medium is only a crystal or a tube of gas; what pumps it is a part of its own (the owner's wish, 2026-12-31). What the table does with it is worked out in four steps:

1. `media.js`: what each medium is made of, how big it is, what it absorbs.
2. `pumping.js`: how many ions a lamp, a pump laser or a current lifts, and the gain that gives.
3. `lasers.js` (§15): how the light finds its way round the table and how much of it is lost each time.
4. `rods.js`: the first three put together for a whole table: what pumps each rod, does it lase, or what is missing.

The laser numbers are the laser lab's (`docs/laser-physics.md` §2.2, §4.1, §5.2, §6.4; `js/laser/engine/media.js`, `bench.js`).

| | Ruby rod | Nd:YAG rod | Helium-neon tube |
|---|---|---|---|
| Laser line | 694.3 nm, 0.53 nm wide | 1064 nm, 0.45 nm wide, invisible | 632.8 nm, 0.002 nm wide |
| Levels | three | four | four |
| σ, τ | 2.5×10⁻²⁴ m², 3 ms | 2.8×10⁻²³ m², 230 µs | 3×10⁻¹⁷ m², 100 ns |
| Size | Ø6 mm, 0.5–7.5 cm long | the same | a Ø2.4 mm bore, 30 cm long |
| Its beam (1/e² radius) | 1.5 mm, or as thin as the pump's | the same | 0.4 mm |
| Pumped by | flashlamp, green light | flashlamp, 808 nm | a current through the gas |

Every rod's ends are AR-coated and its side is ground (light that meets it from inside stops).

**Light through an unpumped rod.** Power falls as e^(−α(λ)·l), α a sum of bell curves:

- ruby (0.05 % chromium, N_t = 1.6×10²⁵ m⁻³): 66.5 m⁻¹ at 420 nm (σ = 20 nm) and 116.7 m⁻¹ at 553 nm (σ = 31 nm), and its own line, σN_t = 40 m⁻¹. The peaks are Cutler et al.'s for a 0.05 % crystal; the widths are read from their Fig. 6. Other measurements put the blue band's top nearer 405 nm;
- Nd:YAG (1 % neodymium): 700 m⁻¹ at 808 nm (σ = 5 nm), measured. The groups at 530, 585 and 750 nm, which give the crystal its pale lilac, are 200, 500 and 500 m⁻¹: an estimate. Its own line is not absorbed;
- the gas: nothing.

| Ruby, λ (nm) | 405 | 532 | 550 | 632.8 | 650 | 694.3 |
|---|---|---|---|---|---|---|
| α (1/m) | 50 | 93 | 116 | 4.2 | 0.9 | 40 |
| through 75 mm | 2 % | 0.1 % | 0.02 % | 73 % | 94 % | 5 % |

**Gain** is written here as the exponent of one pass: the light grows e^g times.

- Three levels (ruby): with a share u of the ions up, g = σN_t·l·(2u − 1). More than half of the ions must be up before there is any gain; with none up g = −3 for 75 mm. Ruby amplifies its line mostly for light polarized across its optic axis, which lies level here, so its laser light is upright. Level light is given a tenth of the gain: an assumption (§15).
- Four levels (Nd:YAG, the gas): any ion up amplifies, and g grows evenly with the pump. Past g = 6 the rod's own light, growing on its way, would use up the ions, so g stops there.

**The flashlamp** is a xenon tube 75 mm long, 1–200 kW, always on (a real one flashes; the owner's wish, so the laser can be watched calmly).

- Right beside a 75 mm rod and parallel to it (25 mm away, the next row of holes) the rod absorbs 12 % of its electrical power, the lab's number.
- Elsewhere it is less by the share of the lamp's light that falls on the rod: each bit of the lamp and each bit of the rod count sin θ₁·sin θ₂/d², θ from their axes. 50 mm away: 4.7 %; 75 mm: 2.5 %; 100 mm: 1.5 %. Under 0.24 % it counts as nothing.
- The light of several lamps adds up. No mirror, card or other part shades a lamp.
- Its absorbed light counts as 550 nm for ruby and as 808 nm for Nd:YAG; 70 % and 90 % of those photons leave an ion up.

**The pump lasers** are ordinary beams on the table: 808 nm, 1–30 W, w₀ = 0.5 mm, and 532 nm, 1–18 W, w₀ = 0.2 mm, both ideal (a real 808 nm pump comes out of a fibre and spreads far more). The tracer follows them once with the rods dark; what goes into a rod is its pump. So a lens, an iris or a mirror in the way counts as it does for any light. A beam under 50 mW in the rod pumps nothing worth counting, so a 5 mW laser does not.

- The rod absorbs 1 − e^(−αl) of it, over the area π(w_p² + w²)/2, w the rod's own beam, which is as wide as the pump's but no wider than 1.5 mm.
- Ruby is worked out in 40 slices: the pump gets weaker along the rod, less so where many ions are up. A slice the pump does not reach absorbs the laser's light, so a ruby pumped by a laser must be short, or its pump's beam thin. The continuous ruby lasers in the papers use 2.5 to 7 mm.

**The current** pumps the gas by the laser lab's law: at most 0.144 a metre, so g = 0.043, at 5 mA, less with more or less current. The two mirrors together may lose no more than 8.3 % in a round trip.

**The light.** Everything stands still: as many ions are lifted each second as fall. While it lases, the light holds the gain at what the way round loses, and every ion lifted beyond that gives one photon.

- Ruby: u = (Wτ + s/2)/(1 + Wτ + s), Wτ the ions lifted per ion that is down in one life τ, s the laser light's strength.
- Four levels: the light made is R·(1 − g_th/g)·hν for R ions lifted a second.

With a plain mirror (99 %) on one side, both 20 cm from the middle of the rod:

| Ruby, 75 mm, the lamp beside it: the other mirror | Weakest lamp | Light made at 100 kW | at 200 kW |
|---|---|---|---|
| 80 % | 52.6 kW | 1.52 kW | 4.71 kW |
| 50 % | 61.6 kW | 1.13 kW | 4.06 kW |
| 10 % | 110 kW | none | 1.85 kW |

| Nd:YAG, 75 mm, the same lamp | Weakest lamp | Light made at 20 kW | at 100 kW |
|---|---|---|---|
| 80 % | 1.2 kW | 1.54 kW | 8.10 kW |
| 50 % | 3.6 kW | 1.35 kW | 7.91 kW |
| 10 % | 11.6 kW | 0.69 kW | 7.25 kW |

| Pumped by a laser through a dichroic mirror 6 cm away | Pump light it needs | Light made |
|---|---|---|
| Nd:YAG 20 mm, 90 %, 20 W of 808 nm | 2.2 W | 12.1 W |
| Ruby 10 mm, 95 %, 15 W of 532 nm through a 125 mm lens | 1.4 W | 3.6 W |
| the same without a lens | 14.6 W; it takes in 12.5 W | none |

| Helium-neon tube at 5 mA, mirrors 18 cm from its middle | 96 % | 97 % | 98 % | 99 % |
|---|---|---|---|---|
| Light made | 0.11 mW | 0.38 mW | 0.65 mW | 0.92 mW |

No real rod of this size could take a lamp that stays on: about 12 kW of a 100 kW lamp would go into it, and the heat would crack it. The ruby's card says so. Real ones flash.

**The glow.** An ion that is up also falls by itself and sends its light any way it likes, so a pumped rod gives out light with no mirrors, or with mirrors that do not make a laser. Most of it leaves through the rod's side (drawn as the ruby's red glow only). Followed on the table is only the part that runs almost straight along the rod and comes out of an end, as wide there as the laser's beam (the owner's wish, 2026-12-31: a mirror more or less must not turn a thin beam into a wide cone):

- all the light made that way, times (2 mrad/n)²/4, times the beam's share of the pumped area. For ruby at 100 kW that is 8×10⁻⁸ of 2.2 kW for each end;
- on its way along the rod it grows by (e^g − 1)/g on average;
- it is as wide in colour as the line, so ruby's is in step with itself for about 0.9 mm.

| No laser | Ruby, lamp at 100 kW | Nd:YAG, lamp at 20 kW | Helium-neon, 5 mA |
|---|---|---|---|
| Beam out of each end | 0.31 mW | 0.40 mW | 2.3 nW |

**A laser from outside** at the rod's own colour (the infrared laser through an Nd:YAG rod, a helium-neon beam through the tube) grows e^g times on its way, and takes its energy from the lifted ions: added light = R·hν·(1 − g/g₀), g₀ the gain without it. `rods.js` (`drained`) traces the table and lowers g until the two agree, so no light comes from nowhere. 2 W of 1064 nm through a 75 mm rod with the lamp at 20 kW come out as 14.6 W. Not in it: such light does not choose a laser's direction or colour (no injection locking).

**Infrared.** 808 nm and 1064 nm are invisible. Where visible light runs with them, as behind the doubling crystal, it is drawn strongly and their pink fades under it: the eye would see only the green. The board draws them in two false pinks and says so; a screen stays dark under them, as it does for the eye; the power meter and the camera see them (the camera's silicon only 1 % of 1064 nm).

**The dichroic mirror** has one coating made for 694.3 nm or for 1064 nm: it reflects 99 % of everything from 620 nm (ruby's) or 900 nm (Nd:YAG's) up, and lets all shorter waves through. So a pump goes in through it and the laser's light does not come out. The other kind (`passes: "laser"`, the owner's wish, 2026-12-31: "let red light go out, and keep the green pump light inside") does the opposite at the same edge: 99 % of the pump goes back and all of the laser's light comes through. It reflects none of the laser's light, so it cannot be the laser's own output mirror; it stands after it. The edge is smooth (2027-01-02, for the laser of any colour): the share of the light the coating acts on is 1/(1 + e^(−(λ − λ_edge)/4 nm)), half at 620 nm, and all or nothing once within 10⁻⁴ of it, 37 nm away. The width is an assumption; before, one nanometre turned a mirror into a window.

Simplified: no heat, so no thermal lens and no crack; no scattering in the crystals; both polarizations see the ordinary index.

Sources: W. Cutler, J. Donaghue, H. Kumarakuru, D. Heiman, *Absorption and Fluorescence of Ruby Crystal* (ASEE, peer.asee.org/55148), Fig. 6; I. H. Malitson, M. J. Dodge, *J. Opt. Soc. Am.* 62, 1405 (1972); Nd:YAG at 808 nm: J. Dong's group, Xiamen University (jdong-lab.xmu.edu.cn), about 7 cm⁻¹; continuous ruby lasers pumped by lasers: arXiv:2305.19489, and Luhs and Wellegehausen (doaj.org/article/9de21627e0b24d2eb414d9d5dbcc93c1); a helium-neon tube's gain, 15.5 % a metre: web.stanford.edu/~edwin98/HeNe.pdf; the rest from the laser doc's sources.

## 15. Does the table make a laser? Any table

The owner (2026-12-31): "I need the physics, the fundamental to be right, then it doesn't matter how I construct things. If in a real lab there will be a laser, I need it to be here as well." So the engine knows no right setup. It asks one question of whatever stands on the table: **does light that leaves a rod come back into one, and does it grow more on its way round than it loses?** Two mirrors, a folded path, a ring, a mirror turned a little, a lens or a splitter in between, two rods in a row are all this one question (`js/playground/engine/lasers.js`, `waves.js`).

**1. The ways back.** Light is sent out of each end of each rod in nine directions 2° apart, as wide as the rod, so that together they hold every direction light can run along the rod in. All of it is traced like any light (§7). Wherever some of it enters a rod's end there is a way from end to end, and a thin beam sent down that way gives what it does to light: the ray's place and direction, the matrices for h and v (§3), the Jones matrix, the path length, and every opening it passes. A way that keeps less than 10⁻⁵ of the light is dropped.

**2. The loops.** Ways that close on themselves are loops: end to end and back between two mirrors, once round a ring. The best one through each end of a rod is followed closely. Its axis is the ray that comes back onto itself. Two flat mirrors that are not quite parallel have no such ray, so there it is the one that comes nearest to it.

**3. The light in a loop.** Between flat mirrors no Gaussian beam fits. The light takes the shape that survives the rod's edges, round after round, and that shape is a wave's (Fox and Li's way of finding it). So the wave across the beam is followed point by point, 1024 of them over twice the rod's width: through each length of air as waves of one direction each, through each lens and turned mirror as a phase, cut by every opening on the way and by the rod's edge at both ends. After some rounds its shape no longer changes, and what one round then leaves is the loop's own loss. The rod's round edge counts as a square of the same area, side √π·r = 5.32 mm for a Ø6 mm rod, so the wave across and the wave up are followed apart; every tilt is level (§0).

For the ruby laser's own cavity (mirrors 40 cm apart, 99 % and 80 %) this gives, with one mirror turned:

| Turned by | One pass must make the light stronger by | Weakest lamp |
|---|---|---|
| 0° | 1.12 | 52.6 kW |
| 0.05° | 2.2 | 84 kW |
| 0.1° | 3.2 | 111 kW |
| 0.2° | 6.1 | 198 kW |
| 0.3° | more than any lamp here gives (6.2) | none |

**What stands beside the light** cuts it as an opening does (since 2027-01-02; before, a beam block pushed in from the side did nothing until it reached the middle, where the laser went out at once). For each piece of a way, `trace.js` `besideNoted` looks how far light running beside it gets before any other part, or the same part's metal, is in its way, and the wave is cut there. With the near edge of a beam block 2, 1, 0, −1 and −2 mm from the axis of a 3 mm radius ruby rod (mirrors 50 cm apart, 99 % and 80 %) a round loses 21.4, 21.9, about 23, 26 and 57 % (21.2 % without it), the beam keeps to the free side, and at −2.5 mm nothing is left.

A wave followed by another program, in a picture four times as wide with twice the points, gives the same within 5 % up to 0.05° (`lasers.test.js`), and within 7 % at 0.2°. The same comparison holds for a lens of 1, 0.5, 0.2 or 0.15 m between the mirrors.

A real cavity of flat mirrors loses its laser at a smaller angle than this. Its mirrors are usually farther apart, its gain is smaller, and its light makes many more rounds. Here the gain of one pass can reach 6, which makes up for much.

**4. Does it grow?** Each rod's gain and every way's wave and Jones matrix make one matrix, from the light at all ends (level and upright) to the light one step later. Its largest eigenvalue says how the light grows. If it is over 1, the light starts from the glow and becomes a laser. Several ways that end together are added as waves, and the laser takes the colour within its medium's line (ruby's 0.53 nm) that comes back best: with a splitter and two mirrors as one end, arms of different lengths always leave such a colour, and arms of one length send nothing back.

Mirrors never give back more light than they get. Between two good mirrors (a second reflecting mirror after the output mirror) light runs to and fro for longer than the tracer follows it, and the sum of waves broken off there can come out as more than all of the light. So the ways together are held to at most 99.9 % of the power, measured by their matrix's largest singular value; nearly every table is under that and is left as it is. Two mirrors as one end then agree with r = (r₁ + r₂)/(1 + r₁r₂) within one percent of the light.

A one-way mirror cannot be an end mirror: what it sends back has its polarization turned by 90°, and it absorbs that light the next time. The rod's card says so.

**How it is polarized.** The light starts from the glow, which has no polarization, and goes round for about a second (2³⁰ rounds of the matrix). If one polarization grows even a little better, it ends up with all the light: a ruby's laser is upright, and a polarizer between the mirrors sets any laser's. Where nothing favours one, both keep growing alike and the laser is unpolarized: Nd:YAG and the helium-neon tube between plain mirrors, as real ones without a Brewster window or another polarizing part are (sold as "randomly polarized": at any moment their light has some polarization, but it wanders). Until 2027-01-02 the engine gave these an arbitrary slanted one.

**5. How strong?** The light and the ions settle together. Light that crosses a rod takes ions down, the pump lifts them again, and the power is where neither changes any more: each rod's gain is then exactly what its light needs. All rods of one medium on the table share this balance (light of one line goes through the others), so two rods between the same mirrors help each other, a rod outside the mirrors makes the laser's light stronger ("amplifies"), and an unlit rod absorbs.

What the engine says of a rod: `open` (no light comes back to it), `loss` (more is lost than its pump at its strongest makes up for), `weak` (its pump is too weak), `lases`, `amplifies`.

**Assumptions and limits**

- **Level light.** Ruby's red line is mostly polarized across its optic axis (upright here). How much less it amplifies level light is taken as a tenth, for want of a source: an assumption. It decides only setups that force the light to be level, such as a polarizer turned to 0° between the mirrors, which here never lase.
- One shape of light at each end, the one that loses least; a real laser often runs in several at once. The rod amplifies all of it evenly. So a laser squeezed into a part of its rod gives more here than a real one, which could use only the ions in that part.
- The rod does not heat up, so it does not bend its light.
- A rod pumped by a laser amplifies only where the pump's thin beam runs. Its laser's beam is taken as thin as that; the loss of the way round is still that of light as wide as the rod allows.
- Where a lens only just holds the light together, its shape swings for hundreds of rounds. The engine takes the mean of the later ones, good to a few percent of the gain.

**How it is checked.** `tests/playground/lasers.test.js`: folded cavities and rings thrown together at random against straight ones of the same length, whole tables moved and turned, a mirror turned in small steps without a jump, the other wave program, several rods. `tests/playground/laser-checks.js`: every part between the mirrors, anywhere and turned any way, so a new part is checked as soon as it is in the engine's list (`docs/playground-part-rules.md`, rule 11).

Sources: A. G. Fox, T. Li, *Bell System Technical Journal* 40, 453 (1961), for the wave between two mirrors; A. E. Siegman, *Lasers* (1986), ch. 14 to 16, for the matrices and the shapes; *Applied Optics* 8, 2241 (1969), doi 10.1364/AO.8.002241, for how a turned mirror weakens a laser.

## 16. Slits, slides and photons (2027-01-02)

### The double slit

Two equal slits of width b, their middles d apart (`slit`, shape `"double"`; d 0.1–1 mm, b 5–500 µm and at most 0.8d, so that metal is left between them).

**Textbook.** Far away the light is one slit's pattern times the stripes of two points:

  I(x) = 4 I₁ sinc²(bx/λL) cos²(πdx/λL)

- Bright stripes λL/d apart; one slit's light ends at λL/b. Where d/b is whole, that stripe is missing.
- The middle is four times as bright as one slit makes it.
- One slit lit more than the other: contrast V = 2√(I₁I₂)/(I₁ + I₂).
- Turned by θ, the slits are d·cos θ apart and b·cos θ wide.

**In the engine.** The share through is the sum of the two slits' shares. Each slit's light is the Collins integral of §9, and the two are added as waves, so it is right near the slits, behind lenses and for a beam beside the middle too. Each slit counts as a light of its own: where the stripes between the two are finer than a picture's point, the point shows their mean instead of a false pattern.

**The beam that goes on** (what is drawn, and what the next part gets) is one Gaussian round both slits with the same second moments as their light: at the slits w² = w_b² + 4Σpᵢxᵢ², with w_b the fitted radius of one slit (0.505b, §9), xᵢ the slits' places and pᵢ their shares of the light; far away it spreads as one slit's light does. Its M² is therefore more than 1, though a laser's light stays one wave. The two beams between the slits and where they merge are drawn as one.

**Which light makes stripes.** A laser's always. Lamp light is in step with itself over σ = w/√(M⁴ − 1), about 5 µm near the lamp; the stripes weaken by e^(−s²/2σ²), so of slits 0.1 mm or more apart none are left: each slit's light is then a fitted Gaussian and the two are added as brightness. Farther from the lamp, or behind a pinhole, its light is in step over more, and a real lab sees stripes in it; here so little of it gets through narrow slits that it falls under 10⁻⁶ of the lamp's light and is not traced (§7): the screen stays dark. A rod's glow makes none.

**Light beside a beam's middle.** A hole there gets the beam's true slope of brightness, so the slit nearer the middle gets more.

**Openings after the slits.** An iris, lens or mirror wider than 0.5 mm in radius that only cuts the pattern's edge cuts it sharply, without the fringes of its own edge. Not modelled:

- a second slit or pinhole standing in the stripes gets the fitted Gaussian's light, not a bright or a dark stripe;
- a part that catches only the side of the pattern, clear of its middle, loses the stripes in what it sends on.

**Between a laser's mirrors** (§15) the metal between the slits stops the wave too (`block` in waves.js).

**Ready setup:** 532 nm, b = 30 µm, d = 150 µm, L = 0.9 m: stripes 3.19 mm apart, the fifth missing. Checked in `tests/playground/double-slit.test.js`, also against Huygens' waves added up one by one.

### The photon camera

A camera that sees each photon (`photonCamera`): the sensor is a square of 13.3 mm, as in a real EMCCD (1024 × 1024 pixels of 13 µm).

**One photon.** It lands at one place. The chance of a place is the light's irradiance there, worked out as for a wave (§8, §9), divided by what the source sends:

  P(dot) = ∫ I dA / P_source, over the sensor;  p(x, z) ∝ I(x, z)

So every stripe, ring and polarization effect is in the chances, and no photon ever lands in a dark stripe's middle. The camera joins the photon detectors' lottery (§10): of them all, at most one gets a photon.

**In the engine.** `detect.photonCamera({ hits })` gives for each single-photon source the chance and `places`: `detect.image` on 256 × 256 cells over the part of the sensor the light reaches (cells of 52 µm at most), added up cell by cell. `detect.landing({ places, random })` turns three random numbers into a place: the first picks the cell, the others a point inside it, all alike. The page draws the random numbers; the engine has none.

**Ordinary light.** More than 1 pW of it (3 million photons a second) fills a real one within a second: the picture is all white and no dots are counted. In a real lab such a camera must be switched off or covered first, or it can be damaged.

**Simplified.** Every photon on the sensor leaves a dot (a real one: about 9 in 10), with no false dots, and the room's light is left out. The dots stay until the light on the sensor changes or the visitor clears them. Above 20 photons a second only 20 of them are drawn flying; all are drawn in the lottery.

**The table `photonSlit`** (a ready setup until 2027-01-02, now in `tests/playground/old-setups.js`): 632.8 nm, b = 50 µm, d = 250 µm, a −50 mm lens behind the slits to spread the light over the sensor. With the lens the far-field formula of the double slit no longer holds: each slit's light spreads from its own middle, 1.4 mm to its side. From the slits to the camera A = 10.97, B = 764 mm, so the stripes are λB/d = 1.93 mm apart. 11.8 % of the photons leave a dot, about 35 a second of 300 sent. Checked in `tests/playground/photon-camera.test.js` by χ² against Huygens' waves and, without the lens, against the textbook's pattern.

### The slide

A black plate with an open letter F (`slide`; `parts.js` `LETTER`, three boxes, 4 × 6 mm, strokes 1.2 mm). An F because it shows both flips.

**Textbook.** A lens makes a sharp image where 1/f = 1/a + 1/b; it is b/a times as large, upside down, left and right swapped. Elsewhere each point of the letter is a disc as wide as the cone of light from the lens's opening there. A mirror swaps left and right once more, an image of an image is upright, and close behind the plate there is the letter's shadow.

**In the engine** (`slide.js`) nothing knows of this; it follows from the matrix [A B; C D] from the slide to the face, whatever stands between:

- **Lamp light** is out of step from point to point (over more than a few µm), so every point x shines by itself and a ray at angle θ comes to X = Ax + Bθ. The light at X is the sum over the angles. The letter's boxes and the later openings are limits of that sum, the lamp's brightness and spread are Gaussian, so it is a sum of error functions, per axis. B = 0 is the imaging condition: all of a point's rays meet, at A times its place. Every later opening (iris, lens rim, slit, a second slide) limits the angles, hence depth of focus and the pinhole camera. Diffraction at the strokes, and at the opening that cuts most, is added as a Gaussian blur.
- **Laser light** is one wave: each box is a product of two Collins integrals (§9) and the three are added as waves. Behind a later opening the wave is carried to it and on from there, so a pinhole in the focal plane takes the fine detail away. Where that would take more than 16384 points a box (a face within about 15 mm, or an image), the sharp image or shadow is used.

**The beam that goes on** (drawn, and what a part's own sums get) is one Gaussian with the second moments of the letter's light; its M² grows by what the strokes' diffraction adds. An iris, slit, pinhole or second slide after it takes its share from the slide's real light, added up over the opening, so the screen gets as much as the picture shows (to 0.3 %); a lens's rim takes the Gaussian's.

**Simplified.** Lenses are ideal apart from colour: their blur at the edges is left out, so an image is a little sharper than a real one lens gives. Of several openings after the slide the one that cuts most is exact; the other round ones are squares of the same area for lamp light, and only weaken laser light. Laser light is followed to the 10th zero of a stroke's pattern; under 0.5 % of it lies farther out. A part that catches only the side of the light, clear of its middle, loses the picture in what it sends on, as behind the two slits.

**Between a laser's mirrors** (§15) a thin beam passes where the letter is open in its middle row, and the opening round that place cuts the wave: with the helium–neon tube the loss of a round trip is too high and the laser stops.

**Ready setup `lensImage`:** f = 100 mm, a = 150, b = 300 mm, size −2.0. Checked in `tests/playground/slide.test.js` against the lens formula, single rays followed by hand (the blur) and Huygens' waves (laser light, to 1 % of the brightest place).

### The small ball (`ball`, 2027-01-02)

A steel ball, 1–10 mm in diameter (3 mm to begin with), glued to a clear glass plate: the classic way to see **Poisson's spot** (§9, "Shadows"). Nothing in the engine is made for it: it is a part that stops light and is a disc from every side, and its shadow is worked out as every part's is. With the HeNe spread by a 20 mm lens, a 2 mm ball 30 cm behind the lens and a screen 1.5 m farther on, the shadow is about 13 mm wide and the spot's first dark ring 0.73 mm across; the screen's close-up goes to the shadow of anything small in wide light (`detect.closeUp`), and the camera shows the rings. In the lamp's light the spot is not there.

**Simplified:** the plate is taken as perfect (thin, anti-reflection coated, without edges) and does nothing to the light, and its clamp is below the beam. The ball is smooth: a real one must be round to about a Fresnel width's fraction at its edge, which a bearing ball is.

### The entangled photon source

A crystal inside a small tube splits single ultraviolet photons (316.4 nm) into two of half the energy (spontaneous parametric down-conversion, SPDC). The two leave at the same moment, one out of each end of the tube (`pairSource`). Both have 632.8 nm, so that the kit's wave plates and cubes fit; real sources usually give 810 nm from a 405 nm laser.

**The state.** The two photons always have the same direction of polarization *in space*, whatever that direction is:

  |ψ⟩ = (|y⟩|y⟩ + |z⟩|z⟩)/√2, y level and across the beams, z up

(for a tube along the table's x). The engine measures each photon in its beam's own basis h = ẑ × k̂, v = ẑ (§0). The two beams run opposite ways, so h₁ = +y and h₂ = −y, and the same state is

  |ψ⟩ = (−|h⟩₁|h⟩₂ + |v⟩₁|v⟩₂)/√2

The sign matters. With both angles counted from h to v, each looking into its own beam, two axes that are parallel in space stand at θ and 180° − θ.

**What the visitor sees.** A polarizer's axis is fixed in space by its θ and by how the part is turned on the table, whichever side the light comes from. So for two polarizers turned the same way on the table, equal θ on the cards means parallel axes, and both photons of a pair pass with

  P(both) = ½ cos²(θ₁ − θ₂) × T²

With one of them turned round by 180° its θ is counted the other way, and the same formula holds for the real angle between the axes.

**Each detector as four numbers.** Whatever stands on a photon's way, mirrors, plates, an interferometer, the chance that detector D clicks is linear in the photon's polarization. With its Stokes vector s = (1, s₁, s₂, s₃) (§5)

  P(D) = Σ e_k s_k

The four numbers e (the detector's *answer*) say the same as the 2 × 2 matrix E_D of the textbooks, E_D = e₀·1 + e₁σ_z + e₂σ_x + e₃σ_y. They come from the traced light: what the detector gets for unpolarized light is e₀; for h, for 45° and for circular light it is e₀ + e₁, e₀ + e₂, e₀ + e₃. E_D is a possible measurement when e₀ ≥ √(e₁² + e₂² + e₃²), and for all detectors together Σ e₀ + |Σ(e₁, e₂, e₃)| ≤ 1. A photon camera has such four numbers for every place on its sensor.

**Two detectors.** In the state above ⟨σ_z⊗σ_z⟩ = 1, ⟨σ_x⊗σ_x⟩ = −1, ⟨σ_y⊗σ_y⟩ = 1, and every single ⟨σ⟩ is 0. So

  P(D₁ and D₂) = e₀f₀ + e₁f₁ − e₂f₂ + e₃f₃,  P(D₁) = e₀

P(D₁) has nothing of the other side in it: turning a part there never changes what a detector here counts. Only when the two lists are compared does anything show, so the pairs cannot carry a message.

**One pair, drawn.** The first photon's end is drawn by its chances e₀ (a detector, a place on a camera, or lost: e = 1 − Σ of all the others). Its partner then has the polarization s = (e₀, e₁, −e₂, e₃)/e₀, and its end is drawn by P(D) = Σ f_k s_k. This gives exactly the chances above, in either order; which photon is called the first does not matter.

**CHSH.** With E(a, b) = P(same) − P(different) for the two outputs of a polarizing cube on each side, S = E(a, b) − E(a, b′) + E(a′, b) + E(a′, b′) is at most 2 for anything agreed on beforehand. The pairs give 2√2 = 2.83 at a = 0°, a′ = 45°, b = 22.5°, b′ = 67.5°. Pairs that are only a mixture of |hh⟩ and |vv⟩ (e₁f₁ kept, the other two terms gone) give at most 2.

**In the engine.** `detect.counter` and `detect.photonCamera` give `pairs: [{ source, photon (0 from the front end, 1 from the back), answer, places }]`; `pairs.js` has the state, `together`, `partnerOf` and `draw` (from eight random numbers; the page draws them).

**Two photons that meet (2027-01-02).** When both photons can reach the same detector, nobody can tell which of them clicked it. "Photon 1 to A, photon 2 to B" and "photon 2 to A, photon 1 to B" then add as waves:

  P(A and B) = ∬ |Σᵢ cᵢ [E₁ᵢ(A) E₂ᵢ(B) + E₂ᵢ(A) E₁ᵢ(B)]|²,  c = (−1, 1)/√2, i = h, v

with E₁ᵢ(A) the field photon 1 makes at A when it is sent polarized along i. P(both on A) is half of the same with B = A. A half-and-half splitter gives i for each reflection, so for equal photons the two terms cancel: both leave by the same side (Hong, Ou, Mandel 1987). Of the four Bell states only the singlet (|hv⟩ − |vh⟩)/√2, in space, always splits up. Two λ/2 plates, at 45° in one arm and 0° in the other, make it.

The photons must arrive together. Each is 4 nm wide (coherence length about 0.1 mm), and any two possibilities are in step by the envelope g of (t_A − t_B) − (t_A′ − t_B′), as the two colours always add up to the pump's. So moving one arm by δ gives P = ½(1 − g(2δ)), the HOM dip; its bottom is half as wide as a single photon's fringes. After a second splitter the pair's fringes come twice for one wavelength (two photons, λ/2), while each photon alone has the usual ones.

In the engine: `detect.counter` and `detect.photonCamera` give `meets` (what every two ways to the detector have in common), and `pairs.ends` the chances; `draw` uses them by itself. Checked by hand in `tests/playground/two-photons.test.js`.

**A short and a long way for each photon (Franson 1989; here 2027-01-02).** The two photons of a pair are made at the same moment, but which moment that is nobody knows (the laser that makes them is one endless wave). Give each its own interferometer with one arm far longer than a photon (0.1 mm): alone, neither detector shows fringes. But "both by the short way" and "both by the long way" end alike, and add as waves. The same g decides, now of the two differences' difference, Δ₁ − Δ₂, so the two interferometers must agree to 0.1 mm while each may be as unequal as one likes:

  P(A and B) = P₁P₂ × [4 + 2 g(Δ₁ − Δ₂) cos(φ₁ + φ₂)]/4,  P₁, P₂: each detector's own, always the same

It is the *sum* of the two phases that counts: moving a mirror on either side does the same. All pairs are counted, also those where one took the short and one the long way, which cannot interfere; so at most half comes and goes (contrast 50 %). Real experiments throw those away by the time between the two clicks and reach nearly 100 %, which no picture of two separate waves can explain; the playground does not time the clicks.

In the engine: `meets` gives every photon's ways to every detector, and `pairs.ends` uses them where a pair has such ways (`hasLongAndShort`) or meets. On a photon camera the dots' places then follow each photon's own light. Checked in `tests/playground/two-photons.test.js`.

**Single photons from several sources that meet (2027-01-02, `photons.js`).** Photons alike in everything cannot be told apart, wherever they come from, so two from two separate single-photon sources leave a half-and-half splitter by the same side too. With M_D[a][b] = ∫_D E_a E_b*, one photon of each source, and lost light as one more detector, M = 1 − Σ M_D:

  P(n₁ on D₁, n₂ on D₂, …) = Σ_σ Σ Π_a M_{D(a)}[a][σ(a)],

over every exchange σ of the photons and every way to put them on the detectors with those numbers. For two photons and two detectors

  P(A and B) = M_A[1][1] M_B[2][2] + M_B[1][1] M_A[2][2] + 2 Re(M_A[1][2] M_B[2][1])

So everything that makes them unlike counts by itself: beams that do not lie on each other, or polarizations an angle χ apart, P = ½(1 − cos²χ). For n photons in n separate ways it is |permanent|², as it should be. Up to four photons are worked out together; of more that all meet, the others end each by itself.

- *At the same moment.* Sources that shoot by themselves at the same rate share one clock, as those that one pulsed laser sets off in a lab. At another rate, or by hand, a photon goes alone.
- *How long a photon is.* This source has one perfect colour, so a photon is taken as about 1 µs, 300 m, long, as single atoms in a cavity give them: longer than any two ways on the table differ (so no way has to be matched), and far shorter than the time to the next photon.
- *With a pair's photon* (4 nm wide, 0.1 mm long) such a photon has next to nothing in common, and two pair sources make their pairs at random moments, which never agree to 0.1 mm. So those never meet.

Checked in `tests/playground/several-photons.test.js`.

**Simplified.** One pair at a time, never two; no photon is lost in the source. On a photon camera that both photons reach, each dot's place follows its own photon's light: that the two places depend on each other is not shown. Photons that go round between two partly reflecting mirrors (`rounds.js`) are drawn one by one.

## 17. Glass, colours and polarization (2027-01-02)

### The gas lamp (`gasLamp`)

Atoms of a thin gas give light only at their own wavelengths, the steps between their levels. `sources.js` `GASES` has the strong lines of each gas in 400–700 nm, in air:

| Gas | Lines, nm (strength) |
|---|---|
| hydrogen | 656.28 (300), 486.13 (100), 434.05 (30), 410.17 (15) |
| helium | 402.62 (55), 447.15 (225), 471.31 (34), 492.19 (20), 501.57 (100), 587.56 (870), 667.82 (200) |
| neon | 18 lines, 540.06 to 692.95, the strongest 585.25 and 640.22 |
| sodium | 589.00 (1000), 589.59 (500) |
| mercury | 404.66 (400), 435.83 (1000), 546.07 (500), 576.96 (50), 579.07 (60) |

Source: NIST, *Handbook of Basic Atomic Spectroscopic Data* (Sansonetti and Martin), the strong-lines tables. Lines less than 0.05 nm apart (a level's fine structure) are added into one. NIST says itself that its strengths are rough: they depend on the lamp. Two of neon's were lowered by hand, 540.06 (200 to 20) and 692.95 (1000 to 100), because both are weak in a real glowing tube. Left out: everything under 400 and over 700 nm (the white lamp is traced in the same band; helium's 706.5 and neon's 703.2 nm are strong), and weak lines: sodium's, helium's 412, 414, 439, 444 and 505 nm, mercury's pair at 434 and 435 nm (next to the strong 435.83) and about 25 of neon's, the strongest 534.1 nm.

- **Power:** 2 mW of visible light in the beam, whatever the gas; each line gets its strength's share. The 2 mW is an assumption.
- **In space** it is the white lamp: a big glowing thing behind a lens, M² ≫ 1, so its light is not diffracted at a slit but drawn as its sharp shadow or image.
- **In time** each line is a Gaussian 0.01 nm wide (FWHM), about what heat makes of hydrogen's (the Doppler width λ·√(8 ln 2·kT/mc²) is 0.008 nm at 656 nm and 300 K). Heavier atoms move more slowly and have thinner lines; the same width for all is a simplification. |γ| falls to ½ at 0.44λ²/Δλ, 1.3 cm of path difference at 546 nm. Two lines beat: sodium's pair, 0.59 nm apart, makes an interferometer's fringes come and go every λ²/Δλ = 0.59 mm.
- The spectrum's `kind` is `"lines"`: a sample is a line, never a slice of a band, so nothing spreads it over the gap to the next one (`detect.js` `sliceWidth` is 0 for it). `light.js` draws lines that run together as one beam of their mixed colour, as it does for white light.

### The colour filters (`colourFilter`)

`parts.js` `FILTERS`, `filterAt(colour, λ)`: T = T_max × a smooth step at each edge, 1/(1 + e^(−(λ − λ_edge)/4 nm)), so an edge goes from 90 to 10 % in about 18 nm, and never under 10⁻⁴ (OD 4).

| Glass | T_max | Passes | 405 nm | 532 nm | 632.8 nm | 808, 1064 nm |
|---|---|---|---|---|---|---|
| red | 0.90 | above 600 nm | 10⁻⁴ | 10⁻⁴ | 0.90 | 0.90 |
| green | 0.75 | 500–570 nm | 10⁻⁴ | 0.75 | 10⁻⁴ | 10⁻⁴ |
| blue | 0.75 | 380–490 nm | 0.75 | 10⁻⁴ | 10⁻⁴ | 10⁻⁴ |

The numbers are typical of such sets, not one maker's curve. **Infrared:** red glass lets it through, as real red long-pass glass does. Plain green and blue glass often leak infrared too; these two are taken to have an infrared-blocking layer, as sets for cameras do.

T counts the two faces' reflections head on. The front face also sends its 4 % back (N-BK7). Turned, the faces reflect more and T falls by the same factor as the front face's transmission; the edges do not move, as in coloured glass. What is not sent on is absorbed.

### The spectrometer (`spectrometer`)

`detect.spectrum({ hits })`. The light inside the Ø10 mm lens is counted beam by beam, interference included, as the power meter does. Each sample becomes a peak of the instrument's own width, 1.5 nm (FWHM), and a white lamp's slice is first spread over its own band, so white light is one smooth curve.

- **Axis:** 380–720 nm, and 380–1100 nm as soon as more than 0.1 % of the light is infrared. Always 1100 would squeeze the colours into a third of the picture.
- **Height:** linear as a rule, and the strongest colour always reaches the top, as with a real one's automatic scale. The heights compare the colours in the light; how much light there is, the card says in W.
- **Powers of ten** when one source's highest peak is under 2 % (and over 10⁻⁶) of the strongest: then the height spans six powers of ten, with a line at each hundredth, as on a real one's logarithmic scale. Without it 1.3 mW of green beside 11 W of infrared could not be seen. A gas's own weak lines do not change the scale.
- It is equally sensitive to every colour (a real one is calibrated to read so). Under 1 nW it shows nothing.
- White light ends at 700 nm here only because the lamp is traced no further.

### The setup `gases` (off the page since 2027-01-02; `tests/playground/old-setups.js`)

Slit, lens, prism, a second lens, screen: a spectroscope. The slit (500 µm) stands at the first lens's focus (100 mm), the prism gets parallel light, and the second lens (500 mm) makes an image of the slit in each colour on the card. One lens alone left some colours out of focus.

The prism and not the grating: N-SF11 at 70° spreads 410–656 nm over 7.4°, the 300 /mm grating over 4.3°, and the prism sends nearly all the light into one spectrum while the grating shares it between orders.

### The glass block and the right-angle prism (`glassBlock`, `rightPrism`)

Polished glass with no coating, standing free: light goes in and out of every upright side (`bare` faces: Snell, Fresnel, the reflections followed, total reflection with its phase). Nothing in the code knows what a side is for.

- **Block:** 40 mm along u, 80 mm wide, 50 mm high, N-BK7 or N-SF11. Turned by θ it shifts the beam by t·sin(θ − θ′)/cos θ′. Brewster's angle is atan n: 56.57° for N-BK7 at 632.8 nm, 60.65° for N-SF11. Light polarized level lies in the plane of incidence there and is not reflected.
- **Prism:** legs of 25 mm, 25 mm high, N-BK7. Inside, the light meets the long face at 45°, past the critical angle of 41.30°, so all of it reflects. In through the long face it reflects twice and goes back parallel to itself, however the prism is turned (as long as both angles stay past 41.30°).
- **A wide beam** is cut to the side's rectangle (`high`, `clear`) as by a slit of that width and length, and what misses the glass goes past. Simplified: the tables under them and the arm of the prism's clamp, all out of the beam's plane, stop no light; the clamp's upright bar does.
- The glass absorbs nothing, and its edges are perfectly sharp.

### The curved mirror (`curvedMirror`)

An arc of radius R = 2|f| with the middle of its face at the part's origin. A ray reflects off the arc where it really meets it, so spherical aberration is there for the central ray: 5 mm beside the axis of an f = 100 mm mirror it crosses the axis at R − R/(2 cos φ) = 99.97 mm. The beam about that ray gets `gauss.mirror`'s matrices for the angle there: 1/(f cos θ) across, cos θ/f up and down (astigmatism). Its back is the mount.

Between a laser's mirrors nothing special is done. Two of R = 40 cm hold a narrow beam, w₀² = (λ/2π)·√(L(2R − L)), as long as L < 2R (L counted with the rod as l/n); farther apart the light walks out and the rod needs a far stronger lamp (`lasers.test.js`).

### The cylindrical lens (`cylinderLens`)

The lens of §11 with one curved face a cylinder's. `curved: "across"`: the cylinder stands upright, so its face is the same arc seen from above and flat up and down. `"up"`: it lies on its side, so both faces are flat seen from above and the curve acts on v only. **Only these two positions.** In between, the lens would mix h and v, and the beam's two widths, which the engine carries separately, would no longer describe it.

A beam of radius w becomes a line λf/(πw) thin and as long as the beam is high. Two of them, −50 and +100 mm with 50 mm between, double the violet laser's width and leave its height, so its oval beam comes out nearly round.

With `"up"` the glass is taken to be as thick everywhere as in its middle, where the light is.

### The setup `brewster`

HeNe, a polarizer at 90°, a λ/2 plate, the block at 56.5°. With the plate at 0° the light is upright and each face sends 15.45 % of what reaches it to the side card; at 45° it is level and both spots go out. The polarizer is there because the HeNe's light is polarized 500:1 only: without it the last 1/500 still made two spots on the card. A beam block takes the 1.7 % that leaves through the block's end.

### Light turned by what it goes through (`sugarTube`, `faraday`)

**In the beam's own frame.** Jones vectors are written in (h, v), h = z × k, v = z. Someone looking into the beam has h to the right and v up, and angles run from h to v, counterclockwise for them. A medium that turns the polarization by φ multiplies the vector by R(φ) = [[cos φ, −sin φ], [sin φ, cos φ]]. Light that comes back has −k, so its h points the other way, and the same turn in space has the opposite sign in its frame.

- **Sugar** turns light clockwise for someone looking into the beam, whichever way the beam runs: its molecules lie in every direction, so the liquid has no front and back. So φ is the same negative number both ways. Seen from one fixed side the turn back is opposite to the turn there, and a mirror behind the tube gives the light back as it came. By matrices: a mirror head on is diag(1, −1), and R(φ)·diag(1, −1)·R(φ) = diag(1, −1).
- **The magnet** turns light about its field, whichever way the light runs: φ = V·B·(k̂·û)·l, û the field's direction. Light coming back has k̂·û = −1, so φ changes sign in its own frame and stays the same in space: R(−φ)·diag(1, −1)·R(φ) = diag(1, −1)·R(2φ). There and back is 2φ, 90° for a 45° rotator.
- So turned by 180° on the table, the tube does the same and the rotator the opposite.

The turn is taken along the way the light really goes inside (`turned()` in trace.js, from `build().filling`). A tilted beam goes l/cos θ′ through the sugar and turns by as much more. In the magnet the longer way and the smaller part of the field along it, cos θ′, cancel: always V·B·l.

Nothing else knows of these parts. The laser search (§15) traces each way round a loop by itself and never takes one way's matrix for the other's, so it needed no change.

**Sugar's numbers.** [α] = 66.5° for each dm and g/ml at 589.3 nm and 20 °C (sucrose). For other colours Drude's law, [α] ∝ 1/(λ² − λ₀²) with λ₀ = 146 nm (Lowry and Richards 1924, quoted by Zare et al., *J. Chem. Educ.* 1999).

| λ, nm | Engine, ° per dm and g/ml | ICUMSA's formula, scaled to 66.5 |
|---|---|---|
| 400 | 156.3 | 156.4 |
| 435.8 | 128.56 | 128.68 |
| 546.1 | 78.28 | 78.31 |
| 632.8 | 57.18 | 57.15 |
| 700 | 46.25 | 46.18 |

Against measurement, NIST's certificate for its sucrose (SRM 17f, 26.016 g in 100 ml, 20 °C, 100 mm): 20.379° at 546.2271 nm, 17.305° at 589.44, 14.869° at 632.9914. The engine gives the same within 0.2 %, and within 0.5 % at 882.6 nm.

The solution's index is water's plus 0.00143 for each g in 100 ml: 1.364 at 21.6 g (a handbook's 20 % by weight: 1.3639) and 1.444 at 77.2 g (60 %: 1.4419). Water's fit gives 1.33335 at 589.3 nm, the handbooks 1.3330. 80 g in 100 ml is a thick syrup, a little under what water can hold at 20 °C.

Simplified: [α] does not depend on how much sugar there is; what the sugar adds to the index is the same for every colour; the windows are coated and their glass is left out; the tube's side is ground glass, so light that meets it stops.

**The rotator's numbers.** TGG: V = −4.45×10⁷ rad·nm²/(T·m) / (λ² − (258.2 nm)²) (arXiv:2305.06431). The minus is clockwise for light along the field.

| λ, nm | Engine, rad/(T·m) | Published |
|---|---|---|
| 532 | −205.7 | |
| 632.8 | −133.3 | −134; 130.6 (Vojna et al. 2019) |
| 1064 | −41.8 | −40; 37.5 |

The field is 1 T all through the crystal, along the white arrow on the magnet, and the crystal is as long as 45° at its design colour asks: 3.8, 5.9 or 18.8 mm. Another colour turns by another angle: 69.4° at 532 nm in the 632.8 nm rotator. Simplified: no absorption, faces coated, the same field everywhere.

**What comes out by itself** (`turning.test.js`; no code knows of any of these):

| Table | Result |
|---|---|
| Polarizers at 90° and 45°, a 632.8 nm rotator between them, 632.8 nm | forward T_pass²; backward T_pass·T_block, 1.8×10⁴ times less: an isolator, as good as its polarizers |
| Rotator turned round | the other way through |
| Tube between crossed polarizers | sin² of the turn: a different share of each colour, so white light comes out coloured |
| Ruby between two mirrors with the tube | the same laser |
| Ruby between two mirrors with the rotator | lases, needs a little more |
| The same with a polarizer too | the light comes back turned by 72° at 694.3 nm, cos² = 9 % gets through: a loss of 95 % a round |
| Ruby in a ring of four mirrors, a polarizer, a λ/2 plate | both ways round, alike |
| The same with the rotator | one way round only; the plate at 108° instead of 72°, or the rotator turned round, makes it the other way |

### The setup `sugar` (off the page since 2027-01-02; `tests/playground/old-setups.js`)

White lamp, polarizer at 90°, 2 dm tube with 50 g in 100 ml, polarizer, card. The tube turns 700 nm by 46° and 400 nm by 156°. With the second polarizer at 120° red and orange are stopped and the light is sky blue; at 30° it is yellow to orange; at about 100° pink. Without sugar every angle gives the same white, brighter or weaker.

### Infrared becomes green (`doubler`)

The crystal is periodically poled KTP (PPKTP), 10 mm long, light along its x axis. Infrared light polarized along its z axis, "the crystal's axis" on the card, makes green light of half the wavelength polarized the same way; light polarized across it makes none. Nothing walks off sideways, so the focused-beam sum below is exact.

- **In step.** The green runs more slowly than the infrared (n_z = 1.8887 at 532 nm, 1.8297 at 1064 nm), so the crystal is turned over every half period, Λ/2. Λ = λ/(2(n(λ/2) − n(λ))) = 9.02 µm; Arie et al. had 9.01 µm. For another colour or an angle θ inside the crystal, Δk = (4π/λ)(n(λ/2) − n(λ)) − (2π/Λ) cos θ.
- **How much**, for weak light (Boyd and Kleinman 1968): P₂/P = 8πd²P·|S|²/(n₁²n₂ε₀cλ²w_h w_v), where S is the sum over the crystal of the squared field on the axis with e^(−iΔk z), and d = (2/π)·14.9 pm/V = 9.5 pm/V. For strong light the share is tanh² of its square root, exact for an even beam, so it never passes 1 and the infrared loses what the green gains.
- **The green beam** has the infrared's q̂, so the same focus and w/√2 of its width, and begins where the infrared comes in.
- **The infrared** goes through as through a thick wave plate (n_z − n_y = 0.084), its part along the axis weaker by what turned green.

| Focus (1/e² radius), 1 cm | Green of 1 W along the axis | |
|---|---|---|
| 21 µm, best colour (1064.13 nm) | 1.34 % | measured at the best temperature: 1.28 % (Arie et al. 1997) |
| 21 µm, 1064 nm | 0.78 % | |
| 62 µm (a 100 mm lens) | 0.30 % | |
| 1 mm | 0.0012 % | 2ω²d²L²/(n₁²n₂ε₀c³πw²) |

Half the green at 1.62° inside the crystal, 2.96° outside: sinc² = ½ at ΔkL/2 = 1.392. 808 nm and every visible colour make none (light under 700 nm is left out at once: its harmonic would be absorbed in KTP).

- **Unpolarized light,** as from our Nd:YAG, counts only with the half of it along the axis: a quarter of the green of a polarized beam.
- **The oven** keeps the temperature where a parallel beam is in step. For a tight focus another temperature would give up to 1.8 times more; the visitor cannot set it.
- **Real crystals give less at high power.** ALPS's 20 mm PPKTP gave 0.8 W of 35 W at a 135 µm focus, where these formulas give 3 W: heat and absorption, which are not modelled.
- **Several beams:** each beam counts by itself. Light there and back makes green twice, added as power (in a lab the two can strengthen or weaken each other, as the air between them has its own dispersion).

**Between a laser's mirrors** the light is ten times stronger and more, which is how real green lasers work. There the crystal is a loss that grows with the light. `rods.js` works the laser out with a share lost in the crystal, traces the table to find the share the crystal really takes, and repeats until both agree within 1 %. Nd:YAG with a polarizing cube inside and 99 % mirrors: about 0.2 W of green, out of both ends and the cube; the same laser's light sent once through the crystal outside gives a few milliwatts. Without a polarizer there is none: an Nd:YAG laser is free to choose its polarization, and takes the one the crystal leaves alone. Whether a laser starts is judged without this loss, as there is no light yet.

Sources: A. Arie and others, *Opt. Commun.* 142, 265 (1997), for the crystal, d and the measured 1.28 %; G. D. Boyd, D. A. Kleinman, *J. Appl. Phys.* 39, 3597 (1968); K. Kato, E. Takaoka, *Appl. Opt.* 41, 5040 (2002), for the indices at 20 °C; arXiv:0905.4159 (ALPS).

### The setup `green`

Nd:YAG with its 808 nm pump (11 W out, unpolarized), a 100 mm lens, the crystal four holes past it, a dichroic mirror at 45° that sends the infrared into a block, a card. 70 mW of green. The lens is 102 mm long at 1064 nm, so the focus, 66 µm, lies 5 mm past the crystal's middle. One hole farther 25 mW are left, one nearer 13 mW; turned by 5°, 3 mW.

### Two beams out of one (`calcite`)

Calcite breaks along faces whose normal is 44.6° from its optic axis. On our table every beam is at one height, so the axis lies level: the second beam goes to the left or to the right (the card's one choice), never up or down.

- **Upright light** is across the axis: index n_o = 1.658, Snell's law, straight on. The ordinary ray.
- **Level light** has a wave vector k (in units of ω/c) on the ellipse (k∥axis)²/n_o² + (k⊥axis)²/n_e² = 1. At a face the part of k along the face is kept. The power runs at right angles to the ellipse, farther from the axis than k: tan(ray to axis) = (n_o/n_e)² tan(k to axis). Straight in, that is 6.24° at 590 nm (the textbooks' 6.2°), 3.06 mm after 28 mm. Out of the second face it goes on parallel to the first beam.
- **Its phase** grows along the ray by k·s a metre (1.557 straight in), and it spreads as over l/n_h across and l/n_v up and down, n_h = 1.609, n_v = 1.418: the second derivatives of the ellipse (`calcite.js`). So images through it come out of the same matrices as everything else.
- Seen along the light the second beam goes to the same side from either end, and a mirror sends both beams back into one.

| On the table | |
|---|---|
| Laser at 45° | two beams, half the light each, upright and level |
| Two crystals, the same side | 6.1 mm apart |
| Two crystals, opposite sides | one beam again. The upright light is 2·28 mm·(n_o − 1.564) = 5.1 mm behind (633 nm), so a laser's light comes out polarized by that phase, and behind a polarizer bright or dark; the lamp's light, in step over 1 µm only, comes out without any |
| Lamp through a polarizer behind one crystal | the two never interfere, though both are polarized alike then: they were never in step in unpolarized light (Fresnel and Arago) |

Simplified: the piece is drawn and traced as an upright box that leans sideways by 19.1°, towards the second beam, as the real rhomb does in this plane; the real one leans the other way, too. Blue walks 0.2 mm farther than red. `light.js` now draws a lamp's colours that are apart by less than a fifth of their radius as one beam, else the second beam looked orange.

Sources: G. Ghosh, *Opt. Commun.* 163, 95 (1999), for the indices (1.6583 and 1.4861 at 589.3 nm; handbooks 1.6584 and 1.4864); Born & Wolf, ch. 15, for the wave vectors and rays; Hecht, *Optics*, ch. 8.

### The setup `calcite` (off the page since 2027-01-02; `tests/playground/old-setups.js`)

`lensImage` with the crystal behind the slide and a polarizer behind the lens: two Fs, 6.2 mm apart on the screen. At 90° the upright one is left, at 0° the level one.

### The laser search with bare glass in it

A block of bare glass sends faint light round and round inside it, and each such way may come back to a rod. `lasers.js` stops after 400 loops, and once the faint ones came first, so the strong straight one was missed: a block between the mirrors could end a laser that should run. The ways are now tried strongest first. The search is slow with such glass on a laser's table, about 0.1 to 0.5 s with one block, so while a part is dragged there the light may wait until it is let go (`SLOW_LASERS` in `page.js`).
