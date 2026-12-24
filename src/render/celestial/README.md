# render/celestial

How the bodies of `sim/bodies` look from a ship that flies past them.

- `system-view.ts` is all that a flight needs. `SystemView.load(ctx, system, at)` fetches only the looks that this system
  needs; then `update` once the camera has moved, `prepare` before the main pass, `lightsOn(ship)` for the light on a ship
  (the strongest first) and `dispose`.
- `looks/*` are the kinds. Each folder has one entry, `index.ts`, is downloaded by itself, and never imports another look.
- `shared/` is what several looks use. `stage.ts` and `exhibits.ts` are for the page and the stills only.

| Look              | Draws                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `star`            | stars, white and brown dwarfs; in a close pair the true drawn-out shape, cooler at its tip |
| `stream`          | gas from a full star to the other, along the way it really falls, and the disc it feeds    |
| `neutron-star`    | pulsar and magnetar with beams and field lines                                             |
| `black-hole`      | one hole, with or without gas and jets                                                     |
| `black-hole-pair` | two holes whose light bends round both, with their gas                                     |
| `planet`          | planets and moons, by `render/worlds`                                                      |

To see them: `npm run bodies` opens a page with all of them, and `npm run shots -- --filter celestial` makes stills.
