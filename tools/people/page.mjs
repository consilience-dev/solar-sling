/**
 * Draws Human Lab's people for a story still, lit by the still's own lamps, and hands the numbers to draw.mjs.
 * Metres become centimetres here, because that is what Human Lab counts in.
 */
import { Actions } from '@lab/actions.js';
import { HumanLab } from '@lab/api.js';
import { EMOTIONS, expand } from '@lab/face.js';
import { Stage, skinNode, T, THREE } from '@lab/gfx.js';
import { Human } from '@lab/human.js';
import { DEFAULT, Measures } from '@lab/recipe.js';
import { BOTTOM, TOP } from '@lab/wardrobe.js';
import { derive, makeRng } from '@/core/prng';
import { corridor } from '@/render/story/study/corridor';
import { LAMPS as CREW_LAMPS, VIEWS } from '@/render/story/study/crew-view';
import { passage } from '@/render/story/study/passage';
import { RUN_VIEWS, runLamps } from '@/render/story/study/run-view';
import { CAST } from './cast.mjs';
import { FACES } from './faces/faces.js';
import { collar, uniform } from './faces/uniform.js';

const CM = 100;
const DATA = '/lab/data/';
const TUNING = {
  /** Reflections and the light that comes from everywhere. The passage has almost none. */
  around: 0.12,
  /** Seconds of running before the picture, so that the stride has settled. */
  warmUp: 1.5,
  tick: 1 / 60,
  shadowMap: 2048,
  brightest: 40,
};
const params = new URLSearchParams(location.search);
const id = params.get('id');
const scale = Number(params.get('scale') ?? 1);
const rounds = Number(params.get('rounds') ?? 4);
const [W, H] = [Math.round(2560 * scale), Math.round(1440 * scale)];
const even = (i) => [(0.5 + i * 0.7548776662) % 1, (0.5 + i * 0.569840291) % 1];
const frame = () => new Promise(requestAnimationFrame);

/** One more person on a stage that is already there. HumanLab.create would make a canvas for each. */
async function guest(stage, who) {
  const l = new HumanLab();
  l.stage = stage;
  l.base = DATA;
  l.human = new Human(stage, DATA);
  await l.human.loadAssets();
  l.measures = new Measures(await (await fetch(`${DATA}measures.json`)).json());
  l.world = { update() {}, free: true, mug: new THREE.Group() };
  l.human.actions = new Actions(l.human, l.world);
  l.hairQ = 1;
  l.load({ ...DEFAULT, ...who.recipe });
  await l.ready;
  if (who.recipe.clothes.top === 'uniform') collar(l.human, { THREE, skinNode });
  const face = FACES.find((f) => f.id === who.face);
  l.human.face.user.set(expand(face.face));
  l.human.face.auto = false;
  return l;
}

/** This set's walls, lamps and camera. */
function place() {
  if (!(id in RUN_VIEWS))
    return { view: VIEWS[id], lamps: CREW_LAMPS, hall: corridor(makeRng(derive(0, 'story-crew'))) };
  const { hall, beacons } = passage(makeRng(derive(0, 'story-passage')), 'alarm');
  return { view: RUN_VIEWS[id], lamps: runLamps(beacons), hall };
}

/** Runs up to the place where the picture is taken. Done twice: the first run tells how far it gets. */
function run(l, who) {
  const m = l.human.motion;
  const way = [Math.sin(who.turn), Math.cos(who.turn)];
  let from = [0, 0];
  for (const pass of [0, 1]) {
    m.teleport(from[0], from[1], who.turn);
    m.phase = who.phase;
    m.speed = who.speed;
    m.setMove(way, who.speed);
    if (who.look) l.lookAt(who.look.map((q) => q * CM));
    for (let t = 0; t < TUNING.warmUp; t += TUNING.tick) l.step(TUNING.tick);
    if (!pass) from = [who.x * CM - m.pos.x, who.z * CM - m.pos.z];
  }
}

/** The bodies as they stand, in metres: what the passage needs to take their shadows. */
function shape(people) {
  const out = [];
  const p = new THREE.Vector3();
  for (const { human } of people) {
    human.group.updateMatrixWorld(true);
    const b = human.rig.bones;
    human.group.traverse((o) => {
      const g = o.geometry;
      if (!o.isMesh || !o.visible || !o.castShadow || !g.attributes.si || g.attributes.tan) return;
      const { position: P, si, sw } = g.attributes;
      for (let k = 0; k < g.index.count; k++) {
        const i = g.index.getX(k);
        const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)];
        p.set(0, 0, 0);
        for (let c = 0; c < 4; c++) {
          const w = sw.getComponent(i, c);
          if (!w) continue;
          const j = si.getComponent(i, c) * 12;
          p.x += w * (b[j] * x + b[j + 1] * y + b[j + 2] * z + b[j + 3]);
          p.y += w * (b[j + 4] * x + b[j + 5] * y + b[j + 6] * z + b[j + 7]);
          p.z += w * (b[j + 8] * x + b[j + 9] * y + b[j + 10] * z + b[j + 11]);
        }
        p.applyMatrix4(o.matrixWorld);
        out.push(p.x / CM, p.y / CM, p.z / CM);
      }
    });
  }
  return new Float32Array(out);
}

/** What the eyes and wet skin mirror: fire behind, red lamps, the white work light in front, the planet's blue window. */
function surroundings(stage) {
  const s = new THREE.Scene();
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(50, 24, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.05, 0.04), side: THREE.BackSide }),
  );
  s.add(ball);
  for (const [w, h, at, c] of [
    [14, 14, [0, 2, -40], [40, 13, 3]],
    [7, 5, [-22, 14, 24], [14, 13.5, 13]],
    [3, 3, [24, 10, 5], [30, 2, 1]],
    [12, 9, [-34, 6, -12], [2, 4, 9]],
  ]) {
    const lamp = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide }),
    );
    lamp.position.set(...at);
    lamp.lookAt(0, 0, 0);
    s.add(lamp);
  }
  stage.scene.environment = stage.pmrem.fromScene(s, 0.02).texture;
  stage.scene.environmentIntensity = TUNING.around;
}

async function main() {
  const { view, lamps: LAMPS, hall } = place();
  uniform({ THREE, T, skinNode, TOP, BOTTOM });
  const stage = new Stage(document.getElementById('c'), { webgl: true });
  await stage.init();
  stage.resize(W, H, 1);
  const { scene, camera, renderer } = stage;
  camera.fov = view.fov;
  camera.near = 5;
  camera.far = 4000;
  camera.position.copy(view.eye).multiplyScalar(CM);
  camera.up.copy(view.up);
  camera.lookAt(view.at.clone().multiplyScalar(CM));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();

  const people = [];
  for (const who of CAST) {
    const l = await guest(stage, who);
    // Everyone's neutral mood carries the head as this face wants it.
    EMOTIONS.neutral.posture = { head_bend: FACES.find((f) => f.id === who.face).chin };
    run(l, who);
    people.push(l);
    window.__say?.(`${who.recipe.name}: head at ${l.human.headM.elements[13].toFixed(1)}`);
  }
  // The passage hides what is behind it and takes the lamps' light away, but is not seen itself.
  const dark = new THREE.MeshBasicNodeMaterial();
  const paper = T.uniform(0);
  dark.colorNode = T.vec4(T.vec3(paper), 1);
  hall.scale.setScalar(CM);
  hall.updateMatrixWorld(true);
  const stand = new THREE.Group();
  hall.traverse((o) => {
    if (!o.isMesh) return;
    const m = new THREE.Mesh(o.geometry, dark);
    m.matrixAutoUpdate = false;
    m.matrix.copy(o.matrixWorld);
    m.castShadow = !o.material.transparent && !o.userData.isLight;
    m.visible = !o.material.transparent;
    m.frustumCulled = false;
    stand.add(m);
  });
  scene.add(stand);

  stage.key.visible = stage.rim.visible = false;
  stage.key.castShadow = stage.rim.castShadow = false;
  stage.uRimC.value.setRGB(0, 0, 0);
  surroundings(stage);
  scene.backgroundNode = T.vec4(T.vec3(paper), 1);
  const lamp = new THREE.SpotLight();
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(TUNING.shadowMap, TUNING.shadowMap);
  lamp.shadow.normalBias = 0.35;
  lamp.penumbra = 0.6;
  lamp.decay = 2;
  scene.add(lamp, lamp.target);

  // Light as it is, before the film curve. The last value is how far away it is.
  const lit = T.Fn(() => {
    const c = stage.pass.getTextureNode('output').sample(T.screenUV).rgb;
    const a = stage.pass.getTextureNode('alb').sample(T.screenUV).rgb;
    const s = stage.softSkin.sample(T.screenUV).rgb;
    return T.vec4(c.add(s.mul(a)), stage.pass.getViewZNode().negate().div(CM));
  })();
  stage.pipe.outputColorTransform = false;
  stage.pipe.outputNode = lit;
  stage.pipe.needsUpdate = true;
  const film = new THREE.RenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false });
  const shoot = async () => {
    await frame();
    renderer.setRenderTarget(film);
    stage.render();
    const px = await renderer.readRenderTargetPixelsAsync(film, 0, 0, W, H);
    renderer.setRenderTarget(null);
    return px;
  };

  const light = new Float32Array(W * H * 4);
  const depth = new Float32Array(W * H * 4);
  const [x, y, to] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const face = new THREE.Vector3(CAST[0].x, 1.6, CAST[0].z).multiplyScalar(CM);
  const n = LAMPS.length * rounds;
  for (let i = 0; i < n; i++) {
    const l = LAMPS[i % LAMPS.length];
    const [jx, jy] = even(i);
    camera.setViewOffset(W, H, jx - 0.5, jy - 0.5, W, H);
    const [u, q] = even(Math.floor(i / LAMPS.length));
    const [r, t] = [Math.sqrt(u) * l.size * CM, q * Math.PI * 2];
    y.copy(l.to).sub(l.at).normalize();
    x.set(0.31, 0.77, 0.56).cross(y).normalize();
    lamp.position
      .copy(l.at)
      .multiplyScalar(CM)
      .addScaledVector(x, Math.cos(t) * r);
    lamp.position.addScaledVector(y.cross(x), Math.sin(t) * r);
    lamp.target.position.copy(l.to).multiplyScalar(CM);
    lamp.target.updateMatrixWorld();
    lamp.angle = l.angle;
    lamp.color.copy(l.color);
    lamp.intensity = LAMPS.length * CM * CM;
    const far = lamp.position.distanceTo(lamp.target.position);
    lamp.shadow.camera.near = Math.max(4, far * 0.03);
    lamp.shadow.camera.far = 3000;
    lamp.shadow.bias = (-1.2 * lamp.shadow.camera.near) / far ** 2;
    // Light through ears and nostrils comes from the lamp too.
    to.copy(lamp.position).sub(face);
    stage.uKeyC.value.copy(l.color).multiplyScalar((LAMPS.length * CM * CM) / to.lengthSq());
    stage.uKeyD.value.copy(to).normalize();
    const start = performance.now();
    paper.value = 0;
    const black = await shoot();
    // Paper white behind: what does not get lighter is covered. One round of lamps is enough edges.
    let white = null;
    if (i < LAMPS.length) {
      paper.value = 1;
      white = await shoot();
    }
    for (let p = 0; p < light.length; p += 4) {
      for (let c = 0; c < 3; c++) light[p + c] += Math.min(black[p + c], TUNING.brightest) / n;
      if (white) {
        const bare = Math.min(1, Math.max(0, white[p + 1] - black[p + 1]));
        light[p + 3] += (1 - bare) / LAMPS.length;
      }
      if (!i) depth[p] = black[p + 3];
    }
    window.__say?.(`${i + 1}/${n} ${((performance.now() - start) / 1000).toFixed(1)} s`);
  }
  await window.__save(`${id}.json`, btoa(JSON.stringify([W, H])));
  for (const [name, data] of Object.entries({ light, depth, shape: shape(people) })) {
    const r = await fetch(`/save/${id}.${name}`, { method: 'POST', body: data });
    if (!r.ok) throw new Error(`could not save ${name}`);
  }
}
main().then(
  () => window.__done(''),
  (e) => window.__done(e.stack ?? String(e)),
);
