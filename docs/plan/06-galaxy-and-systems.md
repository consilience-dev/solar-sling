# 06 · The galaxy and its star systems

Status: **settled** (v1.0). Types: `src/contracts/galaxy.ts`, `system.ts`. Numbers are starting values; generators keep them in tables so B2 can tune.

> ## Playtest 1 amendments (contracts v7, 23 Dec 06:40 UTC)
> **§3 pickups: harvest arcs.** Around anchorable bodies, pickups sit on arcs of 5 to 9 on circles at two or three radii between the anchor minimum and the ring (radii at least 5 su apart, arcs 60° to 150°, the last pickup of an arc worth double). The richest arc is the innermost. Snack pods heal the hull and go only in risky spots, 1.0 to 1.5 per system. Free-space pickups stay as short lines along good release tangents. The generator copies the node's `boostFactor` into `SystemSpec.boostFactor`.
> **Names.** Awe, not jokes: a catalogue designation or a classical or invented proper name plus an optional epithet by type ("Vela Reach", "HD 44179 Ashfall", "Tycho's Wake", "Charybdis Deep", "Lantern of Ix"). At least 400 combinations per archetype, no repeats in a run.
> **§2 variety.** A route never offers the same archetype on consecutive layers; a stub archetype is hidden from the map until its real generator lands.

PG's requirement: random systems must reflect the kinds of systems astronomers have actually observed, and the kind of system must change both how the slingshot plays and what resources it gives.

## 1. The route: real galactic structure as regions

The run goes from the Sun's distance (about 26,700 light-years from the centre) straight in. Regions by galactocentric distance (layers follow `07-economy` §2):

| Region | Distance from centre | What is really there | Game character | Palette |
|---|---|---|---|---|
| `localArm` (Orion Spur) | 27–25k ly | Mostly red dwarfs, Sun-like stars, many binaries, white dwarfs | Learning ground: calm, familiar systems | indigo + teal |
| `sagittariusArm` | 25–21k ly | A major star-forming arm: glowing hydrogen clouds, young hot stars, stellar nurseries | First exotic stars, discs, remnants | crimson + rose |
| `scutumArm` (Scutum–Centaurus) | 21–15k ly | The richest star-forming arm; massive clusters, supernova remnants, pulsars | Hazards arrive in earnest | emerald + teal |
| `normaArm` (Norma, near 3-kpc arm, bar ends) | 15–10k ly | Dense molecular ring, many remnants and X-ray sources | Compact objects become common | violet + indigo |
| `bulge` (bar and bulge) | 10–1k ly | Old, crowded, yellow-orange stars; red giants, white dwarfs, old pulsars, X-ray binaries | Crowded and fast | amber + crimson |
| `cmz` (Central Molecular Zone) | about 600 ly | Giant molecular clouds, the Arches and Quintuplet clusters with Wolf–Rayet stars, a magnetar close to Sgr A* | Extreme systems only | rose + amber |
| `nuclearCluster` | about 10 ly | The densest star cluster in the galaxy; the S-stars; an observed concentration of X-ray binaries and (expected) black holes | Pinball among fast stars | abyss + amber |
| `sgrA` | 0 | Sagittarius A*, a black hole of about 4 million solar masses; star S2 orbits it in 16 years and passes at about 2.5% of light speed | The finale | abyss + violet |

Layer → region uses the layer's `radiusLy`. Layer 0 is the scripted home system.

## 2. How often each kind appears

Real counts are very uneven (about three quarters of all stars are red dwarfs; black holes are a tiny fraction). The game keeps the **ordering** (common things are common) and the **geography** (each kind appears where it is really found) but raises the rare kinds enough to be met in a run. Weights in percent per region:

| Archetype | local | sagittarius | scutum | norma | bulge | cmz | nuclear |
|---|---|---|---|---|---|---|---|
| redDwarf | 34 | 16 | 10 | 4 | 8 | | |
| sunlike | 22 | 14 | 8 | | | | |
| binary | 14 | 12 | 12 | 10 | 8 | | |
| brownDwarf | 8 | | | | | | |
| whiteDwarf | 8 | | | 8 | 14 | | |
| hotJupiter | 6 | 4 | | | | | |
| triple | 4 | 4 | | 6 | | | |
| redGiant | 4 | 4 | 6 | 12 | 20 | | |
| blueGiant | | 12 | 12 | 8 | | 30 | |
| protoDisk | | 12 | 10 | | | | |
| supernovaRemnant | | 8 | 10 | 8 | | | |
| pulsar | | 8 | 10 | 10 | 10 | 15 | 10 |
| cluster | | 6 | 8 | 10 | 12 | 25 | 35 |
| xrayBinary | | | 8 | 10 | 12 | 15 | 15 |
| blackHole | | | 6 | 10 | 10 | | 20 |
| binaryBlackHole | | | | 4 | 6 | 15 | 20 |

Map rules: three candidates per layer with distinct archetypes; in layers 1–4 at least one candidate has risk ≤ 2; an `outpost` is added as a fourth candidate on two random layers between 3 and `diskLayers − 1`; consecutive layers avoid repeating the same trio. Edges: each node connects to the two or three nearest nodes (by `lateral`) of the next layer; every node has at least one in-edge and one out-edge; edge bearing = `atan((lateral_to − lateral_from) · 0.25 / 1)` clamped to ±0.25 rad, so onward routes fan out by up to about 14° either side of coreward.

## 3. Shared construction rules (su; light crosses 60 su per second)

| Thing | Collision radius | Anchor ring | Anchor minimum | Notes |
|---|---|---|---|---|
| Rocky planet, moon | 2–4 (moons 1–1.8) | planets max(28, 4.5 × radius); moons 16 | radius + 2.5 | wide rings forgive late releases (07 §5) |
| Gas or ice giant | 4.5–10 | max(28, 4.5 × radius) | radius + 2.5 | scoop band from radius + 1.5 to radius + 6 |
| Red dwarf | 9–14 | 2.2 × radius | 1.25 × radius | heat zone to 2 × radius |
| Sun-like, blue dwarf | 14–26 | 2.2 × radius | 1.25 × radius | heat zone to 2.2 × radius |
| Giant, supergiant | 70–180 | 1.5 × radius | 1.12 × radius | heat zone to 1.6 × radius; wind field |
| White dwarf | 3 | 34 | 6 | |
| Neutron star | 2 | 44 | 6 | spin zone to 20 |
| Black hole | horizon 4–10 | 9 × horizon | 1.6 × horizon | ISCO decay inside 3 × horizon; spin zone to 4.5 × horizon; heat disk |
| Stage radius | 420–700 | | | all rings must lie inside it |

* **Orbit speeds follow Kepler**: `β(a) = β₁ · √(a₁ / a)`, so inner bodies are faster and worth more. Period = `2π a / (β · C_SU)`. All bodies in a system orbit the same way round (as real planets do) except where noted. Body speed never exceeds 0.6.
* **Sizing gains to par**: choose `β₁` so that the sum of the rapidities of the four fastest anchorable bodies is about `1.8 × dwPar × boostFactor` (the kit's `gainShare`; an archetype may raise its own share up to 2.4 when the certifier shows its ace line is too lean). The certificate (`07` §5) then confirms the real numbers, and the generator retries with adjusted `β₁` if it fails.
* Orbits are spaced so anchor rings of neighbouring orbits never overlap; moons orbit inside their planet's ring at 0.5–0.8 of it.
* **Pickups** are placed to teach good lines: arcs of 3–6 along good release tangents, a few inside tight orbits, one or two risky ones near hazards. Totals per system at par: about 25 fuel, 0.7 rations, 35 scrap; exotic only where the table below says.
* Three entry lanes at offsets `−0.45R, 0, +0.45R`; at least one must be a pass-through lane.
* `backdrop` from the region palette with `starDensity` rising from 0.25 (local) to 1.0 (nuclear).

## 4. The archetypes

`boost` = `boostFactor` (gain offered relative to par). `risk` 1–5 is shown on the map.

| Archetype | Observed examples | Layout | How it plays | boost | risk | Rich in |
|---|---|---|---|---|---|---|
| **sunlike** | The Solar System; 55 Cancri; Kepler-90 (eight planets) | One F/G/K dwarf at rest; 4–7 planets, rocky inside, giants outside; one planet with moons; maybe a thin asteroid belt | The baseline. The star gives no speed, only free turns. Weave from west-side planets to east-side planets. Gas giants refuel. | 1.0 | 2 | fuel, scrap |
| **redDwarf** | TRAPPIST-1 (seven Earth-size planets in orbits of days); Proxima Centauri | Small dim star; 5–7 small planets packed close and fast; periodic flares | Rapid chains of small tight swings; flares sweep sectors with a warning. | 1.1 | 2 | scrap, snacks |
| **hotJupiter** | 51 Pegasi b (the first found, 1995); WASP-12b | A giant planet skimming the star inside the heat zone, moving very fast; a few distant small planets | One big risky prize: the giant is worth three ordinary swings but sits in the heat. Its scoop band gives lots of fuel. | 1.3 | 3 | fuel |
| **brownDwarf** | Luhman 16 (a nearby brown-dwarf pair); 2M1207 | A dull failed star with 2–4 moon-like bodies; very quiet | A rest stop: low gain, almost no danger, icy bodies with snacks. | 0.5 | 1 | snacks |
| **binary** | Kepler-16 (a planet orbiting two suns); Alpha Centauri A and B | Two stars orbiting the barycentre (separation 90–160 su), 2–4 circumbinary planets outside | The stars themselves move, so swinging a star now gives speed. Figure-eight lines through the middle are the expert route. | 1.4 | 3 | fuel, boost |
| **triple** | Alpha Centauri (with Proxima); HD 131399 | A close pair plus a distant third star with its own planet or two | Two arenas in one stage; long transfers between them. | 1.5 | 4 | scrap |
| **redGiant** | Aldebaran, Arcturus; pulsating Mira and Cepheid variables | A star 70–180 su across that fills the middle; a steady wind pushing outward; 2–3 slow outer planets; optional pulsation (radius ±12% every 6–9 s) | Little speed on offer but safe and rich: skim the wind for fuel. Pulsing giants make the safe radius breathe, a rhythm game. | 0.7 | 2 | fuel, snacks |
| **blueGiant** | Rigel; the Wolf–Rayet stars of the Quintuplet cluster; often in pairs | A fierce hot star (sometimes two) with a large heat zone and strong wind; 1–3 far planets; debris | Everything near the star cooks the hull, but boost charges recharge in its light and exotic matter drifts in the wind. Quick in, quick out. | 1.0 | 4 | exotic, boost |
| **whiteDwarf** | Sirius B; WD 1145+017 (a white dwarf seen shredding a planet) | An Earth-size, very dense star with a wide anchor ring and a ring of rubble close in; 1–2 surviving planets | A tiny centre you can swing very tightly and very fast; the rubble belt punishes sloppy radii. Sometimes orbits a companion star, and then it moves fast. | 1.2 | 3 | scrap |
| **protoDisk** | HL Tauri (rings and gaps imaged by ALMA); PDS 70 (planets caught forming) | A young star inside a broad gas-and-dust disc with gaps; 2–3 newborn planets in the gaps | The disc is drag (it slows you) and fuel (it fills the tank). The clear gaps are the racing lines. | 0.8 | 3 | fuel |
| **supernovaRemnant** | The Crab Nebula with its pulsar; Cassiopeia A | A compact core with an expanding shell that sweeps outward during the stage; scattered fragments | Time your crossing: ride the shell outward for a kick, or meet it head-on and lose speed. Fragments carry scrap and exotic matter. | 1.3 | 3 | scrap, exotic |
| **pulsar** | PSR B1257+12 (the first planets ever found beyond the Sun, 1992); the Crab pulsar; magnetar SGR J1745−2900 near Sgr A* | A neutron star with two sweeping beams, a spin zone, 1–3 small planets | The beams are a rotating gate: hit one and you are stunned and dropped. Swing with the spin for free speed. | 1.6 | 4 | exotic |
| **blackHole** | Gaia BH1 (a quiet black hole with a Sun-like companion); Cygnus X-1 | A stellar black hole with a thin hot disc, a spin zone, an inward-spiral zone near the horizon; maybe a companion star | The closer you swing the more the spin gives you and the faster the tether shrinks. Let go in time. The horizon ends the run. | 1.6 | 5 | exotic |
| **xrayBinary** | Cygnus X-1; SS 433 (jets at a quarter of light speed) | A black hole or neutron star pulling gas from a companion star; the pair orbit fast; two jets | The compact object both moves and spins, so gains stack. Jets are a risky express lane. *Licence: real jets point out of the orbital plane; the game lays them in the plane.* | 1.8 | 5 | exotic, fuel |
| **binaryBlackHole** | GW150914 (the first gravitational waves detected, 2015); GW190521 | Two black holes whirling around each other at a large fraction of light speed (separation 60–110 su, speed up to 0.45c); ripples spread outward | The biggest gains in the game and the least room for error: two moving horizons, and ripples that nudge your path. *Licence: real ripples are far too weak to feel.* | 2.5 | 5 | exotic |
| **cluster** | The Pleiades; globular cluster Omega Centauri; the Arches cluster; the S-stars | 6–12 stars drifting on slow random paths (some as pairs), no planets, heavy starlight | Pinball: many small boosts and free turns, heat zones everywhere, lots of light for boost charge. | 1.3 | 3 | scrap, snacks, boost |
| **outpost** | (fiction) | A snack kiosk of the A★ Diner chain orbiting a small star | Tether to the kiosk to dock and shop. No speed to gain. | 0 | 1 | shop |
| **sgrA** | Sagittarius A*, imaged by the Event Horizon Telescope in 2022; star S2 | The supermassive black hole with a huge horizon (about 60 su), a hot accretion flow, S-stars on fast eccentric orbits, and the A★ Diner on a stable orbit | The exam. You arrive at 0.99c and must shed it: swing **against** the hole's spin to brake, use S-stars for corrections, then tether to the diner slowly enough to dock. Overshoot and you loop around the hole for another try while the snacks tick down. | n/a | 5 | dinner |

Honesty note carried into the codex: orbital speeds are exaggerated so planets matter at these speeds, and the "gravity anchor" is alien technology. The direction rule (leave with the body's motion to gain speed), the Oberth bonus, Kepler's speed law, time dilation and everything in the sky at speed are real physics.

## 5. The home system (layer 0, scripted tutorial)

A fixed Sun-like system used on every run (seed-independent layout, seed-dependent cosmetics): star at rest; four planets placed so that the centre lane leads naturally into (1) a pre-hold swing on a slow outer planet moving coreward on the east side, (2) a tap-in swing on a faster inner planet, (3) a gas giant with a scoop band and an arc of fuel pickups, then the exit gates. No hazards. `dwPar` reachable with two decent swings. Tutorial prompts are triggered by the app (item P2).

## 6. The galaxy as seen in Cruise (for the sky, item R10)

An analytic model evaluated in the sky shader, in galactocentric cylindrical coordinates `(R, z)` with the ship at `R = radiusLy`:

* thin disc of unresolved starlight: density `∝ exp(−R / 8,500 ly) · exp(−|z| / 1,000 ly)`, colour 5,500 K;
* bulge: `∝ exp(−(r / 2,500 ly)^1.2)` flattened to 0.6 in `z`, colour 4,300 K (yellow-orange), which makes the centre glow grow leg by leg;
* spiral arms: four logarithmic arms (pitch 12°) adding density and blue-white young light (9,000 K) plus pink Hα patches;
* dust: a thin layer (`|z|` scale 300 ly) concentrated in the arms that darkens and reddens what lies behind it, giving the dark rift;
* external galaxies as rare faint smudges for depth (two nearby irregular companions low in the sky are a nice true touch).

Line-of-sight integration with 24–40 steps into a cube map at leg start; `CruiseBackdrop` gives start and end `radiusLy` and `lateral` so the map can be re-rendered a few times along the leg and cross-faded.
