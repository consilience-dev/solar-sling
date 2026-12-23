# P2 · Tutorial and onboarding

**Milestone** M4 · **Size** M · **Risk** medium · **Depends on** X1, T2, C2 (first PRs), U1, N1; G2 (home system) · Parallel with P1, X2, X3

Read first: `plan/06-galaxy-and-systems.md` §5 (the home system is built to be the tutorial); `plan/03-transit-spec.md` §1, §6, §15; `plan/04-cruise-spec.md` §1, §7; N1's crew lines and tutorial strings in `src/content`; U1's toast and prompt components; X1's mode machine.

## Goal
A new player understands the slingshot within sixty seconds, without reading a manual, taught by the crew in their own voices. The one idea that must land: **let go when you are moving the same way as the thing you are holding, and you leave faster.**

## Write-set
`src/app/tutorial/**`, `src/ui/tutorial/**`. Wiring lines in X1's files through its builder or a follow-up PR.

## Requirements
1. **A state-driven script**, not a timed one: each step waits for the player to do the thing. Steps in the home system: (1) coast in, the pilot points at the first planet and its ring; (2) "hold to grab" as the ship enters the ring, with slow motion (the app runs the fixed steps at half pace; the sim itself is untouched) until the tether is on; (3) the release arrow and the gain preview are introduced: "let go when the arrow points to the centre of the galaxy"; a release graded good or better moves on, a poor one gets one friendly retry with a ghost line showing a good release; (4) the second planet uses a tap-in grab; (5) the gas giant: skim the band to fill the tank; (6) the exit: "leave near a marker". Then the first flight: steer through the rings, pick up a wisp chain, one dodge, arrive. Then the map and the first upgrade choice each get one sentence.
2. **Ghost line**: a pre-solved good line through the home system (use B1's `planFollower` with a plan checked into `src/app/tutorial/homePlan.ts`; if B1 is not merged, record a tape with the test API) drawn faintly when the player has failed a step twice.
3. **First-time hints** afterwards, once each, as a crew remark with a small picture: every hazard kind on first sight (beam, flare, belt, shell, jet, heat, horizon, the inward spiral), the spin zone, the kiosk, flow, demolition, a closed route, a lifeline, the finale ("now we have to slow down"). Hints never pause the game after the tutorial; they appear before the danger can reach the ship.
4. **Skippable and repeatable**: "Skip tutorial" from the first second; a "Flight school" entry on the title to replay any lesson; seen-flags stored through X2's layer (memory fallback if X2 is not merged).
5. **Assists as options**, off by default after the tutorial: toggle-to-tether instead of hold, a longer trajectory preview, slow motion on the first sling of each stage.
6. **Never lie**: prompts use the real state (the real preview number, the real ring) and the words in `src/content`; new strings go to the content owner's file through a patch in HANDOFF, not into your code.
7. Tests with scripted inputs through the test API: a perfect player completes the tutorial in under 90 s; a player who does nothing is never stuck (every step has a timeout path that explains and continues); skip works at each step; every hint fires once and only once.
8. UI shots of every prompt and hint card at 1280×720 and at 390×844.

## Acceptance
The tests pass; the visuals reviewer checks the prompts are readable over busy scenes; a fresh-player walkthrough script in HANDOFF.

## Out of scope
The home system layout (G2), prediction and ghost rendering primitives (T2 provides the overlay; ask for a hook if missing), new rules.
