/**
 * The rest of the crew: the man's own body and uniform again, with other bones, under an emergency hood that hides the
 * face. Nobody here needs a face of their own. They cost little: the cloth is taken once and only the bones move.
 */
const TUNING = {
  /** The moments of the man's own run whose movement the others borrow (s): away from the door, at full speed. */
  run: { from: 47.5, to: 62 },
  /** The moment whose folds everybody's cloth has for good (s). */
  folds: { run: 50.4 },
  hood: { back: '#8a4a22', rim: '#20242b', glass: '#05080b', tint: [0.11, 0.15, 0.17] },
  /** Seen from the red hallway, those out in the hall keep this share of its light: they aren't in it (r, g, b). */
  apart: [0.3, 0.8, 1.1],
  /** Hands and wrists: thin gloves. */
  glove: '#1b1d22',
  hem: 141.5,
  crown: 180.5,
  blood: { wet: [0.3, 0.008, 0.007], stain: [0.07, 0.003, 0.003], drops: 150 },
  suit: {
    cloth: '#8d9094',
    dark: '#33363c',
    mark: '#c4641e',
    lift: 1.5,
    helmet: 17,
    visor: '#0b0d10',
  },
  /** The drop that bursts on the face plate: when, how long it flies, how fast it spreads (s), and where (rest, cm). */
  splat: { at: 22.75, flies: 3.2, spreads: 0.5, on: [3.5, 167.5], wide: 7.5 },
};

/** Wounds in the rest pose: the middle, which way they run, half their length and width (cm). */
const WOUNDS = {
  arm: { at: [27.5, 134, 2.5], way: [0.6, -0.76, 0.1], long: 10, wide: 2.3 },
  chest: { at: [6, 127, 12], way: [0.75, -0.62, 0.1], long: 12, wide: 1.9 },
};

/**
 * Who is there from second `on` to `off`. `run`: passes `z` at second `t` on the line `x`, away from the door, `late`
 * seconds into the borrowed run. `rest`: stays, in a pose of POSES, turned by `turn`. `floats`: has no weight, is at
 * `at` at second 20, and from there drifts and turns by so much a second. `tall` scales.
 */
const WHO = [
  // The crowd that he runs against.
  { run: { x: -122, z: -260, t: 1.0 }, on: 0, off: 3.0, late: 3.2, tall: 0.97 },
  { run: { x: 128, z: -420, t: 1.55 }, on: 0, off: 3.0, late: 4.9, tall: 1.02, hood: '#77704a' },
  { run: { x: -60, z: -120, t: 1.2 }, on: 0, off: 3.0, late: 5.6, tall: 0.94 },
  { run: { x: 96, z: -160, t: 0.9 }, on: 0, off: 3.0, late: 3.9, tall: 1 },
  { run: { x: -150, z: -30, t: 1.5 }, on: 0, off: 3.4, late: 6.2, tall: 1.03 },
  { run: { x: -138, z: -190, t: 3.55 }, on: 2.9, off: 7, late: 6.1, tall: 0.95 },
  // Behind him, while he is at the door.
  { run: { x: -70, z: -520, t: 14.6 }, on: 12, off: 21, late: 4, tall: 1 },
  { run: { x: 40, z: -700, t: 15.4 }, on: 12, off: 21, late: 5.2, tall: 0.96 },
  { run: { x: 60, z: -900, t: 27.4 }, on: 24.5, off: 34, late: 5.3, tall: 0.98, hood: '#77704a' },
  { rest: 'hurt', x: 176, z: -505, turn: -1.35, on: 3, off: 67.4, tall: 0.99, wound: 'arm' },
  { rest: 'medic', x: 108, z: -556, turn: 0.95, on: 3, off: 67.4, tall: 0.96, hood: '#9a9f9d' },
  // The last ones, on his way to the ship.
  { run: { x: -112, z: -700, t: 45.9 }, on: 44, off: 60, late: 2.5, tall: 1.01 },
  { run: { x: 118, z: -900, t: 46.4 }, on: 44, off: 60, late: 3.3, tall: 0.95 },
  // In the open hall, where nothing has any weight.
  {
    floats: {
      at: [-385, 226, 612],
      drift: [3.2, 1.1, 1.5],
      turn: [0.5, 2.5, 0.5],
      spin: [0.03, 0.045, 0.02],
    },
    ...{ rest: 'adrift', on: 3.02, off: 47, tall: 1, wound: 'chest' },
  },
  {
    floats: {
      at: [-190, 232, 700],
      drift: [-1.6, 0.3, -1.2],
      turn: [0.15, -2.2, 0.1],
      spin: [0, 0.01, 0.006],
    },
    ...{ rest: 'reach', on: 5.05, off: 47, tall: 1.02, suit: true },
  },
  {
    floats: {
      at: [-760, 420, 820],
      drift: [-7, 3, -2],
      turn: [1.2, 0.4, 2.2],
      spin: [0.1, 0.06, 0.04],
    },
    ...{ rest: 'adrift', on: 3.02, off: 47, tall: 0.97 },
  },
  {
    floats: {
      at: [640, -160, 560],
      drift: [5, -4, 2],
      turn: [-0.8, 1.4, 0.7],
      spin: [-0.07, 0.05, 0.09],
    },
    ...{ rest: 'adrift', on: 3.02, off: 47, tall: 1.02 },
  },
];

/** Changes to a clip of Human Lab, in its own names (radians). `l` and `r` stand for the two sides. */
export const POSES = {
  // On the floor with their back to the wall, one knee up, a hand pressed to the side.
  hurt: {
    clip: 'sit',
    frame: 93,
    high: 0,
    set: {
      ...{ root_ty: -7.9, root_tz: 0, root_rx: -0.36, spine_bend0: 0.3, spine_bend1: 0.3 },
      ...{ neck_bend: 0.15, head_bend: 0.25, neck_lean: 0.2, head_lean: 0.15 },
      ...{ l_upleg_rz: -1.95, l_knee_bend: 1.5, l_foot_bend: 0.1 },
      ...{ r_upleg_rz: -1.25, r_upleg_ry: -0.25, r_knee_bend: 0.2, r_foot_bend: -0.1 },
      ...{ r_elbow_bend: 1.75, r_uparm_twist: 1.1, l_uparm_twist: 0.4, l_uparm_ry: -0.6 },
      ...{ l_uparm_rz: -0.3, l_elbow_bend: 0.3 },
    },
  },
  medic: { clip: 'pickup', frame: 52, high: 0, set: {} },
  // Limp, as in water: arms and legs a little bent and away from the body.
  adrift: {
    clip: 'sit',
    frame: 93,
    high: 0,
    set: {
      ...{
        root_ty: 0,
        root_tz: 0,
        root_rx: 0.1,
        spine_bend0: 0.25,
        spine_bend1: 0.2,
        spine_lean0: 0.12,
      },
      ...{ neck_bend: 0.1, head_bend: 0.3, head_lean: 0.25, neck_lean: 0.1 },
      ...{ l_upleg_rz: -0.75, l_knee_bend: 1.1, l_foot_bend: 0.5 },
      ...{ r_upleg_rz: -0.35, r_upleg_ry: 0.1, r_knee_bend: 0.7, r_foot_bend: 0.5 },
      ...{ l_uparm_twist: 0.9, l_uparm_rz: 0.55, l_uparm_ry: 0.1, l_elbow_bend: 0.7 },
      ...{ r_uparm_twist: 0.7, r_uparm_rz: 0.2, r_uparm_ry: 0.25, r_elbow_bend: 1.0 },
    },
  },
  // Weightless too, but awake: one arm out for whoever floats before them.
  reach: {
    clip: 'sit',
    frame: 93,
    high: 0,
    set: {
      ...{ root_ty: 0, root_tz: 0, root_rx: 0.15, spine_bend0: 0.15, spine_bend1: 0.1 },
      ...{ neck_bend: -0.1, head_bend: -0.1 },
      ...{ l_upleg_rz: -0.5, l_knee_bend: 0.9, l_foot_bend: 0.4 },
      ...{ r_upleg_rz: -0.2, r_upleg_ry: 0.1, r_knee_bend: 0.6, r_foot_bend: 0.4 },
      ...{ l_uparm_rz: 1.1, l_elbow_bend: 0.35, r_elbow_bend: 0.9 },
    },
  },
};

export function crew(gfx, human, path, settle) {
  const { THREE, T, BoneTexture, skinNode } = gfx;
  const { garments, motion } = human;
  // Bones of their own to work with, so that his stay as he left them.
  const rig = new human.rig.constructor(human.rig.d);
  const group = new THREE.Group();
  const head = rig.J.c_head;
  const chest = rig.J.c_spine3;

  /** The cloth as it lies while he runs, in the rest pose. It is shared by all. */
  const still = (part) => {
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(part.geo.attributes))
      g.setAttribute(
        name,
        name === 'position' || name === 'normal'
          ? new THREE.BufferAttribute(a.array.slice(), 3)
          : a,
      );
    g.setIndex(part.geo.index);
    return g;
  };
  settle(TUNING.folds.run);
  const { top, bottom, feet } = garments;
  const parts = [top, bottom, feet].map((p) => ({ geo: still(p), item: p.def, d: p.m.d }));
  const hands = still(human.armPart);
  const [hood, glass] = hoodOf(THREE, head, chest);

  const plain = (bones, colour, rough, more = {}) => {
    const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, ...more });
    m.positionNode = skinNode(bones);
    m.colorNode = T.vec4(T.vec3(...new THREE.Color(colour).toArray()), 1);
    m.roughnessNode = T.float(rough);
    return m;
  };
  const cloth = (bones, colour) => {
    const m = plain(bones, colour, 0.72);
    const at = T.attribute('rest', 'vec3').toVarying();
    const weave = T.texture(human.X.denim, at.xy.add(at.zz.mul(0.7)).div(1.6)).b;
    const base = T.vec3(...new THREE.Color(colour).toArray());
    const rim = T.vec3(...new THREE.Color(TUNING.hood.rim).toArray());
    const edge = T.attribute('edge', 'float').toVarying();
    m.colorNode = T.vec4(T.mix(base, rim, edge).mul(weave.mul(0.45).add(0.72)), 1);
    return m;
  };

  /** Cut cloth over a wound: red in the middle, and a dark stain round it. */
  const hurt = (m, { at, way, long, wide }) => {
    const q = T.attribute('rp', 'vec3')
      .toVarying()
      .sub(T.vec3(...at));
    const dir = T.vec3(...new THREE.Vector3(...way).normalize().toArray());
    const along = T.dot(q, dir);
    const rough = T.texture(human.X.noise, q.xy.div(23)).r.sub(0.5);
    const off = q
      .sub(dir.mul(along))
      .length()
      .add(rough.mul(wide * 1.6));
    const end = along.div(long).pow(2);
    const cut = T.smoothstep(wide, wide * 0.55, off.add(end.mul(wide)));
    const soak = T.smoothstep(
      wide * 4.6,
      wide * 1.2,
      off.add(end.mul(wide * 2)).sub(rough.mul(wide * 4)),
    );
    const { wet, stain } = TUNING.blood;
    const was = m.colorNode;
    m.colorNode = T.vec4(
      T.mix(T.mix(was.xyz, T.vec3(...stain), soak.mul(0.92)), T.vec3(...wet), cut),
      1,
    );
    m.roughnessNode = T.mix(m.roughnessNode, T.float(0.22), T.max(cut, soak.mul(0.6)));
    return m;
  };
  const suit = suitOf(gfx, human, plain, { head, chest });
  const splat = suit.splat;

  const apart = T.uniform(new THREE.Color(1, 1, 1));
  const people = WHO.map((who) => {
    const bones = new BoneTexture(128);
    const g = new THREE.Group();
    const add = (geo, m) => {
      if (who.floats) m.colorNode = T.vec4(m.colorNode.xyz.mul(apart), 1);
      const mesh = new THREE.Mesh(geo, m);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    if (who.suit) suit.dress(add, bones, parts, hands);
    else {
      for (const { geo, item, d } of parts) {
        const m = item.mat(human.stage, bones, d, human.X, human.cu, item.opt);
        add(geo, who.wound ? hurt(m, WOUNDS[who.wound]) : m);
      }
      add(hands, plain(bones, TUNING.glove, 0.55));
      add(hood, cloth(bones, who.hood ?? TUNING.hood.back));
      add(glass, plain(bones, TUNING.hood.glass, 0.08, { clearcoat: 1, clearcoatRoughness: 0.03 }));
    }
    g.scale.setScalar(who.tall);
    g.visible = false;
    group.add(g);
    return { ...who, g, bones };
  });

  // Blood: in the hall as drops that hang in the air, on the floor of the hallway as a small pool.
  const blood = plain(new BoneTexture(1), '#000000', 0.12, {
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  blood.positionNode = null;
  blood.colorNode = T.vec4(...TUNING.blood.wet.map((v) => v * 0.25), 1);
  const drops = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 20, 14),
    blood,
    TUNING.blood.drops,
  );
  drops.frustumCulled = false;
  const pool = new THREE.Mesh(poolOf(THREE), blood);
  const lying = WHO.find((w) => w.rest === 'hurt');
  pool.position.set(lying.x - 22, 0.7, lying.z + 24);
  group.add(drops, pool);
  const bleeds = people.find((one) => one.floats && one.wound);
  const suited = people.find((one) => one.suit);
  const [o, from3, to3] = [new THREE.Object3D(), new THREE.Vector3(), new THREE.Vector3()];
  const chance = (i, k) => {
    const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };

  /** Where a point of somebody's rest pose is in the world now. */
  function spot(one, joint, at, out) {
    const b = one.bones.data.subarray(joint * 12, joint * 12 + 12);
    const [x, y, z] = at;
    out.set(
      b[0] * x + b[1] * y + b[2] * z + b[3],
      b[4] * x + b[5] * y + b[6] * z + b[7],
      b[8] * x + b[9] * y + b[10] * z + b[11],
    );
    one.g.updateMatrixWorld();
    return out.applyMatrix4(one.g.matrixWorld);
  }

  function bleed(t) {
    drops.visible = bleeds.g.visible;
    pool.visible = t > 6;
    const { at, flies, spreads, on } = TUNING.splat;
    splat.value = Math.min(1, Math.max(0, (t - at) / spreads)) ** 0.45;
    if (!drops.visible) return;
    spot(bleeds, chest, WOUNDS.chest.at, from3);
    const face = [on[0], on[1], 3 + Math.sqrt(TUNING.suit.helmet ** 2 - on[0] ** 2 - 2.5 ** 2)];
    spot(suited, head, face, to3);
    for (let i = 0; i < drops.count; i++) {
      const c = (k) => chance(i + 3, k);
      const far = 8 + 120 * c(1) ** 1.7;
      const size = (0.16 + 1.5 * c(2) ** 5) * (far < 30 ? 0.8 : 1);
      const [a, b] = [c(3) * Math.PI * 2, c(4) * 2 - 1];
      const flat = Math.sqrt(1 - b * b);
      const out = far * (0.55 + 0.45 * Math.min(1, Math.max(0, (t - 3) / 14)));
      o.position
        .set(Math.cos(a) * flat, b, Math.sin(a) * flat)
        .multiplyScalar(out)
        .add(from3);
      // The one that flies to the face plate.
      const k = (t - (at - flies)) / flies;
      if (i === 0) o.position.lerpVectors(from3, to3, Math.min(1, Math.max(0, k)));
      const wobble = 0.16 * Math.sin(t * (2 + 4 * c(5)) + c(6) * 9);
      const big = i === 0 ? (k > 0 && k < 1 ? 1.5 : 0) : size;
      o.scale.set(big * (1 + wobble), big * (1 - wobble), big * (1 + wobble * 0.4));
      o.rotation.set(a, b * 3, t * 0.3);
      o.updateMatrix();
      drops.setMatrixAt(i, o.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  const p = new Float32Array(rig.param.length);
  const { from, to } = TUNING.run;

  function pose(one) {
    const { clip, frame, high, set } = POSES[one.rest];
    path.at(from, p);
    const some = new Float32Array(motion.np);
    motion.sample(clip, frame, some);
    motion.map.forEach((q, i) => {
      p[q] = some[i];
    });
    for (const [name, v] of Object.entries(set)) p[rig.P[name]] = v;
    return high;
  }

  /** Everybody where they are at second `t`. `open`: the picture is lit as out in the hall. */
  function play(t, open) {
    apart.value.setRGB(...(open ? [1, 1, 1] : TUNING.apart));
    for (const one of people) {
      const { g, run } = one;
      g.visible = t >= one.on && t <= one.off;
      if (!g.visible) continue;
      if (run) {
        // The same stretch of running, begun somewhere else in it.
        const [x0, , z0] = path.at(from + one.late, p);
        const [x, y, z, turn] = path.at(
          Math.min(to, Math.max(from, from + one.late + t - run.t)),
          p,
        );
        g.position.set(run.x + x - x0, y, run.z + z - z0);
        g.rotation.y = turn;
      } else if (one.floats) {
        const { at, drift, turn, spin } = one.floats;
        pose(one);
        // They turn about their own middle, not about their feet.
        g.rotation.set(...turn.map((v, i) => v + spin[i] * (t - 20)));
        g.position.set(0, -98 * one.tall, 0).applyEuler(g.rotation);
        for (const i of [0, 1, 2])
          g.position.setComponent(i, g.position.getComponent(i) + at[i] + drift[i] * (t - 20));
      } else {
        g.position.set(one.x, pose(one), one.z);
        g.rotation.y = one.turn;
      }
      rig.fk(p);
      one.bones.set(rig.updateBones());
    }
    bleed(t);
  }
  return { group, play };
}

/** The hood in the rest pose: cloth over the crown, gathered at the neck, with a wide pane before the face. */
function hoodOf(THREE, head, chest) {
  const { hem, crown } = TUNING;
  const [N, M] = [56, 40];
  const wide = 0.98;
  const [low, high] = [155.5, 171.5];
  const wave = (a, y) =>
    0.35 * Math.sin(a * 9 + y * 0.31) +
    0.25 * Math.sin(a * 17 - y * 0.22 + 1) +
    0.2 * Math.sin(a * 5 + y * 0.6);
  /** How far the cloth is from the middle, at height y and angle a (0 is the front). */
  const at = (a, y, off = 0) => {
    const k = Math.min(1, Math.max(0, (y - 158) / (crown - 158)));
    const round = Math.sqrt(Math.max(0, 1 - k * k));
    const neck = Math.exp(-(((y - 149.5) / 5) ** 2));
    const cape = Math.min(1, Math.max(0, (149 - y) / 8));
    const [rx, rz] = [
      11.2 * round - 3.1 * neck * round + 4.5 * cape,
      13.6 * round - 4.4 * neck * round + 1.2 * cape,
    ];
    const fold = (0.35 + 1.5 * neck + cape) * wave(a, y) * round;
    const r = off + fold;
    const mid = 3.2 - 3.4 * Math.min(1, Math.max(0, (157 - y) / 9));
    return [Math.sin(a) * (rx + r), y, mid + Math.cos(a) * (rz + r)];
  };
  const inPane = (a, y) => {
    const [u, v] = [Math.abs(a) / wide, Math.abs(y - (low + high) / 2) / ((high - low) / 2)];
    return (u ** 4 + v ** 4) ** 0.25;
  };
  const build = (keep, off, squeeze) => {
    const [pos, edge, si, sw, index] = [[], [], [], [], []];
    for (let j = 0; j <= M; j++)
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2 - Math.PI;
        const y = hem + (crown - hem) * (1 - (1 - j / M) ** 1.35);
        const q = inPane(a, y);
        const ridge = squeeze ? 0.9 * Math.exp(-(((q - 1.06) / 0.09) ** 2)) : 0;
        pos.push(...at(a, y, off + ridge));
        edge.push(Math.exp(-(((q - 1.05) / 0.09) ** 2)));
        const w = Math.min(1, Math.max(0, (y - 143) / 10));
        si.push(head, chest, 0, 0);
        sw.push(Math.round(w * 65535), Math.round((1 - w) * 65535), 0, 0);
        if (i < N && j < M) {
          const n = j * (N + 1) + i;
          const c = inPane(a + Math.PI / N, y);
          if (keep(c)) index.push(n, n + 1, n + N + 2, n, n + N + 2, n + N + 1);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('rest', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(edge), 1));
    g.setAttribute('si', new THREE.BufferAttribute(new Uint16Array(si), 4));
    g.setAttribute('sw', new THREE.BufferAttribute(new Uint16Array(sw), 4, true));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  return [build((q) => q > 0.97, 0, true), build((q) => q < 1.12, -0.1, false)];
}

/** A small pool of blood: a flat, uneven shape. */
function poolOf(THREE) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = 13 + 3 * Math.sin(a * 2 + 1) + 2 * Math.sin(a * 3) + 1.1 * Math.sin(a * 7 + 2);
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * 1.5, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

/** A spacesuit over the same body: thicker cloth, a pack, a round helmet with a dark face plate that a drop bursts on. */
function suitOf({ THREE, T, skinNode }, human, plain, { head, chest }) {
  const { cloth, dark, mark, lift, helmet, visor } = TUNING.suit;
  const splat = T.uniform(0);
  const col = (c) => T.vec3(...new THREE.Color(c).toArray());
  /** Shapes that hang on one bone. */
  const on = (geo, joint) => {
    const g = geo;
    const n = g.attributes.position.count;
    const si = new Uint16Array(n * 4);
    const sw = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) [si[i * 4], sw[i * 4]] = [joint, 65535];
    g.setAttribute('si', new THREE.BufferAttribute(si, 4));
    g.setAttribute('sw', new THREE.BufferAttribute(sw, 4, true));
    g.setAttribute('rest', new THREE.BufferAttribute(g.attributes.position.array.slice(), 3));
    return g;
  };
  const ball = (from, to, r) =>
    new THREE.SphereGeometry(r, 72, 48, 0, Math.PI * 2, from, to)
      .rotateX(Math.PI / 2 - 0.12)
      .scale(1, 1.04, 1)
      .translate(0, 165, 3);
  // The sphere's pole looks forward: the face plate is a cap, the shell the rest.
  const shell = on(ball(1.02, Math.PI - 1.02, helmet), head);
  const plate = on(ball(0, 1.06, helmet - 0.35), head);
  const rim = on(
    new THREE.TorusGeometry(helmet * Math.sin(1.02) + 0.1, 0.9, 14, 72)
      .rotateX(-0.12)
      .scale(1, 1.04, 1)
      .translate(0, 166.2, 3 + helmet * Math.cos(1.02)),
    head,
  );
  const neck = on(
    new THREE.TorusGeometry(12.4, 1.9, 16, 60).rotateX(Math.PI / 2).translate(0, 149.5, 0.5),
    chest,
  );
  const soft = (w, h, d, r) => {
    const s = new THREE.Shape();
    const [x, y] = [w / 2 - r, h / 2 - r];
    s.absarc(x, y, r, 0, Math.PI / 2).absarc(-x, y, r, Math.PI / 2, Math.PI);
    s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5).absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d - 3,
      bevelSize: 1.5,
      bevelThickness: 1.5,
      bevelSegments: 4,
      curveSegments: 8,
    });
    return g.translate(0, 0, -(d - 3) / 2);
  };
  const pack = on(soft(34, 46, 15, 5).translate(0, 126, -21), chest);
  const unit = on(soft(17, 11, 6, 2).translate(0, 126, 16.5), chest);
  const tubes = [-1, 1].map((s) =>
    on(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          [
            [s * 14, 140, -20],
            [s * 19, 149, -8],
            [s * 13, 143, 11],
            [s * 6.5, 130, 17],
          ].map((q) => new THREE.Vector3(...q)),
        ),
        36,
        1.1,
        10,
      ),
      chest,
    ),
  );

  function dress(add, bones, parts, hands) {
    parts.forEach(({ geo }, which) => {
      const m = plain(bones, cloth, 0.8);
      m.positionNode = skinNode(bones, { isLift: true, node: T.float(which === 2 ? 0.7 : lift) });
      const p = T.attribute('rp', 'vec3').toVarying();
      const n = T.attribute('rn', 'vec3').toVarying();
      const weave = T.texture(human.X.denim, p.xy.add(p.zz.mul(0.7)).div(2.2)).b;
      const worn = T.texture(human.X.noise, p.xy.mul(0.03).add(p.z.mul(0.02))).r;
      // Bands at the knees and the wrists, a mark round one arm, and seams that run down the sides.
      const band = (v, at, w) => T.smoothstep(w, w * 0.8, v.sub(at).abs());
      const knee = T.max(band(p.y, 47, 5), band(p.y, 14, 4));
      const arm = p.x.abs();
      const wrist = band(arm, 44, 2.6);
      const seam = T.smoothstep(0.35, 0.1, n.z.abs()).mul(0.25);
      const shoulder = band(p.x, 27, 2.2);
      const base = T.mix(
        col(cloth),
        col(dark),
        T.max(
          which === 2
            ? T.float(1)
            : T.max(knee.mul(which === 1 ? 1 : 0), wrist.mul(which === 0 ? 1 : 0)),
          seam,
        ),
      );
      const drawn = T.mix(base, col(mark), which === 0 ? shoulder : T.float(0));
      m.colorNode = T.vec4(drawn.mul(weave.mul(0.35).add(0.78)).mul(worn.mul(0.5).add(0.72)), 1);
      add(geo, m);
    });
    const glove = plain(bones, dark, 0.7);
    glove.positionNode = skinNode(bones, { isLift: true, node: T.float(0.45) });
    add(hands, glove);
    const hard = () => plain(bones, cloth, 0.38, { clearcoat: 0.4, clearcoatRoughness: 0.3 });
    for (const g of [shell, pack]) add(g, hard());
    for (const g of [rim, neck, unit, ...tubes]) add(g, plain(bones, dark, 0.45));
    const glass = plain(bones, visor, 0.06, { clearcoat: 1, clearcoatRoughness: 0.02 });
    const at = T.attribute('rest', 'vec3').toVarying();
    const q = at.xy.sub(T.vec2(...TUNING.splat.on));
    const r = q.length();
    const way = q.div(r.max(0.01));
    // Fingers that reach out from the middle, thinner outwards, and small spots beyond them.
    const turn = T.atan(way.y, way.x);
    const wave = (n, late, much) => T.sin(turn.mul(n).add(late)).mul(much);
    const ragged = wave(3, 1, 0.13)
      .add(wave(7, 2.4, 0.09))
      .add(wave(16, 0.6, 0.06))
      .add(wave(11, 4, 0.08))
      .add(0.62);
    const spots = T.texture(human.X.noise, q.div(19)).r;
    const reach = splat.mul(TUNING.splat.wide).mul(ragged.clamp(0.2, 1.05));
    const body = T.smoothstep(reach, reach.sub(0.35), r).mul(T.step(0.01, splat));
    const far = T.smoothstep(0.7, 0.74, spots).mul(
      T.smoothstep(splat.mul(TUNING.splat.wide * 1.3), 0, r),
    );
    const red = T.max(body, far);
    const thick = T.smoothstep(reach, reach.mul(0.3), r);
    const { wet, stain } = TUNING.blood;
    glass.colorNode = T.vec4(
      T.mix(
        col(visor),
        T.mix(T.vec3(...wet), T.vec3(...stain).mul(2), thick.mul(0.5)),
        red.mul(0.95),
      ),
      1,
    );
    glass.roughnessNode = T.mix(T.float(0.05), T.float(0.16), red);
    add(plate, glass);
  }
  return { dress, splat };
}
