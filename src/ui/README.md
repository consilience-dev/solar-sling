# src/ui

Preact screens, HUD, map, components, styles.

**May import:** `contracts`, `core`, `content`, `preact`, `@preact/signals`, `@fontsource*`

Enforced by `npm run boundaries`.

## How it fits together

- The app calls `mountUi(root, store)` with a `UiStore` of signals it owns (`store.ts`). `createMockStore()` gives a clickable one for previews and tests.
- `app.tsx` shows one screen per `GameMode`, plus overlays: pause, settings, codex.
- Wrap every screen in `<Screen label="…">` from `components/controls.tsx`. That is what gives it arrow-key and gamepad navigation, focus handling and Escape/B (`onBack`). Mark the first control with `autofocus`.
- Read the store with `useStore()`. Style with the variables in `tokens.css`; size things in `calc(<px> * var(--u))` so they scale from phones to 4K.
- The interface owns Escape, P and gamepad Start for pausing. The app must not bind them too.
- Only controls take the pointer. Add `data-interactive` to anything else that must receive it, such as a scrolling panel.

## Looking at it

`npm run dev`, then `/src/ui/preview.html?ui=<title|settings|codex|map|upgrade|ending|hud-transit|hud-cruise|pause>`.
`node tools/ui-shots.mjs --filter <name>` saves the same pages to `out/ui-shots/`. Neither is part of the production build.
