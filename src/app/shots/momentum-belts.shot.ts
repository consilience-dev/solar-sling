import { makeCourse } from '@/gen/momentum';
import { flight, tap } from '@/render/momentum/shots/fly';
import { momentum } from '@/sim';

const SEED = 3;
const belts = makeCourse(SEED, 1);
const dense = makeCourse(SEED, 2);

export default [
  // Belts of big rocks: the next gate has to stand out before, between and behind them.
  flight('belt-far', { seconds: 0.8, leg: belts }),
  flight('belt', { seconds: 7, leg: belts, pilot: momentum.carefulPilot() }),
  flight('belt-dense', { seconds: 7, leg: dense, pilot: momentum.carefulPilot() }),
  flight('gate-aside', {
    ...{ seconds: 4.2, leg: belts },
    hands: (t) => ({ engine: 'drive', dirX: tap(t, 0.5, 4), dirY: 0 }),
  }),
];
