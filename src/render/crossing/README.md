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

## What is true and what is not

The source is "The sky through a crossing" in the physics rulebook. Places, shifts and the afterglow are worked out. Dust and radio glow are the rulebook's rows. Not true, and to be listed on "Where we cheat":

- The canopy darkens: brightness is shown in even steps of magnitude, so ten Suns do not look ten times one Sun.
- The dust fades a little sooner than the rulebook's row for level 10, so that the afterglow is seen to light up red.
- The coloured rings at levels 2 to 7 are real lines of glowing gas shifted into sight, with painted strengths (`../cruise/gas.ts`).
- The shield, the drive's fire, and the lamp that keeps the hull visible in the dark.
- With less coast than the turn takes, the drive goes dark for the turn all the same.

## Checks

`npm run shots -- --filter crossing-` draws the stills. The two `crossing-arrival` shots first fly the whole crossing and fail if a shader is compiled or a geometry is made on the way.
