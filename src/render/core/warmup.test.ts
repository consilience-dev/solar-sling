import {
  type Camera,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { afterEach, expect, it } from 'vitest';
import { createRenderContext } from './context';
import { keepPrograms } from './keepPrograms';
import { defaultQuality } from './quality';
import { loadInParts, type Parts } from './views';
import { type Rehearsal, Warmup } from './warmup';

/** Counts programs the way three.js does: one per source, gone with its last material. */
function fakeRenderer() {
  const programs = new Map<string, { users: number; ready: boolean; isReady(): boolean }>();
  const records = new Map<
    object,
    { programs?: Map<string, object>; currentProgram?: object; uniforms?: object | null }
  >();
  let made = 0;
  const drawn: Object3D[] = [];
  const use = (material: ShaderMaterial) => {
    if (records.get(material)?.programs) return;
    const key = material.fragmentShader;
    let program = programs.get(key);
    if (!program) {
      made++;
      program = { users: 0, ready: false, isReady: () => program!.ready };
      programs.set(key, program);
    }
    const mine = program;
    mine.users++;
    records.set(material, {
      programs: new Map([[key, mine]]),
      currentProgram: mine,
      uniforms: material.uniforms,
    });
    material.addEventListener('dispose', () => {
      records.delete(material);
      if (--mine.users === 0) programs.delete(key);
    });
  };
  const visit = (root: Object3D) =>
    root.traverse((o) => {
      if (o instanceof Mesh) use(o.material);
    });
  const renderer = {
    properties: {
      has: (m: object) => records.has(m),
      get: (m: object) => records.get(m) ?? {},
    },
    compile: (root: Object3D, _camera: Camera) => visit(root),
    render(root: Object3D) {
      visit(root);
      drawn.push(root);
    },
    getRenderTarget: () => null,
    getActiveCubeFace: () => 0,
    setRenderTarget() {},
  };
  return {
    renderer: renderer as unknown as WebGLRenderer,
    programs,
    drawn,
    made: () => made,
    held: () => [...records.values()].filter((r) => r.uniforms).length,
  };
}

const meshOf = (fragmentShader: string) =>
  new Mesh(undefined, new ShaderMaterial({ fragmentShader, uniforms: { uBig: { value: [1] } } }));

let undo = () => {};
afterEach(() => undo());

it('keeps a program for the next scene that needs it', () => {
  const { renderer, programs, made, held } = fakeRenderer();
  undo = keepPrograms(renderer);
  for (let i = 0; i < 5; i++) {
    const meshes = [meshOf('a'), meshOf('a'), meshOf('b')];
    for (const m of meshes) renderer.compile(m, new PerspectiveCamera());
    for (const m of meshes) m.material.dispose();
  }
  expect(made()).toBe(2);
  // One material each is kept, without the tables of its scene.
  expect([...programs.values()].map((p) => p.users)).toEqual([1, 1]);
  expect(held()).toBe(0);
  undo();
  expect(programs.size).toBe(0);
});

it('starts all programs first and uses each only when it is ready', () => {
  const { renderer, programs, drawn } = fakeRenderer();
  const ctx = createRenderContext(renderer, defaultQuality('high'));
  ctx.shared.uRelBeta.value = 0.5;
  ctx.shared.uResolution.value.set(1920, 1080);
  const scene = new Scene();
  const [a, b, twin] = [meshOf('a'), meshOf('b'), meshOf('a')];
  scene.add(a!, b!, twin!);
  let isGone = false;
  const warmup = new Warmup(ctx);
  warmup.add(
    (): Rehearsal => ({
      scene,
      camera: new PerspectiveCamera(),
      play() {
        ctx.shared.uRelBeta.value = 0.9;
        renderer.render(meshOf('offscreen'), new PerspectiveCamera());
      },
      dispose() {
        isGone = true;
      },
    }),
  );
  expect(warmup.step()).toBe(true);
  expect([...programs.keys()].sort()).toEqual(['a', 'b', 'offscreen']);
  expect(ctx.shared.uRelBeta.value).toBe(0.5);
  expect(ctx.shared.uResolution.value.x).toBe(1920);
  for (let i = 0; i < 10; i++) warmup.step();
  expect(drawn).toEqual([]);
  programs.get('b')!.ready = true;
  warmup.step();
  expect(drawn).toEqual([b]);
  for (const p of programs.values()) p.ready = true;
  for (let i = 0; i < 4; i++) warmup.step();
  // Its twin needs nothing new.
  expect(drawn).toHaveLength(3);
  expect(drawn).toContain(a);
  expect(isGone).toBe(true);
  expect(warmup.step()).toBe(false);
});

it('loads at once without a frame clock, and one graphics job per frame with one', async () => {
  let done = 0;
  function* job(): Parts {
    for (let i = 0; i < 4; i++) {
      done++;
      yield 'frame';
    }
  }
  void loadInParts(job(), undefined, () => true);
  expect(done).toBe(4);

  done = 0;
  let frame = () => {};
  const nextFrame = () => new Promise<void>((resolve) => (frame = resolve));
  let isWanted = true;
  const loading = loadInParts(job(), nextFrame, () => isWanted);
  expect(done).toBe(1);
  frame();
  await Promise.resolve();
  await Promise.resolve();
  expect(done).toBe(2);
  isWanted = false;
  frame();
  await loading;
  expect(done).toBe(2);
});
