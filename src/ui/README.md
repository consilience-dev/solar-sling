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
- Never write a key or button name into a text. `useNames(useDevice())` in `tutorial/device.ts` gives the player's own, and `bindings/` holds the actions, the rules for changing them and the names. A new action goes into `Binds` and `DEFAULT_BINDINGS` in `bindings/model.ts` and gets its label in `screens/controls/text.ts`.
- Add `data-nav-scroll` to a scrolling area that has text after its last control, so the arrow keys can reach it.
- Give long forms `<Screen list>`, so up and down visit every control in reading order.
- `components/fields.tsx` has the choice group, switch and slider; `components/icons.tsx` has the six resource shapes; `format.ts` has number formatting.
- Messages: call `pushEvents(store, events)` once per frame with the sim's events, and `pushToast` for crew lines. The interface removes them when their time is up.
- Only controls take the pointer. Add `data-interactive` to anything else that must receive it, such as a scrolling panel.

## Looking at it

`npm run dev`, then `/src/ui/preview.html?ui=<title|settings|codex|map|map-first|map-choice|map-mid|map-scanner|map-final|upgrade|ending|hud-transit|hud-cruise|hud-danger|pause>`.
`node tools/ui-shots.mjs --filter <name>` saves the same pages to `out/ui-shots/`. Neither is part of the production build.
