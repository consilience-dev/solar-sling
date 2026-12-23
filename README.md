# Solar Sling

A space arcade game: slingshot a flying saucer around stars and planets, then fly between star systems toward the restaurant at the centre of the Milky Way.

## Quick start

```sh
npm ci
npm run dev      # play locally
npm run verify   # the gate every change must pass
npm run shots    # render review images to out/shots/
```

Needs Node 22, and Google Chrome for `shots` and `e2e` (set `CHROME_BIN` if it is not at `/usr/bin/google-chrome`). Builder rules are in `CLAUDE.md`, the plan is in `docs/plan/`.
