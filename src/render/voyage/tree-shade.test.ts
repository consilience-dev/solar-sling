import {
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  PerspectiveCamera,
  Sphere,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { TreeShade } from './tree-shade';

const SUN = new Vector3(0.6, 0.8, 0).normalize();
const GROUND = 6_000_000;

function make() {
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  const shade = new TreeShade(shape, SUN);
  let drawn = 0;
  const renderer = {
    ...{ autoClear: false, getRenderTarget: () => null, setRenderTarget: () => {} },
    render: () => void drawn++,
  } as unknown as WebGLRenderer;
  const camera = new PerspectiveCamera();
  const add = (key: string) => {
    const trees = new InstancedBufferGeometry();
    trees.setAttribute('aTree', new InstancedBufferAttribute(new Float32Array(4), 4));
    trees.setAttribute('aNature', new InstancedBufferAttribute(new Float32Array(4), 4));
    trees.boundingSphere = new Sphere(new Vector3(), 50);
    shade.add(key, trees, new Vector3(0, 1, 0));
  };
  /** One picture with the eye at `x`: was the map drawn? */
  const picture = (x: number, keys: string[]): boolean => {
    const eye = new Vector3(x, GROUND + 100, 0);
    const before = drawn;
    shade.aim(eye, 100, camera);
    for (const key of keys) shade.show(key, new Matrix4(), eye, new Vector3(0, GROUND, 0));
    shade.render(renderer, camera);
    return drawn > before;
  };
  return { shade, add, picture };
}

describe('the shadows of single trees', () => {
  it('are drawn again only when the eye has moved on or another wood comes in', () => {
    const { shade, add, picture } = make();
    add('a');
    add('b');
    expect(picture(0, ['a'])).toBe(true);
    expect(picture(0, ['a'])).toBe(false);
    expect(picture(5, ['a'])).toBe(false);
    expect(picture(5, ['a', 'b'])).toBe(true);
    expect(picture(6, ['a', 'b'])).toBe(false);
    expect(picture(60, ['a', 'b'])).toBe(true);
    shade.drop('a');
    add('a');
    expect(picture(60, ['a', 'b'])).toBe(true);
    shade.lost();
    expect(picture(60, ['a', 'b'])).toBe(true);
  });

  it('stay on their ground while the map is kept', () => {
    const { shade, add, picture } = make();
    add('a');
    const across = () => {
      const { uShadeAt, uShadeSide } = shade.uniforms;
      return uShadeAt.value.x + eyeAt * uShadeSide.value.x;
    };
    let eyeAt = 0;
    picture(eyeAt, ['a']);
    const first = across();
    eyeAt = 7;
    expect(picture(eyeAt, ['a'])).toBe(false);
    expect(across()).toBeCloseTo(first, 6);
  });
});
