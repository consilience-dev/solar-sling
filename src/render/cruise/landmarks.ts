import { Color, type PerspectiveCamera, Vector3 } from 'three';
import type { LegLandmark, LegSpec } from '@/contracts';
import { makeRng } from '@/core/prng';
import { PALETTES } from '../core/palettes';
import { bendShare, sharedBeta } from './approach';
import type { CruisePose } from './pose';
import { apparentSphere } from './rogues';
import { Spark, type Sparks } from './sparks';

const TUNING = {
  /** Rocks closer together than this belong to one field, cu. */
  reach: 420,
  minRocks: 4,
  puffs: 7,
  /** Size of one puff relative to its field. */
  puff: [0.45, 0.9] as const,
  gain: 0.11,
  /** The haze is gone at the first distance and full at the second, in field radii. */
  fade: [1.3, 3.2] as const,
  /** A field never looks smaller than this share of the screen height. */
  minScreen: 0.03,
  tints: ['#ff9a5c', '#ffc27a', '#d99aff'] as const,
  nebulaGain: 0.42,
  /** Blinking light of a wreck: share of the screen height, blinks per second. */
  lamp: { color: '#ffb03a', minScreen: 0.02, size: 14, gain: 2.2, rate: 0.8 },
  /** Lighthouse of a pulsar: turns per second, beam length and width in landmark radii. */
  pulsar: { color: '#a8c8ff', turns: 0.45, length: 2.6, width: 0.05, minScreen: 0.075, gain: 4 },
  /** Half size of the hulk as a share of its place, and the limits, cu. */
  wreck: { share: 0.27, min: 26, max: 95 },
};

/** The next `count` landmarks whose clear lane still lies ahead of sim depth `z`, nearest first. */
export const nextLandmarks = (leg: LegSpec, z: number, count: number): LegLandmark[] =>
  (leg.landmarks ?? [])
    .filter((l) => Math.max(l.gap.az, l.gap.bz) > z)
    .sort((a, b) => Math.max(a.gap.az, a.gap.bz) - Math.max(b.gap.az, b.gap.bz))
    .slice(0, count);

/** Radius of approach ring `i` of `count`. The last one may be tighter. */
export const ringRadiusOf = (leg: LegSpec, i: number, count: number): number =>
  i === count - 1 ? (leg.lastRingRadius ?? leg.ringRadius) : leg.ringRadius;

/** Half size of a wreck's hulk, cu. */
export function wreckSize(l: LegLandmark): number {
  const { share, min, max } = TUNING.wreck;
  return Math.min(max, Math.max(min, share * l.radius));
}

/** Where the hulk of a wreck floats: at its landmark, but never inside the clear lane. World axes. */
export function wreckPlace(l: LegLandmark): Vector3 {
  const { ax, ay, az, bx, by, bz, radius } = l.gap;
  const at = new Vector3(l.x, l.y, -l.z);
  const a = new Vector3(ax, ay, -az);
  const lane = new Vector3(bx, by, -bz).sub(a);
  const share = at.clone().sub(a).dot(lane) / Math.max(1e-6, lane.lengthSq());
  const closest = a.addScaledVector(lane, Math.min(1, Math.max(0, share)));
  const away = at.clone().sub(closest);
  const clear = radius + 1.15 * wreckSize(l);
  if (away.length() >= clear) return at;
  if (away.lengthSq() < 1e-6) away.set(0, 1, 0);
  return closest.addScaledVector(away.normalize(), clear);
}

export interface DebrisField {
  center: Vector3;
  radius: number;
}

/** Groups of rocks, by joining every rock to its neighbours. World axes. */
export function findFields(leg: LegSpec): DebrisField[] {
  const rocks = leg.hazards
    .filter((h) => h.kind === 'debris')
    .map((h) => new Vector3(h.x, h.y, -h.z));
  const left = new Set(rocks);
  const fields: DebrisField[] = [];
  for (const first of rocks) {
    if (!left.delete(first)) continue;
    const group = [first];
    for (const rock of group)
      for (const other of left)
        if (other.distanceTo(rock) < TUNING.reach) {
          left.delete(other);
          group.push(other);
        }
    if (group.length < TUNING.minRocks) continue;
    const center = group.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(group.length);
    const radius = Math.max(60, ...group.map((p) => p.distanceTo(center)));
    fields.push({ center, radius });
  }
  return fields;
}

interface Puff {
  field: DebrisField;
  offset: Vector3;
  size: number;
  tint: Color;
  gain: number;
  /** Drawn where it appears, like the gas it stands for. Rocks are drawn where they are. */
  bent: boolean;
}

/**
 * Makes places show from far away: sunlit dust around rock fields, the glow of a nebula, the lamp of a
 * wreck and the turning beam of a pulsar. Rogue planets have their own halo, see `rogues.ts`.
 */
export class LandmarkLights {
  private readonly puffs: Puff[] = [];
  private readonly lamps: Vector3[] = [];
  private readonly pulsars: DebrisField[] = [];
  private readonly at = new Vector3();
  private readonly beam = new Vector3();
  private readonly lamp = new Color(TUNING.lamp.color);
  private readonly pulse = new Color(TUNING.pulsar.color);

  constructor(leg: LegSpec) {
    const rng = makeRng(leg.seed).fork('cruise-landmarks');
    const cloud = (field: DebrisField, tint: Color, gain: number, bent: boolean) => {
      for (let i = 0; i < TUNING.puffs; i++) {
        const offset = new Vector3(rng.normal(), rng.normal() * 0.6, rng.normal());
        offset.multiplyScalar(0.4);
        this.puffs.push({ field, offset, size: rng.range(...TUNING.puff), tint, gain, bent });
      }
    };
    const landmarks = leg.landmarks ?? [];
    const fields = landmarks.length > 0 ? [] : findFields(leg);
    for (const l of landmarks) {
      const place = { center: new Vector3(l.x, l.y, -l.z), radius: l.radius };
      if (l.kind === 'asteroids') fields.push(place);
      else if (l.kind === 'nebula') {
        const palette = PALETTES[leg.backdrop[rng.chance(0.5) ? 'paletteFrom' : 'paletteTo']];
        cloud(place, palette[rng.int(3, 4)]!, TUNING.nebulaGain, true);
      } else if (l.kind === 'wreck') this.lamps.push(wreckPlace(l));
      else if (l.kind === 'pulsar') this.pulsars.push(place);
    }
    for (const field of fields) cloud(field, new Color(rng.pick(TUNING.tints)), TUNING.gain, false);
  }

  draw(
    sparks: Sparks,
    pose: CruisePose,
    camera: PerspectiveCamera,
    speed: number,
    time: number,
  ): void {
    const betaAt = (z: number) => sharedBeta(pose.beta, bendShare(pose, z, speed));
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const { at, beam } = this;
    const [from, to] = TUNING.fade;
    for (const { field, offset, size, tint, gain, bent } of this.puffs) {
      const far = field.center.distanceTo(pose.position);
      const fade = Math.min(1, Math.max(0, (far / field.radius - from) / (to - from)));
      if (fade === 0 || field.center.z > camera.position.z) continue;
      const radius = Math.max(field.radius, TUNING.minScreen * half * far);
      at.copy(field.center).addScaledVector(offset, radius);
      const beta = bent ? betaAt(field.center.z) : 0;
      const scale = apparentSphere(at, camera.position, pose.heading, beta, at);
      sparks.add(Spark.Glow, at.x, at.y, at.z, radius * size * scale, tint, gain * fade);
    }
    const { lamp, pulsar } = TUNING;
    const on = 0.25 + 0.75 * Math.max(0, Math.sin(time * lamp.rate * 2 * Math.PI)) ** 4;
    for (const p of this.lamps) {
      const size = Math.max(lamp.size, lamp.minScreen * half * p.distanceTo(camera.position));
      sparks.add(Spark.Glow, p.x, p.y, p.z, size, this.lamp, lamp.gain * on);
    }
    for (const { center, radius } of this.pulsars) {
      const scale = apparentSphere(center, camera.position, pose.heading, betaAt(center.z), at);
      const size = Math.max(
        radius * scale,
        pulsar.minScreen * half * at.distanceTo(camera.position),
      );
      const turn = time * pulsar.turns * 2 * Math.PI;
      beam
        .set(Math.cos(turn), 0.45, Math.sin(turn))
        .normalize()
        .multiplyScalar(size * pulsar.length);
      const { x, y, z } = at;
      const facing = 0.4 + 0.6 * Math.abs(Math.sin(turn)) ** 8;
      sparks.add(Spark.Glow, x, y, z, size * 0.6, this.pulse, pulsar.gain * facing);
      const wide = size * pulsar.width;
      sparks.add(
        Spark.Streak,
        x,
        y,
        z,
        wide,
        this.pulse,
        pulsar.gain,
        0,
        0,
        beam.x,
        beam.y,
        beam.z,
      );
    }
  }
}
