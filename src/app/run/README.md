# app/run

The page of the race (`npm run run`, built by `npm run run:build`): two systems, each with its gate and a crossing after it,
and the arrival at the finish star. It begins on the last three seconds of a brake, in which the pilot picks a side of the
first star. After every arrival the ship turns nose ahead for 0.9 s on the way to its mark, and there the hands get it, at the
map's own start. The turn belongs to the crossing, so a line takes the same time in the race as outside of it. The race's
clocks start with the first system. The first system's chart also stands on the start card.

- `session.ts` flies one pilot's run without a picture: the list of sections, the maps by id, and the hand-over.
  After a crossing the ship begins its system where the pilot's mark was (`setDown`), and the same after a restart.
  `Again` goes back to the opening, and `This part` to the start of the system on the same mark, as practice.
- `timeline.ts` turns the run's results, and those of the last whole run, into what `ui/race/timeline` shows at the end.
- `main.ts` is the page. `render/run` keeps a flight's view and a crossing's view built for every system, so a gate or an
  arrival only changes which of them is drawn. The crossing goes on from the flight's last picture, and the gate and the rocks fall
  behind at the ship's true speed (`render/run/borrowed.ts`). The opening has a crossing's view of its own, that of stage -1.
- With `#step` the page draws only when told to: `flyAs('legend')`, a click on Go, then `step(seconds)`.
- `rivals.ts` flies the game's four pilots through every system before the page comes up, for the two boards of the coast.
- `ghosts.ts` is who flies along: in each system the crew member just ahead of the pilot's best race (the Pilot before there
  is one), or all four (the start card, or G). Their recorded flights start each system level with the pilot, so the display
  says on arrival how the one to beat stands in the whole race.
- `../crossing/approaching.ts` keeps the chart of the approach, the mark and the picture together, for both pages.
- With `#step`, `session.showing.total` is how long a crossing is watched, which is less than it lasts aboard.
