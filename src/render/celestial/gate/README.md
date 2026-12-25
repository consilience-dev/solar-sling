# src/render/celestial/gate

The gate out of a star system, in two designs. Shut and open differ in shape, not only in colour.

- `iris`: blades like those of a camera. Open, they line a short tunnel, and a funnel of light in the colours of the sky near light speed is seen through it.
- `rings`: three rings turn round a ball that holds a small sun, which grows with the starlight that is gathered. Open, they lie in one plane round a window onto the next star.

**May import:** the same as `src/render`.

```ts
const gate = createGate('iris', ctx); // its opening has radius 1 and faces along z
gate.object.scale.setScalar(radius);
gate.update({ open, charge, time }, camera, pixel, mirror); // each frame
```

Cost: about ten draw calls. One flat sheet for the light, with at most seven reads of one small 2D picture per pixel. The blades are bent on the processor, and only while they move.

To see them: `npm run looks:frames -- --places gateiris,gaterings --times 0.1,9.8,11.7,16.7`.
