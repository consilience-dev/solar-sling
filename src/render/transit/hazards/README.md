# src/render/transit/hazards

Draws every `HazardSpec` and `FieldSpec`, plus the heat, spin and inspiral zones around bodies. Importing `index.ts` adds the layer to every Transit stage loaded afterwards.

- `geometry.ts` holds the hazard positions of 03-transit-spec section 9. Its tests fly the real sim into the same shapes.
- `layer.ts` turns a state into slices of rings around bodies, once per frame.
- `sectors.ts` draws those slices twice from the same numbers: a painted, glowing pass in the world and a crisp pass on the overlay. The outline is the true edge of the damage; the glow outside it is harmless.
- `rocks.ts` draws belt rocks. The GPU moves them, and the CPU only reports destroyed ones.

What the marks mean: orange outline or stripes hurt. Orange dashes show where something will hurt soon. Red claws mean a tether spirals into the hole. Green arrows in a jet show the push. Fields that only push or slow the ship have no orange.
