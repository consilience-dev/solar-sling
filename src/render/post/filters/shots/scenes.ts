import {
  BufferGeometry,
  CircleGeometry,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  Vector3,
} from 'three';
import type { BackdropSpec, BodySpec, BodyVisual, PlanetVisual, StarVisual } from '@/contracts';
import { makeRng } from '@/core/prng';
import { createPlanetView, randomPlanetVisual } from '../../../bodies/planet';
import { createStarView, starTint } from '../../../bodies/star';
import { toOverlay } from '../../../core/overlay';
import { GAME_COLORS } from '../../../core/palettes';
import type { BodyView, LightInfo } from '../../../core/types';
import { createShip } from '../../../ship';
import type { ShotContext } from '../../../shots/types';
import { createBackdrop } from '../../../transit/backdrop';

const TIME = 12;
/** Every scene shows this many world units from top to bottom. */
const VIEW = 100;
const CAMERA_Z = 500;

export interface FilterScene {
  scene: Scene;
  camera: OrthographicCamera;
  palette: BackdropSpec['palette'];
  /** Moves the camera sideways, with the backdrop's parallax. */
  pan(x: number): void;
}

interface Placed {
  visual: BodyVisual;
  at: readonly [number, number];
  radius: number;
}

const STAR: StarVisual = {
  type: 'star',
  tempK: 5800,
  lumClass: 'dwarf',
  activity: 0.55,
  coronaScale: 1.9,
  seed: 11,
};

const planet = (
  cls: PlanetVisual['class'],
  seed: number,
  look: Partial<PlanetVisual> = {},
): PlanetVisual => ({ ...randomPlanetVisual(makeRng(seed), cls), rings: null, ...look });

const RINGS = { inner: 1.38, outer: 2.2, tint: '#ffd9a8' };

function body(id: number, { visual, radius }: Placed): BodySpec {
  return {
    id,
    kind: visual.type === 'star' ? 'star' : 'planet',
    name: 'shot',
    parent: -1,
    orbit: null,
    radius,
    mass: 1,
    collide: 'bounce',
    damage: 1,
    anchor: null,
    heat: null,
    scoop: null,
    spin: null,
    decay: null,
    pulsation: null,
    visual,
  };
}

function build(shot: ShotContext, sky: BackdropSpec, placed: readonly Placed[]): FilterScene {
  const { ctx } = shot;
  const half = VIEW / 2;
  const aspect = shot.width / shot.height;
  const camera = new OrthographicCamera(-half * aspect, half * aspect, half, -half, 1, 1000);
  camera.position.z = CAMERA_Z;
  camera.updateMatrixWorld();
  const scene = new Scene();
  ctx.shared.uTime.value = TIME;
  const backdrop = createBackdrop(sky, ctx);
  scene.add(backdrop.object);

  const stars = placed.filter((p) => p.visual.type === 'star');
  const lights: LightInfo[] = stars.map((p) => ({
    position: new Vector3(...p.at, 0),
    color: starTint((p.visual as StarVisual).tempK),
    intensity: 1,
    radius: p.radius,
  }));
  if (lights.length === 0)
    lights.push({
      position: new Vector3(-300, 240, 280),
      color: starTint(STAR.tempK),
      intensity: 1,
      radius: 10,
    });
  placed.forEach((p, i) => {
    const spec = body(i, p);
    const view: BodyView =
      p.visual.type === 'star'
        ? createStarView(spec, p.visual, ctx)
        : createPlanetView(spec, p.visual as PlanetVisual, ctx);
    view.object.position.set(...p.at, 0);
    scene.add(view.object);
    view.update({ time: TIME, dt: 0, lights, camera, modeBlend: 0 }, p.radius);
  });

  const pan = (x: number) => {
    camera.position.x = x;
    camera.updateMatrixWorld();
    backdrop.update(camera.position, VIEW, TIME);
  };
  pan(0);
  return { scene, camera, palette: sky.palette, pan };
}

export const nebula = (shot: ShotContext): FilterScene =>
  build(
    shot,
    {
      palette: 'violet',
      accent: 'teal',
      seed: 101,
      nebulaDensity: 0.65,
      starDensity: 0.45,
      features: ['distantCluster'],
    },
    [],
  );

export const star = (shot: ShotContext): FilterScene =>
  build(
    shot,
    {
      palette: 'indigo',
      accent: 'teal',
      seed: 11,
      nebulaDensity: 0.5,
      starDensity: 0.4,
      features: [],
    },
    [{ visual: STAR, at: [0, 0], radius: 24 }],
  );

export const planets = (shot: ShotContext): FilterScene =>
  build(
    shot,
    {
      palette: 'crimson',
      accent: 'rose',
      seed: 22,
      nebulaDensity: 0.45,
      starDensity: 0.35,
      features: [],
    },
    [
      { visual: planet('gasGiant', 5, { rings: RINGS, axisTilt: 1.2 }), at: [-46, 4], radius: 21 },
      { visual: planet('terran', 33), at: [5, 24], radius: 13 },
      { visual: planet('ice', 9), at: [2, -24], radius: 11 },
      { visual: planet('lava', 51), at: [36, -20], radius: 9 },
      { visual: planet('iceGiant', 43), at: [60, 16], radius: 16 },
      { visual: planet('desert', 61), at: [32, 34], radius: 5 },
      { visual: planet('rocky', 57), at: [69, -34], radius: 3 },
    ],
  );

const PLANET_AT = [16, -4] as const;
const SHIP_AT = new Vector3(-6, 9, 0);
const HEADING = new Vector3(0.5, 0.86, 0).normalize();

/** A slingshot moment: star, planets, the ship on its tether, and the marks a player reads. */
export function stage(shot: ShotContext): FilterScene {
  const result = build(
    shot,
    {
      palette: 'indigo',
      accent: 'teal',
      seed: 14,
      nebulaDensity: 0.55,
      starDensity: 0.4,
      features: [],
    },
    [
      { visual: STAR, at: [-52, 12], radius: 11 },
      { visual: planet('gasGiant', 55), at: PLANET_AT, radius: 9 },
      { visual: planet('terran', 53), at: [54, 24], radius: 5 },
      { visual: planet('lava', 51), at: [-22, -32], radius: 3.5 },
    ],
  );
  const { scene, camera } = result;
  const ship = createShip(shot.ctx);
  // About 40 px wide at 720p, as in Transit.
  ship.object.scale.setScalar(2.8);
  scene.add(ship.object);
  const lights: LightInfo[] = [
    { position: new Vector3(-52, 12, 0), color: starTint(5800), intensity: 1, radius: 11 },
  ];
  const step = 1 / 60;
  for (let i = 0; i <= 40; i++) {
    ship.object.position.copy(SHIP_AT).addScaledVector(HEADING, (i - 40) * step * 30);
    ship.update(
      {
        beta: 0.6,
        w: 0.7,
        heading: HEADING,
        steer: 0,
        boosting: false,
        tethered: true,
        tetherDir: new Vector3(PLANET_AT[0], PLANET_AT[1], 0).sub(SHIP_AT).normalize(),
        heat: 0,
        invuln: false,
        hullFraction: 1,
        mode: 'transit',
      },
      { time: i * step, dt: i === 0 ? 0 : step, lights, camera, modeBlend: 0 },
    );
  }
  scene.add(...marks());
  return result;
}

function marks() {
  const out = [];
  const ringRadius = 25;
  const ring = (radius: number, width: number) =>
    new Mesh(
      new RingGeometry(radius - width / 2, radius + width / 2, 160),
      new MeshBasicMaterial({ color: GAME_COLORS.anchor.clone().multiplyScalar(1.4) }),
    );
  for (const r of [ringRadius, ringRadius - 1.2]) {
    const mesh = ring(r, 0.28);
    mesh.position.set(...PLANET_AT, 0);
    out.push(mesh);
  }
  const span = new Vector3(PLANET_AT[0], PLANET_AT[1], 0).sub(SHIP_AT);
  const tether = new Mesh(
    new PlaneGeometry(span.length(), 0.4),
    new MeshBasicMaterial({ color: GAME_COLORS.tetherCore.clone().multiplyScalar(1.6) }),
  );
  tether.position.copy(SHIP_AT).addScaledVector(span, 0.5);
  tether.rotation.z = Math.atan2(span.y, span.x);
  out.push(tether);
  for (let i = 1; i <= 12; i++) {
    const dot = new Mesh(
      new CircleGeometry(0.42, 16),
      new MeshBasicMaterial({
        color: GAME_COLORS.gain,
        transparent: true,
        opacity: 1 - 0.065 * i,
      }),
    );
    dot.position.copy(SHIP_AT).addScaledVector(HEADING, 3 + 2.6 * i);
    out.push(dot);
  }
  const pickups = [GAME_COLORS.fuel, GAME_COLORS.snacks, GAME_COLORS.exotic, GAME_COLORS.boost];
  pickups.forEach((color, i) => {
    const mark = new Mesh(new CircleGeometry(1.1, 4), new MeshBasicMaterial({ color }));
    mark.position.set(34 + 6 * i, -24 + 3 * i, 0);
    out.push(mark);
  });
  // One-pixel lines: a loss-coloured path and a hazard edge.
  const line = (color: typeof GAME_COLORS.loss, points: Vector3[]) =>
    new Line(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({ color }));
  const arc = Array.from({ length: 60 }, (_, i) => {
    const a = 2.2 + i * 0.05;
    return new Vector3(-52 + 22 * Math.cos(a - 3), 12 + 22 * Math.sin(a - 3), 0);
  });
  out.push(line(GAME_COLORS.hazard, arc));
  out.push(line(GAME_COLORS.loss, [new Vector3(-10, -44, 0), new Vector3(60, -30, 0)]));
  return out.map((o) => toOverlay(o));
}
