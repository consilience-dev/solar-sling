# src/ui/race

The display of a race and the card at its end. It draws what it is told and holds no rules.

```ts
import { createRaceDisplay } from '@/ui/race';

const display = createRaceDisplay(host, { again, next, watch }); // `host` covers the picture
```

| Call                    | When                                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `update(data)`          | On every frame. It writes to the page only where a shown value has changed.                                                                                                                 |
| `notice(news)`          | Once, when something happens: a ring with or without its gap, a hit, the charge back, the tank empty, in or out of the gas, a camera, or any short `note`. Up for two seconds, two at most. |
| `prompt(line)`          | The one line under the ship, or `null`. It may be set again on every frame.                                                                                                                 |
| `keys(rows)`            | The list of keys at the start of a flight, and `null` at the first input.                                                                                                                   |
| `result(data, keys)`    | At the end, and `null` when the next flight starts. `keys` are the names printed on the buttons.                                                                                            |
| `move(step)`, `press()` | The D-pad and the main button of a controller, while a result is up.                                                                                                                        |
| `show(false)`           | Behind the start card.                                                                                                                                                                      |

- Values are plain numbers. `text.ts` words them, `model.ts` says what each one means.
- `charge` is a course where the ship charges at a star: a bar in place of the rings. `hullOf: 0` shows no hull.
- `rings: null` is free flight: no clock, no rings, no light speed.
- The lists of rivals say `isBeaten` themselves, because missed rings count before time.
- `gap` is the pilot's time less the other's: below zero the pilot is ahead.
- While a result is up the arrow keys choose a button and Enter or Space presses it. A key still held from the flight
  presses nothing. A page that also starts a flight on Enter should leave Enter alone while a result is up.
- A change of art touches the first block of `race.css`.

To look at it: `node tools/ui-shots.mjs --filter race- --size 1280x720,800x450,390x844`.

## A crossing between two stars

`crossing/` is the display of the race's other half, in the same look and the same places.

```ts
import { createCrossingDisplay } from '@/ui/race/crossing';

const display = createCrossingDisplay(host);
```

| Call          | When                                                                  |
| ------------- | --------------------------------------------------------------------- |
| `start(plan)` | The ship leaves, for the first time or again.                         |
| `update(now)` | On every frame. The computer's lines follow from the changes it sees. |
| `card(true)`  | The timeline at the end. `start` takes it away.                       |
| `show(false)` | Behind the choices before a crossing.                                 |

- Seconds are the ship's, years are the galaxy's. While less than a year has passed outside, the largest unit that has
  begun is shown: "6 hours", "40 days".
- The arrival line stands at the top in the middle. In a system it belongs in the same place (`race-arrive`).
- To look at it: `node tools/ui-shots.mjs --filter crossing- --size 1280x720,800x450,390x844`.
- `racers` in the plan puts up two boards in the coast: the order to the gate, and the order on the ship's clock, which
  takes its own places as the ship turns.

## The chart of the approach

`approach/` is the plain chart of the system ahead, on which the pilot picks the side of the star
where the ship arrives. Where the gate lies beside the star, two sides say "short turn" and "long turn", and a faint line shows the way. A gate beyond the edge is an arrow. `start(plan)` puts it up,
`update(now)` on every frame, `show(false)` takes it away. It never tells a time for a mark.
To look at it: `node tools/ui-shots.mjs --filter approach- --size 1280x720,800x450,390x844`.

## The timeline of a run

`timeline/` is the card at the end of a run of systems and crossings: each part on both clocks, and the difference from
the run it is compared with. The page works out every value; `app/run/timeline.ts` does it for the first run.

```ts
import { createTimeline } from '@/ui/race/timeline';

const timeline = createTimeline(host);
timeline.show(run); // null takes it away
```

- A run has any number of parts. All bars have one scale, so a longer run is a longer bar.
- `against` is the pilot's last run (`isOwn`) or a ghost.
- To look at it: `node tools/ui-shots.mjs --filter timeline- --size 1280x720,800x450,390x844`.
