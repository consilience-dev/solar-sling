# sim/momentum

The model of the momentum flight prototype (`docs`: FB3 section 4). It has private types and stands beside
`sim/cruise`, which it may replace once the prototype is approved.

- `types.ts`: state, leg, input, events and tuning. Axes are x right, y up, z along the leg, in cu.
- `step.ts`: `createFlight(leg, entryW, tuning)` and `stepFlight(s, input, dt)`. Every rate is per real
  second. Only the rush along the leg and the drift of the rocks quicken with `pace(w)`; the course clock
  `s.t` counts that quickened time, so a rock is at `start + velocity * s.t`.
- The two engines (`rocket`, `drive`) only turn the ship and set `s.push`. Everything after that is shared.
- The dodge (`step.ts`, stage 1 of the design, without the flip): one press spends the one charge. With a
  direction held, pitch and yaw plus roll in the ship's own axes, it is a dodge: it takes opposing side
  velocity away up to `dodgeCut`, then adds `dodgeKick`. Only the part across the leg counts, for both. With
  none held, or roll held against the stick, it is a stall: after `stallDelay` all side velocity fades until
  `moveSeconds` after the press. `dodgeFrame: 'screen'` aims it by `dirX`, `dirY` instead.
- The charge comes back after `dodgeDistance` cu along the leg, at once for a belly skim, and at a speed gate
  if `gateReset` is on. For gates and skims only: `dodgeDistance: 0, gateReset: true`. `skimBoosts` pays a
  belly skim that finds the charge still there with boosts.
- `course.ts`: a simple seeded leg for the tests and as a fallback.
- `pilots.ts`: the straight, casual and careful test pilots. They measure whether a leg is dangerous to a
  careless pilot and fair to a good one, who must get through with `dodges: false`.
