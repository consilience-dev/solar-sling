import {
  BackSide,
  Color,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { DeepBaker } from '../../../cruise/deep/baker';
import { DeepGalaxy, GalaxyMap } from '../../../cruise/deep/galaxy';
import { DeepNebula, NEBULA_COLORS, type NebulaKind } from '../../../cruise/deep/nebula';
import { BEHIND_STARS } from '../../../cruise/deep/parts';
import { v3 } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Pictures 11, 12 and 13 in motion: two clouds and a galaxy, painted once and flown towards. */
const TUNING = {
  fov: 52,
  ship: [-4.2, -2.6, -12],
  way: { cloud: [0.1, 0.04, -1], ring: [0.12, 0.04, -1], galaxy: [0.1, 0.04, -1] },
  /** From how far to how near the ship flies, in shares of the distance that it is drawn for, and how long there and back takes, s. */
  flight: { cloud: [-0.3, 0.36], ring: [-0.6, 0.26], galaxy: [-0.7, 0.42], period: 80 },
  /** The cloud whose shapes come closest to picture 11. */
  seed: { cloud: 3, ring: 0 },
  /** The band of our own galaxy is dimmed behind the ring and the galaxy, as in pictures 12 and 13: what is left, and the dark it sinks into. */
  dim: { left: 0.2, dark: [0.0015, 0.003, 0.012], order: -960, radius: 50 },
  drift: 0.05,
  pole: [0.3, 0.55, 0.78],
  /** In radii of its disc: immense and far away, and three times as large to compare. */
  away: { galaxy: 6.6, large: 2.2 },
  /** Slices painted between two rests of the page. */
  slices: 2,
} as const;

/** 0 when a place is first seen, 1 half a period later, and back. The clock of the page runs on from place to place. */
function flight() {
  let start: number | null = null;
  return (time: number) => {
    start ??= time;
    return 0.5 - 0.5 * Math.cos((2 * Math.PI * (time - start)) / TUNING.flight.period);
  };
}

const view = (object: Group): Omit<Shown, 'move'> => ({
  ...{ object, parts: [object], fov: TUNING.fov, ship: v3(TUNING.ship), hasSky: true },
  system: { name: 'white-star', isSeen: false },
  light: { position: new Vector3(4000, 3000, 2000), color: new Color(1, 0.95, 0.9) },
  setLevel() {},
  // The small clouds of the flight would hang in front of the big one. The page shows them again for the next place.
  prepare(layers) {
    for (const { object, replaces } of layers)
      if (replaces?.includes('nebulae')) object.visible = false;
  },
});

/** Lies over the painted sky, behind the galaxies and the stars. */
function dimmer(): Mesh {
  const { left, dark, order, radius } = TUNING.dim;
  const material = new MeshBasicMaterial({
    ...BEHIND_STARS,
    ...{ color: new Color(...dark), opacity: 1 - left, side: BackSide },
    ...{ depthTest: false, fog: false, toneMapped: false },
  });
  const mesh = new Mesh(new SphereGeometry(radius), material);
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  return mesh;
}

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
    ...{ kind, seed: TUNING.seed[kind], tilt: 0, way: v3(TUNING.way[kind]).normalize() },
    ...NEBULA_COLORS[kind],
  });
  await painted(
    () => cloud.isReady,
    () => cloud.want(),
  );
  cloud.finish();
  const there = flight();
  if (kind === 'ring') cloud.object.add(dimmer());
  return {
    ...view(cloud.object),
    move: aim,
    update({ time }) {
      const { drift, flight: range } = TUNING;
      cloud.eye.set(
        drift * Math.sin(time * 0.11),
        0.6 * drift * Math.sin(time * 0.083),
        MathUtils.lerp(range[kind][0], range[kind][1], there(time)),
      );
      cloud.update(time, 0);
    },
    dispose() {
      cloud.dispose();
      baker.dispose();
    },
  };
}

async function galaxy(away: number, { ctx }: Kit): Promise<Shown> {
  const baker = new DeepBaker(ctx);
  const map = new GalaxyMap(ctx, baker, new Vector3(3, 1, 4));
  await painted(
    () => map.baking.done,
    () => map.baking.want(),
  );
  const way = v3(TUNING.way.galaxy).normalize();
  const it = new DeepGalaxy(ctx, map, {
    ...{ way, away, pole: v3(TUNING.pole).normalize(), turned: 0.4 },
  });
  it.shown = 1;
  const there = flight();
  const object = new Group();
  object.add(dimmer(), it.object);
  return {
    ...view(object),
    move: aim,
    update({ time }) {
      it.moved
        .copy(way)
        .multiplyScalar(away * MathUtils.lerp(...TUNING.flight.galaxy, there(time)));
      it.update(0);
    },
  };
}

export default [
  { id: 'cloud', name: 'Nebula', order: 6, make: (kit) => nebula('cloud', kit) },
  { id: 'nebring', name: 'Blue ring nebula', order: 7, make: (kit) => nebula('ring', kit) },
  { id: 'galaxy', name: 'Galaxy', order: 8, make: (kit) => galaxy(TUNING.away.galaxy, kit) },
  {
    id: 'galaxylarge',
    name: 'Galaxy, large',
    order: 8.5,
    make: (kit) => galaxy(TUNING.away.large, kit),
  },
] satisfies PlaceDef[];
