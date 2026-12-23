# src/gen/systems

One file per system archetype, plus registry and validator. Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`, `sim`, `content`

Enforced by `npm run boundaries`.
