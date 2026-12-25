# src/render/cruise/nebula

Clouds you can fly past and through: scenery nebulae, and the dust and dark hazards of a leg.

**May import:** `contracts`, `core`, `three`, and `sim/index.ts` (pure helpers only)

| File              | Holds                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `layer.ts`        | `createNebulaLayer(leg, ctx, camera)`, ready for `registerCruiseLayer`                     |
| `field.ts`        | `createNebulaField(ctx, items)`: offscreen march, composite, inner stars, motes            |
| `items.ts`        | what each kind looks like (`TUNING.looks`), and a leg's item turned into render parameters |
| `lines.ts`        | palette colours as mixes of real emission lines, and their colour at every Doppler factor  |
| `cone.ts`         | where a sphere appears on screen at speed                                                  |
| `noise-volume.ts` | the 64³ noise all clouds share: about 1.2 MB with mipmaps, made on first use               |
| `still.ts`        | far clouds are painted once and laid where they belong until the ship has moved enough     |
| `glsl/`           | `nebula-medium` is the shape and light of each kind, `nebula-march` the ray march          |

## Use

```ts
field.update(frame); // after the camera and setRelativity
field.prepare(); // offscreen, before the main pass
```

- Draw the sky (-1000) and the stars (-900) first: the clouds composite at -800 and dim what is behind them.
- A far cloud is a still, and stands in the scene itself at -801 with the full sharpness of the frame. Only clouds that are marched go through the half-size picture, and with none of them that picture and its composite cost nothing.
- Rocks and cargo in front of a cloud keep their light, by depth. Anything within 60 units, such as the ship, is always in front.
- Pass large solid bodies to `setSolids` (the nearest four count), so that gas passes both in front of and behind them.
- `setQualityScale(0.5..1)` lowers the step count under load.

## How the colours work

Gas glows only in real spectral lines. `fitLines` finds strengths that give the palette colour at rest and stay near it at speed, so a cloud changes hue as lines cross the visible band, but never goes grey.
Dust scatters starlight as a power of the wavelength, which keeps its colour under a shift; only the starlight changes, as a blackbody at `D * T`.
