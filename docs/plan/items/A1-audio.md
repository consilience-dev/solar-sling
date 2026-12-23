# A1 · Audio engine, sound effects, adaptive music (all synthesized)

**Milestone** M1 (engine + core SFX), M3 (full music) · **Size** L · **Risk** medium · **Depends on** F0 and contracts only · Fully parallel

Read first: `src/contracts/view.ts` (`AudioApi`, `AudioParams`), `src/contracts/events.ts`, `plan/02-tech-architecture.md` D6.

## Goal
A Web Audio engine with no sample files: every sound is synthesized. It reacts to `GameEvent`s and continuous `AudioParams`, and plays adaptive ambient music that follows the mode and the ship's speed.

## Write-set
`src/audio/**`, `tools/audio-render.mjs`.

## Direction
Warm, playful sci-fi: soft analog-style pads, glassy plucks, a theremin-like lead for the aliens. Never harsh. The **tether hum** is the signature sound: a tone whose pitch follows the tether's angular speed and which swells as the release approaches the best angle (`dwPreview` rising), so players can time releases by ear. Pickups play ascending notes of the current scale when collected in quick succession. Speed is audible: a wind-like filtered noise bed and a subtle upward detune of the music as β rises (a nod to blue-shift).

## Requirements
1. `createAudio(): AudioApi`. Safe before `init`; `init` only from a user gesture; master → compressor/limiter → destination; separate music and SFX buses; `suspend/resume` on page visibility.
2. A small in-house synth layer (`synth.ts`): oscillators, noise, ADSR envelopes, filters, FM pair, delay and a cheap convolution-free reverb (feedback delay network), voice pooling with a hard cap of 24 voices.
3. SFX for every `GameEvent` type that is audible (at minimum: tetherEngage, tetherRelease by quality with four distinct flavours, tetherOverheat, pickup by kind, scoop tick, boost, damage by cause, bumper, heatWarning, stun, flareWarn, shellHit, exit, ringPass, ringMiss, flyby, arrive, docked, fuelEmpty, snacksLow, death by cause) plus UI sounds (`uiHover`, `uiSelect`, `uiBack`, `uiPurchase`) exposed as `playUi(name)`.
4. Continuous layers driven by `setParams`: tether hum, speed bed, heat sizzle, danger pulse (low heartbeat as `danger` → 1), hunger motif (a comic stomach-rumble line when `hunger` > 0.8, rate-limited).
5. Music: a generative system with a scale and chord progression per mode (`title`, `map`, `cruise`, `transit`, `upgrade`, `finale`, `ending`) and per region palette (eight moods, mapping given by region order: bright and open at the start, denser and more ominous toward the core, triumphant-silly at the diner). Layers (pad, bass, arpeggio, lead, percussion) fade in with intensity = f(w, danger). Transitions between modes cross-fade on bar boundaries. Deterministic given a seed.
6. `setVolumes`, persisted by the app (not here).
7. **Offline verification** (there are no ears in the cloud): `tools/audio-render.mjs` drives headless Chrome with an `OfflineAudioContext` build of the engine to render named scenarios to WAV in `out/audio/`, then writes for each: peak, RMS, integrated loudness estimate, clipping count, DC offset, and a spectrogram PNG (via `ffmpeg -lavfi showspectrumpic`). Scenarios: every SFX solo, `tether-sweep` (omega 1→6 rad/s with dwPreview rising), `music-<mode>` 30 s each, `mix-busy` (music + 12 overlapping SFX).
8. Budgets: no clipping in any scenario; SFX peaks between −12 and −3 dBFS; music RMS between −24 and −16 dBFS; `mix-busy` peak ≤ −1 dBFS after the limiter; CPU: ≤ 24 voices, no per-frame node creation for continuous layers.

## Acceptance
`npm run verify` passes; unit tests for scheduling, voice cap, event → sound mapping (every event type handled or explicitly listed as silent); `node tools/audio-render.mjs` produces the report and all budgets hold; spectrogram PNGs included in the evidence with one line each on what they show (e.g. the tether hum's rising pitch line).

## Out of scope
Volume UI (U1), wiring into the app (X1). First PR may contain engine + SFX + two music modes; the remaining music is a follow-up PR on the same item.
