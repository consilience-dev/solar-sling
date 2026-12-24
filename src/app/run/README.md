# app/run

The page of the race (`npm run run`, built by `npm run run:build`): two systems, each with its gate and a crossing after it,
and the arrival at the finish star.

- `session.ts` flies one pilot's run without a picture: the list of sections, the maps by id, and the hand-over.
  After a crossing the ship begins its system where the pilot's mark was (`setDown`), and the same after a restart.
- `timeline.ts` turns the run's results, and those of the last whole run, into what `ui/race/timeline` shows at the end.
- `main.ts` is the page. `render/run` keeps a flight's view and a crossing's view built for every system, so a gate or an
  arrival only changes which of them is drawn. The crossing goes on from the flight's last picture, and the gate and the rocks fall
  behind at the ship's true speed (`render/run/borrowed.ts`).
- With `#step` the page draws only when told to: `flyAs('legend')`, a click on Go, then `step(seconds)`.
- `rivals.ts` flies the game's four pilots through every system before the page comes up, for the two boards of the coast.
- `../crossing/approaching.ts` keeps the chart of the approach, the mark and the picture together, for both pages.
- With `#step`, `session.showing.total` is how long a crossing is watched, which is less than it lasts aboard.
