import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  GLSL3,
  HalfFloatType,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  WebGLRenderTarget,
} from 'three';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../core/types';
import { FullscreenPass } from '../post/fullscreen';
import bandFrag from './glsl/band.frag.glsl?raw';
import banksFrag from './glsl/banks.frag.glsl?raw';
import banksVert from './glsl/banks.vert.glsl?raw';

/**
 * The far banks of the stream that carries ship, rocks and rings. This gas travels with the ship, so the
 * stream's speed neither dims nor shifts it, and behind, where the stars go dark, it is what there is to steer by.
 * Its long folds run along the stream, so they meet at the point straight behind.
 */
const TUNING = {
  segments: [320, 72] as const,
  /** Cosine of the angle from straight ahead: nothing before the first, all of it from the second. */
  from: 0.35,
  full: -0.45,
  gain: 0.062,
  /** Folds: how many round the stream, how long, and how sharp. */
  waves: 11,
  round: [1.5, 11] as const,
  along: [0.3, 2.4] as const,
  sharp: 2.8,
  deep: new Color(0.34, 0.025, 0.05),
  bright: new Color(1, 0.2, 0.09),
  side: new Color(0.3, 0.07, 0.42),
  /**
   * The band of the galaxy, which is the horizon: its light with the eye at rest and fully open, the cosines to
   * straight ahead between which it takes over from the sky's own, and half the width of its heart and its glow.
   * Its picture is this many texels round and high, and goes this far up and down, as a height on a unit sphere.
   */
  band: {
    ...{ light: [0.13, 0.3] as const, ahead: [0.9, 0.35] as const, wide: [0.085, 0.24] as const },
    ...{ size: [2048, 384] as const, reach: 0.6 },
  },
};

/** Light of the banks in every direction of a unit sphere. `dirs` holds x, y, z in world axes. */
export function bankLight(dirs: ArrayLike<number>, seed: number): Float32Array {
  const { waves, round, along, sharp, from, full, deep, bright, side } = TUNING;
  const rng = makeRng(seed).fork('stream-banks');
  const folds = Array.from({ length: waves }, () => ({
    x: rng.range(...round) * (rng.chance(0.5) ? 1 : -1),
    y: rng.range(...round) * (rng.chance(0.5) ? 1 : -1),
    s: rng.range(...along),
    phase: rng.range(0, 2 * Math.PI),
  }));
  const out = new Float32Array(dirs.length);
  const color = new Color();
  for (let i = 0; i < dirs.length; i += 3) {
    const [x, y, z] = [dirs[i]!, dirs[i + 1]!, dirs[i + 2]!];
    const ahead = -z;
    const back = Math.min(1, Math.max(0, (from - ahead) / (from - full)));
    const r = Math.max(1e-3, Math.hypot(x, y));
    // Along a bank this grows evenly, as along the wall of a tunnel.
    const far = Math.max(-3, Math.min(3, ahead / r));
    const [u, v] = [x / r, y / r];
    let sum = 0;
    let bend = 0;
    folds.forEach((f, k) => {
      const wave = Math.sin(f.x * u + f.y * v + f.s * far + f.phase + 1.4 * bend);
      bend = wave;
      sum += wave / (1 + 0.22 * k);
    });
    const height = 0.5 + 0.5 * Math.tanh(0.9 * sum);
    // Straight behind, the folds would crowd into a knot.
    const open = Math.min(1, r / 0.3) ** 2;
    const light = back * back * (3 - 2 * back) * (0.1 + height ** sharp * open);
    color.copy(side).lerp(deep, back);
    color.lerp(bright, 0.55 * height ** (2 * sharp) * back);
    out.set([color.r * light, color.g * light, color.b * light], i);
  }
  return out;
}

const pair = (p: readonly number[]) => `vec2(${p.map((x) => x.toFixed(4)).join(', ')})`;

export class StreamBanks {
  readonly object: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly gain = { value: 0 };
  private readonly band = { value: 0 };
  /** The band is the same for a whole flight. Worked out anew for each pixel it was the dearest thing in the sky. */
  private readonly strip = new WebGLRenderTarget(...TUNING.band.size, {
    type: HalfFloatType,
    wrapS: RepeatWrapping,
    depthBuffer: false,
  });
  private isPainted = false;

  constructor(
    private readonly ctx: RenderContext,
    seed: number,
  ) {
    // The poles lie along the stream, so that the folds run along the mesh and not across it.
    const geometry = new SphereGeometry(1, ...TUNING.segments).rotateX(Math.PI / 2);
    const at = geometry.getAttribute('position').array;
    geometry.setAttribute('aLight', new BufferAttribute(bankLight(at, seed), 3));
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: banksVert,
        fragmentShader: ctx.glsl(banksFrag),
        uniforms: { uGain: this.gain, uBand: this.band, tBand: { value: this.strip.texture } },
        defines: { BAND_REACH: TUNING.band.reach.toFixed(4) },
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: 2,
      }),
    );
    this.object.name = 'stream-banks';
    this.object.frustumCulled = false;
    // After the stars, before the clouds.
    this.object.renderOrder = -850;
  }

  /**
   * `eye` is how far the eye has opened for the dark, 1 and up. `speed` is the stream's, in shares of light. `band` is
   * how much of the galaxy's band is left.
   */
  update(eye: number, speed: number, band = 1): void {
    this.gain.value = TUNING.gain * eye * speed;
    const [least, most] = TUNING.band.light;
    this.band.value = band * (least + (most - least) * Math.min(1, (eye - 1) / 2));
  }

  /** Before the main pass. It has work only once, and again when the graphics card has lost its memory. */
  prepare(): void {
    if (this.isPainted) return;
    this.isPainted = true;
    const { ahead, wide, reach } = TUNING.band;
    const [a, w] = [pair(ahead), pair(wide)];
    const defines = { BAND_AHEAD: a, BAND_WIDE: w, BAND_REACH: reach.toFixed(4) };
    const pass = new FullscreenPass(this.ctx.glsl(bandFrag), {}, { defines });
    pass.render(this.ctx.renderer, this.strip);
    pass.dispose();
  }
  contextRestored(): void {
    this.isPainted = false;
  }

  dispose(): void {
    this.strip.dispose();
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
