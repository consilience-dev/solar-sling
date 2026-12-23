import type { BodySpec, OrbitSpec, SystemSpec } from '@/contracts';
import type { UiStore } from '../../store';

const orbit = (a: number, meanAnomaly0: number, e = 0): OrbitSpec => ({
  a,
  e,
  argPeri: 0.6,
  meanAnomaly0,
  period: 60,
  dir: 1,
});

function planet(
  name: string,
  radius: number,
  path: OrbitSpec,
  palette: [string, string, string],
  tint?: string,
): Partial<BodySpec> {
  return {
    kind: 'planet',
    name,
    parent: 0,
    orbit: path,
    radius,
    anchor: { ringRadius: 60, minRadius: 12 },
    visual: {
      type: 'planet',
      class: 'ocean',
      palette,
      seed: 1,
      atmosphere: 0.5,
      rings: tint ? { inner: 1.4, outer: 2, tint } : null,
      axisTilt: 0.3,
      cityLights: false,
    },
  };
}

/** A small system by hand, with one of everything the chart can draw. */
function mockSystem(isFinale: boolean, centre: number): SystemSpec {
  const star: Partial<BodySpec> = {
    kind: 'star',
    name: 'Halcyon',
    parent: -1,
    orbit: null,
    radius: 26,
    anchor: null,
    visual: { type: 'star', tempK: 5800, lumClass: 'dwarf', activity: 0, coronaScale: 1, seed: 1 },
  };
  const hole = { ...star, kind: 'blackHole', name: 'Sagittarius A*', radius: 40 } as const;
  const bodies: Partial<BodySpec>[] = [
    isFinale ? hole : star,
    planet('Breakfast', 14, orbit(120, 2.6), ['#6b2a10', '#d9743a', '#ffc08a']),
    planet('Second Helping', 20, orbit(215, 5.2), ['#0c3a5a', '#2f8fc4', '#a8e2f2']),
    planet('Butter', 24, orbit(320, 0.7, 0.12), ['#5a3a10', '#e0a13e', '#ffe2a0'], '#ff9a8f'),
    { ...star, kind: 'moon', name: 'Crumb', parent: 3, orbit: orbit(48, 1.8), radius: 5 },
    { ...star, kind: 'station', name: 'A★ Diner', parent: 0, orbit: orbit(260, 3.4), radius: 8 },
  ];
  return {
    nodeId: isFinale ? 9 : 1,
    archetype: isFinale ? 'sgrAStar' : 'sunlike',
    name: isFinale ? 'Sagittarius A*' : 'Halcyon',
    radius: 420,
    bodies: isFinale ? bodies : bodies.slice(0, 5),
    entryLanes: [
      { offset: -150, label: 'port' },
      { offset: centre, label: 'centre' },
      { offset: 150, label: 'starboard' },
    ],
    exitBearings: isFinale ? [] : [-0.5, 0.1, 0.7],
    dock: isFinale ? { body: 5, radius: 30, maxRelBeta: 0.1, holdSeconds: 2 } : null,
  } as unknown as SystemSpec;
}

const preview = (isFinale: boolean, layer: number, centre: number) => (store: UiStore) => {
  const { data, mode, choosingLane } = store;
  const run = data.value.run && { ...data.value.run, layer };
  data.value = { ...data.value, run, nextSystem: mockSystem(isFinale, centre) };
  mode.value = isFinale ? 'finale' : 'transit';
  if (choosingLane) choosingLane.value = true;
  return undefined;
};

export const ARRIVAL_PREVIEWS = {
  arrival: preview(false, 0, 50),
  'arrival-risky': preview(false, 3, 0),
  'arrival-finale': preview(true, 9, 60),
};
