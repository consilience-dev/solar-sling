import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  type Color,
  type Data3DTexture,
  GLSL3,
  type IUniform,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { withNoise } from './places/sheet';
import streamFrag from './stream.frag.glsl?raw';
import streamVert from './stream.vert.glsl?raw';

const TUNING = {
  along: 110,
  /** How wide a thread and a veil are, in shares of the stream's own width there. */
  thread: [0.012, 0.045],
  veil: [0.5, 1],
  bright: [0.25, 1.3],
};

export interface StreamLook {
  threads: number;
  /** Broad faint sheets between the threads, torn into wisps. */
  veils: number;
  /** Half the width at its foot and at its end. */
  wide: readonly [number, number];
  /** How often it winds round itself on its way. */
  turns: number;
  /** How fast the gas runs, in lengths of the stream a second. */
  speed: number;
  tint: readonly [Color, Color];
  bright: number;
}

/**
 * Gas that is drawn from one place to another along a bow: many threads wound round each other, with knots that run along
 * them. All of it is one draw, and its way is worked out on the graphics card, so both of its ends may move.
 */
export class Stream {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** The four points of its bow, from the foot to the end. */
  readonly bow = [new Vector3(), new Vector3(), new Vector3(), new Vector3()] as const;
  private readonly uSpan: IUniform<Vector2> = { value: new Vector2(0, 0) };
  private readonly uPixel: IUniform<number> = { value: 0.001 };

  constructor(look: StreamLook, clock: IUniform<number>, noise: Data3DTexture) {
    const rng = makeRng(derive(0, 'stream'));
    const { along } = TUNING;
    const many = look.threads + look.veils;
    const row = (along + 1) * 2;
    const at = new Float32Array(many * row * 3);
    const own = new Float32Array(many * row * 4);
    const index: number[] = [];
    for (let i = 0; i < many; i++) {
      const isVeil = i < look.veils;
      const [least, most] = isVeil ? TUNING.veil : TUNING.thread;
      const mine = [
        rng.float() * Math.PI * 2,
        isVeil ? 0.35 * rng.float() : Math.sqrt(rng.float()),
        rng.range(0, 90),
        rng.range(TUNING.bright[0]!, TUNING.bright[1]!),
      ];
      const width = rng.range(least!, most!);
      for (let j = 0; j < row; j++) {
        const v = i * row + j;
        // How far along, which side of the ribbon, and its half width: below nothing for a veil.
        at.set([(j >> 1) / along, j % 2 ? 1 : -1, isVeil ? -width : width], v * 3);
        own.set(mine, v * 4);
        if (j < row - 2) index.push(...(j % 2 ? [v, v + 1, v + 2] : [v, v + 2, v + 1]));
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(at, 3));
    geometry.setAttribute('aOwn', new BufferAttribute(own, 4));
    geometry.setIndex(index);
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, transparent: true, depthWrite: false },
        blending: AdditiveBlending,
        uniforms: {
          ...{ uClock: clock, uNoise: { value: noise } },
          ...{ uSpan: this.uSpan, uPixel: this.uPixel, uBow: { value: this.bow } },
          ...{ uWide: { value: new Vector2(...look.wide) }, uTurns: { value: look.turns } },
          ...{ uSpeed: { value: look.speed }, uBright: { value: look.bright } },
          ...{ uA: { value: look.tint[0] }, uB: { value: look.tint[1] } },
        },
        vertexShader: streamVert,
        fragmentShader: withNoise(streamFrag),
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  /** Shows the part between two shares of its length. `pixel` is the width of one, as an angle. */
  show(from: number, to: number, pixel: number): void {
    this.uSpan.value.set(from, to);
    this.uPixel.value = pixel;
    this.mesh.visible = to > from;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
