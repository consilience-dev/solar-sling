# src/render/cruise/deep

What stands far away in the sky and needs finer detail than its cube maps hold: a nebula, the ring round a dead star, galaxies.

**May import:** the same as `src/render/cruise`.

`../sky/sky.ts` makes one `DeepSky` for a leg. `subjects.ts` turns a place into what stands there. Each thing is painted once,
a tile at a time through `ctx.bakes`, and comes out when it is done. After that a pixel costs a few look-ups.

- **Nebula** (`nebula.ts`): marched once into three slabs, near to far, each with its light and what it lets through. Laid over
  each other they are the whole cloud. `eye` moves the ship in it: near slabs slide and grow more than far ones. Its young
  stars are points at their own depth. The picture holds one texel for each pixel of the flight on the `high` tier.
- **Galaxy** (`galaxy.ts`): one map from straight above (`galaxy-bake.frag.glsl`: old stars, young stars, dust, red clouds),
  drawn as a tilted disc with real perspective: dust, young stars and old stars on sheets at their own heights, and a bulge that is a
  ball. Single stars come out as the ship comes closer. All galaxies of a leg share the map.
- Order: painted sky -1000, galaxies -950, stars -900, nebula -850, so that dust hides the stars behind it. A galaxy leaves the
  alpha of the picture alone, because the stars in front of it must stay.
- `volume.glsl` is the noise, read from a block that the graphics card fills once.

To see them: `npm run shots -- --filter deep-`. They are drawn coarser there (`detail`), because without a graphics card a
nebula of full size takes minutes. `npm run looks` has them in motion at full size.
