import {
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  BufferGeometry as Geometry,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Rng } from '@/contracts/core-api';
import { Faces, type Tone } from './armour';
import { patch } from './develop';
import { type Paint, plating } from './hull';

/**
 * A passage aboard, in metres: six-sided, with heavy frames that carry the light, thin sharp panels between them, and a
 * plain polished floor. It runs along z, and its floor is y = 0.
 */
const TUNING = {
  floor: 1.2,
  waist: 1.72,
  waistY: 1.08,
  top: 0.98,
  topY: 2.55,
  bay: 2.4,
  first: 4.8,
  bays: 10,
  frame: 0.36,
} as const;
const { floor, waist, waistY, top, topY, bay, first, bays, frame } = TUNING;
export const END = first - bay * bays;
export type Mood = 'calm' | 'alarm';

type Wall = 'low' | 'high' | 'roof' | 'ground';
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** A point on a wall: `s` runs up it from 0 to 1 (across, for roof and ground, from the middle out). */
function on(wall: Wall, side: number, s: number, z: number): Vector3 {
  if (wall === 'low') return v(side * (floor + (waist - floor) * s), waistY * s, z);
  if (wall === 'high')
    return v(side * (waist + (top - waist) * s), waistY + (topY - waistY) * s, z);
  return v(side * s * (wall === 'roof' ? top : floor), wall === 'roof' ? topY : 0, z);
}
function inward(wall: Wall, side: number): Vector3 {
  if (wall === 'roof') return v(0, -1, 0);
  if (wall === 'ground') return v(0, 1, 0);
  const up = on(wall, side, 1, 0).sub(on(wall, side, 0, 0));
  return v(-side * up.y, side * up.x, 0).normalize();
}

/** A picture drawn once, for screens and lettering. */
function drawn(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function screen(rng: Rng, kind: number, mood: Mood): CanvasTexture {
  const ink = mood === 'alarm' ? '#ff5a3c' : '#7fd4ff';
  return drawn(768, 512, (g) => {
    g.fillStyle = mood === 'alarm' ? '#1a0504' : '#04101a';
    g.fillRect(0, 0, 768, 512);
    g.strokeStyle = g.fillStyle = ink;
    g.font = '600 30px sans-serif';
    g.fillText(['HULL', 'AIR', 'POWER'][kind]!, 28, 48);
    g.globalAlpha = 0.35;
    g.fillRect(28, 66, 712, 3);
    g.lineWidth = 1.5;
    for (let x = 0; x <= 12; x++) g.strokeRect(28 + x * 40, 96, 0, 260);
    for (let y = 0; y <= 6; y++) g.strokeRect(28, 96 + y * 43, 480, 0);
    g.globalAlpha = 1;
    g.lineWidth = 4;
    if (kind === 0) {
      // The ship from the side.
      g.beginPath();
      for (const [x, y] of [
        [40, 250],
        [120, 200],
        [330, 190],
        [350, 140],
        [410, 140],
        [430, 190],
        [490, 200],
        [490, 270],
        [120, 285],
      ] as const)
        g.lineTo(x, y);
      g.closePath();
      g.stroke();
      if (mood === 'alarm') g.fillRect(360, 195, 90, 70);
    } else
      for (let k = 0; k < 2; k++) {
        g.globalAlpha = 1 - k * 0.5;
        g.beginPath();
        let y = 220 + k * 40;
        for (let x = 28; x <= 508; x += 8) {
          y += rng.range(-14, 14) + (220 - y) * 0.06;
          g.lineTo(x, y);
        }
        g.stroke();
      }
    g.globalAlpha = 1;
    for (let i = 0; i < 9; i++) {
      g.globalAlpha = 0.35;
      g.fillRect(540, 100 + i * 29, 200, 12);
      g.globalAlpha = 1;
      g.fillRect(540, 100 + i * 29, 40 + rng.float() * 150, 12);
    }
    g.font = '500 20px monospace';
    for (let i = 0; i < 4; i++)
      g.fillText(
        `${String(rng.int(100, 999))} ${rng.float() < 0.5 ? 'OK ' : 'CHK'} ${rng.float().toFixed(3)}  ${rng.float().toFixed(3)}`,
        28,
        396 + i * 29,
      );
  });
}
const label = (text: string, ink: string) =>
  drawn(512, 128, (g) => {
    g.fillStyle = ink;
    g.font = '700 84px sans-serif';
    g.fillText(text, 8, 94);
  });

export interface Passage {
  hall: Group;
  /** What shines, once more below the floor: moved a little for each sample, it is a soft mirror image. */
  mirrored: Group;
  /** Where the turning alarm lamps hang. */
  beacons: Vector3[];
  /** The middles of the bays, for lamps. */
  middles: number[];
}

export function passage(rng: Rng, mood: Mood): Passage {
  const hall = new Group();
  const mirrored = new Group();
  const alarm = mood === 'alarm';
  const base: Paint = {
    ...{ color: '#7b828c', cell: 1.9, fine: 0, seam: 0, windows: 0 },
    ...{ wear: 0.16, neat: 0.6, rough: 0.36, metal: 0.55 },
  };
  const paints = {
    wall: plating(base),
    dark: plating({ ...base, color: '#272a30', rough: 0.42 }),
    frame: plating({ ...base, color: '#4b515a', rough: 0.3, metal: 0.7 }),
    accent: plating({ ...base, color: '#b8501f', rough: 0.34 }),
    floor: plating({ ...base, color: '#2c3036', rough: 0.24, metal: 0.4, neat: 0.8, seam: 0 }),
  };
  const faces = Object.fromEntries(Object.keys(paints).map((k) => [k, new Faces(false)])) as Record<
    keyof typeof paints,
    Faces
  >;
  const steel = patch(
    new MeshStandardMaterial({ color: '#aeb4bc', roughness: 0.28, metalness: 0.9 }),
  );
  const rubber = patch(new MeshStandardMaterial({ color: '#111316', roughness: 0.6 }));
  const glow = (r: number, g: number, b: number) =>
    new MeshBasicMaterial({ color: new Color(r, g, b), side: DoubleSide });
  const strip = alarm ? glow(3.6, 0.2, 0.1) : glow(5.2, 5.9, 7);
  const guide = alarm ? glow(2.6, 0.16, 0.09) : glow(1.1, 2.3, 3.6);
  const soft = alarm ? glow(0.05, 0.022, 0.024) : glow(1.5, 1.85, 2.2);
  const add = (g: BufferGeometry, m: Material, light = false) => {
    const mesh = new Mesh(g, m);
    mesh.userData.isLight = light;
    hall.add(mesh);
    if (light) {
      const twin = new Mesh(g, m);
      twin.userData.isLight = true;
      mirrored.add(twin);
    }
    return mesh;
  };
  /** A thin sharp panel on a wall, its corners cut by `cut` metres. */
  const panel = (
    to: Faces,
    wall: Wall,
    side: number,
    [z0, z1]: [number, number],
    [s0, s1]: [number, number],
    thick: number,
    more: { cut?: number; lift?: number; bevel?: number; tone?: Tone } = {},
  ) => {
    const n = inward(wall, side);
    const high = on(wall, side, 1, 0).distanceTo(on(wall, side, 0, 0));
    const c = more.cut ?? 0;
    const q = c / high;
    const line: [number, number][] = c
      ? [
          [z0 + c, s0],
          [z1 - c, s0],
          [z1, s0 + q],
          [z1, s1 - q],
          [z1 - c, s1],
          [z0 + c, s1],
          [z0, s1 - q],
          [z0, s0 + q],
        ]
      : [
          [z0, s0],
          [z1, s0],
          [z1, s1],
          [z0, s1],
        ];
    to.slab(
      line.map(([z, s]) => on(wall, side, s, z).addScaledVector(n, more.lift ?? 0)),
      n,
      thick,
      more.bevel ?? 0.006,
      more.tone,
    );
  };
  /** A flat picture or a light on a wall. */
  const pane = (
    m: Material,
    wall: Wall,
    side: number,
    [z0, z1]: [number, number],
    [s0, s1]: [number, number],
    lift: number,
  ) => {
    const n = inward(wall, side);
    // Read from inside, the picture runs the right way on both sides.
    const [a, b] = side > 0 ? [z0, z1] : [z1, z0];
    const at = (z: number, s: number) => on(wall, side, s, z).addScaledVector(n, lift);
    const [p, q, r, t] = [at(a, s0), at(b, s0), at(b, s1), at(a, s1)];
    const g = new Geometry();
    g.setAttribute(
      'position',
      new Float32BufferAttribute(
        [p, q, r, p, r, t].flatMap((e) => e.toArray()),
        3,
      ),
    );
    g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    g.computeVertexNormals();
    return add(g, m, true);
  };
  const write = (
    text: string,
    wall: Wall,
    side: number,
    z: number,
    s: number,
    high: number,
    ink = '#d8dde4',
  ) => {
    const m = new MeshBasicMaterial({
      ...{ map: label(text, ink), transparent: true, side: DoubleSide },
      color: new Color().setScalar(alarm ? 0.16 : 0.5),
    });
    const wide = high * 4;
    const tall = high / on(wall, side, 1, 0).distanceTo(on(wall, side, 0, 0));
    pane(m, wall, side, [z - wide / 2, z + wide / 2], [s, s + tall], 0.05);
  };
  const bar = (a: Vector3, b: Vector3, r: number, m: Material) => {
    const g = new CylinderGeometry(r, r, a.distanceTo(b), 14).toNonIndexed();
    g.rotateX(Math.PI / 2);
    const mesh = add(g, m);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.lookAt(b);
  };
  const bolts = (
    wall: Wall,
    side: number,
    [z0, z1]: [number, number],
    [s0, s1]: [number, number],
    lift: number,
  ) => {
    for (const z of [z0, z1])
      for (const s of [s0, s1])
        panel(faces.frame, wall, side, [z - 0.012, z + 0.012], [s - 0.01, s + 0.01], 0.006, {
          ...{ cut: 0.005, lift, bevel: 0.002 },
        });
  };

  const middles: number[] = [];
  for (let i = 0; i <= bays; i++) {
    // The frame: a sharp portal with a line of light set in it.
    const z = first - i * bay;
    const half = frame / 2;
    for (const side of [-1, 1]) {
      for (const [wall, s0, s1] of [
        ['low', 0, 1.02],
        ['high', -0.02, 1.02],
        ['roof', 0, 1.04],
      ] as const) {
        panel(faces.frame, wall, side, [z - half, z + half], [s0, s1], 0.15, { bevel: 0.035 });
        panel(faces.dark, wall, side, [z - 0.055, z + 0.055], [s0, s1], 0.012, {
          lift: 0.15,
          bevel: 0.004,
        });
      }
      pane(strip, 'high', side, [z - 0.018, z + 0.018], [0.1, 0.99], 0.166);
      pane(strip, 'roof', side, [z - 0.018, z + 0.018], [0, 0.83], 0.166);
      panel(faces.accent, 'low', side, [z - 0.15, z - 0.085], [0.3, 0.7], 0.004, {
        lift: 0.15,
        bevel: 0.002,
      });
      for (const s of [0.12, 0.5, 0.88])
        bolts('low', side, [z - 0.12, z + 0.12], [s - 0.03, s + 0.03], 0.15);
    }
    if (i === bays) break;
    const [a, b] = [z - bay + half, z - half];
    const mid = (a + b) / 2;
    middles.push(mid);

    // The floor: broad plain plates, a dark channel at each side, a line of light at its edge.
    for (const side of [-1, 1]) {
      panel(faces.floor, 'ground', side, [z - bay + 0.004, z - 0.004], [0.0, 0.74], 0.03, {
        lift: -0.03,
        bevel: 0.003,
      });
      panel(faces.dark, 'ground', side, [z - bay, z], [0.75, 1.02], 0.03, { lift: -0.045 });
      pane(guide, 'ground', side, [z - bay + 0.06, z - 0.06], [0.762, 0.776], 0.002);
    }
    for (const side of [-1, 1]) {
      // Dark backs behind the panels.
      const window = side < 0 && i % 3 !== 2;
      panel(faces.dark, 'low', side, [a, b], [0, 1], 0.01, { lift: -0.02 });
      if (window) {
        panel(faces.dark, 'high', side, [a, b], [0, 0.14], 0.03, { lift: -0.03 });
        panel(faces.dark, 'high', side, [a, b], [0.86, 1], 0.03, { lift: -0.03 });
      } else panel(faces.dark, 'high', side, [a, b], [0, 1], 0.01, { lift: -0.02 });
      panel(faces.dark, 'roof', side, [a, b], [0, 1], 0.01, { lift: -0.02 });

      // Below the waist: a kick plate, one or two clean panels, a rail.
      panel(faces.dark, 'low', side, [a + 0.01, b - 0.01], [0.03, 0.17], 0.045);
      const split = rng.range(0.38, 0.62);
      const cutAt = a + (b - a) * split;
      for (const [z0, z1] of [
        [a + 0.012, cutAt - 0.006],
        [cutAt + 0.006, b - 0.012],
      ] as const) {
        panel(faces.wall, 'low', side, [z0, z1], [0.19, 0.84], 0.035, { cut: 0.035 });
        bolts('low', side, [z0 + 0.06, z1 - 0.06], [0.25, 0.78], 0.035);
      }
      if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
        // A grille let into one of them.
        const [z0, z1] = [cutAt + 0.12, Math.min(b - 0.12, cutAt + 0.8)];
        panel(faces.dark, 'low', side, [z0, z1], [0.36, 0.66], 0.006, { lift: 0.035, cut: 0.02 });
        for (let k = 0; k < 9; k++)
          panel(
            faces.frame,
            'low',
            side,
            [z0 + 0.03, z1 - 0.03],
            [0.385 + k * 0.029, 0.4 + k * 0.029],
            0.014,
            { lift: 0.04, bevel: 0.004 },
          );
      }
      panel(faces.frame, 'low', side, [a, b], [0.87, 0.985], 0.06, { bevel: 0.012 });
      const n = inward('low', side);
      const rail = (at: number) => on('low', side, 0.93, at).addScaledVector(n, 0.13);
      bar(rail(a + 0.12), rail(b - 0.12), 0.017, steel);
      for (const at of [a + 0.2, mid, b - 0.2])
        bar(rail(at), rail(at).addScaledVector(n, -0.09), 0.01, steel);

      // Above the waist.
      const kind = window
        ? 'window'
        : side < 0
          ? 'light'
          : (['light', 'screens', 'locker'] as const)[i % 3]!;
      if (kind === 'window') {
        for (const [z0, z1] of [
          [a, a + 0.09],
          [b - 0.09, b],
        ] as const)
          panel(faces.frame, 'high', side, [z0, z1], [0.1, 0.9], 0.07, { bevel: 0.02 });
        for (const [s0, s1] of [
          [0.03, 0.15],
          [0.85, 0.97],
        ] as const)
          panel(faces.frame, 'high', side, [a, b], [s0, s1], 0.075, { bevel: 0.02 });
        panel(faces.frame, 'high', side, [mid - 0.02, mid + 0.02], [0.12, 0.88], 0.05, {
          lift: -0.03,
          bevel: 0.012,
        });
      } else if (kind === 'light') {
        // Milky panels lit from behind.
        for (const [z0, z1] of [
          [a + 0.02, mid - 0.01],
          [mid + 0.01, b - 0.02],
        ] as const) {
          panel(faces.wall, 'high', side, [z0, z1], [0.03, 0.97], 0.03, { cut: 0.05 });
          panel(faces.dark, 'high', side, [z0 + 0.09, z1 - 0.09], [0.12, 0.88], 0.012, {
            lift: 0.03,
            cut: 0.04,
          });
          for (let k = 0; k < 3; k++)
            pane(
              soft,
              'high',
              side,
              [z0 + 0.13, z1 - 0.13],
              [0.16 + k * 0.235, 0.375 + k * 0.235],
              0.046,
            );
        }
      } else if (kind === 'locker') {
        for (let k = 0; k < 3; k++) {
          const w = (b - a - 0.04) / 3;
          const [z0, z1] = [a + 0.02 + k * w + 0.006, a + 0.02 + (k + 1) * w - 0.006];
          panel(faces.wall, 'high', side, [z0, z1], [0.03, 0.97], 0.04, { cut: 0.05 });
          panel(faces.accent, 'high', side, [z0 + 0.07, z1 - 0.07], [0.1, 0.9], 0.004, {
            lift: 0.04,
            cut: 0.06,
            bevel: 0.002,
          });
          panel(faces.wall, 'high', side, [z0 + 0.082, z1 - 0.082], [0.108, 0.892], 0.01, {
            lift: 0.04,
            cut: 0.055,
            bevel: 0.003,
          });
          const m = inward('high', side);
          const grip = (s: number) => on('high', side, s, z0 + 0.15).addScaledVector(m, 0.1);
          bar(grip(0.36), grip(0.6), 0.011, steel);
          for (const s of [0.37, 0.59])
            bar(grip(s), grip(s).addScaledVector(m, -0.05), 0.008, steel);
        }
        write(`0${i + 1} EVA`, 'high', side, mid, 0.72, 0.075);
      } else {
        panel(faces.dark, 'high', side, [a + 0.02, b - 0.02], [0.03, 0.97], 0.03, { cut: 0.05 });
        panel(faces.frame, 'high', side, [a + 0.1, b - 0.1], [0.14, 0.74], 0.03, {
          lift: 0.03,
          cut: 0.05,
          bevel: 0.01,
        });
        const w = (b - a - 0.3) / 3;
        for (let k = 0; k < 3; k++) {
          const m = new MeshBasicMaterial({
            map: screen(rng, k, mood),
            color: new Color().setScalar(1.7),
            side: DoubleSide,
          });
          const z0 = a + 0.15 + k * w;
          pane(m, 'high', side, [z0 + 0.015, z0 + w - 0.015], [0.24, 0.64], 0.0615);
          for (let q = 0; q < 6; q++)
            panel(
              q === 4 ? faces.accent : faces.dark,
              'high',
              side,
              [z0 + 0.04 + q * 0.085, z0 + 0.1 + q * 0.085],
              [0.165, 0.2],
              0.012,
              { lift: 0.06, bevel: 0.004 },
            );
        }
        write('DECK 4', 'high', side, mid, 0.8, 0.09);
      }
      // The roof: a light between two runs of pipe.
      panel(faces.wall, 'roof', side, [a + 0.012, b - 0.012], [0.0, 0.4], 0.03, {});
      for (const [s, r] of [
        [0.56, 0.035],
        [0.68, 0.022],
        [0.77, 0.022],
      ] as const) {
        const line = (at: number) => on('roof', side, s, at).add(v(0, -0.06, 0));
        bar(line(a - 0.1), line(b + 0.1), r, s === 0.56 ? steel : rubber);
      }
      for (const at of [a + 0.3, mid, b - 0.3])
        panel(faces.frame, 'roof', side, [at - 0.025, at + 0.025], [0.48, 0.84], 0.1, {
          bevel: 0.012,
        });
      if (i % 2 === 0) pane(strip, 'roof', side, [a + 0.35, b - 0.35], [0, 0.15], 0.034);
    }
  }
  // The far end: a shut bulkhead door with its outline lit.
  const end = new Faces(false);
  const door = (k: number, z: number, thick: number, to: Faces, bevel: number) => {
    const o = 1.25;
    const line = (
      [
        [floor, 0.02],
        [waist, waistY],
        [top, topY],
        [-top, topY],
        [-waist, waistY],
        [-floor, 0.02],
      ] as const
    ).map(([x, y]) => v(x * k, o + (y - o) * k, z));
    to.slab(line, v(0, 0, 1), thick, bevel);
  };
  door(1.05, END - 0.05, 0.1, faces.dark, 0.01);
  door(0.86, END + 0.05, 0.02, end, 0.004);
  add(end.done(), strip, true);
  door(0.84, END + 0.05, 0.05, faces.wall, 0.02);
  door(0.5, END + 0.1, 0.04, faces.accent, 0.015);

  for (const k of Object.keys(paints) as (keyof typeof paints)[]) {
    if (k === 'floor') continue;
    paints[k].vertexColors = true;
    add(faces[k].done(), paints[k]);
  }
  // The floor lets a part of the mirror image through.
  const ground = paints.floor;
  ground.vertexColors = true;
  Object.assign(ground, { transparent: true, opacity: 0.86, depthWrite: true });
  const deck = add(faces.floor.done(), ground);
  deck.name = 'floor';
  deck.renderOrder = 2;

  const beacons: Vector3[] = [];
  if (alarm)
    for (const [i, side] of [
      [1, 1],
      [3, -1],
      [5, 1],
    ] as const) {
      const z = first - i * bay;
      const m = inward('high', side);
      const at = on('high', side, 0.72, z).addScaledVector(m, 0.2);
      beacons.push(at);
      const base2 = new CylinderGeometry(0.075, 0.085, 0.05, 24).toNonIndexed();
      const foot = add(base2.rotateX(Math.PI / 2), rubber);
      foot.position.copy(at).addScaledVector(m, -0.04);
      foot.lookAt(at);
      const bulb = add(
        new CylinderGeometry(0.05, 0.055, 0.09, 24).toNonIndexed().rotateX(Math.PI / 2),
        glow(18, 1, 0.5),
        true,
      );
      bulb.position.copy(at).addScaledVector(m, 0.02);
      bulb.lookAt(at.clone().addScaledVector(m, 1));
    }
  mirrored.scale.y = -1;
  return { hall, mirrored, beacons, middles };
}
