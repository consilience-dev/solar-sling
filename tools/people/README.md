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
- **`faces/skin.js`**: pores, uneven colour, small marks and stubble, laid over Human Lab's skin. Both pictures are made when the page opens, nothing is downloaded.
- **`faces/locks.js`**: his hair, medium length and a little wavy. Strands belong to locks that bend together. It replaces Human Lab's `swept` style. `haircut.js` below is better and takes its place.
- **`faces/haircut.js`, `faces/haircut.bin`**: the haircut made in Blender. Same call as `locks.js`, after `await prepare('./')` once. It moves by Human Lab's hair physics, fits all the men's heads, and is black whatever the recipe says, except for grey.
- **`faces/mouth.js`**: makes the open mouth look right. Human Lab lets the light behind the head shine onto the inside of the mouth and keeps the teeth nearly black. Here only the front light reaches in, the teeth show, the lips are calmer, and the tongue can move.
- **`faces/talk.js`**: speech. Turns the start and end of every sound in a recording into mouth shapes that blend with their neighbours. Lips close fully on m, b and p.
- **`faces/lines.js`**: the test lines, with the brows, eyes and head acted word by word.
- **`voice/line.py`**: speaks a line (Kokoro) and finds its sounds in the recording (PocketSphinx). A person's recording could take the voice's place. What it writes goes in `lines/` next to the page and is not in the repository.
- **`faces/index.html`, `faces/page.js`**: a page with the live face, to click through expressions and adjust them. To serve it, put these files in one folder with Human Lab's `site/js` as `js`, its `site/data` as `data`, its licence, and `stills/` (one JPEG per face and `hall.jpg`, a blurred passage). "Copy this face" gives everything needed to rebuild a face: `{"v":2,"man","from","set","head","look","eyes"}`. `set` holds the movements by Human Lab's names, where `_L` is his own left, on the right of the picture.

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
