import { Mesh, ShaderMaterial, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { BAKE_ORDER, type BakeOptions, BakeQueue } from './bakeQueue';

function setup() {
  let target: unknown = 'screen';
  const programs: { isReady(): boolean }[] = [];
  const renderer = {
    autoClear: true,
    getRenderTarget: () => target,
    getActiveCubeFace: () => 0,
    setRenderTarget: (t: unknown) => {
      target = t;
    },
    compile() {},
    properties: { get: () => ({ currentProgram: programs[0] }) },
  };
  const queue = new BakeQueue(renderer as unknown as WebGLRenderer);
  const log: string[] = [];
  const add = (name: string, slices: number, options: Partial<BakeOptions> = {}) => {
    let left = slices;
    const bake = queue.add({
      ...{ name, order: BAKE_ORDER.near, ms: 4 },
      slice() {
        log.push(name);
        renderer.setRenderTarget(name);
        return --left > 0;
      },
      ...options,
    });
    return bake;
  };
  /** What was baked in each of the next frames. */
  const frames = (n: number, ms?: number) =>
    Array.from({ length: n }, () => {
      log.length = 0;
      queue.run(ms);
      return log.join(' ');
    });
  return { queue, renderer, programs, log, add, frames };
}

describe('the queue of bakes', () => {
  it('takes turns: what belongs first is done first, however it was added', () => {
    const { add, frames, queue } = setup();
    add('rock', 2);
    add('star', 2, { order: BAKE_ORDER.goal });
    add('small', 1, { order: BAKE_ORDER.preview });
    expect(frames(6)).toEqual(['small', 'star', 'star', 'rock', 'rock', '']);
    expect(queue.isIdle).toBe(true);
  });

  it('fits as many slices into a frame as the budget has room for', () => {
    const { add, frames } = setup();
    add('a', 6, { ms: 1.3 });
    expect(frames(2)).toEqual(['a a a', 'a a a']);
  });

  it('saves up for a slice that costs more than a frame has', () => {
    const { add, frames } = setup();
    add('big', 2, { ms: 11 });
    expect(frames(6)).toEqual(['', '', 'big', '', '', 'big']);
  });

  it('bakes less while the frame itself is slow, but never stops', () => {
    const { add, frames } = setup();
    add('a', 9);
    expect(frames(8, 20)).toEqual(['', '', '', 'a', '', '', '', 'a']);
    add('huge', 1, { ms: 500, order: BAKE_ORDER.preview });
    expect(frames(6, 20)).toEqual(['', '', '', '', '', 'huge']);
  });

  it('puts what is on screen before other things of its kind', () => {
    const { add, frames } = setup();
    add('behind', 1);
    const seen = add('seen', 1);
    seen.want();
    expect(frames(2)).toEqual(['seen', 'behind']);
  });

  it('leaves a lazy bake alone until it is wanted', () => {
    const { add, frames, queue } = setup();
    const sky = add('sky', 3, { isLazy: true });
    expect(frames(2)).toEqual(['', '']);
    expect(queue.isIdle).toBe(true);
    sky.want();
    expect(frames(4)).toEqual(['sky', 'sky', '', '']);
    expect(sky.isDone).toBe(false);
  });

  it('bakes for somebody who waits in a loop without drawing frames', () => {
    const { add, log } = setup();
    const sky = add('sky', 3, { isLazy: true });
    let calls = 0;
    while (!sky.isDone && calls < 20) {
      sky.want();
      calls++;
    }
    expect(log).toEqual(['sky', 'sky', 'sky']);
    expect(calls).toBe(5);
  });

  it('does not bake outside its turn when a thing is wanted by its update and by its prepare', () => {
    const { add, frames, log } = setup();
    const sky = add('sky', 9, { isLazy: true });
    for (let i = 0; i < 3; i++) {
      log.length = 0;
      sky.want();
      sky.want();
      expect(log).toEqual([]);
      expect(frames(1)).toEqual(['sky']);
    }
  });

  it('can finish, begin again and be forgotten', () => {
    const { add, frames, log } = setup();
    const a = add('a', 3);
    a.finish();
    expect(log.length).toBe(3);
    expect(a.isDone).toBe(true);
    a.again();
    expect(a.isDone).toBe(false);
    expect(frames(2)).toEqual(['a', '']);
    a.again();
    a.cancel();
    expect(frames(1)).toEqual(['']);
  });

  it('lets others go first while shaders compile', () => {
    const { add, frames, programs } = setup();
    let isReady = false;
    programs.push({ isReady: () => isReady });
    const meshes = [new Mesh(undefined, new ShaderMaterial())];
    add('new', 1, { meshes, order: BAKE_ORDER.goal });
    add('old', 1);
    expect(frames(2)).toEqual(['old', '']);
    isReady = true;
    expect(frames(1)).toEqual(['new']);
  });

  it('puts the render target and autoClear back', () => {
    const { add, frames, renderer } = setup();
    add('a', 1);
    frames(1);
    expect(renderer.getRenderTarget()).toBe('screen');
    expect(renderer.autoClear).toBe(true);
  });
});
