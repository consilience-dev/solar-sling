import { brows } from './brows.js';
import { eyes } from './eyes.js';
import { locks, prepare } from './haircut.js';
import { EMOTIONS } from './js/face.js';
import { aging, MEN, recipeOf } from './men.js';
import { mouth } from './mouth.js';
import { real } from './real.js';
import { tintOf } from './skin.js';
import { tears } from './tears.js';
import { collar, uniform, WORN } from './uniform.js';

const TUNING = {
  /** The brown the owner chose. */
  tone: 4.6,
  /** Tears must be seen in this light. */
  tears: 1.5,
};

/** Builds the runner as the faces page shows him. Returns { lab, bow, cry, tongue }; `bow` turns his head and spine. */
export async function him(canvas, gfx, { webgl, progress }) {
  const [{ HumanLab }, { DEFAULT }, wardrobe, strands] = await Promise.all(
    ['api', 'recipe', 'wardrobe', 'hair'].map((f) => import(`./js/${f}.js`)),
  );
  uniform({ ...gfx, ...wardrobe });
  const bow = {};
  EMOTIONS.neutral.posture = bow;
  const options = { canvas, base: './data/', world: false, hairQuality: 1, webgl };
  const lab = await HumanLab.create({ ...options, onProgress: progress });
  const { human, stage } = lab;
  await prepare('./');
  const theirs = human.setHair.bind(human);
  human.setHair = (cfg) => {
    if (human.hairCfg.style !== 'swept') return theirs(cfg);
    if (human.hair) {
      human.hair.mesh.removeFromParent();
      human.hair.geo.dispose();
      human.hair.mesh.material.dispose();
    }
    human.hair = locks(human, gfx, strands);
    human.group.add(human.hair.mesh);
  };
  const brow = brows(human, gfx, strands);
  const look = eyes(human, gfx);
  const surface = await real(human, gfx);
  if (!surface) throw new Error('The skin is missing: see README.');
  const age = aging(human, gfx, surface.mouth);
  const cry = tears(human, gfx, TUNING.tears);
  const tongue = mouth(human, { stage, T: gfx.T });
  const man = MEN.find((m) => m.id === 'thirties');
  age(man.age);
  look(man.eyes);
  brow(man.brows);
  lab.load({ ...recipeOf(man, lab, DEFAULT), clothes: WORN, light: stage.lightName });
  cry.fresh();
  await lab.ready;
  const { stubble: beard, under, colour, pores, shine, soft } = man.surface;
  const { lips } = man.recipe.skin;
  surface({ tone: TUNING.tone, lips, beard, under: tintOf(under), colour, pores, shine, soft });
  human.setIdentity();
  collar(human, gfx);
  human.motion.ground = () => 0;
  human.motion.bounds = () => {};
  return { lab, bow, cry, tongue };
}
