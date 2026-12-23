# P1 · The swoop: transitions between the 2D slingshot and 3D flight, and the cinematic cameras

**Milestone** M3 · **Size** M–L · **Risk** medium-high · **Depends on** T2 and C2 (first PRs), R1, X1 · Parallel with P2, X2, X3

Read first: PG's requirement, quoted: "For any 2D images, they need to be reimagined in 3D for the 3D parts of the game." Then `plan/02-tech-architecture.md` §6 (one 3D world, two cameras), `plan/03-transit-spec.md` §2, §15, `plan/04-cruise-spec.md` §2, §7, `plan/05-relativity-spec.md` §4 (`uRelBeta` is 0 in the slingshot view), `plan/08-art-bible.md` §4, §7; `GameRenderer.setMode` and `setModeBlend` in `src/contracts/view.ts`; T2's and C2's camera code.

## Goal
The moment that sells the whole game: the flat top-down star chart tilts, the camera dives behind the saucer, and the same planets and stars the player just slung around are revealed as a real 3D place rushing away, with the sky bending and blue-shifting as relativity switches on. And the reverse on arrival. No cut, no loading card.

## Write-set
`src/render/transitions/**`; small hooks in T2's and C2's camera files and in X1's mode machine through their builders (or a follow-up PR once theirs are merged).

## Requirements
1. **Departure** (slingshot → flight, 1.6 to 2.2 s, skippable to 0.5 s after the first few times): starts when the ship crosses the stage rim. The top-down orthographic camera becomes a perspective camera at the same framing (match the frustum at the ship's plane so nothing jumps: a long lens that shortens, the dolly-zoom trick), tilts and drops behind the saucer along a smooth path, while `modeBlend` runs 0 to 1. The system's bodies stay in the scene and fall away behind in true 3D; the backdrop painting cross-fades into the flight sky (R10's cube map when present); relativity ramps in by easing `uRelBeta` from 0 to the ship's real value so the stars visibly gather ahead.
2. **Arrival** (flight → slingshot, 1.4 to 2.0 s): on capture, the destination system grows from a point of light into its bodies ahead; the camera rises over the saucer to the top-down map view as the ship crosses the rim on its entry lane; relativity eases out. The entry lane and the first second of play must be readable before control returns: the sim starts ticking only when the camera is within 10% of its final framing.
3. **Timing contract with the app**: export `playTransition(kind, context): Promise<void>` and `skip()`; the sims do not tick during a transition; the audio gets `transitionStart/End` cues through the existing event path if A1 defined them, otherwise a callback.
4. **Cinematic cameras** as small reusable shots:
   * **Docking at the diner** (the win): a slow half-orbit around the A★ Diner with Sgr A* behind, the saucer sliding onto the welcome mat, held for the ending screen to appear over it.
   * **Swallowed**: the view stretches and reddens toward the horizon, the sky shrinks to a closing disc overhead, fade to black.
   * **Destroyed**: a quick pull-back, fragments, the saucer's dome tumbling past.
   * **Starved**: the lights dim, the ship coasts, the camera drifts away slowly.
   * **Title backdrop**: a slow orbit of a pretty sample system for the title screen, cheap enough for the Low tier.
5. **Comfort**: no roll, no camera acceleration above a set limit, a reduced-motion setting that replaces every transition with a 0.4 s cross-fade.
6. **Robustness**: a transition can be interrupted by pause, resize or tab hide and always ends in a valid camera state; skipping is safe at any time.
7. Shots: `tr-depart-00, -25, -50, -75, -100` (five frames of one departure at fixed progress values), the same five for arrival, `cine-dock`, `cine-swallowed`, `cine-destroyed`, `cine-starved`, `cine-title`. A frame-strip script (`npm run shots -- --filter tr-`) that also assembles the strips into one contact sheet.

## Acceptance
The visuals reviewer checks the strips for continuity (no pop in framing, exposure or star positions between the last slingshot frame and the first transition frame, and between the last transition frame and the first flight frame); tests: camera matrices at progress 0 and 1 equal T2's and C2's own cameras to 1e-5; reduced motion path; interrupt and skip paths.

## Out of scope
The two views themselves (T2, C2), ending screens (U3), tutorial (P2).
