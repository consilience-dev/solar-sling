# U3 · Upgrade shop, codex and the ending screens

**Milestone** M2 (upgrade cards) → M4 (codex, endings) · **Size** M · **Risk** low-medium · **Depends on** U1 (merged), contracts v3, N1 (content) · Parallel with U2

Read first: `plan/07-economy-and-difficulty.md` §4 (upgrades, perks, offers), §9 (score); `src/contracts/run.ts` (`UpgradeOffer`, `UpgradeCard`, `RunState`, `StageResult`), `view.ts`; `src/content` (strings, codex entries, crew lines, ending texts); `src/ui/` (U1's tokens and components).

## Goal
Three sets of screens that give the run its rhythm and its punchline: the choice between systems, the growing book of real astronomy, and the end of the trip.

## Write-set
`src/ui/screens/upgrade/**`, `src/ui/screens/codex/**`, `src/ui/screens/ending/**`.

## Requirements
1. **Upgrade offer** (after an ordinary system): three cards and a skip. Each card shows the icon, name, level pips, the effect in plain words with the number that changes ("Tether holds 90° longer"), the cost, and whether it is affordable. Pick with click, 1/2/3, or gamepad; `actions.chooseUpgrade(index | null)` fires once. A short stage summary sits above the cards: speed gained against par, best sling, damage, loot, a crew remark.
2. **Outpost shop**: the kiosk counter. Five upgrades and all supplies, several purchases allowed (each purchase calls `chooseUpgrade(index)`; "Back to the ship" calls it with `null`). Show the doggy bag when the kiosk handed one over ("On the house. Nobody leaves hungry.").
3. **Codex**: a browsable book of every system type and phenomenon met so far: the entry's title, tagline, body, the real examples with their notes, how it plays, and the honesty line where the game takes a liberty. Locked entries show a silhouette and "not yet visited". Unlock state comes from a signal you export, `codexUnlocked: Signal<string[]>` in `codex/state.ts` (the persistence item X2 fills it; default to "all unlocked" in previews). Reachable from the title, the pause menu and from the map card of any visited archetype. A "new entry" toast hook `announceCodex(key)`.
4. **Win ending**: docking at the A★ Diner. In order: the order arrives (a short playful reveal built from the content's ending lines for the run's `ReasonId`), then the **relativity receipt**: ship time against galaxy time for the whole trip ("The crew aged 11 years. Back home, 26,412 years went by. The reservation was held."), top speed as a fraction of light speed with its gamma, then the score breakdown line by line (07 §9), bests, and buttons: new run, same seed again, share (copies a short text result to the clipboard; no network).
5. **Loss endings**, one per `RunStatus`: starved, destroyed, swallowed, abandoned. Each has its own short scene text, the distance still to go in light-years, what would have saved the run in one honest line derived from the history (for example "Leaving the last two systems 0.1 faster would have saved 0.8 rations"), and the same buttons.
6. **Daily run** result panel: today's seed, the score, the local best for the day.
7. All screens: keyboard, gamepad and touch; 360 px to ultrawide; reduced motion; no layout shift when numbers count up.
8. Previews in U1's harness with mock data for every state above; add them as UI shots.

## Acceptance
Screens reviewed by the visuals reviewer; tests: each action fires exactly once, unaffordable cards cannot be bought, the score breakdown sums to the total, the receipt's numbers equal those in `RunState`, every `RunStatus` has an ending, every `UpgradeId` and perk id in content renders.

## Out of scope
The offer logic and score (E1), persistence of unlocks and bests (X2), the 3D ending camera (P1).
