# 05 · Relativity spec (physics, gameplay maths, rendering)

Status: **settled** (v1.0). c = 1 throughout. β = speed as a fraction of light speed, rapidity `w` with β = tanh w, γ = cosh w, proper velocity `p = γβ = sinh w`.

## 1. Where relativity appears in the game

| Place | What is physically exact | What is stylised |
|---|---|---|
| Ship speed | Stored as proper velocity, so speed can never reach c. Boosts add rapidity. | The rapidity range is designed to be 0.3 → about 3.0 (0.29c → 0.995c, γ up to about 10) because that is the range in which the sky still looks rich. |
| Slingshot gains (Transit) | The frame change to and from the moving body uses exact relativistic velocity addition, so the gain formula in §3 is the real gravity-assist formula. | A "gravity anchor" lets the ship couple to a body regardless of its real mass, and orbital speeds of planets are exaggerated so they matter on screen. |
| Hunger clock | Ship (proper) time per leg is exactly `distance / sinh w`. Galaxy time is `distance / tanh w`. Both clocks are shown. | The leg is flown time-lapsed. |
| Cruise visuals | Aberration and Doppler shift are exact for a static scene. Blackbody sources shift exactly (a blackbody at T seen with Doppler factor D is a blackbody at D·T). | Beaming brightness uses exponent `kBeam` (default 2.5 for display range; "Exact physics" setting uses the true exponents). |
| Transit visuals | The Transit view is the system's rest-frame map, so it is drawn with β = 0. | n/a |
| Black holes | Light bending drawn with the weak-field deflection `α = 2 r_s / b` clamped at the photon sphere, shadow radius `2.6 r_s`; accretion disk Doppler beaming when seen inclined. | Tether, spin zone and gravitational-wave ripples are game mechanics inspired by real effects. |

## 2. Core formulas (implemented in `src/core/lorentz.ts`, item F1)

Let `u` be the velocity of frame S′ measured in S, `γ_u = 1/√(1−u²)`.

**Velocity addition** (object has velocity `v′` in S′; result `v` in S):

```
v = ( u + v′∥ + v′⊥ / γ_u ) / ( 1 + u·v′ )        v′∥ = (v′·û) û,  v′⊥ = v′ − v′∥
```

If `|u| < 1e-12` return `v′`.

**Velocity subtraction** (object has velocity `v` in S; result in S′): the same formula with `u → −u`:

```
v′ = ( v∥ − u + v⊥ / γ_u ) / ( 1 − u·v )
```

**Gamma composition** (useful test identity): `γ_v = γ_u γ_v′ (1 + u·v′)`.

**Proper velocity**: `p = γ v`, `v = p / √(1 + |p|²)`, `w = asinh |p|`.

**Aberration.** `d` = unit vector from the observer to the source in the scene's rest frame, observer velocity `β n̂` in that frame:

```
d′ = [ (d·n̂ + β) n̂ + (d − (d·n̂) n̂) / γ ] / ( 1 + β d·n̂ )          (already unit length)
```

The inverse (`unaberrate`) is the same with β → −β.

**Doppler factor** (observed frequency / emitted frequency): `D = γ (1 + β d·n̂) = 1 / ( γ (1 − β d′·n̂) )`.

**Clocks.** For a leg of length `L` light-years flown at rapidity `w`: ship years `= L / sinh w`, galaxy years `= L / tanh w`.

## 3. Slingshot gain (the gameplay formula)

A body moves with velocity `u` (rapidity φ) in the system frame. The ship arrives with rapidity `w_in`; `α_in` is the angle between the ship's incoming velocity and `u`, both in the system frame.

1. Engage: transform the ship velocity into the body frame. `cosh w_rel = cosh φ · cosh w_in · (1 − tanh φ · tanh w_in · cos α_in)`.
2. Swing: in the body frame the speed is constant, only the direction changes.
3. Release: the ship leaves with body-frame direction at angle `α_out` to `u`. `cosh w_out = cosh φ · cosh w_rel · (1 + tanh φ · tanh w_rel · cos α_out)`.

`slingGain(w_in, φ, α_in, α_out) = w_out − w_in`.

Properties the tests must check:

* `α_out = 0` gives `w_out = w_rel + φ` exactly. `α_out = π` gives `|w_rel − φ|`.
* Head-on in (`α_in = π`) and along out (`α_out = 0`) gives exactly `+2φ`.
* Along in (`α_in = 0`) and along out gives exactly 0 when the ship is at least as fast as the body (`w_in ≥ φ`); a slower ship is picked up and gains `2(φ − w_in)`.
* Ultra-relativistic limit (`w_in ≳ 3`): `Δw → ln[ (cosh φ − sinh φ cos α_in)(cosh φ + sinh φ cos α_out) ]`.
* Small φ: `Δw ≈ φ (cos α_out − cos α_in)`. In words: **the gain is the body's speed times how much you turned toward its direction of motion.** This sentence is the tutorial.

## 4. Rendering (shared chunk `src/render/shaders/relativity.glsl`, item R2)

Uniforms set once per frame by the Cruise view:

```
uniform vec3  uRelBetaDir;   // unit velocity direction of the observer, world space
uniform float uRelBeta;      // 0 .. 0.9995 (0 disables every effect)
uniform float uRelGamma;
uniform float uRelBeam;      // beaming exponent scale: 1 = exact physics, default 0.6
uniform vec3  uRelCamPos;    // observer position, world space
uniform sampler2D uBlackbodyLUT;   // 256x1 RGBA16F: rgb = linear sRGB chromaticity (max channel = 1), a = log10 visible radiance
uniform sampler2D uSpectrumLUT;    // 256x1 RGBA16F: linear sRGB of a monochromatic line, 300..800 nm, zero outside 380..780
```

Functions the chunk must provide (GLSL ES 3.00):

```
vec3  relAberrate(vec3 dRest);             // §2 aberration
vec3  relUnaberrate(vec3 dApparent);
float relDoppler(vec3 dRest);              // D from the rest-frame direction
float relDopplerApparent(vec3 dApparent);  // D from the apparent direction
vec3  relWorldPosition(vec3 worldPos);     // uRelCamPos + relAberrate(normalize(worldPos - uRelCamPos)) * distance
vec3  relBlackbody(float tempK, float D);  // colour * brightness of a blackbody source seen with Doppler factor D (see below)
vec3  relShiftRGB(vec3 rgb, float D);      // Doppler shift of a self-luminous painted colour (three lines)
vec3  relSurface(vec3 rgb, float lightTempK, float D);  // lit or painted surface under blackbody light (use this for objects)
vec3  relLine(float lambdaNm, float D);    // an emission line seen with Doppler factor D
```

**Geometry.** Every Cruise world material calls `relWorldPosition` in its vertex shader before the view-projection transform. Distance from the camera is preserved, only direction changes. Meshes must be tessellated so no edge spans more than about 3° of view (straight lines must be able to curve). Frustum culling is off for these objects. Fullscreen sky shaders do the opposite: take the pixel's view ray as `d′`, call `relUnaberrate`, and sample the sky function with the rest-frame direction.

**Point stars** (unresolved): seen temperature `T′ = D·T`. Colour = blackbody chromaticity at `T′`. Visible flux factor relative to rest:

```
F′/F = V(D·T) / ( D² · V(T) )         V(T) = visible-band radiance of a blackbody (LUT alpha channel, log10)
```

(the solid angle of a source shrinks by D², its surface brightness is that of a blackbody at D·T). With `uRelBeam < 1` the factor is raised to the power `uRelBeam` to keep the picture inside display range.

**Extended blackbody-like sources** (galaxy glow, star discs, accretion disks): radiance factor `V(D·T) / V(T)`, colour at `D·T`, same `uRelBeam` compression.

**Emission nebulae.** Each nebula is a sum of real spectral features with painted weights, chosen so that something is always inside the visible band whatever the Doppler factor (otherwise the sky ahead goes grey-brown between about 0.5c and 0.9c): Lyman-α 121.6 nm and [O II] 372.7 nm (appear behind the ship when red-shifted into view); [O III] 500.7 nm and Hα 656.3 nm (the rest-frame colours); He I 1083 nm, Paschen-β 1282 nm, Paschen-α 1875 nm, Brackett-γ 2166 nm, the 3.3 µm dust feature, Brackett-α 4051 nm, and the 7.7 µm and 11.3 µm dust features (appear ahead in turn as speed rises: on axis the visible window covers rest wavelengths 760–1,560 nm at D = 2, 1.7–3.4 µm at D = 4.4, 3.8–15.6 µm at D = 20). Each nebula gives every feature a weight derived from its painted structure (infrared features follow the dusty, dense parts; ultraviolet follows the hot cores), so the cloud keeps its shape and stays colourful at every speed. Seen wavelength `λ′ = λ / D`, radiance factor `D⁴` compressed as `pow(D, 4.0 * uRelBeam)`. Colour from `uSpectrumLUT`.

**Self-luminous painted colours** (neon signs, emissive markings): `relShiftRGB` treats the three channels as lines at 610, 550 and 465 nm, shifts each to `λ/D`, looks each up in the spectrum LUT, recombines with a fixed 3×3 normalisation matrix so `D = 1` returns the input exactly, and multiplies by `pow(D, 3.0 * uRelBeam)`. Three lines leave the visible band quickly (on axis from about β = 0.44), so it must not be used for lit objects.

**Lit and painted surfaces** (planets, rocks, gates, pickups): `vec3 relSurface(vec3 rgb, float lightTempK, float D)`. Real surfaces reflect a continuum, so infrared shifts in to replace what shifts out. Each observed channel samples the surface's rest reflectance at `λ·D` (the three colours interpolated across 465–610 nm, fading to their neutral mean outside that range) and multiplies by the illuminant's blackbody seen at `D·T`. It is the identity at `D = 1` and exact for a grey surface under blackbody light. Cruise objects use this function. (Added on the R2 builder's proposal.)

**Not shifted**: the player's ship, its FX, and navigation aids drawn by the ship's computer: destination reticles, approach rings, **the icon of every pickup and the warning edge of every hazard** (so fuel, snacks, scrap and danger keep their reserved colours at any speed). Only the physical object behind an icon is shifted. (Added on the R2 reviewer's finding.)

**The navigation layer shows where things really are.** At 0.9c an object 10° off the ship's path appears only 2.3° off it, so nobody could aim by eye. The ship's computer therefore draws its navigation layer at true (rest-frame) positions with an ordinary projection, unaberrated and unshifted: destination reticles, approach rings, flyby rings, pickups, debris, and an outline for every hazard near the path. Small gameplay objects (pickups, debris, rings) exist only on that layer. Large things (rogue bodies, dust and dark clouds, nebulae, the sky) are drawn physically, aberrated and Doppler-shifted, with their navigation outline at the true position. "Things are not where they look" is real relativity and the codex says so. (C2 builder's proposal, accepted.)

**LUT generation** (`src/render/luts/`, JS at startup, deterministic): blackbody chromaticity and visible radiance from Planck's law integrated against the CIE 1931 2° colour-matching functions (analytic multi-lobe Gaussian fit of Wyman, Sloan and Shirley 2013), 256 samples log-spaced from 500 K to 500,000 K; clamp outside. Spectrum LUT from the same colour-matching fit, converted XYZ → linear sRGB, negative components clipped by mixing toward the luminance-equivalent grey.

## 5. What the player should see (acceptance pictures for R2 and the Cruise view)

| β | γ | Expectation |
|---|---|---|
| 0.0 | 1.0 | Ordinary sky. |
| 0.5 | 1.15 | Stars visibly crowd toward the direction of travel; a gentle blue tint ahead and red tint behind. |
| 0.9 | 2.3 | Most of the sky's stars are inside the forward 40°; blue-white ahead, a red-orange rim, a dark sky behind. On axis D = 4.36, so Hα has left the visible band there and Paschen-α (now 430 nm) glows straight ahead; Hα shows green-blue only in a ring about 42° off axis. |
| 0.99 | 7.1 | A dense bright cap ahead (rest-frame forward hemisphere compressed inside 8°), a rainbow "starbow" ring where D ≈ 1 (about 30° off axis), and darkness outside. Infrared lines glow ahead. |
| 0.995 | 10 | The game's designed maximum. Forward hemisphere inside 5.7°, D = 20 on axis, D = 1 ring near 25°. |

Numerical checks for tests: at β = 0.995 a rest-frame direction 90° off axis appears at `acos(0.995) = 5.73°`; rest-frame 170° appears at 59.56°; on-axis D = 19.97.

## 6. Clocks and HUD

* The HUD shows speed as `0.9950 c`, the time-dilation factor `γ`, and both clocks.
* The end screen states galaxy time and ship time for the run. Galaxy time is always greater than 26,700 years. Ship time at par is about 9,900 years (the crew is long-lived; the joke is intentional).
