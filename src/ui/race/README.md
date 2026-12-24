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
