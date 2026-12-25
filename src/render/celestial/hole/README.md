# A black hole in motion

`createHole(ctx, options)` draws the black hole of pictures 14 (`HOLE_LOOKS.gold`) and 15 (`HOLE_LOOKS.color`) of the look, moving.
It has the interface of `celestial/looks`. `study/places/hole.place.ts` shows it on the page of the look.

- **Light is looked up, not followed.** All paths past a hole without spin are one family of curves (`paths.ts`), worked out once at
  the start. Each frame adds one short row of numbers for where the eye stands. A pixel finds where its ray meets the gas, the jets
  and the sky with a few texture reads. The first and second pictures of the disc, the ring and the bent jets all follow from that.
- **The gas never begins anew.** Every thread keeps its own ring and turns at the speed gravity gives it there, while all of them
  drift inward (`gas.glsl`, `threads.ts`). Nothing fades in or out with time.
- **Sharpness.** Threads finer than a pixel fade out, and there is no random grain, so it needs no smoothing over time.
- **Size.** The thin veil beyond the disc, and `hasDebris` (rocks and moons in orbit), are there to show how large it is.
- `sky: 'study'` draws the sky of the pictures. `sky: 'game'` bends the sky of the flight: call `prepare` after its layers. It then
  also writes depth, so that things behind the hole are hidden.

Not in it: spin of the hole (the shadow would lean to one side), and light for an eye nearer than 1.7 horizon radii.
Rocks behind the hole are moved by a plain formula, and their second picture is left out.

Pictures: `npm run shots -- --filter live-hole`.
