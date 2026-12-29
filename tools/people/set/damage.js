import { CHANCE, chance as lives, RIBS } from './lit.js';
import { pages, sheet, sizeOf } from './sheets.js';

/**
 * What the hits do to the ship round him: sparks that bounce off the floor, steam from a joint, a cable that hangs down,
 * a buckled panel with fire behind it, smoke under the roof, dust from its seams, a panel of the roof that swings open,
 * and paper and scraps that fall when the wind stops. Everything is worked out from the second alone: nothing is stored
 * and nothing remembers the picture before. Centimetres and the set's own seconds, as in set.js.
 */
export const TUNING = {
  /** The first shot of the enemy hits the ship (s). The lamps go out bay by bay (lit.js), long before the laser. */
  struck: -60,
  /** The wind stops when his door is shut (s). */
  stops: 2.82,
  gravity: 981,
  floor: 1,
  /** The ship begins to come apart (s). */
  dying: 40,
  /**
   * Sparks: second, place, how many, which way most of them go (cm/s), how far they spread (cm/s), how long they burn (s).
   * 46 is 41.3 to 44.3, 49 and 50 are 43.05 to 48.65, 51 is 50.6 to 54.2.
   */
  bursts: [
    { t: -59.72, at: [58, 384, -1240], n: 70, way: [-60, -40, 60], wide: 170, burns: 0.8 },
    { t: 41.62, at: [168, 372, -700], n: 60, way: [-90, -40, -30], wide: 190, burns: 1.0 },
    { t: 42.52, at: [46, 172, -1002], n: 80, way: [40, 60, 0], wide: 210, burns: 0.9 },
    { t: 43.3, at: [-228, 236, -1420], n: 60, way: [150, 60, 60], wide: 180, burns: 0.9 },
    { t: 44.95, at: [120, 380, -2790], n: 80, way: [-40, -40, 0], wide: 200, burns: 1.3 },
    { t: 45.9, at: [112, 176, -2742], n: 60, way: [-60, 60, -40], wide: 190, burns: 1.0 },
    { t: 47.35, at: [-210, 330, -2700], n: 60, way: [120, -20, -20], wide: 170, burns: 1.1 },
    { t: 51.35, at: [234, 252, -4255], n: 80, way: [-170, 70, -60], wide: 170, burns: 1.0 },
    { t: 52.75, at: [228, 300, -4910], n: 80, way: [-150, 0, -60], wide: 190, burns: 1.1 },
  ],
  spark: { most: 330, bounce: 0.36, slides: 0.55, drag: 0.7, long: 0.022, thick: 0.75, light: 0.4 },
  /** Steam from a joint: place, way, how far it reaches (cm), from and to which second, how lit. */
  steam: [
    { at: [246, 212, -855], way: [-0.86, 0.12, -0.5], far: 300, from: 41, to: 60 },
    { at: [-246, 120, -2690], way: [0.9, 0.36, -0.25], far: 210, from: 43, to: 60 },
    { at: [246, 196, -4560], way: [-0.8, 0.3, -0.5], far: 170, from: 50, to: 60, dim: 0.6 },
    { at: [246, 226, -5140], way: [-0.8, -0.1, -0.6], far: 190, from: 50, to: 60, dim: 0.6 },
  ],
  /** `lifts`, `drifts`: how far it has risen, and gone along the hallway, when it is thin (cm). */
  jet: {
    ...{ puffs: 130, rate: 1.1, small: 11, big: 130, thick: 0.17, bright: 0.6 },
    ...{ lifts: 130, drifts: 110 },
  },
  /** Cables that came down: where they hang from, how long, how far the end swings (cm), and how fast (a second). */
  cables: [
    { at: [30, 402, -1000], long: 236, swings: 26, rate: 0.42, turn: 0.4, from: 40, to: 60 },
    { at: [20, 402, -520], long: 200, swings: 9, rate: 0.13, turn: 1.4, from: 1.4, to: 60 },
    { at: [118, 386, -2742], long: 215, swings: 20, rate: 0.46, turn: 2.2, from: 43, to: 60 },
    { at: [72, 390, -1246], long: 92, swings: 34, rate: 0.9, turn: 1, from: -59.86, to: -50 },
  ],
  /** Three strands to a cable: how much of its length each has, its thickness, and how far they stand apart. */
  strands: [
    [1, 1.5, 0],
    [0.86, 1.0, 2.6],
    [0.7, 0.8, -2.4],
  ],
  ring: { along: 26, round: 7 },
  /** Panels that the ship's twisting has torn off one edge: the wall (1 is his left when he runs away), height, place. */
  panels: [
    { side: 1, y: 290, z: -1273, from: 40 },
    { side: -1, y: 290, z: -2713, from: 43 },
    { side: 1, y: 196, z: -4393, from: 50 },
    { side: 1, y: 196, z: -4873, from: 50 },
  ],
  /** `lights`: how brightly the fire behind it lights the walls and him, `front`: how far before the wall that light stands, `ahead`: how far behind the runner the camera looks at the wall (cm). */
  panel: { wide: 104, high: 78, out: 34, fire: 5, lights: 0.34, front: 46, ahead: 215 },
  smoke: { every: 62, reach: 1500, y: 352, size: 230, thick: 0.17, drifts: 9 },
  /** The panel of the roof: its hinge, size, how long after the hit it comes loose (s), and how it swings. */
  hatch: { at: [66, 390, -1290], wide: 58, long: 96, after: 0.16, rate: 1.15, dies: 0.55 },
  dust: { grains: 210, clouds: 22, falls: 330, area: [380, 620], z: -980 },
  /** Sheets that the wind left in the air: how many, how fast they sink (cm/s), how far they sway, and where they are (z). */
  paper: { sheets: 19, sinks: 105, sways: 30, from: -24, deep: 215, still: 9, clear: [70, 150] },
  scraps: 46,
  motes: 46,
  soft: 520,
};
/** The shares of the tubes, the lamps, the turning lamps and the rest that reach a thing here, as bake.py finds them on the walls. */
const DIM = [0.2, 0.24, 0.1, 0.06];
/** The same for a panel that has burned. */
const SCORCHED = [0.3, 0.36, 0.15, 0.09];
const { floor: FLOOR, gravity: G } = TUNING;
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => {
  const q = clamp(x);
  return q * q * (3 - 2 * q);
};
/** The same number for the same thing every time. */
const chance = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** How high something is `s` seconds after it was at `y` with speed `v`, and how fast: it bounces off the floor. */
export function bounces(y, v, s, { bounce, floor = FLOOR }) {
  let [h, up, left, hits] = [Math.max(0, y - floor), v, s, 0];
  while (hits < 5) {
    const lands = (up + Math.sqrt(up * up + 2 * G * h)) / G;
    if (left < lands)
      return { y: floor + h + up * left - (G / 2) * left * left, hits, since: left };
    left -= lands;
    up = (G * lands - up) * bounce;
    h = 0;
    hits++;
  }
  return { y: floor, hits, since: left };
}

/** How large a flying sheet is drawn, 0 to 1, by how far it is from the lens (cm). */
export function clears(far) {
  const [none, whole] = TUNING.paper.clear;
  return clamp((far - none) / (whole - none));
}

/** `k` is what look.js gives. Returns { group, play(t, eye), flash(t) }. */
export function damage(gfx, k) {
  const { THREE } = gfx;
  const { u } = k;
  const group = new THREE.Group();
  const add = (geometry, material, into = group) => {
    const m = new THREE.Mesh(geometry, material);
    m.frustumCulled = false;
    into.add(m);
    return m;
  };
  const skin = k.hall(1);
  const loose = k.hall(1, { moving: true });
  const print = pages(gfx);
  const printed = k.hall(1, { moving: true, print });
  printed.side = THREE.DoubleSide;
  const o = new THREE.Object3D();
  const [p, q, to, up, out] = Array.from({ length: 5 }, () => new THREE.Vector3());

  /** The light that hangs in the air of the hallway at `z`: its tubes, its lamps, and what burns. */
  const air = [0, 0, 0];
  const glow = (x, y, z) => {
    const bay = Math.floor((z - 47) / 240);
    const on = u.hit.value > 0 && u.hit.value < 1.6 ? k.dark(bay, u.hit.value) : 1;
    const lit = lives(bay, CHANCE.lamp) >= u.dead.value && bay * 240 >= u.black.value;
    const burns = lit ? on : 0.07 * on;
    const h = lives(bay, CHANCE.tube);
    const rib = RIBS.find(([least]) => h < least)[1] * (1 - u.calm.value) + u.calm.value;
    const d2 =
      (u.burstAt.value.x - x) ** 2 + (u.burstAt.value.y - y) ** 2 + (u.burstAt.value.z - z) ** 2;
    const near = 40000 / (d2 + 9000);
    for (const [i, c] of ['r', 'g', 'b'].entries())
      air[i] =
        (u.strip.value[c] * (0.12 + 0.3 * rib) + u.lamp.value[c] * 0.55) * burns +
        u.burst.value[c] * near * 0.45 +
        0.004;
    return air;
  };

  // Soft things: steam, smoke, dust.
  const soft = k.puffs(TUNING.soft, false);
  const hot = k.puffs(TUNING.spark.most, true);
  soft.mesh.renderOrder = 4;
  group.add(soft.mesh, hot.mesh);
  let used = 0;
  const puff = (eye, x, y, z, size, turn, thick, bright = 1, high = size) => {
    p.set(x, y, z);
    const near = clamp((p.distanceTo(eye) - 60) / 190);
    if (used >= TUNING.soft || thick * near < 0.003) return;
    const [r, g, b] = glow(x, y, z);
    o.position.copy(p);
    o.lookAt(eye);
    o.rotateZ(turn);
    o.scale.set(size, high, 1);
    o.updateMatrix();
    soft.mesh.setMatrixAt(used, o.matrix);
    soft.tint.setXYZW(used++, r * bright, g * bright, b * bright, thick * near);
  };

  function steams(t, eye) {
    const { puffs, rate, small, big, thick, bright, lifts, drifts } = TUNING.jet;
    TUNING.steam.forEach(({ at, way, far, from, to: till, dim = 1 }, j) => {
      if (t < from || t > till || Math.abs(at[2] - eye.z) > 1900) return;
      for (let i = 0; i < puffs; i++) {
        const c = (n) => chance(i + j * 100 + 7, n);
        const s = (t * rate * (0.85 + 0.3 * c(1)) + i / puffs + c(2) * 0.1) % 1;
        // It comes in pushes, shoots out, slows down in the air, rises and drifts away under the ceiling.
        const born = t - s / rate;
        const push = 0.5 + 0.3 * Math.sin(born * 9.7 + j * 2) + 0.2 * Math.sin(born * 23.1 + j);
        const gone = far * (1 - Math.exp(-3.2 * s));
        const wide = gone * 0.17;
        const [a, b, e] = [c(3) - 0.5, c(4) - 0.5, c(5) - 0.5];
        puff(
          eye,
          at[0] + way[0] * gone + a * wide,
          at[1] + way[1] * gone + b * wide * 1.4 + lifts * s * s,
          at[2] + way[2] * gone + e * wide - drifts * s * s,
          small + (big - small) * s ** 0.8 * (0.7 + 0.6 * c(6)),
          c(7) * 6 + s,
          thick * push * (1 - s) ** 1.7 * smooth(s * 6),
          bright * dim,
        );
      }
    });
  }
  function smokes(t, eye) {
    const { every, reach, y, size, thick, drifts } = TUNING.smoke;
    const much = thick * (t < 46 ? 0.55 + 0.45 * smooth((t - 41) / 4) : 1);
    const j0 = Math.floor((eye.z - reach) / every);
    for (let j = j0; j < j0 + (2 * reach) / every; j++) {
      const c = (n) => chance(j, n);
      const z = (j + c(1)) * every;
      const side = Math.min(1, (reach - Math.abs(z - eye.z)) / 300);
      puff(
        eye,
        (c(2) - 0.5) * 330 + drifts * Math.sin(t * 0.3 + c(3) * 6),
        y - 26 * c(4) + 6 * Math.sin(t * 0.5 + c(5) * 6),
        z + drifts * t * (c(6) - 0.3),
        size * (0.7 + 0.7 * c(7)),
        (c(8) - 0.5) * 0.7,
        much * (0.5 + 0.8 * c(9)) * side,
        0.62,
        size * (0.26 + 0.16 * c(10)),
      );
    }
  }
  /** Dust from the seams of the roof after the first hit: grains that fall, and clouds that hang after them. */
  function dusts(s, eye) {
    const { grains, clouds, falls, area, z } = TUNING.dust;
    for (let i = 0; i < grains + clouds; i++) {
      const c = (n) => chance(i + 71, n);
      const cloud = i >= grains;
      // Out of a few seams, not from everywhere.
      const seam = Math.floor(c(1) * 5);
      const x = (chance(seam, 21) - 0.5) * area[0] + (c(2) - 0.5) * 46;
      const along = z + (chance(seam, 22) - 0.5) * area[1] + (c(3) - 0.5) * 120;
      const own = s - 0.03 - 0.5 * c(4) ** 1.5;
      if (own <= 0) continue;
      const drop = cloud
        ? 90 * own * (0.5 + c(5))
        : falls * (own + 0.35 * (Math.exp(-own / 0.35) - 1)) * (0.6 + 0.9 * c(5));
      const y = 386 - drop;
      if (y < 4) continue;
      const size = cloud ? 34 + 95 * smooth(own) * (0.6 + 0.6 * c(6)) : 0.6 + 1.9 * c(6) ** 3;
      const way = (c(7) - 0.5) * 40 * own;
      puff(
        ...[eye, x + way, y, along, size, c(8) * 6],
        cloud ? 0.24 * smooth(own * 6) : 0.8,
        cloud ? 0.7 : 0.42,
        cloud ? size * 1.5 : size * (1.3 + 2.2 * own),
      );
    }
  }

  /** Dust that hangs in the air behind him while he stands at the window. */
  function motes(t, eye) {
    for (let i = 0; i < TUNING.motes; i++) {
      const c = (n) => chance(i + 951, n);
      puff(
        ...[
          eye,
          (c(1) - 0.5) * 380 + 9 * Math.sin(t * 0.21 + i),
          40 + ((c(2) * 300 - t * 3.2 * c(3) + 900) % 300),
        ],
        ...[-60 - 420 * c(4) + 7 * Math.sin(t * 0.17 + i * 2), 0.5 + 0.9 * c(5) ** 2, 0, 0.6, 2.4],
      );
    }
  }

  function sparks(t, eye) {
    const { most, bounce, slides, drag, long, thick } = TUNING.spark;
    let n = 0;
    const lift = u.calm.value ? 0.6 : 1;
    TUNING.bursts.forEach((b, j) => {
      const since = t - b.t;
      if (since < 0 || since > b.burns * 1.9 || Math.abs(b.at[2] - eye.z) > 2500) return;
      for (let i = 0; i < b.n && n < most; i++) {
        const c = (m) => chance(i + j * 97 + 3, m);
        const s = since - 0.14 * c(1) ** 2;
        const life = b.burns * (0.35 + 1.3 * c(2) ** 1.6);
        if (s <= 0 || s >= life) continue;
        const fast = 0.35 + 1.1 * c(3) ** 2;
        const [vx, vy, vz] = [4, 5, 6].map(
          (m, a) => b.way[a] * fast + (c(m) - 0.5) * 2 * b.wide * fast,
        );
        const place = (w, into) => {
          const h = bounces(b.at[1], vy, Math.max(0, w), { bounce: bounce * (0.6 + 0.8 * c(7)) });
          // The air and every bounce take some of its way.
          const gone = ((1 - Math.exp(-drag * w)) / drag) * slides ** (h.hits * 0.5);
          return into.set(b.at[0] + vx * gone, h.y, b.at[2] + vz * gone);
        };
        place(s, p);
        place(s - long, q);
        const heat = 1 - s / life;
        line(hot.mesh, n, p, q, eye, thick * (0.7 + 0.7 * c(8)));
        hot.tint.setXYZW(
          n++,
          11 * lift,
          (1.7 + 4 * heat) * lift,
          (0.4 + 2.6 * heat * heat) * lift,
          clamp(heat * 2.2),
        );
      }
    });
    hot.mesh.count = n;
    hot.mesh.visible = n > 0;
    if (n) hot.mesh.instanceMatrix.needsUpdate = hot.tint.needsUpdate = true;
  }
  /** Instance `i` drawn long from `a` to `b`, its face to the camera, `wide` cm thick. */
  function line(mesh, i, a, b, eye, wide) {
    to.copy(b).sub(a);
    const far = Math.max(0.6, to.length());
    if (to.lengthSq() < 1e-6) to.set(0, 1, 0);
    to.normalize();
    a.add(b).multiplyScalar(0.5);
    out.copy(eye).sub(a);
    // Never thinner than a dot of the picture.
    const width = Math.max(wide, out.length() * 0.0011);
    up.copy(out).cross(to).normalize();
    out.copy(to).cross(up);
    o.matrix.makeBasis(to.multiplyScalar(far), up.multiplyScalar(width), out);
    o.matrix.setPosition(a);
    mesh.setMatrixAt(i, o.matrix);
  }

  // Cables.
  const { along, round } = TUNING.ring;
  const cables = TUNING.cables.map((cable) => {
    const strands = TUNING.strands.map(([share, thick, apart], n) => {
      const g = new THREE.CylinderGeometry(1, 1, 1, round, along, true);
      return {
        ...{ share, thick, apart, n, g },
        mesh: add(k.solid(g, ['rubber', 'orange', 'frame'][n], DIM), skin),
      };
    });
    return { ...cable, strands };
  });
  const middle = (cable, { share, apart, n }, s, t, into) => {
    const { at, long, swings, rate, turn } = cable;
    const w = 2 * Math.PI * rate;
    const l = s * share;
    // The lower end comes after the upper one, and an old bend stays in it.
    const swing = swings * l ** 1.4;
    const x = swing * Math.sin(w * t - 1.1 * l + turn) + 7 * l * Math.sin(5.2 * l + turn + n);
    const z =
      swing * 0.55 * Math.sin(w * 0.83 * t - 0.9 * l + turn * 2) +
      6 * l * Math.cos(4.1 * l + n * 2);
    const a = l * 5 + n * 2.1;
    return into.set(
      at[0] + x + apart * Math.cos(a),
      at[1] - long * l * (1 - 0.0006 * swings),
      at[2] + z + apart * Math.sin(a),
    );
  };
  function hangs(t, eye) {
    for (const cable of cables) {
      const on = t > cable.from && t < cable.to && Math.abs(cable.at[2] - eye.z) < 2200;
      for (const strand of cable.strands) {
        const { mesh, g, thick } = strand;
        mesh.visible = on;
        if (!on) continue;
        const at = g.attributes.position;
        const facing = g.attributes.facing;
        for (let i = 0; i <= along; i++) {
          middle(cable, strand, i / along, t, p);
          middle(cable, strand, i / along + 0.02, t, q);
          to.copy(q).sub(p).normalize();
          up.set(0, 0, 1).cross(to).normalize();
          out.copy(to).cross(up);
          for (let j = 0; j <= round; j++) {
            const a = (2 * Math.PI * j) / round;
            const ca = Math.sin(a);
            const sa = Math.cos(a);
            const m = i * (round + 1) + j;
            // No list for each point: what is left behind has to be cleared away while the film runs.
            const x = up.x * ca + out.x * sa;
            const y = up.y * ca + out.y * sa;
            const z = up.z * ca + out.z * sa;
            at.setXYZ(m, p.x + x * thick, p.y + y * thick, p.z + z * thick);
            facing.setXYZ(m, x, y, z);
          }
        }
        at.needsUpdate = facing.needsUpdate = true;
      }
    }
  }

  // Panels that came off the wall on one side, with fire behind them.
  const fire = gfx.T.uniform(0);
  const burning = k.plain(k.flames(fire), { side: THREE.DoubleSide });
  const panels = TUNING.panels.map(({ side, y, z, from }, n) => {
    const { wide, high, out: far } = TUNING.panel;
    const box = new THREE.Group();
    // Its own space: x along the hallway, y up, z into the hallway.
    const g = new THREE.BoxGeometry(wide, high, 1.6, 9, 7, 1);
    const at = g.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const [a, b] = [at.getX(i) / wide + 0.5, at.getY(i) / high + 0.5];
      // The edge that came off is the one that a runner on his way to the hangar has behind him.
      const off = side > 0 ? 1 - a : a;
      const lift = smooth((off * 0.95 + (1 - b) * 0.5 - 0.3) / 1.1) ** 1.3;
      // Folds, sharp as sheet metal has them.
      const fold = Math.abs(off - 0.3 - 0.35 * b) * 16 + Math.abs(b - 0.62 + 0.3 * off) * 13 - 9;
      const dent = Math.sin(a * 11 + n) * Math.sin(b * 8 + n * 2) * 1.6 + fold;
      const way = side > 0 ? 1 : -1;
      const jag = chance(Math.round(a * 9) * 11 + Math.round(b * 7), n + 3) * 2 - 1;
      at.setXYZ(
        i,
        at.getX(i) + way * far * 0.45 * lift,
        at.getY(i) + far * 0.3 * lift,
        at.getZ(i) + 1 + far * lift + Math.max(0, dent) * (0.25 + 0.75 * lift) + 3 * lift * jag,
      );
    }
    g.computeVertexNormals();
    // `facing` is read in the space of the world.
    const slope = y > 150 ? 0.34 : -0.38;
    const turn = new THREE.Matrix4()
      .makeRotationY((-side * Math.PI) / 2)
      .multiply(new THREE.Matrix4().makeRotationX(slope));
    const foot = side * (292 - (92 * (y - 150)) / 260 - (y > 230 ? 4 : 9));
    turn.setPosition(foot, y, z);
    g.applyMatrix4(turn);
    add(k.solid(g, 'soot', SCORCHED), loose, box);
    const crack = new THREE.PlaneGeometry(wide - 5, high - 5).applyMatrix4(turn);
    add(crack, burning, box);
    group.add(box);
    return { ...{ box, side, y, z, from, foot }, n };
  });
  function buckled(t, eye) {
    const flicker =
      0.62 + 0.24 * Math.sin(t * 17) * Math.sin(t * 7.3) + 0.14 * Math.sin(t * 31 + 1);
    fire.value = TUNING.panel.fire * flicker;
    for (const { box, side, y, z, from, foot, n } of panels) {
      box.visible = t > from && Math.abs(z - eye.z) < 2300;
      if (!box.visible) continue;
      // Smoke comes out of the gap, lit from behind.
      for (let i = 0; i < 9; i++) {
        const c = (m) => chance(i + n * 40 + 400, m);
        const s = (t * 0.55 + i / 9 + c(1) * 0.1) % 1;
        puff(
          eye,
          ...[foot - side * (18 + 34 * s), y - 26 + 92 * s, z - side * 30 + (c(2) - 0.5) * 34],
          26 + 60 * s,
          c(3) * 6 + s,
          0.3 * (1 - s) * smooth(s * 8),
          0.2 + 1.5 * flicker * (1 - s) ** 4,
        );
      }
    }
  }

  // The panel of the roof that swings open, and the hole behind it.
  const hatch = new THREE.Group();
  {
    const { wide, long } = TUNING.hatch;
    const flat = new THREE.BoxGeometry(wide, 2.6, long).translate(0, 0, long / 2);
    add(k.solid(flat, 'frame', DIM), loose, hatch);
    for (const x of [-0.3, 0.3])
      add(
        k.solid(
          new THREE.BoxGeometry(5, 4, long * 0.9).translate(x * wide, 3, long / 2),
          'frame',
          DIM,
        ),
        loose,
        hatch,
      );
    hatch.position.set(...TUNING.hatch.at);
    group.add(hatch);
  }
  const hole = add(
    new THREE.PlaneGeometry(TUNING.hatch.wide - 2, TUNING.hatch.long - 2)
      .rotateX(Math.PI / 2)
      .translate(
        TUNING.hatch.at[0],
        TUNING.hatch.at[1] + 0.8,
        TUNING.hatch.at[2] + TUNING.hatch.long / 2,
      ),
    k.plain(gfx.T.vec3(0.0015), { side: THREE.DoubleSide }),
  );
  function opens(s) {
    const { after, rate, dies } = TUNING.hatch;
    hatch.visible = hole.visible = s > -1 && s < 6;
    const w = Math.max(0, s - after);
    // It falls and rocks about where it hangs.
    const rock = Math.exp(-w / dies) * Math.cos(2 * Math.PI * rate * w);
    hatch.rotation.x = (Math.PI / 2) * 0.96 * (1 - rock);
    hatch.rotation.z = 0.07 * smooth(w * 5);
  }

  // Paper and scraps that the wind carried to the door.
  const sheets = Array.from({ length: TUNING.paper.sheets }, (_, i) => {
    // The one that hangs on the door is a whole page.
    const size = i ? sizeOf(i) : [18, 25.5];
    const g = sheet(gfx, i, size);
    const at = g.attributes.position;
    const mesh = add(k.solid(g, 'paper', DIM), printed);
    return { mesh, at, size, flat: Float32Array.from(at.array) };
  });
  const bits = new THREE.InstancedMesh(
    k.solid(new THREE.IcosahedronGeometry(1, 0), 'plate', DIM),
    loose,
    TUNING.scraps,
  );
  bits.frustumCulled = false;
  group.add(bits);
  /** The second that the paper and the scraps are at now. */
  let last = null;
  /** Where the door is for paper that hangs on it (cm). */
  const DOOR = 45.4;
  function drops(t, eye) {
    const { sinks, sways, from, deep, still } = TUNING.paper;
    // Once all of it lies there is nothing left to work out.
    const s = Math.min(still, t - TUNING.stops);
    const on = s > -1.4 && t < 60;
    if (on && s === last) return;
    last = on ? s : null;
    bits.visible = on;
    sheets.forEach(({ mesh, at, flat, size }, i) => {
      mesh.visible = on;
      if (!on) return;
      const c = (n) => chance(i + 611, n);
      const free = i > 0;
      const wind = Math.max(0, -s);
      let bend = 0;
      if (!free && s > -0.02) {
        // This one is pressed against the door, then slides down it, sticks for a moment and goes on.
        const down =
          140.5 * (1 - Math.exp(-((Math.max(0, s - 0.28) / 1.5) ** 2))) +
          3 * Math.sin(Math.max(0, s) * 5) * Math.exp(-s);
        const y = Math.max(15.5, 156 - down);
        mesh.position.set(-46 - 5 * smooth(s / 2), y, DOOR - 0.5);
        mesh.rotation.set(0, Math.PI, 0.22 + 0.34 * smooth(s / 1.8));
        bend = 0.9;
      } else {
        const x0 = free ? (c(1) - 0.5) * 340 : -46;
        const y0 = free ? 60 + 210 * c(2) : 156;
        const z0 = free ? from - deep * c(3) : DOOR - 6;
        // It sails on a little, and then only sinks, from side to side.
        const sails = 60 * (1 - Math.exp(-Math.max(0, s) / 0.16));
        const speed = sinks * (0.75 + 0.6 * c(4));
        const fall = Math.max(0, s - 0.05);
        const sunk = speed * (fall - 0.18 * (1 - Math.exp(-fall / 0.18)));
        const lands = (y0 - 1) / speed + 0.18;
        const air2 = smooth((lands - fall) / 0.28);
        const w = Math.min(fall, lands) * (4.4 + 1.6 * c(5)) + c(6) * 6;
        const x = x0 + sways * Math.sin(w) * smooth(fall * 2) * (0.5 + c(7));
        mesh.position.set(
          x + wind * 160 * (c(8) - 0.5),
          Math.max(0.6 + i * 0.06, y0 - sunk) + 26 * wind * Math.sin(t * 9 + i),
          Math.min(DOOR - 8, z0 + sails - wind * (900 + 500 * c(9)) + sways * 0.4 * Math.cos(w)),
        );
        const flutter = smooth(wind * 6);
        mesh.rotation.set(
          -Math.PI / 2 + air2 * (0.75 * Math.cos(w) + flutter * 1.4 * Math.sin(t * 23 + i)),
          air2 * (0.5 * Math.sin(w * 0.9 + 1) + flutter * Math.sin(t * 17 + i * 2)),
          c(10) * 6 + 0.8 * Math.min(fall, lands) * (c(11) - 0.5),
        );
        bend = air2 * (3 + 3 * Math.sin(w * 1.7 + i)) + 0.5;
      }
      // What the wind blows past the lens never covers the picture.
      const away = s < still ? clears(mesh.position.distanceTo(eye)) : 1;
      mesh.visible = away > 0;
      mesh.scale.setScalar(Math.max(0.01, away));
      const [w, h] = size;
      for (let j = 0; j < at.count; j++) {
        const [a, b] = [flat[j * 3] / w, flat[j * 3 + 1] / h];
        // One old crease, and a curl of the air. On the floor and on the door the corners stand up a little.
        at.setZ(
          j,
          flat[j * 3 + 2] +
            bend * ((a + b * 0.4) ** 2 * 4 - 0.4) +
            0.25 * Math.abs(a) +
            1.6 * clamp(a + b - 0.6),
        );
      }
      at.needsUpdate = true;
    });
    if (!on) return;
    for (let i = 0; i < bits.count; i++) {
      const c = (n) => chance(i + 811, n);
      const wind = Math.max(0, -s);
      const fall = Math.max(0, s - 0.03 * c(9));
      const y0 = 25 + 280 * c(2);
      const { y, hits } = bounces(y0, 60 * c(3), fall, { bounce: 0.3, floor: 0.6 });
      const sails = (90 + 260 * c(4)) * Math.min(fall, 0.5) * 0.6 ** hits;
      const rolls = Math.min(fall, 1.1);
      o.position.set(
        (c(1) - 0.5) * 380 + 40 * (c(5) - 0.5) * rolls,
        y + 14 * wind * Math.sin(t * 13 + i),
        Math.min(DOOR - 4, -10 - 400 * c(6) + sails - wind * (1000 + 700 * c(7))),
      );
      o.rotation.set(
        c(8) * 6 + 9 * (rolls - wind) * c(10),
        c(11) * 6,
        7 * (rolls - wind) * (c(12) - 0.5),
      );
      const size = 0.35 + 2.3 * c(13) ** 3;
      o.scale.set(size * (0.7 + c(14)), size * 0.5, size * (0.7 + 1.6 * c(15)));
      o.updateMatrix();
      bits.setMatrixAt(i, o.matrix);
    }
    bits.instanceMatrix.needsUpdate = true;
  }

  /** Everything at second `t`, seen from `eye`. The lights of look.js have to be set first. */
  function play(t, eye) {
    const s = t - TUNING.struck;
    const hit = s > 0 && s < 5;
    const dying = t > TUNING.dying && t < 60;
    used = 0;
    opens(s);
    if (hit) dusts(s, eye);
    if (dying) {
      smokes(t, eye);
      steams(t, eye);
    }
    if (t > 28 && t < TUNING.dying) motes(t, eye);
    buckled(t, eye);
    hangs(t, eye);
    sparks(t, eye);
    drops(t, eye);
    soft.mesh.count = used;
    soft.mesh.visible = used > 0;
    if (used) soft.mesh.instanceMatrix.needsUpdate = soft.tint.needsUpdate = true;
  }
  /** The brightest burst of sparks at `t`, or the nearest fire, for the walls and for him: { at, much }, or null. */
  function flash(t, eye) {
    let best = null;
    for (const b of TUNING.bursts) {
      const s = t - b.t;
      if (s < 0 || s > 0.7) continue;
      const much = TUNING.spark.light * Math.exp(-s / 0.13) * (0.7 + 0.3 * Math.sin(s * 90));
      if (!best || much > best.much) best = { at: b.at, much };
    }
    for (const { side, y, z, from, foot } of eye ? panels : []) {
      const { lights, front, ahead } = TUNING.panel;
      // Two fires never change places while either is seen to shine.
      const near = 1 - smooth((Math.abs(z - eye.z - ahead) - 150) / 90);
      if (t < from || near <= 0) continue;
      const much =
        lights *
        near *
        (0.62 + 0.24 * Math.sin(t * 17) * Math.sin(t * 7.3) + 0.14 * Math.sin(t * 31 + 1));
      if (!best || much > best.much) best = { at: [foot - side * front, y - 8, z], much };
    }
    return best;
  }
  return { group, play, flash, printed };
}
