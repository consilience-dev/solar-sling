# src/audio

Synth engine, SFX, music (Web Audio, no samples).

**May import:** `contracts`, `core`

Enforced by `npm run boundaries`.

| File          | Holds                                                                        |
| ------------- | ---------------------------------------------------------------------------- |
| `index.ts`    | `createAudio(): GameAudio`, the only thing the app imports                   |
| `engine.ts`   | wires everything to one audio context; master limiter, ducking, blue-shift   |
| `synth.ts`    | voices, the capped voice pool, buses with sends, reverb, echo                |
| `compose.ts`  | pure composer: moods per region, arrangements per mode, seeded bars          |
| `music.ts`    | plays composed bars, layer mix, bar-aligned cross-fades                      |
| `sfx.ts`      | one recipe per event and interface sound, with level trims                   |
| `layers.ts`   | tether hum, speed bed, flow rush, heat sizzle, heartbeat, winch clicks       |
| `crossing.ts` | the drive of a crossing, the cut to silence, breath and clock, the brake     |
| `offline/`    | scenarios and loudness metrics for `tools/audio-render.mjs`, not in the game |
| `testing.ts`  | fake audio context for Node tests                                            |

`node tools/audio-render.mjs [--filter <name>] [--no-pictures]` renders every scenario to
`out/audio/` as WAV plus spectrogram and fails if a loudness budget is broken. After changing a
recipe, re-render it and adjust its entry in `TRIM`.
