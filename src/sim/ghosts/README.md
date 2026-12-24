# sim/ghosts

Race ghosts: one flight written down, turned into a line of text, read back and played. The brief is
`handoff/FEEL/ghosts-brief.md` in the project files.

- `types.ts`, `units.ts`: a `GhostRun` and the whole numbers it is kept in. These, `recorder.ts` and `player.ts`
  know a ship, and the names of what is held and of what happens, but not what a name means. They import only
  `core` and `contracts`, and belong to the flight layer. The 2D slingshot could record with them too.
- `recorder.ts`: the track at 30 samples a second, the moves, and the hands at every step.
- `player.ts`: `poseAt` (also for a track that still grows), `handsAt` and `eventsBetween` answer for any moment in any order, so pause, slow motion
  and going back need nothing more. Playing never asks the flight model, so old runs still play.
- `code.ts`: the run code, `SLING1.<body>.<check>`. A code may come from anybody: it is only read as numbers,
  its size is checked first, and every number has limits. Raise `VERSION` when the layout or `UNITS` change.
  The check finds a bad copy, not a forger. `isProven` finds a forger.
- `momentum.ts`: the one file that knows the momentum flight. It follows when that model's events or input change.
- `race.ts`: racing on a course of rings, part of the ring race and not of the flight. `GhostMaker` flies the Cadet,
  the Pilot and the Ace a few steps a frame, the Pilot first. `defaultRivals`, `gapAt` and `versusText` choose the
  ghosts, give the split at a ring and say who won. The Ace is the fastest clean flight of four.

## On a page

```ts
const recorder = new FlightRecorder(flight, { kind, id, version, options }, view); // before the first step
const input = roundInput(hands, flight.tuning); // the ship must fly on exactly what is recorded
stepFlight(flight, input, DT);
recorder.step(input, view); // view: { freeCam, lookX, lookY }
const run = recorder.finish({ name, rung: 'player', when }); // null until the flight has ended
```

- A course is a generator with its seed as the `id`, or a hand-built track with its name.
- A run with `rules.changed` (a slider or the device changed in flight) is practice: no best, no ghost.
- `readRunCode(text)` gives a run or a `problem`, and `CODE_WORDS[problem]` is what to tell the player.
- `fitOf(run, flight)` says whether the course, the ship or the settings have changed since, and `FIT_WORDS` says
  it in words. The run carries every setting it was flown with, so `isProven` needs only the course. The model is stamped by flying a short fixed flight, so there is no number to remember.
- The course of a pasted run comes from a stranger too: check its options before building from them.
- A name is cleaned of markup and control characters, but still show it with `textContent`, never as HTML.
- `Replay.of(run, leg)` flies a run again one step at a time, for watching with every gauge and effect. It is null
  when the course or the model has changed since. The page's side is `src/app/proto/ghost-watch.ts`, and that of
  racing is `ghost-race.ts`.
- `splits.ts`: in an open system there are no rings. A run has a `charge` move at a quarter, a half, three quarters and
  the whole of what opens the gate, and at each doubling after it. `splitsOf(run)` lists them with the gate last, and
  the `arrive` move carries the charge that was left with, in hundredths. A map's own lines fly its ghosts: give
  `GhostMaker` a `Crew`.
- The page keeps the player's best in the browser, one for each course and settings: `src/app/proto/run-home.ts`.
