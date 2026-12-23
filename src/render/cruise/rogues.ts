import {
  Color,
  type Mesh,
  Object3D,
  type PerspectiveCamera,
  type ShaderMaterial,
  Vector3,
} from 'three';
import type { BodySpec, BodyVisual, CruiseHazard, LegSpec, Rng } from '@/contracts';
import { makeRng } from '@/core/prng';
import { createBodyView } from '../bodies/registry';
import type { BodyView, LightInfo, RenderContext } from '../core/types';
import { bendShare, sharedBeta } from './approach';
import { type CruisePose, hazardAt } from './pose';
import { Spark, type Sparks } from './sparks';

type Rogue = Extract<CruiseHazard, { kind: 'rogue' }>;

const TUNING = {
  /** Bodies further away than this many cu are too small to matter. */
  far: 12000,
  /** Halo that makes a distant body stand out. It fades once the body itself is large on screen. */
  halo: { size: 2.6, minScreen: 0.022, gain: 0.9, fadeFrom: 0.03, fadeTo: 0.16 },
  /** Dark haze behind a planet, so that its disc stands out from the white core of the galaxy. */
  shade: { size: 2.3, cover: 0.85, fadeFrom: 0.2, fadeTo: 0.5 },
  haloColor: { brownDwarf: '#ff6a3a', neutronStar: '#bcd4ff' },
  /** Light from the galactic centre, ahead and above, and a cool fill from behind. */
  key: { offset: [-2600, 1500, -900] as const, color: [1, 0.82, 0.62] as const, intensity: 1.5 },
  fill: { offset: [1800, 300, 2200] as const, color: [0.45, 0.6, 1] as const, intensity: 0.5 },
  brownDwarfK: 1500,
};

const SHADE = new Color(0.01, 0.012, 0.03);

/** Colours of sunless worlds: frozen, stormy or still warm inside. */
const PLANETS = [
  { class: 'gasGiant', palette: ['#3a1450', '#b0486a', '#ffc08a'], atmosphere: 0.8 },
  { class: 'ice', palette: ['#16335c', '#4f9ac4', '#e2f6ff'], atmosphere: 0.6 },
  { class: 'lava', palette: ['#1c0d14', '#5a2320', '#ff8a3c'], atmosphere: 0.5 },
  { class: 'iceGiant', palette: ['#0f3a5a', '#2fa4b8', '#c8fff0'], atmosphere: 0.9 },
] as const;

function visualFor(h: Rogue, rng: Rng): BodyVisual {
  const seed = rng.int(0, 1e6);
  if (h.body === 'neutronStar')
    return { type: 'neutronStar', beams: true, beamHalfAngle: 0.12, magnetar: false, seed };
  if (h.body === 'brownDwarf')
    return {
      type: 'star',
      tempK: TUNING.brownDwarfK,
      lumClass: 'brownDwarf',
      activity: 0.5,
      coronaScale: 1.3,
      seed,
    };
  const look = rng.pick(PLANETS);
  const ringed = look.class.endsWith('Giant') && rng.chance(0.5);
  return {
    type: 'planet',
    class: look.class,
    palette: [look.palette[0], look.palette[1], look.palette[2]],
    seed,
    atmosphere: look.atmosphere,
    // Any ring stays well inside the flyby circle.
    rings: ringed ? { inner: 1.3, outer: 1.8, tint: look.palette[2] } : null,
    axisTilt: rng.range(0.5, 1.1),
    cityLights: false,
  };
}

function bodyFor(h: Rogue, id: number, rng: Rng): BodySpec {
  return {
    id,
    kind: h.body === 'planet' ? 'planet' : h.body,
    name: '',
    parent: -1,
    orbit: null,
    radius: h.radius,
    mass: 1,
    collide: 'bounce',
    damage: h.damage,
    anchor: null,
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    visual: visualFor(h, rng),
  };
}

/** True when the body's own shaders move it to where it appears. */
function bendsItself(object: Object3D): boolean {
  let found = false;
  object.traverse((o) => {
    const m = (o as Partial<Mesh>).material as ShaderMaterial | undefined;
    if (m?.vertexShader?.includes('relWorldPosition')) found = true;
  });
  return found;
}

/**
 * Where a small sphere appears to a moving observer, and how large. Aberration keeps circles round,
 * so moving and scaling the whole body is right for any body whose shaders ignore relativity.
 * Returns the scale.
 */
export function apparentSphere(
  rest: Vector3,
  eye: Vector3,
  heading: Vector3,
  beta: number,
  out: Vector3,
): number {
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  out.subVectors(rest, eye);
  const dist = out.length();
  if (dist < 1e-6 || beta === 0) {
    out.copy(rest);
    return 1;
  }
  out.divideScalar(dist);
  const along = out.dot(heading);
  const doppler = gamma * (1 + beta * along);
  out.addScaledVector(heading, -along).divideScalar(gamma);
  out.addScaledVector(heading, along + beta).normalize();
  out.multiplyScalar(dist).add(eye);
  return 1 / doppler;
}

/** Where a body is drawn. */
interface Place {
  /** Centre of the picture, world axes. */
  at: Vector3;
  /** Speed that the body's shaders bend by. It falls to 0 as the ship gets close. */
  beta: { value: number };
}

/** Sunless planets, brown dwarfs and neutron stars, drawn by the shared body views. */
export class CruiseRogues {
  readonly object = new Object3D();
  private readonly items: Array<
    Place & {
      hazard: Rogue;
      view: BodyView;
      holder: Object3D;
      bends: boolean;
      gamma: { value: number };
      glow: Color;
      /** Share of the screen height that the body covers. */
      size: number;
    }
  >;
  private readonly lights: LightInfo[] = [TUNING.key, TUNING.fill].map((l) => ({
    position: new Vector3(),
    color: new Color(...l.color),
    intensity: l.intensity,
    radius: 100,
  }));
  private readonly rest = new Vector3();
  private readonly seen = new Vector3();

  constructor(ctx: RenderContext, leg: LegSpec) {
    const rng = makeRng(leg.seed).fork('cruise-rogues');
    this.object.name = 'cruise-rogues';
    const rogues = leg.hazards.filter((h): h is Rogue => h.kind === 'rogue');
    this.items = rogues.map((hazard, i) => {
      const body = bodyFor(hazard, i, rng);
      const beta = { value: 0 };
      const gamma = { value: 1 };
      const shared = { ...ctx.shared, uRelBeta: beta, uRelGamma: gamma };
      const view = createBodyView(body, { ...ctx, shared });
      const glow = new Color(
        body.visual.type === 'planet'
          ? body.visual.palette[2]
          : TUNING.haloColor[hazard.body === 'neutronStar' ? 'neutronStar' : 'brownDwarf'],
      );
      const holder = new Object3D();
      holder.add(view.object);
      view.object.traverse((o) => {
        o.frustumCulled = false;
      });
      this.object.add(holder);
      return {
        hazard,
        view,
        holder,
        bends: bendsItself(view.object),
        beta,
        gamma,
        glow,
        size: 0,
        at: new Vector3(),
      };
    });
  }

  get places(): readonly Place[] {
    return this.items;
  }

  update(
    camera: PerspectiveCamera,
    pose: CruisePose,
    beta: number,
    speed: number,
    time: number,
    dt: number,
  ): void {
    const { rest, lights } = this;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    for (const item of this.items) {
      const { hazard: h, view, holder, bends } = item;
      hazardAt(h, pose.t, rest);
      rest.z *= -1;
      const bent = sharedBeta(beta, bendShare(pose, rest.z, speed));
      item.beta.value = bent;
      item.gamma.value = 1 / Math.sqrt(1 - bent * bent);
      const scale = apparentSphere(rest, camera.position, pose.heading, bent, this.seen);
      item.size = (h.radius * scale) / (half * Math.max(1, this.seen.distanceTo(camera.position)));
      item.at.copy(this.seen);
      const ahead = camera.position.z - rest.z;
      holder.visible = ahead < TUNING.far && ahead > -TUNING.far;
      if (!holder.visible) continue;
      lights[0]!.position.set(...TUNING.key.offset).add(rest);
      lights[1]!.position.set(...TUNING.fill.offset).add(rest);
      view.object.position.set(0, 0, 0);
      if (bends) {
        view.object.position.copy(rest);
      } else {
        holder.position.copy(this.seen);
        holder.scale.setScalar(scale);
      }
      view.update({ time, dt, lights, camera, modeBlend: 1 }, h.radius);
    }
  }

  /** Call between `begin` and `end` of the lights, after `update`. */
  halos(sparks: Sparks, camera: PerspectiveCamera): void {
    const { halo } = TUNING;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    for (const { hazard, holder, glow, size, at } of this.items) {
      if (!holder.visible) continue;
      const fade =
        1 - Math.min(1, Math.max(0, (size - halo.fadeFrom) / (halo.fadeTo - halo.fadeFrom)));
      const share = Math.max(halo.minScreen, size * halo.size);
      const distance = at.distanceTo(camera.position);
      const radius = share * half * distance;
      if (hazard.body === 'planet') {
        const { shade } = TUNING;
        const near = Math.max(0, (size - shade.fadeFrom) / (shade.fadeTo - shade.fadeFrom));
        const cover = shade.cover * (1 - Math.min(1, near));
        const wide = Math.max(halo.minScreen, size * shade.size) * half * distance;
        sparks.add(Spark.Glow, at.x, at.y, at.z, wide, SHADE, 1, 0, 0, 0, 0, 0, cover);
      }
      sparks.add(Spark.Glow, at.x, at.y, at.z, radius, glow, halo.gain * fade);
    }
  }

  dispose(): void {
    for (const { view } of this.items) view.dispose();
    this.object.removeFromParent();
    this.object.clear();
  }
}
