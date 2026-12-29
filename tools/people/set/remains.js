/**
 * What people leave behind on his side. His place of work with the small things of a normal day; and what the wind drags
 * towards the door when the hall is cut open, which falls where it is when the door shuts, and stays there while he
 * stands at the window and when he runs back. Centimetres and the seconds of set.js. All of it follows from the second.
 */
import { bounces, TUNING as HARM } from './damage.js';
import { sheet } from './sheets.js';

const TUNING = {
  /** The wind has them from this second on, and they lie there until he sits in his ship. */
  ...{ from: 1.3, to: 60 },
  /** What light reaches the things: tubes, lamps, turning lamps, and the glass and the open door. */
  light: [0.2, 0.24, 0.1, 0.1],
  /**
   * Which thing of loose.bin or which printed page, where it comes to rest [x, y, z], how it lies there (radians), how fast the wind takes it
   * (cm/s), and how high it is when the wind stops (cm). The way to the hangar gets emptier with every step.
   */
  things: [
    { mesh: 'chair_0', at: [148, 27, -168], turn: [0.25, 0.7, 1.52], fast: 420, high: 34 },
    { mesh: 'plant_4', at: [-170, 17, -124], turn: [0.15, 0.75, -1.4], fast: 520, high: 22 },
    { mesh: 'bag_11', at: [92, 14, -352], turn: [1.4, 0.8, 0.1], fast: 260, high: 6 },
    { mesh: 'mug_14', at: [112, 4.6, -205], turn: [1.5, 0.4, 0.6], fast: 700, high: 60 },
    { mesh: 'tablet_15', at: [38, 1, -262], turn: [0, 0.6, 0], fast: 600, high: 48 },
    { mesh: 'bag_12', at: [-104, 13, -548], turn: [1.5, 2.2, 0], fast: 240, high: 4 },
    { page: 1, at: [-62, 0.6, -505], turn: [0, 0.4, 0], fast: 700, high: 20 },
    { page: 2, at: [-84, 0.6, -470], turn: [0, 2.0, 0], fast: 700, high: 30 },
    { page: 3, at: [-36, 0.6, -562], turn: [0, 1.2, 0], fast: 700, high: 24 },
    { mesh: 'bag_13', at: [122, 12, -742], turn: [1.35, 1.7, 0.2], fast: 200, high: 4 },
    { page: 4, at: [70, 0.6, -690], turn: [0, 2.7, 0], fast: 700, high: 30 },
    { mesh: 'mug_14', at: [-96, 4.6, -812], turn: [1.5, 1.9, 0.6], fast: 500, high: 10 },
    { page: 5, at: [44, 0.6, -905], turn: [0, 0.2, 0], fast: 700, high: 20 },
  ],
  /** Soil out of the pot: how much, and how far round it (cm). */
  soil: { grains: 110, at: [-156, 0.4, -132], wide: 44, light: 0.2 },
  /** Leaves are paler than what bake.py gives them, and the lamps shine through them. The pot is darker. */
  leaf: { ink: 0.6, light: 0.8, red: 0.36 },
  pot: 0.75,
  /** What lies on this floor is as dark and dirty as the floor. */
  bag: 0.3,
  /** Cloth that the door has caught in its edge. */
  caught: [{ mesh: 'cloth1_8', at: [-184, 42, 30], turn: [0.1, 0.15, 0.2], size: 0.66 }],
  /** His place of work, in the bay where he leans on the wall in 1c: until the ship is hit all lies on its shelf. */
  work: {
    to: 0,
    shelf: { at: [-252, 151, -1003], size: [27, 2.2, 96] },
    things: [
      { mesh: 'tablet_15', at: [-257, 163, -1002], turn: [0, 0, 1.92] },
      { mesh: 'mug_14', at: [-252, 156, -1036], turn: [0, 2.4, 0], size: 0.9 },
    ],
    /** Tools on the shelf: [place, length, thickness, turn]. */
    tools: [
      [[-246, 153.4, -986], 19, 1.1, 0.3],
      [[-245, 153.2, -1012], 15, 0.8, -0.5],
      [[-243, 153.6, -1020], 22, 1.4, 0.1],
    ],
    /** Strips of tape that somebody has written on: [y, z, length]. */
    notes: [
      [171.5, -958, 9],
      [171.8, -1019, 12],
      [230, -977, 8],
      [229.5, -1046, 10],
    ],
  },
};
const smooth = (x) => {
  const q = Math.min(1, Math.max(0, x));
  return q * q * (3 - 2 * q);
};
const chance = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** `k` is what look.js gives, `loose` the pieces of loose.bin, `printed` the skin of paper. Returns { group, play(t) }. */
export function remains({ THREE }, k, loose, printed) {
  const group = new THREE.Group();
  const work = new THREE.Group();
  const lie = new THREE.Group();
  group.add(work, lie);
  const lit = new Map();
  /** Paints the leaves of a plant and its pot anew. Returns how much more light a corner gets. */
  const leaves = (g) => {
    const from = g.attributes.paint;
    const paint = new THREE.BufferAttribute(new Float32Array(from.count * 4), 4);
    const leaf = [];
    for (let i = 0; i < from.count; i++) {
      const [r, gr, b, rough] = [from.getX(i), from.getY(i), from.getZ(i), from.getW(i)];
      leaf.push(gr > r);
      const s = leaf[i] ? TUNING.leaf.ink : TUNING.pot;
      // Under red lamps a leaf shows only by what is not green in it.
      paint.setXYZW(i, (leaf[i] ? r + (gr - r) * TUNING.leaf.red : r) * s, gr * s, b * s, rough);
    }
    g.setAttribute('paint', paint);
    return (i) => (leaf[i] ? TUNING.leaf.light : 1);
  };
  /** Paints a bag darker, and greyer towards its underside, where it was dragged through the dust. */
  const dirty = (g) => {
    const from = g.attributes.paint;
    const paint = new THREE.BufferAttribute(new Float32Array(from.count * 4), 4);
    for (let i = 0; i < from.count; i++) {
      const c = [from.getX(i), from.getY(i), from.getZ(i)];
      const grey = (c[0] + c[1] + c[2]) / 3;
      const dust = 0.3 + 0.3 * chance(i >> 4, 3);
      paint.setXYZW(i, ...c.map((v) => (v + (grey - v) * dust) * TUNING.bag), from.getW(i));
    }
    g.setAttribute('paint', paint);
    return () => 1;
  };
  /** A piece of loose.bin with the light of the hallway in place of the sun. */
  const piece = (name) => {
    if (lit.has(name)) return lit.get(name);
    const from = loose.geometries[name];
    const g = new THREE.BufferGeometry();
    for (const n of ['position', 'facing', 'paint']) g.setAttribute(n, from.attributes[n]);
    g.setIndex(from.index);
    const { glow } = from.attributes;
    const green = name.startsWith('plant')
      ? leaves(g)
      : name.startsWith('bag')
        ? dirty(g)
        : () => 1;
    const light = new Float32Array(glow.count * 4);
    // Corners that see little of the sky see little of the lamps.
    for (let i = 0; i < glow.count; i++) {
      const open = 0.35 + 0.65 * glow.getX(i);
      light.set(
        TUNING.light.map((v) => Math.sqrt(v) * open * green(i)),
        i * 4,
      );
    }
    g.setAttribute('glow', new THREE.BufferAttribute(light, 4));
    lit.set(name, g);
    return g;
  };
  const skin = k.hall(1, { turned: true });
  /** A printed page that lies on its back. */
  const page = (i) => k.solid(sheet({ THREE }, i).rotateX(-Math.PI / 2), 'paper', TUNING.light);
  const add = (g, into, at, turn = [0, 0, 0], size = 1, material = skin) => {
    const m = new THREE.Mesh(g, material);
    m.position.set(...at);
    m.rotation.set(...turn, 'YXZ');
    m.scale.setScalar(size);
    into.add(m);
    return m;
  };
  const things = TUNING.things.map((one) => ({
    ...one,
    m: one.page
      ? add(page(one.page), lie, one.at, one.turn, 1, printed)
      : add(piece(one.mesh), lie, one.at, one.turn),
  }));
  const caught = TUNING.caught.map((c) => ({
    ...c,
    m: add(piece(c.mesh), lie, c.at, c.turn, c.size),
  }));

  const { soil } = TUNING;
  const crumbs = new THREE.InstancedMesh(
    k.solid(
      new THREE.IcosahedronGeometry(1, 0),
      'soil',
      TUNING.light.map((v) => v * soil.light),
    ),
    k.hall(1, { moving: true }),
    soil.grains,
  );
  crumbs.frustumCulled = false;
  const o = new THREE.Object3D();
  for (let i = 0; i < soil.grains; i++) {
    const c = (n) => chance(i + 5, n);
    const [a, r] = [c(1) * 6.3, soil.wide * c(2) ** 1.6];
    o.position.set(soil.at[0] + r * Math.cos(a) * 1.3, soil.at[1], soil.at[2] + r * Math.sin(a));
    o.rotation.set(c(3) * 6, c(4) * 6, 0);
    const size = 0.5 + 3.6 * c(5) ** 3 * (1 - (0.6 * r) / soil.wide);
    o.scale.set(size * 1.5, size * 0.6, size);
    o.updateMatrix();
    crumbs.setMatrixAt(i, o.matrix);
  }
  lie.add(crumbs);

  // His place of work.
  {
    const { shelf, things: small, tools, notes } = TUNING.work;
    const solid = (g, paint) => k.solid(g, paint, TUNING.light);
    add(solid(new THREE.BoxGeometry(...shelf.size), 'frame'), work, shelf.at);
    const lip = [shelf.at[0] + shelf.size[0] / 2, shelf.at[1] + 1.4, shelf.at[2]];
    add(solid(new THREE.BoxGeometry(1.2, 3.6, shelf.size[2]), 'plate'), work, lip);
    for (const s of small) add(piece(s.mesh), work, s.at, s.turn, s.size);
    for (const [at, long, thick, turn] of tools) {
      const rod = new THREE.CylinderGeometry(thick * 0.55, thick * 0.55, long, 10).rotateX(
        Math.PI / 2,
      );
      add(solid(rod, 'steel'), work, at, [0, turn, 0]);
      const grip = new THREE.CylinderGeometry(thick, thick * 0.9, long * 0.42, 12).rotateX(
        Math.PI / 2,
      );
      add(solid(grip.translate(0, 0, long * 0.3), 'orange'), work, at, [0, turn, 0]);
    }
    for (const [y, z, long] of notes) {
      // Tape on the frame round the screens: the wall leans in above the height of a chest.
      const x = -(292 - (92 * (y - 150)) / 260) + 23;
      add(solid(new THREE.BoxGeometry(0.3, 2.6, long), 'paper'), work, [x, y, z], [0, 0, -0.34]);
      add(
        solid(new THREE.BoxGeometry(0.36, 0.35, long * 0.74), 'rubber'),
        work,
        [x + 0.05, y + 0.3, z],
        [0.03, 0, -0.34],
      );
    }
  }

  function play(t) {
    work.visible = t < TUNING.work.to;
    lie.visible = t > TUNING.from && t < TUNING.to;
    if (!lie.visible) return;
    const s = t - HARM.stops;
    const wind = Math.max(0, -s);
    const after = Math.max(0, s);
    for (const { m, at, turn, fast, high } of things) {
      // While the wind blows it is dragged and tumbles; then it drops, bounces once or twice, and slides to where it stays.
      const { y } = bounces(high, 30, after, { bounce: 0.32, floor: 0 });
      const slides = Math.min(90, fast * 0.16) * Math.exp(-after / 0.22);
      m.position.set(
        at[0],
        at[1] + y + 5 * wind * Math.abs(Math.sin(t * 9 + at[0])),
        at[2] - slides - fast * wind,
      );
      const left = (1 - smooth(after / 0.55)) * 0.7 + wind * fast * 0.012;
      m.rotation.set(turn[0] + left * 1.1, turn[1] + left * 0.4, turn[2] - left * 0.8);
    }
    crumbs.visible = after > 0.25;
    for (const { m } of caught) m.visible = s > -0.12;
  }
  return { group, play };
}
