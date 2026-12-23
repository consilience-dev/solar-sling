import {
  Color,
  GLSL3,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { CruiseState } from '@/contracts';
import { makeRng } from '@/core/prng';
import { toOverlay } from '../core/overlay';
import { GAME_COLORS } from '../core/palettes';
import { TIERS } from '../core/quality';
import type { RenderContext } from '../core/types';
import type { CruiseFxEvent, Mastery } from './mastery';
import type { CruisePose } from './pose';
import { Spark, type Sparks } from './sparks';

const TUNING = {
  capacity: 260,
  /** Fuel pickups of at least this much are drawn as blooms. */
  bloomAmount: 15,
  wispSize: 6,
  bloomSize: 17,
  /** A bloom never looks smaller than this share of the screen height, so it shows from far away. */
  bloomMinScreen: 0.014,
  fuelAhead: 2600,
  halo: 5,
  flowRate: 3,
  wind: { count: 46, radius: [5, 17] as const, length: 7, span: 74, back: 22, speed: 1.25 },
  trail: { length: 30, width: 0.6, gain: 1.1 },
  burst: { rocks: 34, sparks: 46, speed: 34, life: 0.95, carry: 0.93 },
  pop: { sparks: 12, speed: 15, life: 0.45 },
  flash: { damage: 0.75, decay: 3.2, calm: 0.25 },
  swoosh: { seconds: 1.1, streaks: 18 },
  bow: 0.05,
};

const GOLD = new Color(1, 0.55, 0.12);
const PALE = new Color(1, 0.8, 0.45);
const EMBER = new Color(1, 0.42, 0.12);
const BOW = new Color(0.4, 0.75, 1);
const HULL = new Color(1, 0.12, 0.16);
const HEAT = new Color(1, 0.3, 0.06);

interface Particle {
  kind: number;
  p: Vector3;
  v: Vector3;
  color: Color;
  gain: number;
  size: number;
  grow: number;
  stretch: number;
  age: number;
  life: number;
  cover: number;
  /** Stays on the ship, whatever way it moves. */
  follows?: boolean;
}

/** Light effects around the ship: fuel, dodge ring, flow wind, bursts, pops, damage flash. */
export class CruiseEffects {
  readonly vignette: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly particles: Particle[] = [];
  private readonly rng;
  private readonly amount: number;
  private readonly wind: Float32Array;
  private flow = 0;
  private hurt = 0;
  private swoosh = 0;
  private readonly side = new Vector3();
  private readonly lift = new Vector3();
  private readonly v = new Vector3();
  private readonly tint = { value: new Color() };
  private readonly strength = { value: 0 };

  constructor(
    private readonly ctx: RenderContext,
    private readonly sparks: Sparks,
    seed: number,
  ) {
    this.rng = makeRng(seed).fork('cruise-effects');
    this.amount = Math.max(0.4, Math.min(1, TIERS[ctx.quality.tier].particles));
    const { count, radius } = TUNING.wind;
    this.wind = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      this.wind.set(
        [this.rng.range(0, 6.283), this.rng.range(...radius), this.rng.float(), this.rng.float()],
        i * 4,
      );
    }
    this.vignette = toOverlay(
      new Mesh(
        new PlaneGeometry(2, 2),
        new ShaderMaterial({
          glslVersion: GLSL3,
          vertexShader:
            'out vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: `uniform vec3 uTint; uniform float uStrength; in vec2 vP; out vec4 outColor;
            void main() {
              float edge = smoothstep(0.55, 1.5, length(vP * vec2(1.0, 0.9)));
              outColor = vec4(uTint, uStrength * edge);
            }`,
          uniforms: { uTint: this.tint, uStrength: this.strength },
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      ),
    );
    this.vignette.name = 'cruise-vignette';
    this.vignette.frustumCulled = false;
    this.vignette.renderOrder = 5;
  }

  handle(events: readonly CruiseFxEvent[], s: CruiseState, pose: CruisePose): void {
    const { hazards } = s.leg;
    for (const e of events) {
      switch (e.type) {
        case 'boost':
          this.ring(pose, GAME_COLORS.boost, 4, 13, 0.55);
          this.spray(pose.position, pose, GAME_COLORS.boost, 14, 18, 0.5);
          break;
        case 'dodge':
          this.ring(pose, BOW, 5, 11, 0.4);
          break;
        case 'dodgeReset':
          this.ring(pose, PALE, 3, 6, 0.3);
          break;
        case 'pickup':
          this.pop(e.x, e.y, -e.z, pose, GAME_COLORS[e.kind], e.amount >= TUNING.bloomAmount);
          break;
        case 'flyby':
          this.swoosh = TUNING.swoosh.seconds;
          this.ring(pose, GAME_COLORS.gain, 5, 16, 0.6);
          break;
        case 'demolish': {
          const h = hazards[e.hazard];
          if (h) this.demolish(h.x, h.y, -h.z, h.radius, pose);
          break;
        }
        case 'flowStart':
          this.ring(pose, GOLD, 5, 12, 0.6);
          break;
        case 'damage':
          this.hurt = 1;
          this.spray(pose.position, pose, EMBER, 22, 26, 0.6);
          break;
      }
    }
  }

  update(
    s: CruiseState,
    pose: CruisePose,
    m: Mastery,
    camera: PerspectiveCamera,
    speed: number,
    time: number,
    dt: number,
  ): void {
    const { sparks } = this;
    this.side.crossVectors(pose.heading, this.v.set(0, 1, 0)).normalize();
    this.lift.crossVectors(this.side, pose.heading);
    this.flow += ((m.flow ? 1 : 0) - this.flow) * (1 - Math.exp(-TUNING.flowRate * dt));
    sparks.begin(pose.heading);
    this.fuel(s, pose, camera);
    this.bow(pose);
    this.flowTrail(pose, speed, time);
    this.flybyTrail(pose, dt);
    this.fly(pose, dt);
    sparks.end();
    const calm = this.ctx.quality.reducedFlashing;
    this.hurt = Math.max(0, this.hurt - TUNING.flash.decay * dt * (calm ? 0.4 : 1));
    const heat = Math.max(0, pose.heat - 0.3) * 0.45;
    const hit = this.hurt * (calm ? TUNING.flash.calm : TUNING.flash.damage);
    this.tint.value.copy(hit > heat ? HULL : HEAT);
    this.strength.value = Math.max(hit, heat);
    this.vignette.visible = this.strength.value > 0.005;
  }

  /** Wisps, blooms and the halos that make other cargo easy to spot. */
  private fuel(s: CruiseState, pose: CruisePose, camera: PerspectiveCamera): void {
    const half = Math.tan((camera.fov * Math.PI) / 360);
    s.leg.pickups.forEach((k, i) => {
      if (s.pickupTaken[i]) return;
      const ahead = pose.position.z + k.z;
      if (ahead < -6 || ahead > TUNING.fuelAhead) return;
      const seed = (i * 0.618) % 1;
      // Gone by the time it would sit between the camera and the ship.
      const fade = Math.min(1, (TUNING.fuelAhead - ahead) / 500, Math.max(0, (ahead + 6) / 14));
      const color = GAME_COLORS[k.kind];
      if (k.kind !== 'fuel') {
        this.sparks.add(Spark.Glow, k.x, k.y, -k.z, TUNING.halo * 1.7, color, 0.55 * fade);
        return;
      }
      if (k.amount >= TUNING.bloomAmount) {
        const size = Math.max(TUNING.bloomSize, TUNING.bloomMinScreen * 2 * half * ahead);
        this.sparks.add(Spark.Bloom, k.x, k.y, -k.z, size, color, 2 * fade, 0, seed);
        this.sparks.add(Spark.Glow, k.x, k.y, -k.z, size * 2.2, color, 0.5 * fade);
      } else {
        this.sparks.add(Spark.Wisp, k.x, k.y, -k.z, TUNING.wispSize, color, 1.6 * fade, 0, seed);
      }
    });
  }

  /** Gas piling up on the shield. It brightens with gamma. */
  private bow(pose: CruisePose): void {
    const p = this.v.copy(pose.position).addScaledVector(pose.heading, 2.4);
    this.sparks.add(Spark.Glow, p.x, p.y, p.z, 4.6, BOW, TUNING.bow * (pose.gamma - 1));
  }

  private flowTrail(pose: CruisePose, speed: number, time: number): void {
    const f = this.flow;
    if (f < 0.01) return;
    const { wind, trail } = TUNING;
    const n = pose.heading;
    for (const offset of [-0.66, 0, 0.66]) {
      const c = this.v
        .copy(pose.position)
        .addScaledVector(this.side, offset)
        .addScaledVector(n, -trail.length / 2 - 1.5);
      const h = trail.length / 2;
      const wide = offset === 0 ? 1 : 0.45;
      const color = offset === 0 ? GOLD : PALE;
      this.sparks.add(
        Spark.Streak,
        c.x,
        c.y,
        c.z,
        trail.width * wide,
        color,
        trail.gain * f,
        0,
        0,
        n.x * h,
        n.y * h,
        n.z * h,
      );
    }
    // Air rushing past on a tunnel around the ship, never in front of the view ahead.
    for (let i = 0; i < wind.count * this.amount; i++) {
      const a = this.wind[i * 4]!;
      const r = this.wind[i * 4 + 1]!;
      const phase = (this.wind[i * 4 + 2]! - (time * speed * wind.speed) / 150 + 1e4) % 1;
      const along = phase * wind.span - wind.back;
      const fade = Math.sin(phase * Math.PI);
      const p = this.v
        .copy(pose.position)
        .addScaledVector(this.side, Math.cos(a) * r)
        .addScaledVector(this.lift, Math.sin(a) * r)
        .addScaledVector(n, along);
      const h = wind.length;
      this.sparks.add(
        Spark.Streak,
        p.x,
        p.y,
        p.z,
        0.07,
        PALE,
        1.5 * f * fade,
        0,
        0,
        n.x * h,
        n.y * h,
        n.z * h,
      );
    }
  }

  private flybyTrail(pose: CruisePose, dt: number): void {
    if (this.swoosh <= 0) return;
    this.swoosh = Math.max(0, this.swoosh - dt);
    const t = this.swoosh / TUNING.swoosh.seconds;
    const n = pose.heading;
    for (let i = 0; i < TUNING.swoosh.streaks; i++) {
      const a = (i / TUNING.swoosh.streaks) * 6.283 + (1 - t) * 5;
      const r = 2.6 + 3.2 * (1 - t);
      const p = this.v
        .copy(pose.position)
        .addScaledVector(this.side, Math.cos(a) * r)
        .addScaledVector(this.lift, Math.sin(a) * r * 0.7)
        .addScaledVector(n, -7);
      this.sparks.add(
        Spark.Streak,
        p.x,
        p.y,
        p.z,
        0.13,
        GAME_COLORS.gain,
        2.2 * t,
        0,
        0,
        n.x * 7,
        n.y * 7,
        n.z * 7,
      );
    }
  }

  private emit(o: Omit<Particle, 'age'>): void {
    if (this.particles.length < TUNING.capacity) this.particles.push({ ...o, age: 0 });
  }

  private ring(pose: CruisePose, color: Color, gain: number, grow: number, life: number): void {
    this.emit({
      kind: Spark.Ring,
      p: pose.position.clone(),
      v: this.shipVelocity(pose, 1),
      color,
      gain,
      size: 2.4,
      grow,
      stretch: 0,
      life,
      cover: 0,
      follows: true,
    });
  }

  /** World velocity of something that keeps up with a share of the ship's speed. */
  private shipVelocity(pose: CruisePose, share: number): Vector3 {
    return pose.heading.clone().multiplyScalar(150 * (0.55 + 0.45 * pose.beta) * share);
  }

  private spray(
    at: Vector3,
    pose: CruisePose,
    color: Color,
    count: number,
    speed: number,
    life: number,
  ): void {
    for (let i = 0; i < count * this.amount; i++) {
      const v = this.shipVelocity(pose, 0.95);
      v.add(
        this.v
          .set(this.rng.normal(), this.rng.normal(), this.rng.normal())
          .multiplyScalar(speed * 0.5),
      );
      this.emit({
        kind: Spark.Streak,
        p: at.clone(),
        v,
        color,
        gain: 3,
        size: 0.09,
        grow: 0,
        stretch: 0.05,
        life: life * this.rng.range(0.5, 1),
        cover: 0,
      });
    }
  }

  private pop(x: number, y: number, z: number, pose: CruisePose, color: Color, big: boolean): void {
    const at = new Vector3(x, y, z).lerp(pose.position, 0.6);
    this.emit({
      kind: Spark.Glow,
      p: at,
      v: this.shipVelocity(pose, 1),
      color,
      gain: big ? 5 : 3,
      size: big ? 5 : 2.5,
      grow: big ? 26 : 12,
      stretch: 0,
      life: big ? 0.6 : 0.35,
      cover: 0,
    });
    this.spray(
      at,
      pose,
      color,
      TUNING.pop.sparks * (big ? 2 : 1),
      TUNING.pop.speed,
      TUNING.pop.life,
    );
    if (big) this.ring(pose, color, 4, 15, 0.5);
  }

  private demolish(x: number, y: number, z: number, radius: number, pose: CruisePose): void {
    const { burst } = TUNING;
    const at = new Vector3(x, y, z).lerp(pose.position, 0.35);
    this.emit({
      kind: Spark.Glow,
      p: at.clone(),
      v: this.shipVelocity(pose, 1),
      color: EMBER,
      gain: 9,
      size: radius,
      grow: 22,
      stretch: 0,
      life: 0.35,
      cover: 0,
    });
    this.ring(pose, GOLD, 5, 24, 0.55);
    this.spray(at, pose, EMBER, burst.sparks, burst.speed * 1.6, burst.life * 0.8);
    for (let i = 0; i < burst.rocks * this.amount; i++) {
      const v = this.shipVelocity(pose, burst.carry);
      const dir = new Vector3(this.rng.normal(), this.rng.normal(), this.rng.normal()).normalize();
      v.addScaledVector(dir, burst.speed * this.rng.range(0.4, 1.2));
      this.emit({
        kind: Spark.Glow,
        p: at.clone().addScaledVector(dir, radius * this.rng.range(0.2, 0.8)),
        v,
        color: i % 4 === 0 ? GAME_COLORS.scrap : EMBER,
        gain: i % 4 === 0 ? 2.4 : 1.4,
        size: radius * this.rng.range(0.08, 0.24),
        grow: 0,
        stretch: 0,
        life: burst.life * this.rng.range(0.6, 1.1),
        cover: 0.8,
      });
    }
  }

  private fly(pose: CruisePose, dt: number): void {
    const { particles } = this;
    let kept = 0;
    for (const q of particles) {
      q.age += dt;
      if (q.age >= q.life) continue;
      particles[kept++] = q;
      if (q.follows) q.p.copy(pose.position);
      else q.p.addScaledVector(q.v, dt);
      const t = q.age / q.life;
      const s = q.stretch;
      this.sparks.add(
        q.kind,
        q.p.x,
        q.p.y,
        q.p.z,
        q.size + q.grow * t * (2 - t),
        q.color,
        q.gain * (1 - t) ** 1.4,
        t,
        0,
        q.v.x * s,
        q.v.y * s,
        q.v.z * s,
        q.cover * (1 - t),
      );
    }
    particles.length = kept;
  }

  dispose(): void {
    this.vignette.removeFromParent();
    this.vignette.geometry.dispose();
    this.vignette.material.dispose();
    this.particles.length = 0;
  }
}
