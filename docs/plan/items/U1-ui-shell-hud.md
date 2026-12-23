# U1 · Interface shell, design tokens, HUD, title, settings, pause

**Milestone** M1 · **Size** L · **Risk** low · **Depends on** F0 and contracts only · Blocks U2, U3 (they need your tokens and router, so push those first)

Read first: `src/contracts/view.ts` (`HudModel`, `UiActions`, `UiData`, `GameMode`, `QualitySettings`), `plan/08-art-bible.md` §3 (gameplay colours and shapes), `plan/02-tech-architecture.md` D5, D9.

## Goal
The DOM interface layer in Preact + signals: a screen router driven by `GameMode`, the in-game HUD for both modes, title, settings and pause screens, with placeholders for the screens other items will fill.

## Speed requirement
First PR within 25 minutes: `tokens.css`, fonts, `store.ts`, the router with placeholder screens, and a `?ui=<screen>` dev preview route. U2 and U3 start from it.

## Write-set
`src/ui/**`. You create placeholder files `src/ui/screens/{map,upgrade,codex,ending}/index.tsx`; after your first PR those four folders belong to U2 and U3.

## Interface with the app (create `src/ui/store.ts` exactly so)
```ts
import type { Signal } from '@preact/signals';
import type { GameMode, HudModel, QualitySettings, UiActions, UiData } from '@/contracts';
export interface Toast { id: number; kind: 'sling' | 'pickup' | 'warning' | 'info' | 'crew'; text: string; detail?: string; tone?: 'good' | 'bad' | 'neutral'; speaker?: 'pilot' | 'navigator' | 'hungry' }
export interface UiStore {
  mode: Signal<GameMode>;
  hud: Signal<HudModel>;
  data: Signal<UiData>;
  quality: Signal<QualitySettings>;
  volumes: Signal<{ master: number; music: number; sfx: number }>;
  paused: Signal<boolean>;
  toasts: Signal<Toast[]>;
  actions: UiActions;
}
export declare function mountUi(root: HTMLElement, store: UiStore): () => void;   // returns unmount
export declare function createMockStore(): UiStore;                               // for previews and tests
```

## Design direction
Clean retro-futurist diner signage over space: thin luminous outlines, rounded corners, glassy dark panels (`rgba(8,8,28,0.55)` with a 1 px cyan-white inner stroke and backdrop blur where supported), neon accents. Numbers in a wide geometric display face, text in a friendly humanist sans. Fonts self-hosted from npm: display **Orbitron** and text **Exo 2** (`@fontsource-variable/orbitron`, `@fontsource-variable/exo-2`; fall back to the static `@fontsource/*` packages if the variable ones are missing). Tokens as CSS variables in `tokens.css`: the gameplay colours from the art bible (`--c-anchor, --c-gain, --c-loss, --c-hazard, --c-fuel, --c-snacks, --c-scrap, --c-exotic, --c-boost, --c-hull`), neutrals, type scale (12/14/16/20/28/44/72 px, clamp-based for small screens), spacing (4 px grid), radii, glow shadows, motion durations (120/240/480 ms) with a `prefers-reduced-motion` override.

## Requirements
1. Router: one screen per `GameMode` plus overlays (pause, settings, toasts). All screens are pointer-events-none except their controls so the canvas keeps receiving input.
2. **HUD (Transit and Cruise)**, all from `HudModel`:
   * speed block: `0.9950 c` large, `γ ×10.0` small, a rapidity bar from 0 to 3.6 with a tick at `parW` and a label "ahead"/"behind" par;
   * snacks as a ration bar with a burger icon, flashing when low, plus `legCostPreview` in Cruise ("this leg: 1.3 rations");
   * fuel bar, hull pips, boost chevrons, scrap and exotic counters, heat arc, tether heat arc (only while tethered);
   * `dwPreview` readout while tethered (green when positive, red when negative, e.g. `+0.082`);
   * clocks: ship time and galaxy time in years with thousands separators; distance to Sgr A* in light-years;
   * system and region names; Cruise ring counter (`3/5`); score.
   Layout: speed top-left, names top-centre, distance and clocks top-right, hull and heat bottom-left, snacks/fuel/boost bottom-centre, currencies bottom-right. Nothing within 4% of the edges; scales from 1024×576 to 4K; a compact layout below 700 px width (touch).
3. Icons as inline SVG components for the six resources using the shapes in the art bible (droplet, burger, hex nut, four-point star, chevron, plus).
4. Toast system: sling quality ("PERFECT +0.082"), pickups (merged counts), warnings, crew lines with a small speaker portrait placeholder (coloured circle with initials until N1/U3 art lands). Max three visible, 2.5 s each.
5. **Title screen**: game logo (text-based SVG lockup "SOLAR SLING" with a saucer glyph and an orbit swoosh), buttons New Run, Daily Run, Codex, Settings; difficulty (Appetizer, Main Course, Extra Spicy) and length (Snack Run, Full Course) pickers; seed field (optional). Calls `actions.startRun`.
6. **Settings**: quality tier, painterly toggle, pixel mode toggle, bloom slider, exact-physics beaming toggle, reduced flashing, screen shake, volumes, control hints (keyboard, mouse, gamepad, touch). **Pause**: resume, settings, abandon run (with an in-page confirm, never `window.confirm`).
7. Accessibility: all controls keyboard and gamepad navigable (arrow keys/D-pad move focus, Enter/A activates, Esc/B backs out), visible focus ring, ARIA roles and labels, colour never the only carrier of meaning, text contrast ≥ 4.5:1 over the panel background.
8. No external requests, no `alert/confirm/prompt`, no reliance on query strings in production (the `?ui=` preview is dev-only).

## Acceptance
* Component tests with Vitest + a DOM environment (`happy-dom`, dev dependency) for: HUD formatting (β string, γ, thousands separators, par label), low-snack state, toast queue, router, keyboard navigation order, settings actions.
* Screenshots via the shot runner of `?ui=title`, `?ui=hud-transit`, `?ui=hud-cruise`, `?ui=settings`, `?ui=pause` at 1280×720 and 800×450 (extend `tools/shots.mjs` usage through its `--url` option if present; otherwise add a small `tools/ui-shots.mjs`), reviewed for legibility over a busy bright background image generated in-page.
* `npm run verify` passes.

## Out of scope
Galaxy map screen (U2), upgrade/codex/ending screens (U3), tutorial prompts (P2), wiring to the real app (X1).
