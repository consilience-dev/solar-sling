# src/render/story/ships

The two small ships that the Titan carries: the **Drop** (two crew and six passengers) and the **Ray** (two seats, in which Taren gets away). Waiting for PG's yes: the attack shows them only when it is built with `VITE_PROPOSED=ships`.

- `craft.ts`: `shipyard('drop' | 'ray')` builds as many as you want of one kind. They share all they are made of. Call `detail(dots)` for each picture with how many points of it one metre is, and `legs(true)` when one stands.
- `drop.bin`, `ray.bin`: the shapes, in three versions for near, middle and far, with the room inside, the engines and the legs. `read.ts` unpacks them.
- `drop.glsl`, `ray.glsl`: what is painted and cut into each hull, as distances that are worked out for every point of the picture. So lines stay sharp on a light shape. `marks.glsl` holds the tools for it. `curves.json` holds the curves that both the shape and the paint follow.
- `mirror.glsl`: the Titan as three boxes with plates and lamps, which the hulls mirror. It is worked out for each ray, so that it moves as the ships do.

The shapes come from `tools/ships` (Python with `bpy==5.1.2 scikit-image scipy pillow`): `ships.py` describes them, `python tools/ships/export.py 0 src/render/story/ships/drop.bin` writes one (0 the Drop, 1 the Ray), and `curves.py` writes the curves.

See one by itself: `node tools/attack-frames.mjs --boat "6,0.6,0.25,24,26"` (which of the seven, turn, height, metres away, lens, and `,1` for legs).
