import { Color, Group, Vector3 } from 'three';
import { DeepBaker } from '../../../cruise/deep/baker';
import { DeepGalaxy, GalaxyMap } from '../../../cruise/deep/galaxy';
import { DeepNebula, NEBULA_COLORS, type NebulaKind } from '../../../cruise/deep/nebula';
import { v3 } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Pictures 11, 12 and 13 in motion: two clouds and a galaxy, painted once and flown towards. */
const TUNING = {
  fov: 52,
  ship: [-4.2, -2.6, -12],
  way: { cloud: [0.1, 0.04, -1], ring: [0.12, 0.04, -1], galaxy: [0.1, 0.04, -1] },
  /** Share of the distance to it that the ship covers, there and back, and how long that takes, s. */
  flight: { cloud: 0.4, ring: 0.45, galaxy: 0.72, period: 70 },
  drift: 0.05,
  pole: [0.3, 0.55, 0.78],
  away: 2.2,
  /** Slices painted between two rests of the page. */
  slices: 2,
} as const;

/** 0 at the start, 1 at half the period, and back. */
const there = (time: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / TUNING.flight.period);

const view = (object: Group): Omit<Shown, 'move'> => ({
  ...{ object, parts: [object], fov: TUNING.fov, ship: v3(TUNING.ship), hasSky: true },
  system: { name: 'white-star', isSeen: false },
  light: { position: new Vector3(4000, 3000, 2000), color: new Color(1, 0.95, 0.9) },
  setLevel() {},
});

const aim: Shown['move'] = (_time, turn, camera) => {
  camera.position.set(0, 0, 0);
  camera.up.set(0, 1, 0);
  const h = turn.y * 0.8;
  camera.lookAt(Math.sin(turn.x) * Math.cos(h), -Math.sin(h), -Math.cos(turn.x) * Math.cos(h));
};

/** Paints in slices, with a rest between them, so that the page never stands still. */
async function painted(isDone: () => boolean, want: () => void): Promise<void> {
  for (let i = 1; !isDone(); i++) {
    want();
    if (i % TUNING.slices === 0) await new Promise((go) => setTimeout(go));
  }
}

async function nebula(kind: NebulaKind, { ctx }: Kit): Promise<Shown> {
  const baker = new DeepBaker(ctx);
  const cloud = new DeepNebula(ctx, baker, {
    ...{ kind, seed: 0, tilt: 0, way: v3(TUNING.way[kind]).normalize() },
    ...NEBULA_COLORS[kind],
  });
  await painted(
    () => cloud.isReady,
    () => cloud.want(),
  );
  cloud.finish();
  return {
    ...view(cloud.object),
    move: aim,
    update({ time }) {
      const { drift, flight } = TUNING;
      cloud.eye.set(
        drift * Math.sin(time * 0.11),
        0.6 * drift * Math.sin(time * 0.083),
        flight[kind] * there(time),
      );
      cloud.update(time, 0);
    },
    dispose() {
      cloud.dispose();
      baker.dispose();
    },
  };
}

async function galaxy({ ctx }: Kit): Promise<Shown> {
  const baker = new DeepBaker(ctx);
  const map = new GalaxyMap(ctx, baker, new Vector3(3, 1, 4));
  await painted(
    () => map.baking.done,
    () => map.baking.want(),
  );
  const way = v3(TUNING.way.galaxy).normalize();
  const it = new DeepGalaxy(ctx, map, {
    ...{ way, away: TUNING.away, pole: v3(TUNING.pole).normalize(), turned: 0.4 },
  });
  it.shown = 1;
  const object = new Group();
  object.add(it.object);
  return {
    ...view(object),
    move: aim,
    update({ time }) {
      it.moved.copy(way).multiplyScalar(TUNING.flight.galaxy * TUNING.away * there(time));
      it.update(0);
    },
  };
}

export default [
  { id: 'cloud', name: 'Nebula', order: 6, make: (kit) => nebula('cloud', kit) },
  { id: 'nebring', name: 'Blue ring nebula', order: 7, make: (kit) => nebula('ring', kit) },
  { id: 'galaxy', name: 'Galaxy', order: 8, make: galaxy },
] satisfies PlaceDef[];
