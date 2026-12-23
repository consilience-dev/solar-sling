# sim/momentum

The model of the momentum flight prototype (`docs`: FB3 section 4). It has private types and stands beside
`sim/cruise`, which it may replace once the prototype is approved.

- `types.ts`: state, course, input, events and tuning. Axes are x right, y up, z along the course, in cu.
- `step.ts`: `createFlight(leg, entryW, tuning)` and `stepFlight(s, input, dt)`. There are two speeds. The
  velocity (`vx`, `vy`, `vz`) is how the ship moves among rings and rocks: a free vector with no drag, so it can
  stop, turn round and go back. The cruise rapidity `w` belongs to the stream that carries them all; only rings
  and hits change it, and nothing in the movement reads it.
- A ring is a disc with a `normal`, taken once and from either side. The destination ends the flight. When the
  clock runs out (`secondsLeft`) the ship is `towed` there for one hull pip and no stars.
- `rockAt(rock, t, out)` is where a rock is, with its drift and its `swing`. Everybody who needs it uses this.
- A course may bring its own `bounds` and `par`. With a par, rings taken soon after each other form a chain and
  are worth more (`ringChain`); without one every ring is worth `gateW`.
- The two engines (`rocket`, `drive`) only turn the ship and set `s.push`. Everything after that is shared.
- The dodge (`step.ts`, stage 1 of the design, without the flip): one press spends the one charge. With a
  direction held, pitch and yaw plus roll in the ship's own axes, it is a dodge: it takes the
  speed against it away up to `dodgeCut`, then adds `dodgeKick`. With none held, or roll held against the stick,
  it is a stall: after `stallDelay` it takes away up to `stallCut` of the speed in every direction, and swallows
  every push until `moveSeconds` after the press. `stallKeepsNose` spares the speed along the nose. `dodgeFrame: 'screen'` aims by `dirX`, `dirY`, `dirZ` instead.
- The charge comes back after `dodgeDistance` cu of path, at once for a belly skim, and at a speed gate
  if `gateReset` is on. For gates and skims only: `dodgeDistance: 0, gateReset: true`. `skimBoosts` pays a
  belly skim that finds the charge still there with boosts.
- `course.ts`: a simple seeded leg for the tests and as a fallback.
- `pilots.ts`: test pilots. `casualPilot` holds its entry speed, reacts late and never dodges: a course should
  hit it in one flight of two. `carefulPilot` takes every ring unhurt, also with `dodges: false`. With a low
  `cruise` it creeps past everything and takes twice as long.
