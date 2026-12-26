/** Puts a haircut on him and lets look.mjs photograph it from every side. */

import { HumanLab } from '/faces/js/api.js';
import { EMOTIONS } from '/faces/js/face.js';
import * as gfx from '/faces/js/gfx.js';
import * as strands from '/faces/js/hair.js';
import { DEFAULT } from '/faces/js/recipe.js';
import * as wardrobe from '/faces/js/wardrobe.js';
import { aging, MEN, recipeOf } from '/faces/men.js';
import { mouth } from '/faces/mouth.js';
import { skin } from '/faces/skin.js';
import { collar, uniform, WORN } from '/faces/uniform.js';

const TUNING = {
  fov: 24,
  chest: 160,
  middle: [0, 1.5],
  focus: 30,
  tick: 1 / 30,
  warm: 40,
  run: 330,
};
const q = new URLSearchParams(location.search);
const { THREE, T } = gfx;

async function start() {
  uniform({ ...gfx, ...wardrobe });
  const canvas = document.querySelector('canvas');
  const lab = await HumanLab.create({
    ...{ canvas, base: '/faces/data/', world: false, webgl: true },
    hairQuality: Number(q.get('quality') ?? 1),
  });
  const { human, stage } = lab;
  const age = aging(human, gfx);
  const hair = await import(`/faces/${q.get('hair')}`);
  await hair.prepare?.('/faces/');
  const theirs = human.setHair.bind(human);
  human.setHair = (cfg) => {
    if (human.hairCfg.style !== 'swept') return theirs(cfg);
    if (human.hair) {
      human.hair.mesh.removeFromParent();
      human.hair.geo.dispose();
      human.hair.mesh.material.dispose();
    }
    human.hair = hair.locks(human, gfx, strands);
    human.group.add(human.hair.mesh);
  };
  const surface = skin(human, gfx, strands);
  mouth(human, { stage, T });
  const man = MEN.find((m) => m.id === q.get('man'));
  age(man.age);
  const recipe = recipeOf(man, lab, DEFAULT);
  if (q.has('bald')) recipe.hair = { ...recipe.hair, style: 'bald' };
  lab.load({ ...recipe, clothes: WORN, light: q.get('light') });
  await lab.ready;
  surface(man.surface);
  human.setIdentity();
  collar(human, gfx);
  const bow = { head_twist: 0, head_bend: 0 };
  EMOTIONS.neutral.posture = bow;
  const m = human.motion;
  m.ground = () => 0;
  m.bounds = () => {};
  human.face.auto = false;
  let clock = 0;
  const step = (n, what) => {
    for (let i = 0; i < n; i++) {
      clock += TUNING.tick;
      if (what === 'run') m.setMove([0, 1], TUNING.run);
      if (what === 'shake') bow.head_twist = 0.6 * Math.sin(clock * 7);
      lab.lookAt([m.pos.x, TUNING.chest, m.pos.z + 2000]);
      lab.step(TUNING.tick);
    }
  };
  const view = (yaw, pitch, d, y, [w, h], scale) => {
    stage.resize(w, h, scale);
    const c = stage.camera;
    const at = new THREE.Vector3(TUNING.middle[0], y, TUNING.middle[1]).applyMatrix4(human.headM);
    const p = m.toWorld([at.x, at.y, at.z]);
    const a = yaw + m.yaw;
    c.fov = TUNING.fov;
    c.position.set(
      p[0] + Math.sin(a) * Math.cos(pitch) * d,
      p[1] + Math.sin(pitch) * d,
      p[2] + Math.cos(a) * Math.cos(pitch) * d,
    );
    c.lookAt(...p);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    stage.focus(...p.map(Math.round), TUNING.focus);
    // Hair is never drawn thinner than half a pixel, and how big a pixel is, is worked out in a step.
    lab.step(1e-4);
    stage.render();
    return canvas.toDataURL('image/png');
  };
  /** The resting head, for groom.py. */
  const head = () => {
    const { d, base, nrm } = human.head;
    const list = { base, nrm, face: d.face, vmap: d.vmap, fld: d.fld };
    return Object.fromEntries(Object.entries(list).map(([k, v]) => [k, Array.from(v)]));
  };
  step(TUNING.warm);
  window.look = { step, view, head };
}
start().catch((e) => {
  window.look = { error: String(e.stack ?? e) };
});
