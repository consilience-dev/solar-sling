# U2 · Galaxy map screen

**Milestone** M2 · **Size** M · **Risk** medium · **Depends on** U1 (merged: shell, tokens, mock store), contracts v3, N1 (content) · Parallel with U3

Read first: `plan/06-galaxy-and-systems.md` §1, §2 and the "How it plays" column of §4; `plan/07-economy-and-difficulty.md` §2, §6 (lifelines, the doggy bag, closed routes); `src/contracts/galaxy.ts`, `view.ts` (`UiData`, `UiActions`); `src/ui/` (U1's tokens, components, preview harness); `plan/08-art-bible.md` §2, §3 (region palettes, reserved colours).

## Goal
The screen where the player reads the hand they were dealt and chooses a route: the Milky Way from above, the layered web of systems from the Orion Spur to Sgr A*, and enough information at a glance to weigh speed against danger against hunger.

## Write-set
`src/ui/screens/map/**`.

## Requirements
1. **The picture**: a top-down galaxy drawn procedurally on a 2D canvas behind the nodes (no image files): four spiral arms, the bar and bulge, dust lanes, the glowing core, tinted by the region palettes, with a "you are here" pulse. The route web is laid over it: nodes by `layer` (outside in) and `lateral`, edges as soft curves. It should look like a star chart painted on a diner placemat.
2. **Nodes**: an icon per archetype (18 simple, original glyphs as inline SVG), the name, and for visible nodes three pips: boost (1 to 5), risk (1 to 5), loot icons. Lifeline nodes carry a small life-ring mark. Visited nodes and the path taken stay drawn.
3. **Fog**: the next layer is fully visible; layers beyond show only icon and region unless `run.perks` includes `scanner` (then everything is visible).
4. **Choosing**: candidates reachable from the current node are highlighted; hover or focus shows a card: codex tagline and one real example from `src/content`, "how it plays" in one line, the onward bearing as a little compass (the player must leave the current system near that bearing), and the **cost preview**: rations the leg will cost at the current speed against rations in the pantry (`legLy / (tauStarYears · sinh w) · hungerMul`; write this one formula as a local pure helper with a test against the numbers in 07 §2, since the UI must not import the sim). Colour the preview by margin.
5. **Closed routes** (`UiData.closedNodes`): drawn crossed out, not selectable, with the navigator's note on the card ("Even a perfect sling there leaves us starving."). Never hide them.
6. **Speed against par**: a slim gauge showing the ship's rapidity against `map.parW[layer]`, with the plain-language meaning ("ahead of schedule", "on schedule", "falling behind: the next legs will cost more snacks").
7. **Confirm** with click, Enter, or gamepad A; arrow keys and stick move between candidates; touch works with a two-tap select then confirm. Calls `actions.chooseDestination(nodeId)` once.
8. **Travel animation**: after confirming, the ship icon slides along the chosen edge for under a second while the screen fades to flight.
9. Responsive from 360 px wide (portrait phone: the web scrolls vertically with the current layer centred) to ultrawide; honours reduced motion.
10. Previews in U1's harness with the mock store: start of run, mid-run with a lifeline and a closed route, scanner perk, final approach, portrait phone. Add these as UI shots.

## Acceptance
Screens reviewed by the visuals reviewer against the art bible (does it look like part of the same game as the space scenes); tests: the cost helper matches hand numbers; a closed node cannot be chosen by mouse, keys or touch; `chooseDestination` fires exactly once; keyboard-only and gamepad-only use works; no layout overflow at 360, 768, 1280 and 2560 px wide.

## Out of scope
Computing lifelines or closed routes (E1, X1 supply them), the flight itself, the 3D galaxy sky (R10).
