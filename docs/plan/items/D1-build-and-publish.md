# D1 · Build, publish and keep it playable

**Milestone** M1 (first public build) → M5 · **Size** M · **Risk** medium · **Depends on** F0 (merged), X1 (PR 30, playable) · Parallel with everything

Read first: `plan/02-tech-architecture.md` §8 (scripts), §9 (delivery rules and the artifact limits in D9: at most 256 files, 32 MiB per file, 64 MiB in total); `.github/workflows/ci.yml`; `vite.config.ts`; the integrator's notes in `/mnt/project-files/handoff/STATUS.md` (for example: leave the shot files out of the release build).

## Goal
PG can open a link and play the newest good build at any moment, on a laptop or a phone, without anything running on PG's own computer. Two outputs from one source: a public web build on GitHub Pages, and a self-contained folder that can be published as an artifact inside the project.

## Write-set
`.github/workflows/deploy.yml`, `tools/pack-artifact.mjs`, `tools/build-info.mjs`, the build section of `vite.config.ts` (agree any change with the integrator), `README.md` "Play" section.

## Requirements
1. **Pages** (on hold until PG decides whether the game should be public; build everything else first and leave this workflow ready but disabled): a workflow that builds on every push to `main` after CI passes and deploys `dist/` with the official Pages actions (`actions/configure-pages`, `actions/upload-pages-artifact`, `actions/deploy-pages`), with the Vite `base` set from the repository name so every asset path is relative-safe. Pages must be switched on once in the repository settings (Settings, Pages, Source: GitHub Actions): that needs the repository owner, so ask the coordinator to ask PG with the exact clicks, and make the workflow fail with a clear message until it is done.
2. **Release build**: no shot harness, no debug views, no test API unless `?debug` is present (keep `window.__sling` behind that flag so the QA bot still works), no source maps, hashed file names, fonts bundled, zero external requests (assert by scanning the output for `http://` and `https://` outside comments and licences).
3. **Single-folder build** (`npm run build:artifact` → `dist-artifact/`): the same game packed to meet the artifact limits: one `index.html` that starts with `<!DOCTYPE html>`, a `<title>` followed by the `<meta name="claude:search" content="…">` line, all paths relative, workers loadable by relative URL (work with X3; fall back to inlining the worker as a Blob if needed), at most 40 files and 12 MiB in total. `tools/pack-artifact.mjs` checks every limit and prints a table.
4. **Version stamp**: `tools/build-info.mjs` writes the commit hash, date and contracts version into the build; the title screen shows it small in a corner.
5. **Budgets** enforced in CI with a readable failure: JavaScript under 1.6 MB gzipped, total under 6 MB, first render under 3 s on the CI machine with the software renderer.
6. **Smoke test on the built output** (not the dev server): serve `dist/` and `dist-artifact/` statically, boot headless Chrome with the SwiftShader flags from 02 §1, start a run through the debug API, play 20 seconds, and assert no console errors and a non-black canvas. Upload a screenshot of the title and one of gameplay as workflow artifacts.
7. **Playable snapshots**: every successful deploy also keeps the previous build under `/prev/` so a bad merge never leaves PG without a working link.
8. `README.md`: the play link, controls, and a one-paragraph description. No personal names or email addresses anywhere in the repository.

## Acceptance
The Pages link serves the game and the smoke test passes on it; `npm run build:artifact` passes its limit table; the integrator confirms the deploy does not slow CI by more than 2 minutes. Tell the coordinator the two outputs' locations so the build can be published for PG.

## Out of scope
Publishing the artifact itself (the coordinator or integrator does that with the packed folder), game code, analytics (none in v1).
