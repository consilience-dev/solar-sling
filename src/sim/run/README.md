# src/sim/run

Run state machine, economy, upgrades, scoring. Pure: runs in Node, so no DOM, three.js, `Math.random`, `Date` or `performance`, and transcendental maths goes through `core/dmath`.

**May import:** `contracts`, `core`

Enforced by `npm run boundaries`.
