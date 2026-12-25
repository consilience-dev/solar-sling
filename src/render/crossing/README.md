# src/render/crossing

The look of a crossing between two stars near light speed, in one shot from the gate of one system to the start of the next.

**May import:** the same as `src/render`. It does not import the crossing's sums: it is given one `CrossingMoment` a frame.

## Use

```ts
const { game, view } = await openCrossing(canvas, quality); // or createCrossingView(host) for the scene alone
await view.load({ distance: 4.2 }); // compiles and uploads everything the shot will need
view.update(moment, frame); // every frame, then game.render(frame)
view.jump(); // before a restart
view.setLook('dot'); // or 'bubble', 'point', 'sky', at any moment. Before `load` if it is not to paint the bubble for nothing
view.setHull(build); // a ship of ../ship/study, or null for the saucer. Before `load`, which compiles it
```

`moment` is `{ seconds, total, burn, coast, level, leftLy }` on the ship's clock. `seconds` below 0 waits at the gate, above `total` has arrived. `leftLy` must be exact near its end, because the new star's size comes from it. Any moment can be drawn by itself. The sky is painted one strip a frame, so call `update` for a second or two before the start.

## Going on from a flight

```ts
// Before the flight starts, for instance while its own course loads: this compiles and uploads everything.
await view.load({ distance, from: leg, course: gateNormal, start: gateMiddle });
view.idle(frame); // in every frame of the flight. It paints the skies and touches nothing that the flight draws with
view.depart({ position, velocity, nose, up, camera, bodies: flight.bodies() }); // once at the gate, in place of jump(), then update from 0 s
```

Everything is in world axes, as `interpolateFlight` gives it. At 0 s the ship, the camera and the sky are those of the flight's last picture. The camera and the hull come round in 0.9 s and the ship is on the crossing's line after 1.4 s. If the pilot holds the camera stick, pass it to `view.look` before `depart`.

`bodies` is the course's star, planet or moon, on loan: the crossing draws the flight's own objects, which fall behind, swing and shift by the real formulas, and puts them back when they are out of sight, or at the next `jump`, `depart` or `load`. Call `view.jump()` before the flight loads another course. A body takes part by being a `CourseBody` (`../momentum/leaving.ts`), and its shaders must place their points with `relWorldPosition`. A black hole does not, because it bends the flight's own sky.

Nothing else of the system is drawn from 0 s on: rocks, rings, dust streaks, the trail and the marks. `shots/gate.shot.ts` has both views in one renderer.

## Going on into a flight

`load({ …, arrival: { course, up } })` gives the way in and the roof in the axes of the next system. In the dark middle of the crossing everything changes to those axes. `arriveAt` sets the place. After the `update` at `total`, `arrival()` is what `FlightView.enter` takes: at its first frame ship and camera are where they were. `../run` does all of it, and lets the next system come up in the last moments.

## Which file draws what

| Thing                                                  | File                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------- |
| Where and how shifted things are seen, by the level    | `boost.ts`, and `REL_BOOST` in `../shaders/relativity.glsl` |
| The flight's own sky at any level                      | `level-context.ts`, `sky.ts`                                |
| How much the canopy magnifies the view ahead           | `canopy.ts`                                                 |
| What is inside the point: the afterglow and the dust   | `afterglow.ts`                                              |
| Stars that the ship passes in the middle               | `stream.ts`                                                 |
| Constellations a few light-years on                    | `moved-stars.ts`                                            |
| Brightness and colour of the light ahead               | `light.ts`                                                  |
| The point ahead, and the next star while it is a point | `glare.ts`                                                  |
| The bubble of light, and the level it is shown at      | `bubble.ts`, drawn by `../celestial/lightspeed`             |
| Main drive                                             | `drive.ts`                                                  |
| Shield                                                 | `shield.ts`                                                 |
| When the drive burns and the ship turns                | `moment.ts`                                                 |
| From a flight's last picture onto the line             | `depart.ts`                                                 |
| The gate's ring of light that turns the ship           | `hold.ts`                                                   |
| The star and planets that fall behind                  | `left-behind.ts`                                            |

## What is true and what is not

The source is "The sky through a crossing" in the physics rulebook. Places, shifts and the afterglow are worked out. Dust and radio glow are the rulebook's rows.

**The bubble.** `bubble`, the default, is painted: a clear bubble with a rainbow round it, in red cloud and then in the black. A burn passes dozens of levels in seconds, so it is shown at a level of its own that takes the whole burn to reach 2.31, and the brake to fall again. Everything outside the ship is seen at that level, while places and times stay true. `point` is the same with a ring that closes to one point of light. In the sky at rest and in the join at the middle it leaves no trace.

**The burst.** As the ship passes the gate a white point lights up ahead, a ring of rainbow dust shoots out of it and past the ship, and the point stays until the bubble has grown round it. Before the arrival a second ring passes, and the next star takes the place of the point (`waveAt`). All of it is painted. With it the gate's ring of light (`hold.ts`) is left out.

**The fire.** All of the drive's plume would hide the ring, so with the bubble it flares up when it is lit and settles to a quarter. A ship of the look studies has its own engines, at a third of their thrust, and no trail.

**Two older views.** `dot` is the bare eye: the sky folds up ahead, turns blue and goes out, and then it is black and still but for one point of light, with no rays, no shield and nothing magnified. `sky` is the same sky through the canopy as a telescope.

**The canopy is a telescope.** From level 5.4 the real view is a black sky with one point of light, because the whole sky is packed into a patch that is soon smaller than the eye can see. The canopy magnifies that patch, and `view.magnification` says by how much (about 60 times at level 10, 600 at level 14, a million at level 35). What it shows is in its true place on the magnified map and has its true shift: the lines of the galaxy's gas as rings, then its dust at 20 K, then the Big Bang's afterglow at 2.7 K, blue-hot in the middle and red at the rim. The galaxy's dust is a bow because the band goes all the way round, and the part behind the ship is folded to the sides. From level 20 the galaxy's radio glow lights the very middle. At this magnification it is less than a degree wide, so it is the point there.

The rays and the glare round the point ahead are an eye's or a lens's, painted, and not in space.

Magnifying is an instrument and not a cheat. Not true, and to be listed on "Where we cheat":

- The canopy darkens: brightness is shown in even steps of magnitude, so ten Suns do not look ten times one Sun.
- The afterglow's mottles are real in kind, but they differ by 1 part in 100,000. Here they are painted and differ by a third.
- Passing stars: that the nearest ones move out of the point and past the ship is true, and on a long crossing there are hundreds. How many there are, how fast they move and that they are traces is painted. On a crossing of 4 light-years there would be one or none.
- What is shifted beyond the last line of the gas is darkened, or stars and haze would be one flat blue.
- The dust fades a little sooner than the rulebook's row for level 10, so that the afterglow is seen to light up red.
- The coloured rings at levels 2 to 7 are real lines of glowing gas shifted into sight, with painted strengths (`../cruise/gas.ts`).
- The star and planets that fall behind dim by the 0.3rd power of what is true. Otherwise they would be out before anyone saw them redden.
- The flight's extra light along the galaxy's band (`../momentum/banks.ts`) stands still in the view, so it fades out over the first level and comes back over the last.
- The gate's ring of light, which holds a ship that comes through askew and turns it onto its line in 0.9 s.
- The shield, the drive's fire, and the lamp that keeps the hull visible in the dark.
- With less coast than the turn takes, the drive goes dark for the turn all the same.

## Checks

`npm run shots -- --filter crossing-` draws the stills. The two `crossing-arrival` shots first fly the whole crossing and fail if a shader is compiled or a geometry is made on the way. The `crossing-gate` shots fly through a gate askew and go on into the crossing, and fail in the same way.
