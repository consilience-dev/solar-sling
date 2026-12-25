import {
  type Camera,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { expect, it, vi } from 'vitest';
import { createRenderContext } from '../../core/context';
import { defaultQuality } from '../../core/quality';
import { HalfSky } from './half';

it('gives the picture at half size to the camera it was drawn for, and to no other', () => {
  const seen = { while: null as unknown, size: [0, 0] };
  const renderer = {
    autoClear: true,
    getRenderTarget: () => 'before',
    setRenderTarget: vi.fn(),
    clear: vi.fn(),
    render(scene: Scene, camera: Camera) {
      const [source] = scene.children as Mesh[];
      source!.onBeforeRender(gl, scene, camera, source!.geometry, source!.material as never, null!);
      seen.while = { ...half.uniforms.uHalf };
      const { width, height } = renderer.setRenderTarget.mock.lastCall![0];
      seen.size = [width, height];
    },
  };
  const gl = renderer as unknown as WebGLRenderer;
  const ctx = createRenderContext(gl, defaultQuality('high'));
  ctx.shared.uResolution.value.set(1001, 600);
  const half = new HalfSky(ctx);
  const sky = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: half.uniforms }));
  half.serve(sky);
  const isHalfFor = (camera: Camera) => {
    sky.onBeforeRender(gl, null!, camera, sky.geometry, sky.material as never, null!);
    return half.uniforms.uIsHalf.value;
  };
  const [ours, mirror] = [new PerspectiveCamera(), new PerspectiveCamera()];
  expect(isHalfFor(ours)).toBe(false);

  half.draw(ours);
  expect(seen.size).toEqual([501, 300]);
  // Reading the picture while it is drawn is an error in WebGL.
  expect(seen.while).toEqual({ value: null });
  expect(renderer.setRenderTarget.mock.lastCall![0]).toBe('before');
  expect(renderer.autoClear).toBe(true);
  expect(isHalfFor(ours)).toBe(true);
  expect(half.uniforms.uHalf.value).not.toBeNull();
  expect(isHalfFor(mirror)).toBe(false);

  half.forget();
  expect(isHalfFor(ours)).toBe(false);
});
