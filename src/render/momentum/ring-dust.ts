import { CatmullRomCurve3, Color, NormalBlending, Vector3 } from 'three';
import { makeRng } from '@/core/prng';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import { Instances } from '../cruise/marks';
import { landmarkOf } from './landmark';
import { isDust, WISP_LAYOUT, type WispMesh, wispMesh } from './mist';

/**
 * Gas of a course that is an arc of a planet's ring: a flat band of pale dust in many thin lanes, which run on along
 * the way as the grooves of a real ring do. Its rule is the mist's. It lies still, so it is written only once.
 */
const TUNING = {
  /** How far the dust reaches, as a share of the tube that ships feel. */
  reach: 0.92,
  /**
   * Lanes side by side. Those of the band lie within `high` of its plane. Every `stray`th lies anywhere in the tube and
   * is faint, so that a ship sees dust wherever it feels it.
   */
  lanes: { count: 45, light: [0.18, 1] as const, high: 0.1, stray: 3, faint: 0.45 },
  /** One piece of a lane: half its length, cu, how much pieces overlap, and half its width as a share of the length. */
  piece: { half: [120, 250] as const, overlap: 1.5, wide: [0.012, 0.045] as const, cover: 0.5 },
  /** Single grains, which tell the speed. */
  grains: { count: 1600, half: [1, 2.6] as const, wide: 0.55, cover: 0.9 },
  pale: new Color(0.95, 0.86, 0.72),
  brown: new Color(0.62, 0.42, 0.33),
};

export class RingDust {
  readonly object: WispMesh;

  constructor(ctx: RenderContext, leg: momentum.FlightLeg) {
    const { reach, lanes, piece, grains, pale, brown } = TUNING;
    const items: number[][] = [];
    const rng = makeRng(leg.seed).fork('ring-dust');
    const [at, way, out, side] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    const body = landmarkOf(leg);
    for (const { tube } of leg.mist?.filter(isDust) ?? []) {
      if (!tube || tube.line.length < 2) continue;
      const curve = new CatmullRomCurve3(tube.line.map((p) => new Vector3(p.x, p.y, -p.z)));
      const long = curve.getLength();
      const put = (share: number, u: number, v: number, rest: readonly number[]) => {
        curve.getPointAt(share, at);
        curve.getTangentAt(share, way);
        // Flat over the ground of the world whose ring it is.
        out.set(0, 1, 0);
        if (body) out.set(at.x - body.x, at.y - body.y, at.z + body.z);
        side.crossVectors(way, out).normalize();
        out.crossVectors(side, way);
        at.addScaledVector(side, u * reach * tube.radius);
        at.addScaledVector(out, v * reach * tube.radius);
        const [half, light, phase, tone, wide] = rest as [number, number, number, number, number];
        items.push([at.x, at.y, at.z, half, way.x, way.y, way.z, light, phase, 0, 0, tone, wide]);
      };
      for (let i = 0; i < lanes.count; i++) {
        const u = (2 * (i + rng.range(0.2, 0.8))) / lanes.count - 1;
        const isStray = i % lanes.stray === 0;
        const light = piece.cover * (isStray ? lanes.faint : rng.range(...lanes.light));
        const v = rng.range(-1, 1) * (isStray ? Math.sqrt(1 - u * u) : lanes.high);
        const tone = rng.range(0, 1) ** 2;
        for (let far = rng.range(0, piece.half[0]); far < long; ) {
          const half = rng.range(...piece.half);
          const wide = rng.range(...piece.wide);
          put(far / long, u, v, [half, light, rng.range(0, 6), tone, wide]);
          far += (2 * half) / piece.overlap;
        }
      }
      for (let i = 0; i < grains.count; i++) {
        const [turn, r] = [rng.range(0, 2 * Math.PI), Math.sqrt(rng.range(0, 1))];
        const rest = [rng.range(...grains.half), grains.cover, 0, rng.range(0, 0.5), grains.wide];
        put(rng.range(0, 1), r * Math.cos(turn), r * Math.sin(turn), rest);
      }
    }
    this.object = wispMesh(ctx, 'ring-dust');
    const { material, geometry } = this.object;
    // It covers what is behind it, so that it is seen before a bright planet too.
    Object.assign(material, { blending: NormalBlending });
    material.defines.COVER = '';
    material.uniforms.uColor!.value = pale;
    material.uniforms.uWarm!.value = brown;
    const pool = new Instances(geometry, Math.max(1, items.length), WISP_LAYOUT);
    for (const item of items) {
      const i = pool.next();
      for (const [k, from] of [0, 4, 8].entries())
        pool.array(k).set(item.slice(from, from + 4), i * 4);
      pool.array(3)[i] = item[12]!;
    }
    pool.upload();
    this.object.visible = items.length > 0;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
