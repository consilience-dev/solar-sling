/** Her: the partner of the man in faces/. Made on the same body and skin, with a head bent to PG's drawing of her. */
import { brows } from '../faces/brows.js';
import { eyes } from '../faces/eyes.js';
import { DEFAULT } from '../faces/js/recipe.js';
import { mouth } from '../faces/mouth.js';
import { real } from '../faces/real.js';
import { tears } from '../faces/tears.js';
import { collar, uniform, WORN } from '../faces/uniform.js';

const TUNING = {
  /** shape.bin holds this many steps for 1 cm. */
  fine: 4000,
  /** A strand whose tip is in front of this and below that hangs free (cm). */
  free: [2, 159],
  /** The skin code keeps a man's lips dark. */
  lips: 1.3,
};
/** The light in PG's drawing: a dim room, soft warm light on her face, and cold light from behind on both sides. */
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
    20: -1.851,
    21: 0.368,
    22: -1.61,
    23: 0.236,
    24: -1.306,
    25: -0.999,
    26: 0.91,
    27: -0.174,
    28: -0.392,
    29: 0.591,
    30: -0.524,
    31: 1.56,
    32: 1.114,
    33: 0.215,
    34: -0.504,
    35: 0.186,
    36: -0.353,
    37: 0.106,
    38: 1.233,
    39: -0.692,
  },
  scale: { height: 170, legs: 0.2, arms: 0, shoulders: -0.2, hands: -0.4, neck: -0.3 },
  asym: 0.6,
  eyes: { color: '#3b4c36', inner: '#5f5633', pupil: 0.34, ring: 0.8, red: 0.3 },
  hair: { style: 'bald', color: '#140d0a', brows: 1, lashes: 1.35 },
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
  surface: { tone: 3.1, beard: 0, lips: 0.24, pores: 0.6, shine: 0.7, colour: 0.8, soft: 0.6 },
  brows: { thick: 1.18, dense: 1, arch: 0.05, messy: 0.15, up: -0.2, wide: 1.45 },
  uniform: { sage: '#565c60', orange: '#dd7d1e' },
  gaze: { lids: 0, size: 0.4 },
  locks: { colour: ['#38241a', '#5e3f2a'], bright: [0.7, 1.35] },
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
  const [dark, tip] = LOOK.locks.colour.map((c) => T.vec3(...new THREE.Color(c).toArray()));
  const [low, high] = LOOK.locks.bright;
  material.hl.color = T.mix(dark, tip, along.mul(chance.add(0.4)).min(1))
    .mul(T.mix(low, high, chance))
    .toVar();
  material.needsUpdate = true;
  return hair;
}

/** Builds her. `with` leaves parts out, for making them: { skin, hair, shape }. */
export async function her(HumanLab, tools, { canvas, base = './data/', webgl = true, ...parts }) {
  const { THREE, T, strands } = tools;
  uniform(tools, LOOK.uniform);
  Object.assign(tools.LIGHTS, { window: WINDOW, soft: SOFT });
  const lab = await HumanLab.create({ canvas, base, world: false, webgl });
  const { human, stage } = lab;
  const brow = brows(human, tools, strands);
  const gaze = eyes(human, tools);
  // His skin's code, with her own picture in place of his.
  class Pictures extends THREE.TextureLoader {
    loadAsync(url) {
      return super.loadAsync(url.endsWith('skin.jpg') ? `${here}skin.jpg` : url);
    }
  }
  const surface =
    parts.skin && (await real(human, { THREE: { ...THREE, TextureLoader: Pictures }, T }));
  lab.tears = tears(human, tools);
  lab.tongue = mouth(human, { stage, T });
  const mat = human.headPart.mesh.material;
  const under = mat.colorNode;
  const lip = T.smoothstep(0.1, 0.7, T.attribute('fld', 'vec4').z.toVarying());
  mat.colorNode = T.Fn(() => T.vec4(under.rgb.mul(T.mix(1, TUNING.lips, lip)), 1))();
  gaze(LOOK.gaze);
  if (parts.hair) {
    // A copy of the module of its own, so that he can keep his haircut on the same page.
    const { prepare, locks } = await import('../faces/haircut.js?her');
    await prepare(here);
    human.setHair = () => {
      if (human.hair) {
        human.hair.mesh.removeFromParent();
        human.hair.geo.dispose();
        human.hair.mesh.material.dispose();
      }
      human.hair = brown(locks(human, tools, strands, pinned), tools);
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
  if (parts.shape) {
    const bent = new Int16Array(await (await fetch(`${here}shape.bin`)).arrayBuffer());
    human.head.extra = Float32Array.from(bent, (v) => v / TUNING.fine);
  }
  if (surface) surface(LOOK.surface);
  human.setIdentity();
  collar(human, tools, LOOK.uniform);
  return lab;
}
