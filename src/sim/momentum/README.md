# sim/momentum

The model of the momentum flight prototype (`docs`: FB3 section 4). It has private types and stands beside
`sim/cruise`, which it may replace once the prototype is approved.

- `types.ts`: state, leg, input, events and tuning. Axes are x right, y up, z along the leg, in cu.
- `step.ts`: `createFlight(leg, entryW, tuning)` and `stepFlight(s, input, dt)`. Every rate is per real
  second. Only the rush along the leg and the drift of the rocks quicken with `pace(w)`; the course clock
  `s.t` counts that quickened time, so a rock is at `start + velocity * s.t`.
- The two engines (`rocket`, `drive`) only turn the ship and set `s.push`. Everything after that is shared.
- `course.ts`: a simple seeded leg for the tests and as a fallback.
- `pilots.ts`: the straight, casual and careful test pilots. They measure whether a leg is dangerous to a
  careless pilot and fair to a good one.
