# A black hole in motion

`createHole(ctx, options)` draws the black hole of pictures 14 (`HOLE_LOOKS.gold`) and 15 (`HOLE_LOOKS.color`) of the look, moving.
It is the black hole of the flight: `looks/black-hole` picks the look by the heat of the gas (hot is `color`, cool is `gold`,
and `look: null` is a hole that nothing falls into), and `../../momentum/landmark-world.ts` puts one beside a race map.
`study/places/hole.place.ts` shows it on the page of the look.

- **Light is looked up, not followed.** All paths past a hole without spin are one family of curves (`paths.ts`), worked out once at
  the start. Each frame adds one short row of numbers for where the eye stands. A pixel finds where its ray meets the gas, the jets
  and the sky with a few texture reads. The first and second pictures of the disc, the ring and the bent jets all follow from that.
- **The gas never begins anew.** Every thread keeps its own ring and turns at the speed gravity gives it there, while all of them
  drift inward (`gas.glsl`, `threads.ts`). Nothing fades in or out with time.
- **Sharpness.** Threads finer than a pixel fade out, and what grain there is turns with the gas, so it needs no smoothing over time.
- **Size.** The thin veil beyond the disc, and `hasDebris` (rocks and moons in orbit), are there to show how large it is.
- **Level.** `light` leaves out the finest threads and takes half as many samples through the disc. The low tier has it.
- **Pace.** `lapOf(radius)` gives the seconds for a turn at the inner edge: 18, and more where the gas would outrun light.
- **Size of the gas.** The picture decides it, not the `disc` of the body, whose edges are closer in. No ship is slowed by gas.
- `sky: 'study'` draws the sky of the pictures. `sky: 'game'` bends the sky of the flight: call `prepare` after its layers. It then
  also writes depth, so that things behind the hole are hidden. That sky is bright, so the gas is darker and richer there.

## Two holes

`pair.ts` draws two that go round each other (`looks/black-hole-pair`). A ray goes past the hole it comes to first, from there
along a straight line past the other, and out: two bends from the same table, where the old picture took 130 steps. Because each
ray meets the second hole from another place, the row for the eye is a table of rows, one for each distance (`eyeTable`).

- **No seam.** Where a ray comes to both at once, each bend is cut in a part before and a part after the other (`tilt`).
- **Gas.** Each hole has a small disc, as wide as the other leaves it. A wide ring lies round both, and two arms fall from it.
- Right as long as the two do not nearly touch. Light that goes from one to the other and back again is left out, which shows only
  in the hair-thin pictures next to the dark discs.

Not in it: spin of the hole (the shadow would lean to one side), and light for an eye nearer than 1.7 horizon radii.
Rocks behind the hole are moved by a plain formula, and their second picture is left out.

Pictures: `npm run shots -- --filter live-hole`.
