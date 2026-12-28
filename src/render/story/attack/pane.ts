import {
  AmbientLight,
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Mesh,
  MeshStandardMaterial,
  Path,
  PerspectiveCamera,
  PointLight,
  Scene,
  Shape,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { plating } from '../study/hull';
import type { PaneView } from './pane-view';
import { type Frame, wornMetal } from './worn';

/**
 * Her window from outside, close enough for a face, in metres. The middle of the pane is the origin and outside is +z.
 * It is drawn as a layer with a hole where the pane is, so that whoever stands behind it can be put there.
 */
const TUNING = {
  /** Half the width and height of the pane, and how round its corners are. */
  pane: { w: 0.8, h: 0.62, round: 0.2 },
  /** How deep the pane sits, and the steps of the frame from the pane out: how wide, how far out. */
  deep: 0.17,
  frame: [
    { wide: 0.05, out: -0.1, color: '#08080a', metal: 0, rough: 0.95, old: 0 },
    { wide: 0.12, out: -0.02, color: '#5c6067', metal: 0.35, rough: 0.5, old: 1 },
    { wide: 0.2, out: 0.035, color: '#3d4148', metal: 0.25, rough: 0.62, old: 1 },
  ],
  /** All of it is built at twice its size or so, then made this much smaller: the pane is 93 by 72 cm. */
  small: 0.58,
  bolts: 26,
  bolt: 0.017,
  /** The plates of the hull round it: how large, how far apart. */
  plates: { w: 1.5, h: 0.82, gap: 0.022, thick: 0.05 },
  sun: new Color(8.6, 7.7, 6.6),
  /** Light from the planet below, and from the room behind the pane. */
  planet: new Color(0.4, 0.62, 1.1),
  room: new Color(1, 0.82, 0.6),
} as const;

/** What the wear needs to know of the frame: the pane, and where each of its steps ends. */
const STEPS: Frame = {
  pane: [TUNING.pane.w, TUNING.pane.h, TUNING.pane.round],
  steps: TUNING.frame.map((_, i) => TUNING.frame.slice(0, i + 1).reduce((s, f) => s + f.wide, 0)),
  small: TUNING.small,
};
function rounded(w: number, h: number, r: number, path: Path): Path {
  path.moveTo(-w + r, -h).lineTo(w - r, -h);
  path.absarc(w - r, -h + r, r, -Math.PI / 2, 0, false).lineTo(w, h - r);
  path.absarc(w - r, h - r, r, 0, Math.PI / 2, false).lineTo(-w + r, h);
  path.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false).lineTo(-w, -h + r);
  path.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}
/** A ring round the pane between two sizes, its edges broken so that they catch the light. */
function ring(inner: number, outer: number, thick: number): BufferGeometry {
  const { w, h, round } = TUNING.pane;
  const shape = rounded(w + outer, h + outer, round + outer, new Shape()) as Shape;
  shape.holes.push(rounded(w + inner, h + inner, round + inner, new Path()));
  const bevel = Math.min(0.012, thick / 4);
  return new ExtrudeGeometry(shape, {
    ...{ depth: thick - 2 * bevel, curveSegments: 20, bevelSegments: 3 },
    ...{ bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel },
  }).translate(0, 0, bevel);
}

export function paneScene(): Scene {
  const scene = new Scene();
  const rng = makeRng(derive(0, 'attack-pane'));
  const add = (g: BufferGeometry, m: MeshStandardMaterial, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const { pane, plates, deep, frame } = TUNING;
  let from = 0;
  for (const { wide, out, color, metal, rough, old } of frame) {
    const m = wornMetal({ color, metalness: metal, roughness: rough }, old, STEPS);
    add(ring(from, from + wide, out + deep), m, 0, 0, -deep);
    from += wide;
  }
  // Bolts sit on the outer ring, evenly round it.
  const steel = plating({ color: '#a4a8ae', metal: 0.9, rough: 0.3, cell: 3, seam: 0, wear: 0.2 });
  const ring2 = wornMetal({ color: '#777a80', metalness: 0.7, roughness: 0.45 }, 0.8, STEPS);
  const fresh = wornMetal({ color: '#a8aaae', metalness: 0.55, roughness: 0.35 }, 0.25, STEPS);
  const black = new MeshStandardMaterial({ color: '#050506', roughness: 1 });
  const at = from - frame[2].wide / 2;
  const line = rounded(pane.w + at, pane.h + at, pane.round + at, new Path());
  for (const p of line.getSpacedPoints(TUNING.bolts).slice(0, -1)) {
    // Each was tightened by hand: turned as it came, some a little deeper, on a washer. A few are newer than the rest.
    const deeper = rng.range(-0.004, 0.003);
    const isNew = rng.float() < 0.16;
    const washer = new CylinderGeometry(TUNING.bolt * 1.7, TUNING.bolt * 1.8, 0.006, 28);
    add(washer.rotateX(Math.PI / 2), isNew ? fresh : ring2, p.x, p.y, frame[2].out + 0.002);
    const g = new CylinderGeometry(TUNING.bolt * 0.94, TUNING.bolt * 1.08, 0.018, 6);
    g.rotateX(Math.PI / 2 + rng.range(-0.05, 0.05)).rotateZ(rng.range(0, 1.05));
    add(g, isNew ? fresh : ring2, p.x, p.y, frame[2].out + 0.011 + deeper);
    const hole = new CylinderGeometry(TUNING.bolt * 0.42, TUNING.bolt * 0.42, 0.004, 6);
    add(hole.rotateX(Math.PI / 2), black, p.x, p.y, frame[2].out + 0.0195 + deeper);
  }
  // Plates lie round it in rows, and the ones it cuts end at its frame.
  const hole = { w: pane.w + from - 0.03, h: pane.h + from - 0.03 };
  const skin = ['#7d828b', '#8d9199', '#6d727b'].map((color) =>
    plating({ color, metal: 0.45, rough: 0.5, cell: 0.62, wear: 0.55, fine: 0.4 }),
  );
  const paint = plating({ color: '#3f6d92', metal: 0.3, rough: 0.5, cell: 0.62, wear: 0.7 });
  for (let row = -3; row <= 3; row++) {
    const y = row * plates.h + 0.12;
    const shift = rng.range(0, plates.w);
    for (let k = -4; k <= 4; k++) {
      const [x0, x1] = [k * plates.w + shift, (k + 1) * plates.w + shift - plates.gap];
      const [y0, y1] = [y, y + plates.h - plates.gap];
      const lift = rng.range(-0.02, 0.012);
      const m = rng.float() < 0.16 ? paint : skin[Math.floor(rng.float() * skin.length)]!;
      const slab = (a: number, b: number, c: number, d: number) => {
        if (b - a < 0.02 || d - c < 0.02) return;
        const s = new Shape().moveTo(a, c).lineTo(b, c).lineTo(b, d).lineTo(a, d).closePath();
        const g = new ExtrudeGeometry(s as Shape, {
          ...{ depth: plates.thick, bevelSize: 0.008, bevelThickness: 0.008, bevelOffset: -0.008 },
          bevelSegments: 2,
        });
        add(g, m, 0, 0, -plates.thick - 0.008 + lift);
      };
      // Cut round the frame: what lies left and right of it, above it and below it.
      const { w, h } = hole;
      if (x1 < -w || x0 > w || y1 < -h || y0 > h) {
        slab(x0, x1, y0, y1);
        continue;
      }
      slab(x0, -w, y0, y1);
      slab(w, x1, y0, y1);
      const [a, b] = [Math.max(x0, -w), Math.min(x1, w)];
      slab(a, b, Math.max(y0, h), y1);
      slab(a, b, y0, Math.min(y1, -h));
    }
  }
  // Corners of the frame are round, the hole in the plates is not. A dark plate behind fills what is between.
  const dark = plating({ color: '#1c1d21', metal: 0.3, rough: 0.8, cell: 0.5, wear: 0.4 });
  add(ring(from - 0.12, 4, 0.03), dark, 0, 0, -0.1);
  // A rail to hold on to, a lamp, and a pipe with its clamps.
  const rail = add(new CylinderGeometry(0.016, 0.016, 1.1, 14), steel, 1.45, 0, 0.12);
  for (const y of [-0.5, 0.5])
    add(new BoxGeometry(0.04, 0.05, 0.14), steel, rail.position.x, y, 0.06);
  const pipe = new CylinderGeometry(0.045, 0.045, 9, 20).rotateZ(Math.PI / 2);
  add(pipe, dark, 0, -1.22, 0.05);
  for (let x = -3; x <= 3; x += 0.75) add(new BoxGeometry(0.05, 0.13, 0.13), steel, x, -1.22, 0.04);

  const sun = new DirectionalLight(TUNING.sun, 1);
  sun.position.set(-2.6, 2.4, 1.15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.normalBias = 0.004;
  Object.assign(sun.shadow.camera, {
    left: -1.7,
    right: 1.7,
    top: 1.7,
    bottom: -1.7,
    near: 0.1,
    far: 12,
  });
  const below = new DirectionalLight(TUNING.planet, 1);
  below.position.set(0.5, -2, 1.4);
  const room = new PointLight(TUNING.room, 1.1, 0, 2);
  room.position.set(0, 0.45, -0.5);
  scene.add(sun, below, room, new AmbientLight(new Color(0.09, 0.12, 0.2), 1));
  scene.scale.setScalar(TUNING.small);
  return scene;
}

/** Draws the hull round the pane. What is clear in the picture is the pane, or keeps what was drawn there before. */
export function drawPane(
  renderer: WebGLRenderer,
  scene: Scene,
  view: PaneView,
  aspect: number,
  isOver = false,
): void {
  const camera = new PerspectiveCamera(view.fov, aspect, 0.05, 40);
  camera.position.set(...view.at);
  camera.lookAt(new Vector3(...view.to));
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 0);
  if (isOver) renderer.clearDepth();
  else renderer.clear();
  renderer.render(scene, camera);
}
