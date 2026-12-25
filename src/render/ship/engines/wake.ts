import {
  AdditiveBlending,
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  GLSL3,
  type IUniform,
  Mesh,
  type Quaternion,
  ShaderMaterial,
  Vector3,
  Vector4,
} from 'three';
import type { Engines } from '.';
import shared from './glsl/shared.glsl?raw';
import wakeFrag from './glsl/wake.frag.glsl?raw';
import wakeVert from './glsl/wake.vert.glsl?raw';

const TUNING = {
  /** Points for each engine, how often one is laid, s, and the shortest way between two, world units. */
  points: 150,
  every: 1 / 45,
  step: 0.35,
  /** Its light adrift, under thrust, and what a boost adds. */
  light: { adrift: 0.2, thrust: 0.85, boost: 0.55 },
  /** Half its width at the engine, as a share of what the style gives, and how it grows with its age. */
  width: { start: 0.55, thrust: 0.7 },
  /** It is blown back out of the engine at this speed under thrust, cu/s, and slowed by this much, 1/s. */
  blown: { speed: 26, drag: 3.2 },
  /** It fades this close to the camera, cu. */
  near: [4, 13],
  /** So far behind the engine it is as bright as it gets, cu. */
  takesOver: 45,
  least: 0.0012,
  /** A ship that is this much farther off than any flight explains was put there: cu/s, and cu. */
  jump: { speed: 6000, more: 60 },
};

interface Point {
  /** In the world. */
  p: Vector3;
  v: Vector3;
  age: number;
  light: number;
  boost: number;
  run: number;
}

/**
 * The light that each engine leaves along the way it was flown. The strands lie still in space, so a ship that rolls
 * braids them. Its corners are relative to the ship: add it to something that is where the ship is and does not turn.
 */
export class Wake {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  readonly strands: Point[][];
  private readonly spare: Point[] = [];
  private readonly weave: IUniform<Vector4> = { value: new Vector4() };
  private readonly last = new Vector3();
  private readonly mouth = new Vector3();
  private readonly way = new Vector3();
  private readonly course = new Vector3();
  private since = 0;
  private isNew = true;

  constructor(
    private readonly engines: Engines,
    private readonly scale: number,
  ) {
    const n = (TUNING.points + 1) * engines.mounts.length;
    const geometry = new BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['aWay', 3],
      ['aHow', 4],
      ['aRun', 4],
    ] as const)
      geometry.setAttribute(
        name,
        new Float32BufferAttribute(n * 2 * size, size).setUsage(DynamicDrawUsage),
      );
    geometry.setIndex(new Array<number>(6 * n).fill(0));
    const [near, far] = TUNING.near;
    this.strands = engines.mounts.map(() => []);
    this.object = new Mesh(
      geometry,
      new ShaderMaterial({
        ...{ name: 'engine-wake', glslVersion: GLSL3 },
        vertexShader: shared + wakeVert,
        fragmentShader: shared + wakeFrag,
        uniforms: {
          ...(engines.uniforms as unknown as Record<string, IUniform>),
          uWeave: this.weave,
        },
        defines: {
          NEAR: `vec2(${near!.toFixed(2)}, ${far!.toFixed(2)})`,
          TAKES_OVER: TUNING.takesOver.toFixed(2),
          LEAST: TUNING.least.toFixed(5),
        },
        ...{ transparent: true, depthWrite: false, side: 2, blending: AdditiveBlending },
        premultipliedAlpha: true,
      }),
    );
    this.object.name = 'engine-wake';
    this.object.frustumCulled = false;
    this.object.renderOrder = 58;
  }

  /** Forgets where the ship was. */
  clear(): void {
    for (const strand of this.strands) this.spare.push(...strand.splice(0));
    this.since = 0;
    this.isNew = true;
    this.object.geometry.setDrawRange(0, 0);
  }

  update(ship: Vector3, attitude: Quaternion, dt: number): void {
    const { engines, strands, last, mouth, way, spare, scale } = this;
    const { points, every, step, light, blown, jump } = TUNING;
    if (!this.isNew && last.distanceTo(ship) > jump.speed * dt + jump.more) this.clear();
    const { uPush, uSurge } = engines.uniforms;
    const { life, weave } = engines.style.wake;
    this.weave.value.set(...weave);
    const slowed = Math.exp(-blown.drag * dt);
    for (const strand of strands) {
      for (const q of strand) {
        q.age += dt / life;
        q.p.addScaledVector(q.v, dt);
        q.v.multiplyScalar(slowed);
      }
      while (strand.length > 0 && strand[strand.length - 1]!.age >= 1) spare.push(strand.pop()!);
    }
    this.since += dt;
    const isDue = this.isNew || this.since >= every * 0.99;
    if (isDue) this.since = 0;
    this.isNew = false;
    last.copy(ship);
    way.set(0, 0, 1).applyQuaternion(attitude);
    let corner = 0;
    let tip = 0;
    engines.mounts.forEach(({ at }, k) => {
      const strand = strands[k]!;
      mouth
        .set(...at)
        .multiplyScalar(scale)
        .applyQuaternion(attitude)
        .add(ship);
      const head = strand[0];
      const far = head ? head.p.distanceTo(mouth) : 0;
      if (isDue && (!head || far > step)) {
        const q =
          spare.pop() ??
          ({ p: new Vector3(), v: new Vector3(), age: 0, light: 0, boost: 0, run: 0 } as Point);
        const push = uPush.value;
        q.p.copy(mouth);
        q.v.copy(way).multiplyScalar(blown.speed * (push + uSurge.value));
        q.age = 0;
        q.light = light.adrift + (light.thrust - light.adrift) * push + light.boost * uSurge.value;
        q.boost = uSurge.value;
        q.run = (head?.run ?? 0) + far;
        strand.unshift(q);
        if (strand.length > points) spare.push(strand.pop()!);
      }
      // One more point at the engine itself, so that the light never comes off it.
      const n = strand.length + 1;
      const first = strand[0];
      if (!first || n < 2) return;
      const run = first.run + first.p.distanceTo(mouth);
      for (let i = 0; i < n; i++) {
        const q = i === 0 ? first : strand[i - 1]!;
        const p = i === 0 ? mouth : q.p;
        const before = i <= 1 ? mouth : strand[i - 2]!.p;
        const after = i < n - 1 ? strand[i]!.p : p;
        this.lay(
          corner,
          p,
          before,
          after,
          q,
          i === 0 ? run : q.run,
          i === 0 ? 0 : run - q.run,
          i === 0,
          i === n - 1,
          k,
        );
        if (i < n - 1) {
          const c = corner;
          const index = this.object.geometry.index!;
          [c, c + 1, c + 2, c + 2, c + 1, c + 3].forEach((v, j) => {
            index.setX(tip + j, v);
          });
          tip += 6;
        }
        corner += 2;
      }
    });
    const { geometry } = this.object;
    for (const name of ['position', 'aWay', 'aHow', 'aRun'])
      geometry.getAttribute(name).needsUpdate = true;
    geometry.index!.needsUpdate = true;
    geometry.setDrawRange(0, tip);
  }

  /** The two corners at one point. */
  private lay(
    corner: number,
    p: Vector3,
    before: Vector3,
    after: Vector3,
    q: Point,
    run: number,
    behind: number,
    isHead: boolean,
    isEnd: boolean,
    strand: number,
  ): void {
    const { last, engines, course } = this;
    const { attributes } = this.object.geometry;
    const [position, along, how, runs] = [
      attributes.position!,
      attributes.aWay!,
      attributes.aHow!,
      attributes.aRun!,
    ];
    const { start, thrust } = TUNING.width;
    course.copy(before).sub(after);
    // Where two points are one, it runs back from the engine.
    if (course.lengthSq() < 1e-6) course.copy(this.way);
    const age = isHead ? 0 : Math.min(1, q.age);
    const grown = start + (1 - start) * Math.sqrt(age);
    const wide = engines.style.wake.wide * grown * (thrust + (1 - thrust) * Math.min(1, q.light));
    const light = isEnd ? 0 : q.light * (1 - age) ** 1.4;
    for (const side of [-1, 1]) {
      const c = corner + (side + 1) / 2;
      position.setXYZ(c, p.x - last.x, p.y - last.y, p.z - last.z);
      along.setXYZ(c, course.x, course.y, course.z);
      how.setXYZW(c, side, wide, light, q.boost);
      runs.setXYZW(c, run, age, strand + 1, behind);
    }
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
