import {
  Color,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { CruiseHazard, LegSpec } from '@/contracts';
import { makeRng } from '@/core/prng';
import { PALETTES } from '../core/palettes';
import { TIERS } from '../core/quality';
import type { RenderContext } from '../core/types';
import { bendShare, sharedBeta } from './approach';
import puffFrag from './glsl/puff.frag.glsl?raw';
import puffVert from './glsl/puff.vert.glsl?raw';
import type { CruisePose } from './pose';
import { makePuffTexture } from './puffTexture';

type Cloud = Extract<CruiseHazard, { kind: 'dust' | 'darkCloud' }>;

const TUNING = {
  puffsPerCloud: 44,
  minPuffs: 14,
  /** Radius of one piece relative to its cloud. */
  puffSize: [0.34, 0.72] as const,
  spread: 0.78,
};

const LAYOUT = { iPuff: 4, iLook: 4, iCloud: 4, iBeta: 1 } as const;

/** Dust and dark clouds: soft pieces sorted back to front, one draw call for the whole leg. */
export class CruiseClouds {
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly texture = makePuffTexture();
  private readonly count: number;
  private readonly source: Record<keyof typeof LAYOUT, Float32Array>;
  private readonly order: number[];
  private readonly depth: Float32Array;
  private readonly ship = { value: new Vector3() };
  private readonly clouds: readonly Cloud[];
  private readonly stops: ReadonlyArray<readonly [Color, Color, Color]>;

  constructor(ctx: RenderContext, leg: LegSpec) {
    const clouds = leg.hazards.filter(
      (h): h is Cloud => h.kind === 'dust' || h.kind === 'darkCloud',
    );
    this.clouds = clouds;
    const each = Math.max(
      TUNING.minPuffs,
      Math.round(TUNING.puffsPerCloud * Math.min(1, TIERS[ctx.quality.tier].particles)),
    );
    this.count = clouds.length * each;
    this.source = {
      iPuff: new Float32Array(this.count * 4),
      iLook: new Float32Array(this.count * 4),
      iCloud: new Float32Array(this.count * 4),
      iBeta: new Float32Array(this.count),
    };
    const rng = makeRng(leg.seed).fork('cruise-clouds');
    clouds.forEach((h, c) => {
      for (let i = 0; i < each; i++) {
        const k = (c * each + i) * 4;
        const [lo, hi] = TUNING.puffSize;
        const size = rng.range(lo, hi) * h.radius;
        const y = rng.range(-1, 1);
        const a = rng.range(0, 2 * Math.PI);
        const ring = Math.sqrt(1 - y * y);
        const r = TUNING.spread * h.radius * rng.float() ** 0.6;
        this.source.iPuff.set(
          [h.x + r * ring * Math.cos(a), h.y + r * y * 0.8, -h.z + r * ring * Math.sin(a), size],
          k,
        );
        const depth = 1 - r / h.radius;
        const dark = h.kind === 'darkCloud' ? 1 : 0;
        this.source.iLook.set([rng.int(0, 3), rng.range(0, 6.28), depth, dark], k);
        this.source.iCloud.set([h.x, h.y, -h.z, h.radius], k);
      }
    });
    this.order = Array.from({ length: this.count }, (_, i) => i);
    this.depth = new Float32Array(this.count);

    const quad = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.getAttribute('position'));
    for (const [name, size] of Object.entries(LAYOUT))
      geometry.setAttribute(
        name,
        new InstancedBufferAttribute(new Float32Array(this.count * size), size),
      );
    geometry.instanceCount = this.count;
    const from = PALETTES[leg.backdrop.paletteFrom];
    const to = PALETTES[leg.backdrop.paletteTo];
    this.stops = [1, 2, 3, 4].map((i) => [from[i]!, to[i]!, new Color()] as const);
    const [uShadow, uMid, uBright, uAccent] = this.stops.map((s) => ({ value: s[2] }));
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: ctx.glsl(puffVert),
        fragmentShader: ctx.glsl(puffFrag),
        uniforms: {
          ...ctx.shared,
          uPuffs: { value: this.texture },
          uShip: this.ship,
          uShadow: uShadow!,
          uMid: uMid!,
          uBright: uBright!,
          uAccent: uAccent!,
        },
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    this.object.name = 'cruise-clouds';
    this.object.frustumCulled = false;
    this.object.renderOrder = 20;
    this.object.visible = this.count > 0;
  }

  update(pose: CruisePose, camera: PerspectiveCamera, speed: number): void {
    if (this.count === 0) return;
    this.ship.value.copy(pose.position);
    for (const [a, b, out] of this.stops) out.lerpColors(a, b, pose.progress);
    const { iPuff, iBeta } = this.source;
    const each = this.count / this.clouds.length;
    this.clouds.forEach((h, c) => {
      const beta = sharedBeta(pose.beta, bendShare(pose, -h.z, speed));
      iBeta.fill(beta, c * each, (c + 1) * each);
    });
    const eye = camera.position;
    for (let i = 0; i < this.count; i++) {
      const dx = iPuff[i * 4]! - eye.x;
      const dy = iPuff[i * 4 + 1]! - eye.y;
      const dz = iPuff[i * 4 + 2]! - eye.z;
      this.depth[i] = dx * dx + dy * dy + dz * dz;
    }
    this.order.sort((a, b) => this.depth[b]! - this.depth[a]!);
    for (const name of Object.keys(LAYOUT) as Array<keyof typeof LAYOUT>) {
      const attribute = this.object.geometry.getAttribute(name) as InstancedBufferAttribute;
      const out = attribute.array as Float32Array;
      const src = this.source[name];
      const size = LAYOUT[name];
      for (let i = 0; i < this.count; i++) {
        const from = this.order[i]! * size;
        for (let c = 0; c < size; c++) out[i * size + c] = src[from + c]!;
      }
      attribute.needsUpdate = true;
    }
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.texture.dispose();
  }
}
