# app/run

The page of the first run (`npm run run`, built by `npm run run:build`): a system, its gate, a crossing and the arrival.

- `session.ts` flies one pilot's run without a picture: the list of sections, the maps by id, and the hand-over.
- `timeline.ts` turns the run's results, and those of the last whole run, into what `ui/race/timeline` shows at the end.
- `main.ts` is the page. `render/run` keeps the flight's view and the crossing's view both built, so the gate only
  changes which of them is drawn. The crossing goes on from the flight's last picture, and the gate and the rocks fall
  behind at the ship's true speed (`render/run/borrowed.ts`).
- With `#step` the page draws only when told to: `flyAs('legend')`, a click on Go, then `step(seconds)`.
- `rivals.ts` flies the game's four pilots through the system before the page comes up, for the two boards of the coast.
- `../crossing/approaching.ts` keeps the chart of the approach, the mark and the picture together, for both pages.
- With `#step`, `session.showing.total` is how long a crossing is watched, which is less than it lasts aboard.
