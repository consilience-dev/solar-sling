# N1 · Words: codex, crew lines, names, interface strings

**Milestone** M1 (strings, crew), M3 (full codex) · **Size** M · **Risk** low · **Depends on** F0 and contracts only · Fully parallel

Read first: `src/contracts/galaxy.ts` (`ArchetypeId`, `RegionId`), `src/contracts/run.ts` (`UpgradeId`), `src/contracts/events.ts`; `plan/06-galaxy-and-systems.md` when it exists (reconcile facts with it; if it is missing, proceed from your own knowledge and reconcile on rebase).

## The premise
Three long-lived aliens are flying their saucer, *The Doggy Bag*, from the outer Milky Way to the **A★ Diner**, a much-loved fast-food place orbiting the black hole Sagittarius A* at the centre of the galaxy ("Billions and billions served."). They are hungry and the snacks are running out. Going faster is the only way to make the trip shorter for themselves, so they slingshot around everything they meet. Crew: **Zib** the pilot (cocky, loves a tight orbit), **Moxa** the navigator (dry, exact, quotes numbers), **Blorp** (always hungry, narrates the snack situation). Tone: warm, dry, silly, PG. No real brands, no pop-culture quotes, no references to existing games or films.

## Write-set
`src/content/**`.

## Requirements
1. `types.ts`:
```ts
export interface CodexEntry { key: string; title: string; tagline: string; body: string; realExamples: Array<{ name: string; note: string }>; howItPlays: string; licence: string | null }
export type BarkTrigger = 'runStart' | 'firstTether' | 'perfectSling' | 'badSling' | 'damage' | 'heat' | 'lowSnacks' | 'lowFuel' | 'boost' | 'systemEnter' | 'systemExit' | 'cruiseStart' | 'speed090' | 'speed099' | 'ringStreak' | 'towed' | 'upgrade' | 'outpost' | 'finaleStart' | 'win' | 'starved' | 'destroyed' | 'swallowed';
export interface CrewLine { id: string; speaker: 'pilot' | 'navigator' | 'hungry'; trigger: BarkTrigger; archetype?: ArchetypeId; region?: RegionId; text: string }
```
2. **Codex**: one entry per `ArchetypeId` (18) and per `RegionId` (8), plus entries `relativity-aberration`, `relativity-doppler`, `relativity-time`, `slingshot`, `sgr-a-star`, `the-diner`. Body ≤ 110 words, accurate and plain. `realExamples`: two or three real observed objects with one factual note each (for instance TRAPPIST-1 for red dwarfs, 51 Pegasi b for hot Jupiters, Kepler-16 for circumbinary planets, PSR B1257+12 for pulsar planets, Cygnus X-1 for X-ray binaries, GW150914 for binary black holes, S2 for the stars around Sgr A*). Only state facts you are confident of; prefer round numbers and "about". `howItPlays`: one or two sentences on the mechanic. `licence`: where the game takes artistic licence (for example in-plane jets, exaggerated orbital speeds, visible gravitational waves), stated honestly in one sentence, else null.
3. **Crew lines**: at least 8 per trigger (12 for `systemEnter`, with archetype-specific ones for every archetype), each ≤ 90 characters. A selector `pickLine(trigger, ctx, rng)` that avoids repeating the last 6 lines.
4. **Names**: `systemName(rng, archetype)` producing catalogue-style and nickname-style names ("Vesh 4471", "Old Ember", "The Twins of Kora"), never real star names except the scripted home system; `planetName(systemName, index)`.
5. **Strings**: `strings.ts` with every UI label, the upgrade names and one-line descriptions for all 13 `UpgradeId`s, at least 12 perks (id, name, description, matching the perk ideas in `plan/07-economy-and-difficulty.md` §4 when present), difficulty and length names (Appetizer, Main Course, Extra Spicy; Snack Run, Full Course), death and win summaries, 20 loading-screen facts, and tutorial prompts (`tutorial.*`) for: hold to anchor, release along the planet's motion, green arrow means gain, steer costs fuel, boost near a body for more, pick a destination, fly through the rings, watch the snacks.
6. Everything is plain data plus small pure helpers; no DOM. English only, but keep all text in data files so localisation is possible.

## Acceptance
Unit tests: every archetype, region and upgrade has its entries; length limits hold; ids unique; `pickLine` never returns an archetype-specific line for the wrong archetype and respects the no-repeat window; name generators are deterministic and never empty. A reviewer reads all text for tone, accuracy and typos.

## Out of scope
Rendering any of it (U1–U3).
