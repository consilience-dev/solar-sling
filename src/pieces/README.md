# src/pieces

The lists of what the race is made of. A list says what there is and what each piece needs, in a few words, and holds none of the pieces. A piece is fetched when it is picked.

Runs in Node, so that a server can use the same lists.

**May import:** `contracts`, `core`, `sim`, `gen`

## Adding a map

1. Write it in a file of its own in `src/gen/momentum/`.
2. Add its entry to `maps.ts`. `load` names that file, never the folder's index: the index pulls in every map.
3. Run `npm run test`. It says which line to add to `stamps.json`.

`npm run boundaries` refuses any other way to a map's file, because a file that loads at the start and imports a map would have it fetched at the start.

## What must not change

- **An id** is in saved runs. It is never changed and never given to anything else.
- **A version** goes up when a map changes, because a run flown before would not fly the same. `stamps.json` remembers what each version built, and the test fails when a map changes and its version does not.
