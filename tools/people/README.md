# tools/people

Puts people from [Human Lab](https://github.com/ndr3svt/humanLab) into the story stills `story-run` and `story-run-face` (the six-sided passage), and `story-crew` and `story-crew-face` (the first one). It is a trial of better people. Nothing of it is in the game, and none of Human Lab's files are in this repository.

```sh
git clone https://github.com/ndr3svt/humanlab ../ndr3svt/humanlab
git -C ../ndr3svt/humanlab checkout ee8888e       # the version this was made with
mkdir -p out/people/three && (cd out/people/three && npm pack three@0.187.0 && tar xzf three-0.187.0.tgz)
node tools/people/draw.mjs --id story-run --scale 0.25 --rounds 1        # a draft, about a minute
node tools/people/draw.mjs --id story-run-face --scale 0.75 --rounds 2   # a clean picture, some minutes
```

The result is `out/people/<id>.png`.

- **`cast.mjs`**: who runs, where, and with which face. A recipe is Human Lab's own format, so one from its editor can be pasted in.
- **`page.mjs`**: draws the people once for every lamp of the still, with the passage as a black shape that hides them and takes light away. It saves their light, how far away they are, and their shape.
- **`draw.mjs`**: runs that page, then draws the still with `?people`. `guests.ts` in the study folder places them and lets them throw shadows.

## Faces and the uniform

- **`faces/faces.js`**: the expressions mixed for this scene, each a set of Human Lab's 72 face movements. Low brows, a slightly wrinkled nose and a lowered chin make him serious. Human Lab's own `afraid` raises the brows and drops the jaw, which reads as silly.
- **`faces/men.js`**: who he is. Three older men and the first young one, with their build, hair, resting wrinkles and sculpted age. `rugged` is the default. The scene in `page.mjs` still draws the young man until one is chosen.
- **`faces/uniform.js`**: the uniform. The tunic and trousers are painted on Human Lab's sweater and chinos in the cloth's rest space. The collar is a mesh cut to the neck.
- **`faces/real.js`**: his skin and lips, from photographs of a real scanned man, turned as brown as he is. See "The skin" below.
- **`faces/skin.js`**: the made-up skin that he keeps when the photographs are missing. Side by side with a scan it looked fake: its pores, dots of beard and flat lips were the reason, not the light or the shader.
- **`faces/scan.js`, `faces/lights.js`**: the scanned man himself, to compare, and six lights to stand in.
- **`faces/eyes.js`, `faces/brows.js`, `faces/tears.js`**: size, place and lids of the eyes; eyebrows hair by hair; water on the lids and tears down the cheeks.
- **`faces/make.js`**: random people, part by part, and the shelf of saved ones.
- **`faces/haircut.js`, `faces/haircut.bin`**: the haircut made in Blender. Call `await prepare('./')` once, then `locks()` in place of Human Lab's `swept` style. It moves by Human Lab's hair physics, fits all the men's heads, and is black whatever the recipe says, except for grey.
- **`faces/mouth.js`**: makes the open mouth look right. Human Lab lets the light behind the head shine onto the inside of the mouth and keeps the teeth nearly black. Here only the front light reaches in, the teeth show, the lips are calmer, and the tongue can move.
- **`faces/talk.js`**: speech. Turns the start and end of every sound in a recording into mouth shapes that blend with their neighbours. Lips close fully on m, b and p.
- **`faces/lines.js`**: the test lines, with the brows, eyes and head acted word by word.
- **`voice/line.py`**: speaks a line (Kokoro) and finds its sounds in the recording (PocketSphinx). A person's recording could take the voice's place. What it writes goes in `lines/` next to the page and is not in the repository.
- **`faces/index.html`, `faces/page.js`**: a page with the live face, to click through expressions and adjust them. To serve it, put these files in one folder with Human Lab's `site/js` as `js`, its `site/data` as `data`, its licence, `real/` (see below), and `stills/` (one JPEG per face and `hall.jpg`, a blurred passage). "Copy this face" gives everything needed to rebuild a face: `{"v":2,"man","from","set","head","look","eyes"}`. `set` holds the movements by Human Lab's names, where `_L` is his own left, on the right of the picture.

## The scene at the sealed door

`scene/` plays 67 seconds of him alone to the owner's recordings: his face up close, or his whole body.

- **`scene/acting.js`**: the face, by the second: beats, tears, trembling, swallowing and breaths.
- **`scene/moves.js`, `scene/moves.bin`**: his whole body at any second, baked by `motion/`.
- **`scene/him.js`**: builds the man that the faces page shows. **`scene/scene.js`**: plays him, with the lamps and the camera. `play(t)` goes to any moment.
- **`scene/index.html`, `scene/page.js`**: the page. Put `scene/` and `faces/` in one folder, with `js`, `data` and `real` as for the faces page, and three files that are not in the repository: `mix.mp3`, `lines.json` (his words and sounds with their times, as `voice/line.py` writes them) and `env.json` (`impact`: loudness of the hits, 50 a second). **The recordings are the owner's and stay out of this repository.**

`motion/` bakes his body from recorded movement, except for his legs in the sprint and in the turn from the door, which follow the numbers in `stage.mjs`:

- **`motion/stage.mjs`**: the scene as data: which recording plays when, where each hand is on the door, every hit, how he stands and what he looks at.
- **`motion/build.mjs`**: lays the recordings one after another, plants the feet, puts the hands on the door with the elbows hanging as they should, and reports the sharpest jumps. `node motion/build.mjs HUMANLAB/site CLIPS him.json body.json`, then `node motion/pack.mjs body.json scene/moves.bin`. `him.json` holds his bone offsets, pose and leg measures, read from the running page (`lab.human.rig.d.offs`, `lab.human.p` and the fields of `lab.human.motion` that `build.mjs` names).
- **`motion/sprint.mjs`**: one leg through a cycle of a sprint, from the angles in `stage.mjs`. The recorded runners only jog, with their knees low.
- **`motion/bvh.mjs`, `motion/clip.mjs`**: read a recording and fit his skeleton to it.

The recordings are clips of the CMU motion capture database, free to use in products, but not to be resold as recordings: they stay out of this repository. Wherever he moves like this, credit: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."

## The set round the sealed door

`set/` is the ship round that scene: a wide hallway, the door that seals, the great hall of many floors that the laser cuts open to space, and her window across the gap. It takes the man of `scene/` as he is and changes nothing of his.

```sh
python tools/people/set/bake.py OUT               # bpy, numpy; about 30 minutes on 4 cores; --fast is a draft in 10, --only room one part
```

- **`parts.py`, `forms.py`**: the tools and paints that shapes are made with. **`shapes.py`** is the hallway and the door, **`wreck.py`** the hall: `Cliff` is one side of the cut, with every floor and room in it, `before()` what filled the gap until then, `things()` and `chips()` what flies. All in centimetres, made by code alone. **`bake.py`** has Blender trace the light once for each group of lamps, for every point, and packs it in `hall.bin`, `end.bin`, `room.bin`, `before.bin` and `loose.bin`. Each number is stored as its step from the one before, and the file is gzipped; `pieces.js` undoes both. These are not in the repository: `bake.py` makes them.
- **`look.js`**: what it is painted with. The groups of light are mixed live, so the alarm beats, the lamps die and the sun comes in at no cost. Floors and walls mirror the lamps by calculation.
- **`set.js`**: `build()` returns the set and `play(t, eye, him, way)`, which puts everything where it is at second `t`: the blast, all that flies, the doors, the displays, the ice. **`film.js`** is the list of camera cuts.
- **`play.js`**: joins the set and `scene/scene.js`. **`index.html`, `page.js`**: the page. Lay `set/` in the folder of the scene's page, with the five files of `bake.py` in it, and `set/index.html` over the scene's own.
- **`lit.js`**: the light on him. It comes only from what is there: the lamps and red tubes round him, the open door, the window, the doorway at the far end, fire and the sun. There are no film lamps. A face that can't be read needs a nearer lamp, another camera, or `opens` in `shots.js`, which opens the camera's eye.
- **`engine.js`**: the inside of the ship for the joined film, one shot after the other, live. The page around it has the clock and the sound. **`shots.js`** lists the cameras, his seconds and the state of the ship for every shot. **`parts.js`** joins what is kept outside this repository: his run, the seat of his small ship and the dead man in the gap.
- **`hands.js`**: his hands and his breath on the glass. **`mirror.js`** and **`sunlight.js`**: what the glass mirrors, and the sun with its shadows.
- **`crew.js`**: everybody else. They are the man's own body and uniform with other bones, under a hood that hides the face, so they cost little and need no faces. `WHO` lists who is there, when and where: change it to add people, or give an entry another body. It also has the wounds, the floating blood, and the spacesuit with the face plate that a drop bursts on. **Stand-ins** until the crew, the suits and the medic's outfit are designed.
- **Times** are in `TUNING` of `set.js` (the laser passes the middle at 1.32 s, where the sound has its burst; the doors are shut at 2.82 s) and have to agree with the sound and with `scene/`.
- **The door** stands at z = 47, as in `motion/stage.mjs`. No part of it may come past that, or his hands go into it.
- **Speed:** on a MacBook with an M5, at 1920 x 1080, each shot of the film takes 1 to 14 ms on the graphics chip and 1 to 9 ms in code (one 14) when measured alone. When the Mac is hot it takes about twice as long.

## The skin

`real/` next to the page holds `skin.jpg`, `relief.jpg`, `shine.jpg`, `fit.bin`, `lips.bin`, `scan.jpg` and `scan.bin`. The first three, `fit.bin` and `lips.bin` are in this repository: the owner allowed them on 26 December 2026, as an exception to rule 13 of `CLAUDE.md`, on condition that the credit in `faces/real/CREDITS.txt` is shown wherever he appears. `scan.jpg` and `scan.bin`, the scanned man himself, are only for comparing and stay out.

```sh
python tools/people/skin/fit.py SCAN_FOLDER head.json real/     # numpy, scipy, pillow
python tools/people/skin/maps.py SCAN_FOLDER head.json real/
python tools/people/skin/lips.py head.json real/
```

- **Source.** "Infinite, 3D Head Scan" by Lee Perry-Smith, CC BY 3.0, www.triplegangers.com, converted by Morgan McGuire and Guedis Cardenas. It may be used in a game that is sold, with that credit and a note that it was changed.
- **How.** The scan was bent onto his head once, so each point of his head knows its place in the scan's pictures. His skin and the shape of his lips are used. The rest of the face stays our man's own. The beard shadow is drawn by `real.js`, because the photographed one is patchy, and `skin.jpg` has its hairs taken out.
- **Limits.** A graphics card takes 16 pictures and 8 buffers for one thing it draws, and 16 values (`varying`) from its points to its pixels. His skin uses 15, 8 and 16. WebGL in a test doesn't complain about any of them, so try every change with WebGPU at the default limits.
- **One man's skin.** Everybody from the face maker has the same skin in another shade.

## The haircut

`hair/` makes `faces/haircut.bin`. Blender runs without a window, from `pip install bpy scipy` (Python 3.13).

```sh
node tools/people/hair/look.mjs --head head.json             # the bare head
python tools/people/hair/groom.py head.json grown.npz        # grows the strands
python tools/people/hair/style.py head.json grown.npz tools/people/faces/haircut.bin
node tools/people/hair/look.mjs --out out/people/hair        # pictures from every side
```

- **`groom.py`** is the haircut: the hairline, and maps over the head of length, comb direction and fullness. Change these for another style. The first haircut looked odd from the side because Human Lab's hairline sits about 2 cm too far back at the temples.
- **`style.py`** runs Blender's hair tools (clump twice, noise, frizz, keep off the skin and ears), works out how much light reaches each strand through the rest, and packs it.
- **Licence.** Blender's hair nodes are CC0, and the haircut is ours. The hairstyles in Blender's demo file are CC BY-SA, so they are not used.

## What to know

- **Two pictures laid together.** Human Lab needs the newer renderer of three.js (`three/webgpu`), and the game uses the older one. To use these people live, their skin, hair and cloth shaders have to be rewritten for the game, or the game has to change renderer.
- **three.js 0.187, not ours.** With 0.188 its hair fails to draw.
- **Download.** Its data is about 38 MB with its whole wardrobe, without the camera tracking.
- **Licence.** Human Lab and Meta's body are Apache 2.0. Whoever ships them keeps `CREDITS.txt` and the licence files. The running comes from CMU motion capture: free to use, but the motion data itself may not be sold.
- **Not measured:** speed on a real graphics card.
