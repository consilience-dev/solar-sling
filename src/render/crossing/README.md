# src/render/crossing

The look of a crossing between two stars near light speed, in one shot from the gate of one system to the start of the next.

**May import:** the same as `src/render`. It does not import the crossing's sums: it is given one `CrossingMoment` a frame.

## Use

```ts
const { game, view } = await openCrossing(canvas, quality); // or createCrossingView(host) for the scene alone
await view.load({ distance: 4.2 }); // compiles and uploads everything the shot will need
view.update(moment, frame); // every frame, then game.render(frame)
view.jump(); // before a restart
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
| Constellations a few light-years on                    | `moved-stars.ts`                                            |
| Brightness and colour of the light ahead               | `light.ts`                                                  |
| The point ahead, and the next star while it is a point | `glare.ts`                                                  |
| Main drive                                             | `drive.ts`                                                  |
| Shield                                                 | `shield.ts`                                                 |
| When the drive burns and the ship turns                | `moment.ts`                                                 |
| From a flight's last picture onto the line             | `depart.ts`                                                 |
| The gate's ring of light that turns the ship           | `hold.ts`                                                   |
| The star and planets that fall behind                  | `left-behind.ts`                                            |

## What is true and what is not

The source is "The sky through a crossing" in the physics rulebook. Places, shifts and the afterglow are worked out. Dust and radio glow are the rulebook's rows. Not true, and to be listed on "Where we cheat":

- The canopy darkens: brightness is shown in even steps of magnitude, so ten Suns do not look ten times one Sun.
- The dust fades a little sooner than the rulebook's row for level 10, so that the afterglow is seen to light up red.
- The coloured rings at levels 2 to 7 are real lines of glowing gas shifted into sight, with painted strengths (`../cruise/gas.ts`).
- The star and planets that fall behind dim by the 0.3rd power of what is true. Otherwise they would be out before anyone saw them redden.
- The flight's extra light along the galaxy's band (`../momentum/banks.ts`) stands still in the view, so it fades out over the first level and comes back over the last.
- The gate's ring of light, which holds a ship that comes through askew and turns it onto its line in 0.9 s.
- The shield, the drive's fire, and the lamp that keeps the hull visible in the dark.
- With less coast than the turn takes, the drive goes dark for the turn all the same.

## Checks

`npm run shots -- --filter crossing-` draws the stills. The two `crossing-arrival` shots first fly the whole crossing and fail if a shader is compiled or a geometry is made on the way. The `crossing-gate` shots fly through a gate askew and go on into the crossing, and fail in the same way.
