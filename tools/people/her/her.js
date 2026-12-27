/** Her: the partner of the man in faces/. Made on the same body and skin, with a head bent to the drawing of her. */
import { brows } from '../faces/brows.js';
import { eyes } from '../faces/eyes.js';
import { DEFAULT } from '../faces/js/recipe.js';
import { mouth } from '../faces/mouth.js';
import { real } from '../faces/real.js';
import { tears } from '../faces/tears.js';
import { collar, uniform, WORN } from '../faces/uniform.js';
import { linings } from './lids.js';
import { neck } from './neck.js';
import { lidMark, TUNING as PAINT, paint, portrait } from './paint.js';
import { teeth } from './teeth.js';

const TUNING = {
  /** shape.bin holds this many steps for 1 cm. */
  fine: 4000,
  /** A strand whose tip is in front of this and below that hangs free (cm). */
  free: [2, 159],
  /** Hairs in both brows, and how deep her skin folds when she moves it (a grown man's is 1). */
  brows: 5200,
  folds: 0.4,
};
/** The light in the drawing: a dim room, soft warm light on her face, and cold light from behind on both sides. */
const WINDOW = {
  key: [[110, 190, 230], 1.7, '#f6eeea'],
  rim: [[-210, 150, -120], 13, '#9dbcff'],
  ...{ env: 'studio', envI: 0.36, bg: ['#1c2838', '#070b12'], floor: '#0c0f16', exp: 0.72 },
};
/** Even, soft light to judge her in. */
const SOFT = {
  key: [[-120, 260, 260], 2.2, '#fff6ee'],
  rim: [[190, 260, -190], 1.6, '#dfe9ff'],
  ...{ env: 'studio', envI: 0.95, bg: ['#8d9196', '#3c4045'], floor: '#6d7074', exp: 0.95 },
};
const here = new URL('./', import.meta.url).href;

const LOOK = {
  /** Human Lab's body numbers: 0 to 19 are the body, 20 to 44 the head. */
  coef: {
    0: -1.25,
    1: 0.75,
    20: -2.4,
    21: 0.3,
    22: -0.206,
    23: 0.223,
    24: 0.054,
    25: 0.303,
    26: -0.247,
    27: 0.454,
    28: 0.012,
    29: 0.997,
    30: 0.929,
    31: 0.878,
    32: 0.83,
    33: -0.124,
    34: -0.451,
    35: 1.604,
    36: -0.118,
    37: 0.427,
    38: -0.473,
    39: -0.219,
  },
  scale: { height: 170, legs: 0.2, arms: 0, shoulders: -0.2, hands: -0.4, neck: -1 },
  asym: 0.6,
  eyes: { color: '#33241b', inner: '#3e2c20', pupil: 0.27, ring: 1, red: 0.2 },
  hair: { style: 'bald', color: '#120c0a', brows: 1, lashes: 1.5 },
  skin: {
    tone: 3.1,
    redness: 1,
    freckles: 0.1,
    moles: 0.3,
    stubble: 0,
    oil: 1,
    relief: 1,
    lips: 0.5,
    sun: 0.2,
  },
  surface: {
    tone: 2.5,
    beard: 0,
    lips: 0.24,
    pores: 0.9,
    shine: 0.25,
    colour: 0.45,
    soft: 1,
    under: [0.8, 0.77, 0.84],
  },
  /** Where her teeth stand against Human Lab's (cm), and what is left of the light on them: her lip shades them. */
  teeth: {
    up: 0.25,
    out: 0.86,
    low: -0.35,
    wide: 0.96,
    flat: 0.26,
    light: [0.26, 0.245, 0.29],
    lining: 0.2,
    shade: 0.5,
  },
  brows: {
    ...{ thick: 0.92, dense: 0.24, arch: 0, messy: 0.05, up: -0.04, wide: 1.1, line: PAINT.brow },
    fan: { until: 0.3, long: 1.12, turn: 0.4, dense: 0.35 },
    sides: [
      { thick: 1, arch: 0, up: 0, tail: 1, seed: 3 },
      { thick: 0.97, arch: 0.05, up: 0.03, tail: 1, seed: 8 },
    ],
  },
  uniform: {
    ...{ sage: '#6b6a60', orange: '#c2600f' },
    patch: {
      ...{ inner: 6.2, low: 147.2, slope: 0.45, round: 1.6, sleeve: '#4c4b41', seam: -3 },
      stitch: [0.55, 0.85],
    },
    collar: {
      shine: 0.15,
      ...{ follow: 0.6, belly: 0.15, cord: 0.25 },
      // Measured on the drawing (collar.py): its edge and its foot, from the front to the back.
      edge: [
        [0.09, 142.16, 8.87],
        [0.43, 144.76, 8.83],
        [0.99, 146.53, 8.67],
        [1.86, 147.34, 8.39],
        [2.9, 147.87, 7.82],
        [3.79, 148.4, 7.11],
        [4.64, 148.89, 6.11],
        [5.27, 149.69, 4.38],
        [5.55, 150.21, 2.89],
        [5.23, 151.21, 1.36],
        [3.77, 152.38, -0.53],
        [1.82, 152.83, -1.96],
        [0.0, 152.72, -2.43],
      ],
      sole: [
        [0.09, 141.95, 8.87],
        [1.48, 142.45, 8.37],
        [3.53, 143.5, 6.45],
        [5.4, 145.69, 3.09],
        [6.41, 148.17, -0.35],
        [5.14, 148.56, -3.19],
        [2.17, 148.07, -5.2],
        [0, 147.38, -6.12],
      ],
    },
  },
  /** What Human Lab's sliders don't reach: bones by their own names. */
  bones: { scale_neck_length: 0.39 },
  gaze: { lids: 0.04, size: 0.365 },
  /** Against the man's lashes: how long, how wide; and where, from the nose outwards, they begin and are full. */
  lashes: { upper: [0.8, 2.1], lower: [0.5, 1.3], bare: [0.08, 0.42] },
  /** Her eyeballs: the middle of the left one, and its radius (cm). Human Lab would guess them from the lids, and her long inner corners mislead it. */
  balls: { at: [2.84, 162.6, 10.4], size: 1.56 },
  /** The light in her eyes: where from, its size (radians), and how much of the room they mirror. */
  glint: { from: [0.12, 0.42, 0.9], size: 0.16, bright: 0.75, mirror: 0.1 },
  /** What the pink corners by her nose keep of their colour. */
  corner: [0.42, 0.34, 0.34],
  /** The whites of her eyes, as light. */
  white: [0.36, 0.31, 0.29],
  /** Her hair: its colour, at the tips, and where it is light; how much one strand differs from the next; what haircut.js leaves to the deepest hair and what they keep here; which strands count as light. */
  locks: {
    colour: ['#2a1b16', '#4d3830', '#5c4a42'],
    bright: [1.3, 1.65],
    crowd: 40,
    from: 0.16,
    deep: 0.06,
    most: 2.5,
    light: [0.12, 0.42],
    shine: 0.3,
  },
};

/** Only the strands round her face hang free. */
const pinned = (points) => {
  const [, y, z] = points.at(-1);
  return z > TUNING.free[0] && y < TUNING.free[1] ? 0 : 0.92;
};

/** The haircut's own colour is black. */
function brown(hair, { THREE, T }) {
  const { material } = hair.mesh;
  const aux = T.attribute('aux', 'vec4');
  const [along, chance] = [aux.y.toVarying(), aux.z.toVarying()];
  const { colour, bright, from, deep, most, light, shine } = LOOK.locks;
  const [dark, tip, lit] = colour.map((c) => T.vec3(...new THREE.Color(c).toArray()));
  const [low, high] = bright;
  // How much light a strand was given (haircut.js adds a little to all of it): the lighter ones have a lighter colour too.
  const kept = material.hl.ao
    .sub(from)
    .div(1 - from)
    .clamp(0, 1)
    .toVar();
  material.hl.ao = T.mix(deep, most, kept).toVar();
  // A wide shine, so that the light strands are light along their whole length.
  material.hl.rough = T.float(shine);
  material.hl.color = T.mix(
    T.mix(dark, tip, along.mul(chance.add(0.4)).min(1)),
    lit,
    T.smoothstep(light[0], light[1], kept),
  )
    .mul(T.mix(low, high, chance))
    .toVar();
  material.needsUpdate = true;
  return hair;
}

/** Human Lab paints a window in every eye. Hers have one small soft light, and mirror the room less. */
function glint(human, { T }) {
  const { from, size, bright, mirror } = LOOK.glint;
  for (const { mat } of human.eyes) {
    const r = T.reflect(T.positionViewDirection.negate(), T.normalView);
    const off = T.acos(T.dot(r, T.normalize(T.vec3(...from))).clamp(-1, 1));
    mat.emissiveNode = T.vec3(1, 0.97, 0.94)
      .mul(T.smoothstep(size, size * 0.4, off))
      .mul(bright);
    mat.clearcoatNode = mat.clearcoatNode.mul(mirror);
    mat.needsUpdate = true;
  }
}

/** Hers are strong and short above, fine and shorter below, and there are hardly any by her nose. Human Lab's reach round the corner. */
function lashes(human) {
  const { upper, lower, bare } = LOOK.lashes;
  for (const l of human.faceHair.lash) {
    const [long, wide] = l.upper ? upper : lower;
    const t = Math.min(1, Math.max(0, (l.out - bare[0]) / (bare[1] - bare[0])));
    l.L *= long * t;
    l.wide *= wide * t;
  }
}

/** Builds her. `with` leaves parts out, for making them: { skin, hair, shape }. `drawn` is the address of her drawn skin (see portrait.py), which isn't in this repository. */
export async function her(
  HumanLab,
  tools,
  { canvas, base = './data/', webgl = true, drawn, ...parts },
) {
  const { THREE, T, strands } = tools;
  uniform(tools, LOOK.uniform);
  Object.assign(tools.LIGHTS, { window: WINDOW, soft: SOFT });
  const lab = await HumanLab.create({ canvas, base, world: false, webgl });
  const { human, stage } = lab;
  neck(human);
  const brow = brows(human, tools, strands, TUNING.brows);
  for (const e of human.eyes) {
    const [x, y, z] = LOOK.balls.at;
    e.fit = () => {
      e.c.set(e.side * x, y, z);
      e.R = LOOK.balls.size;
      return e;
    };
    e.fit();
  }
  const gaze = eyes(human, tools);
  // His skin's code, with her own picture in place of his.
  class Pictures extends THREE.TextureLoader {
    loadAsync(url) {
      return super.loadAsync(url.endsWith('skin.jpg') ? `${here}skin.jpg` : url);
    }
  }
  const surface =
    parts.skin &&
    (await real(human, { THREE: { ...THREE, TextureLoader: Pictures }, T }, lidMark(human.head)));
  lab.tears = tears(human, tools);
  lab.tongue = mouth(human, { stage, T });
  let picture = null;
  if (surface && drawn) {
    picture = await new THREE.TextureLoader().loadAsync(drawn);
    Object.assign(picture, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8, flipY: false });
    portrait(human, tools, picture, surface.at);
  } else if (surface) paint(human, tools, surface.at);
  // Human Lab sets the depth of the folds anew for every frame.
  const { value: folds } = human.u.wrinkle;
  const deep = folds.set.bind(folds);
  folds.set = (...v) => deep(...v.map((q) => q * TUNING.folds));
  for (const { car } of human.wet) {
    const pink = car.material.colorNode;
    car.material.colorNode = T.vec4(pink.rgb.mul(T.vec3(...LOOK.corner)), 1);
  }
  lashes(human);
  gaze(LOOK.gaze);
  glint(human, tools);
  human.eu.scl.value.set(...LOOK.white);
  teeth(human, tools, LOOK.teeth);
  linings(human, tools);
  let shaped = false;
  if (parts.hair) {
    // A copy of the module of its own, so that he can keep his haircut on the same page.
    const { prepare, locks } = await import('../faces/haircut.js?her');
    await prepare(here);
    human.setHair = () => {
      // It takes the longest of all, so once, on the head with her own shape.
      if (!shaped) return;
      if (human.hair) {
        human.hair.mesh.removeFromParent();
        human.hair.geo.dispose();
        human.hair.mesh.material.dispose();
      }
      human.hair = brown(locks(human, tools, strands, pinned, LOOK.locks.crowd), tools);
      human.group.add(human.hair.mesh);
    };
  }
  brow(LOOK.brows);
  const { coef, scale, asym, skin, hair } = LOOK;
  lab.load({
    ...DEFAULT,
    ...{ sex: 'f', coef, scale, asym, skin, eyes: LOOK.eyes, light: 'studio' },
    hair: { ...DEFAULT.hair, ...hair },
    clothes: { ...DEFAULT.clothes, ...WORN },
  });
  await lab.ready;
  for (const [k, v] of Object.entries(LOOK.bones)) human.p[human.rig.P[k]] = v;
  const bend = async () => {
    const bent = new Int16Array(await (await fetch(`${here}shape.bin`)).arrayBuffer());
    human.head.extra = Float32Array.from(bent, (v) => v / TUNING.fine);
  };
  if (parts.shape) await bend();
  if (surface) surface(LOOK.surface);
  shaped = true;
  human.setIdentity();
  let round = collar(human, tools, LOOK.uniform);
  /** For making her: takes only what changed anew, of { shape, hair, skin, look }. `look` is laid over LOOK. */
  lab.fresh = async ({ shape, hair, skin: painted, look }) => {
    if (look) for (const k in look) Object.assign(LOOK[k], look[k]);
    if (shape) await bend();
    if (hair && parts.hair) await (await import('../faces/haircut.js?her')).prepare(here);
    if (painted && picture) {
      picture.image = (
        await new THREE.TextureLoader().loadAsync(`${drawn}?${Math.random()}`)
      ).image;
      picture.needsUpdate = true;
    }
    if (look) {
      for (const [k, v] of Object.entries(LOOK.bones)) human.p[human.rig.P[k]] = v;
      brow(LOOK.brows);
      gaze(LOOK.gaze);
      if (surface) surface(LOOK.surface);
    }
    // Hair takes the longest to put on, so not when only the skin is new.
    if (shape || hair || look?.uniform || look?.bones) human.setIdentity(!hair);
    if (shape || look?.uniform || look?.bones) {
      for (const o of round) {
        o.removeFromParent();
        o.geometry.dispose();
        o.material.dispose();
      }
      round = collar(human, tools, LOOK.uniform);
    }
  };
  return lab;
}
