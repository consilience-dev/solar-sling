# src/render/celestial/lightspeed

The sky near light speed: pictures 16 and 17 of the look, as two moments of one trip. The page of the look flies it (`../study/places/bow.place.ts`), and so does the crossing between two stars (`../../crossing/bubble.ts`).

**May import:** the same as `src/render`.

## Use

```ts
const sky = createLightspeed();
scene.add(sky.object); // behind everything, over the painted sky
sky.prepare(renderer); // once a frame until it says false: paints the clouds and the ring, a strip at a time
sky.pixel.value = angle; // width of a pixel, when the size or the lens changes
sky.update({ level, push, ahead, camera, time, dt }); // every frame
```

`level` is that of `../../crossing`: the base-2 logarithm of the shift dead ahead. 0 is at rest, 1.77 is picture 16, 2.31 is picture 17, and `trip.ts` has all that depends on it. `push` is how hard the ship speeds up (1) or brakes (-1). Below level 1.3 the painted sky shows through, and `setRelativity` should draw it together by the same speed. From there on it can be left out.

## How it is drawn

| Thing                                            | How                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| Clouds in the bubble and red gas outside         | painted once into a cube (`bake-sky`), looked up twice each                    |
| Dust of the rainbow ring                         | painted once into a strip that closes both ways (`bake-ring`), looked up twice |
| Heart, glow, rainbow colours, skin of the bubble | a few sums per pixel in `sky.frag`                                             |
| Stars that are passed, embers of the ring        | 60,000 points, placed by the graphics card. `setSimple` draws 30%              |
| The burst at both ends of a crossing (`wave`)     | the strip once more, and only while it passes                                  |

- **Movement outward.** Two copies of the clouds grow away from the point ahead. Each fades before it is drawn out, and comes back turned to another part. Pushing makes them faster.
- **Movement with speed.** The ring lies at a fixed place of the sky at rest, and stars and clouds follow the true rule for how directions crowd ahead. Where the ring lies on the sky at rest, and its width, are painted.
- **No streaks.** Everything is a cloud or a round point, at any speed.

`npm run shots -- --filter lightspeed-` draws three stills.
