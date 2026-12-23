import { archetypeCodexKey, regionCodexKey } from '@/content';
import type { Difficulty, GalaxyMap, RunState, StageResult } from '@/contracts';
import { wOfBeta } from '@/core';
import type { TripLength } from '@/ui';

const TUNING = {
  /** A system counts as perfect without damage and with this many times its par gain. */
  perfectGainOverPar: 1.5,
  /** Speeds, as fractions of c, from which the sky shows each effect clearly. */
  aberrationBeta: 0.5,
  dopplerBeta: 0.75,
  timeBeta: 0.9,
  /** Speed for the last paint job. */
  goldenBeta: 0.99,
};

export type PaintId = 'classic' | 'mustard' | 'mint' | 'pickle' | 'chili' | 'chrome' | 'starlight';

export interface PaintDef {
  id: PaintId;
  name: string;
  /** How to earn it. */
  hint: string;
  /** sRGB. */
  hull: string;
  trim: string;
  isEarned(run: RunState, trip: TripLength): boolean;
}

const wonOn =
  (difficulty?: Difficulty) =>
  ({ status, config }: RunState) =>
    status === 'won' && (difficulty === undefined || config.difficulty === difficulty);

/** The hardest prize must not be the cheapest to reach, so a short run does not count for it. */
const wonSpicy = (run: RunState, trip: TripLength) => trip !== 'short' && wonOn('spicy')(run);

export const PAINTS: readonly PaintDef[] = [
  {
    id: 'classic',
    name: 'Classic Saucer',
    hint: 'The colour it came in.',
    hull: '#b9c0cf',
    trim: '#6fe3f2',
    isEarned: () => true,
  },
  {
    id: 'mustard',
    name: 'Mustard',
    hint: 'Reach the diner.',
    hull: '#e2a91c',
    trim: '#fff0b8',
    isEarned: wonOn(),
  },
  {
    id: 'mint',
    name: 'After-Dinner Mint',
    hint: 'Reach the diner on Appetizer.',
    hull: '#7fd6b4',
    trim: '#f4fff9',
    isEarned: wonOn('appetizer'),
  },
  {
    id: 'pickle',
    name: 'Pickle',
    hint: 'Reach the diner on Main Course.',
    hull: '#4f8a2e',
    trim: '#d6f27a',
    isEarned: wonOn('main'),
  },
  {
    id: 'chili',
    name: 'Ghost Chili',
    hint: 'Reach the diner on Extra Spicy, in a Snack Run or a Full Course.',
    hull: '#b3201b',
    trim: '#ffb03a',
    isEarned: wonSpicy,
  },
  {
    id: 'chrome',
    name: 'Not a Scratch',
    hint: 'Leave a system far above par without damage.',
    hull: '#e9eef7',
    trim: '#b48cff',
    isEarned: (run) => run.history.some(isPerfect),
  },
  {
    id: 'starlight',
    name: 'Blueshift',
    hint: 'Reach 99% of the speed of light.',
    hull: '#2b3f9e',
    trim: '#9fd8ff',
    isEarned: (run) => run.maxW >= wOfBeta(TUNING.goldenBeta),
  },
];

export const isPerfect = (stage: StageResult): boolean =>
  stage.dwPar > 0 &&
  stage.damageTaken === 0 &&
  stage.wOut - stage.wIn >= stage.dwPar * TUNING.perfectGainOverPar;

/** Codex entries that the crew knows about at this point of the run. */
export function codexKeysAt(run: RunState, map: GalaxyMap): string[] {
  const keys: string[] = [];
  const node = map.nodes.find((n) => n.id === run.nodeId);
  if (node) keys.push('slingshot', regionCodexKey(node.region), archetypeCodexKey(node.archetype));
  if (run.maxW >= wOfBeta(TUNING.aberrationBeta)) keys.push('relativity-aberration');
  if (run.maxW >= wOfBeta(TUNING.dopplerBeta)) keys.push('relativity-doppler');
  if (run.maxW >= wOfBeta(TUNING.timeBeta)) keys.push('relativity-time');
  if (run.phase === 'finale') keys.push('sgr-a-star');
  if (run.status === 'won') keys.push('the-diner');
  return keys;
}
