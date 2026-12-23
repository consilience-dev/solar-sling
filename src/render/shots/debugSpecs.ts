import type { BodySpec, BodyVisual, SystemSpec } from '@/contracts';

/** One body of each visual type, enough of a SystemSpec for the debug views and placeholders. */
export const SAMPLE_VISUALS: readonly BodyVisual[] = [
  { type: 'star', tempK: 5800, lumClass: 'dwarf', activity: 0.5, coronaScale: 2, seed: 1 },
  {
    type: 'planet',
    class: 'gasGiant',
    palette: ['#5c1846', '#d4479a', '#ffb38a'],
    seed: 2,
    atmosphere: 0.6,
    rings: null,
    axisTilt: 1,
    cityLights: false,
  },
  { type: 'neutronStar', beams: true, beamHalfAngle: 0.1, magnetar: false, seed: 3 },
  { type: 'blackHole', horizonRadius: 4, disk: null, spin: 0.7, jets: false, seed: 4 },
  { type: 'asteroid', seed: 5, tint: '#a88f7a' },
  { type: 'station', style: 'diner', seed: 6 },
];

export function sampleBody(id: number, visual: BodyVisual, over: Partial<BodySpec> = {}): BodySpec {
  return {
    id,
    kind: 'planet',
    name: visual.type,
    parent: -1,
    orbit: null,
    radius: 4,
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
    ...over,
  };
}

const orbit = (a: number, meanAnomaly0: number) => ({
  a,
  e: 0.1,
  argPeri: 0,
  meanAnomaly0,
  period: 20,
  dir: 1 as const,
});
const anchor = (ringRadius: number) => ({ ringRadius, minRadius: 5 });

export const SAMPLE_SYSTEM: SystemSpec = {
  version: 1,
  nodeId: 0,
  seed: 1,
  archetype: 'sunlike',
  region: 'localArm',
  name: 'Debug',
  tier: 0,
  radius: 110,
  bodies: [
    sampleBody(0, SAMPLE_VISUALS[0]!, { kind: 'star', radius: 13, anchor: anchor(30) }),
    sampleBody(1, SAMPLE_VISUALS[1]!, { orbit: orbit(52, 0.6), radius: 6, anchor: anchor(16) }),
    sampleBody(2, SAMPLE_VISUALS[5]!, { orbit: orbit(80, 2.6), radius: 3, anchor: anchor(10) }),
    sampleBody(3, SAMPLE_VISUALS[4]!, { orbit: orbit(66, 4.2), radius: 2.5 }),
    sampleBody(4, SAMPLE_VISUALS[3]!, { orbit: orbit(90, 5.6), radius: 5, anchor: anchor(18) }),
  ],
  fields: [],
  hazards: [],
  pickups: [],
  entryLanes: [
    { offset: -20, label: 'port' },
    { offset: 0, label: 'centre' },
    { offset: 20, label: 'starboard' },
  ],
  exitBearings: [0],
  dock: null,
  backdrop: {
    palette: 'indigo',
    accent: null,
    seed: 1,
    nebulaDensity: 0,
    starDensity: 0,
    features: [],
  },
  codexKey: 'debug',
  dwPar: 0.2,
};
