import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Vector3,
} from 'three';

/** Values of `iData.w`, matched by `glsl/sprite.frag.glsl`. */
export const Sprite = { Flare: 0, Puff: 1, Spark: 2, Shock: 3, Smoke: 4 } as const;
export type Sprite = (typeof Sprite)[keyof typeof Sprite];

export interface Emission {
  kind: Sprite;
  position: Vector3;
  velocity: Vector3;
  life: number;
  size: number;
  /** Half-size gained per second. */
  growth: number;
  stretch: number;
  brightness: number;
  seed: number;
}

const TUNING = {
  flares: 3,
  particles: 60,
  /** Velocity lost per second, as an exponential rate. */
  drag: 2.2,
  /** Share of the ship's own movement that particles are left behind by. The rest they ride along. */
  slip: 0.12,
};

/** Fixed engine flares plus a ring-buffer particle pool, drawn as one instanced call. */
export class SpritePool {
  readonly geometry = new InstancedBufferGeometry();
  private readonly pos: InstancedBufferAttribute;
  private readonly axis: InstancedBufferAttribute;
  private readonly data: InstancedBufferAttribute;
  private readonly misc: InstancedBufferAttribute;
  private readonly live: {
    vx: number;
    vy: number;
    vz: number;
    age: number;
    life: number;
    growth: number;
  }[];
  private next = 0;

  constructor() {
    const n = TUNING.flares + TUNING.particles;
    const make = (size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(n * size), size);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    this.pos = make(3);
    this.axis = make(3);
    this.data = make(4);
    this.misc = make(2);
    const quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
    this.geometry.setAttribute('position', new BufferAttribute(quad, 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.geometry.setAttribute('iPos', this.pos);
    this.geometry.setAttribute('iAxis', this.axis);
    this.geometry.setAttribute('iData', this.data);
    this.geometry.setAttribute('iMisc', this.misc);
    this.geometry.instanceCount = n;
    this.live = Array.from({ length: TUNING.particles }, () => ({
      vx: 0,
      vy: 0,
      vz: 0,
      age: 1,
      life: 0,
      growth: 0,
    }));
  }

  get activeParticles(): number {
    return this.live.reduce((n, p) => n + (p.age < p.life ? 1 : 0), 0);
  }

  setFlare(i: number, p: Vector3, size: number, brightness: number): void {
    this.pos.setXYZ(i, p.x, p.y, p.z);
    this.data.setXYZW(i, size, 0, 0, Sprite.Flare);
    this.misc.setXY(i, brightness, 0);
  }

  emit(e: Emission): void {
    const slot = this.next;
    this.next = (this.next + 1) % TUNING.particles;
    const p = this.live[slot]!;
    p.vx = e.velocity.x;
    p.vy = e.velocity.y;
    p.vz = e.velocity.z;
    p.age = 0;
    p.life = e.life;
    p.growth = e.growth;
    const i = slot + TUNING.flares;
    this.pos.setXYZ(i, e.position.x, e.position.y, e.position.z);
    this.axis.setXYZ(i, 0, 0, 0);
    if (e.stretch !== 0) {
      const speed = e.velocity.length() || 1;
      this.axis.setXYZ(i, e.velocity.x / speed, e.velocity.y / speed, e.velocity.z / speed);
    }
    this.data.setXYZW(i, e.size, e.stretch, 0, e.kind);
    this.misc.setXY(i, e.brightness, e.seed);
  }

  /** Drops every live particle, for when the ship is moved to a new place. */
  clear(): void {
    for (const p of this.live) p.age = p.life;
  }

  update(dt: number, moved: Vector3): void {
    const drag = Math.exp(-TUNING.drag * dt);
    for (let k = 0; k < this.live.length; k++) {
      const p = this.live[k]!;
      const i = k + TUNING.flares;
      if (p.age >= p.life) {
        this.data.setX(i, 0);
        continue;
      }
      p.age += dt;
      this.pos.setXYZ(
        i,
        this.pos.getX(i) + p.vx * dt - moved.x * TUNING.slip,
        this.pos.getY(i) + p.vy * dt - moved.y * TUNING.slip,
        this.pos.getZ(i) + p.vz * dt - moved.z * TUNING.slip,
      );
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      this.data.setX(i, this.data.getX(i) + p.growth * dt);
      this.data.setZ(i, Math.min(p.age / p.life, 1));
    }
    this.pos.needsUpdate = true;
    this.axis.needsUpdate = true;
    this.data.needsUpdate = true;
    this.misc.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}
