import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import { makeRng } from '@/core/prng';
import type { momentum } from '@/sim';
import { TIERS } from '../core/quality';
import type { RenderContext } from '../core/types';
import grainsFrag from './glsl/dust-grains.frag.glsl?raw';
import grainsVert from './glsl/dust-grains.vert.glsl?raw';
import sheetFrag from './glsl/dust-sheet.frag.glsl?raw';
import sheetVert from './glsl/dust-sheet.vert.glsl?raw';
import { landmarkOf } from './landmark';
import { isDust } from './mist';

/**
 * Gas of a course that is an arc of a planet's ring. Its rule is the mist's. A ring is countless grains: near the ship
 * they are seen one by one, wherever a ship feels them, and far away they run together into a flat pale sheet.
 */
const TUNING = {
  sheet: {
    /** Half its width as a share of the tube that ships feel, and pieces along it. */
    reach: 0.95,
    pieces: 220,
    /** Nearer to the eye than the first distance there is no sheet, and from the second all of it, cu. */
    near: [90, 420] as const,
    cover: 0.62,
    /** Share of the arc over which it ends. */
    ends: 0.05,
  },
  grains: {
    /** They fill a repeating box round the eye, cu, and are gone at its sides. */
    count: 6000,
    box: 230,
    /** Radius, cu: many specks, and few that are nearly lumps. */
    size: [0.07, 0.36] as const,
    /** The higher, the fewer are large. */
    rare: 3.5,
    /** A grain is drawn as the way it goes in this time, s, so that at a crawl it is a dot. */
    exposure: 0.012,
    /** They fade this near to the eye, cu. */
    close: [12, 34] as const,
    leastPx: 1.5,
  },
  pale: new Color(0.93, 0.84, 0.71),
  brown: new Color(0.5, 0.35, 0.3),
};

/** Points of a tube that the shader takes. A longer line is thinned out. */
const LINE = 12;
const float = (x: number) => x.toFixed(4);
const pair = (p: readonly number[]) => `vec2(${p.map(float).join(', ')})`;

export class RingDust {
  readonly object = new Group();
  private readonly velocity = { value: new Vector3() };
  private readonly pxPerUnit = { value: 1 };

  constructor(ctx: RenderContext, leg: momentum.FlightLeg) {
    this.object.name = 'ring-dust';
    const body = landmarkOf(leg);
    const middle = body ? new Vector3(body.x, body.y, -body.z) : null;
    for (const mist of leg.mist?.filter(isDust) ?? []) {
      if (!mist.tube || mist.tube.line.length < 2) continue;
      const { line, radius } = mist.tube;
      const curve = new CatmullRomCurve3(line.map((p) => new Vector3(p.x, p.y, -p.z)));
      this.addSheet(ctx, curve, radius, middle);
      this.addGrains(ctx, line, radius, mist.edge, leg.seed);
    }
  }

  private add(name: string, geometry: BufferGeometry, material: ShaderMaterial, order: number) {
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    this.object.add(mesh);
  }

  private addSheet(
    ctx: RenderContext,
    curve: CatmullRomCurve3,
    radius: number,
    middle: Vector3 | null,
  ) {
    const { reach, pieces, near, cover, ends } = TUNING.sheet;
    const { pale, brown } = TUNING;
    const position: number[] = [];
    const place: number[] = [];
    const index: number[] = [];
    const [at, way, out] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i <= pieces; i++) {
      curve.getPointAt(i / pieces, at);
      curve.getTangentAt(i / pieces, way);
      // Flat over the ground of the world whose ring it is.
      if (middle) out.copy(at).sub(middle);
      else out.set(0, 1, 0);
      way.cross(out).normalize();
      for (const side of [-1, 1]) {
        out.copy(at).addScaledVector(way, side * reach * radius);
        position.push(out.x, out.y, out.z);
        place.push(side, i / pieces);
      }
      const k = 2 * i;
      if (i < pieces) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
    geometry.setAttribute('aPlace', new Float32BufferAttribute(place, 2));
    geometry.setIndex(index);
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: sheetVert,
      fragmentShader: ctx.glsl(sheetFrag),
      uniforms: { uPale: { value: pale }, uBrown: { value: brown } },
      defines: {
        ...{ NEAR: pair(near), COVER: float(cover), ENDS: float(ends) },
        LONG: float(curve.getLength() / (2 * radius)),
      },
      transparent: true,
      depthWrite: false,
      side: 2,
    });
    this.add('dust-sheet', geometry, material, 48);
  }

  private addGrains(
    ctx: RenderContext,
    line: readonly momentum.FlightPickup[],
    radius: number,
    edge: number,
    seed: number,
  ) {
    const { box, size, rare, exposure, close, leastPx } = TUNING.grains;
    const count = Math.round(TUNING.grains.count * TIERS[ctx.quality.tier].particles);
    const { pale, brown } = TUNING;
    const rng = makeRng(seed).fork('ring-dust');
    const grains = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const own = size[0] + (size[1] - size[0]) * rng.float() ** rare;
      grains.set([rng.float(), rng.float(), rng.float(), own], i * 4);
    }
    const quad = new PlaneGeometry(2, 2);
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.getAttribute('position'));
    geometry.setAttribute('aGrain', new InstancedBufferAttribute(grains, 4));
    geometry.instanceCount = count;
    const points = Math.min(LINE, line.length);
    const thinned = Array.from({ length: points }, (_, i) => {
      const p = line[Math.round((i * (line.length - 1)) / (points - 1))]!;
      return new Vector3(p.x, p.y, -p.z);
    });
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: grainsVert,
      fragmentShader: grainsFrag,
      uniforms: {
        ...{ uPale: { value: pale }, uBrown: { value: brown }, uLine: { value: thinned } },
        ...{ uVelocity: this.velocity, uPxPerUnit: this.pxPerUnit },
      },
      defines: {
        ...{ POINTS: points, TUBE: pair([radius, edge]), BOX: float(box), CLOSE: pair(close) },
        ...{ EXPOSURE: float(exposure), LEAST_PX: float(leastPx) },
      },
      transparent: true,
      depthWrite: false,
      side: 2,
    });
    this.add('dust-grains', geometry, material, 50);
  }

  /** `velocity` is the ship's own, cu/s, and `fov` the camera's, degrees. */
  update(velocity: Vector3, fov: number): void {
    this.velocity.value.copy(velocity);
    this.pxPerUnit.value = Math.tan((fov * Math.PI) / 360) / 540;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { geometry, material } of this.object.children as Mesh<
      BufferGeometry,
      ShaderMaterial
    >[]) {
      geometry.dispose();
      material.dispose();
    }
  }
}
