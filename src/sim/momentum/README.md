# sim/momentum

A front with the names of the prototype, for the page, the view, the generators and the ghosts. What is behind it
lives in `sim/flight` (the ship), `sim/map` (the world) and `sim/modes/ring-race` (the rules and the test pilots).
Nothing new goes in here, and it goes once they have moved over. The tests of the whole are still here. How the
parts work together:

- Axes are x right, y up, z along the course, in cu.
- `createFlight(leg, entryW, tuning)` and `stepFlight(s, input, dt)`. There are two speeds. The
  velocity (`vx`, `vy`, `vz`) is how the ship moves among rings and rocks: a free vector with no drag, so it can
  stop, turn round and go back. The cruise rapidity `w` belongs to the stream that carries them all; only rings
  and hits change it, and nothing in the movement reads it.
- A ring is a disc with a `normal`, taken once and from either side. Only the destination and a wreck
  end a flight: there is no countdown, and par is for the stars alone.
- `rockAt(rock, t, out)` is where a rock is, with its drift and its `swing`. Everybody who needs it uses this.
- A course may bring its own `bounds` and `par`. With a par, rings taken soon after each other form a chain and
  are worth more (`ringChain`); without one every ring is worth `gateW`.
- The two engines (`rocket`, `drive`) only turn the ship and set `s.push`. Everything after that is shared.
- The dodge (stage 1 of the design, without the flip): one press spends the one charge. With a
  direction held, pitch and yaw plus roll in the ship's own axes, it is a dodge: it takes the
  speed against it away up to `dodgeCut`, then adds `dodgeKick`. With none held, or roll held against the stick,
  it is a stall: after `stallDelay` it takes away up to `stallCut` of the speed in every direction, and swallows
  every push until `moveSeconds` after the press. `stallKeepsNose` spares the speed along the nose. `dodgeFrame: 'screen'` aims by `dirX`, `dirY`, `dirZ` instead.
- The keel: a blade of the ship's field along its nose. It takes away the speed through the gas across the nose
  (`keelGrip` of it per second, at most `keelBite`), so the ship goes where it points. A slow turn keeps the speed, a
  yank scrubs it. It adds no speed and burns no fuel. `drift`, held, folds it, and so do a dodge for `keelDodge`, a stall,
  a glide, a bounce and the gravity drive. `keelBite: 0` is a ship without one. `s.keel` is its push, `s.keelOpen` how
  far it is out, and each cu/s in `s.scrubbed` charges the dodge like `scrubCharge` cu flown.
- The charge comes back after `dodgeDistance` cu of path, at once for a belly skim, and at a speed gate
  if `gateReset` is on. For gates and skims only: `dodgeDistance: 0, gateReset: true`. `skimBoosts` pays a
  belly skim that finds the charge still there with boosts.
- `thrust` is how far the trigger is squeezed, 0 to 1, or `true` for all of it. On an empty tank (`isDry`) the engine
  gives `reserveThrust` of its thrust for nothing. Neither that nor a dodge then adds speed above `entrySpeed`.
- `brake` pushes against the velocity until the ship is at rest, and thrust does nothing meanwhile.
  `slipAssist` makes thrust also push against the slide across the nose, for fuel. With the keel folded a coasting ship never slows.
- `leg.mist` is gas that is part of a course: it pulls every ship toward rest (`drag`, at most `pull`) and feeds it
  `fuel`. It fills the course, or a `tube` round a line, with `holes`. `s.mist` says how thick it is round the ship,
  and `thicknessAt(mist, point)` anywhere. `MIST` holds the measured values: 100 of 100 first-timers arrive in it.
- Gas may move: with a `flow` along the line of its tube, or round the middle of a `disc`. The ship is pulled toward moving with it.
  `leg.pulls` are heavy things. A rock with a `shove` is solid for good and throws the ship off. The stall
  is drag on the gas the ship is in (`s.gas`): it takes away speed through that gas, so in a river it ends at the
  river's speed. The dodge measures against the course. The course goes on pushing during a stall. Only
  `ceiling` limits what it does, not `topSpeed`.
- `leg.surfaces` are hulls, flat or bent, large enough to land on. The ship's field (`sim/flight/field.ts`) meets one
  under its belly: a soft landing glides (`s.gliding`), a faster one bounces, a hard one hits. It never pulls and adds
  no speed. A glide gives the dodge back, once a surface.
- `predictPath(s, seconds)` flies a copy ahead with hands off, for the marker. `handsOffPilot` does so for a course.
- A ring with `isBonus` pays like any other, but the star of the rings and the pilots do without it.
- `STEADY_FLIGHT` is an optional switch to lay over the tuning: slip assist, top speed and fuel rate together.
- `RULES_VERSION` goes with every recorded run. Whoever changes how a flight goes raises it.
- A belly skim gives the dodge back, once per rock. `skimW` would pay rapidity for it and is 0.
- `course.ts`: a simple seeded leg for the tests and as a fallback.
- `rowPilot(move, late)` meets a straight row of wisps from the side and turns onto it by a dodge, a stall or thrust.
- `pilots.ts`: test pilots. `firstTimer` has never flown: it points at the next ring and holds thrust, half a
  second late, and may be given the stall or the brake. `casualPilot` holds its entry speed, reacts late and never dodges: a course should
  hit it in one flight of two. `carefulPilot` takes every ring unhurt, also with `dodges: false`. With a low
  `cruise` it creeps past everything and takes twice as long. It allows for the pull of `leg.pulls`,
  but not for the flow of gas. `firstTimer` and `casualPilot` allow for neither.
