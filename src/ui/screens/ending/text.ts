/** Words only this screen uses. Everything else comes from `@/content`. */
import type { ReasonId } from '@/contracts';

/** The moment at the counter, one short line at a time. */
export const ARRIVAL: Record<ReasonId, readonly string[]> = {
  hungry: ['Three burgers.', 'One bucket of fries.', 'One milkshake, four straws. Blorp has two.'],
  delivery: [
    'One cold pizza, delivered.',
    'Wrong branch, right galaxy.',
    'They tipped in burgers.',
  ],
  reservation: [
    'A table for three, by the window.',
    'The view bends a little.',
    'So do the forks.',
  ],
  dateNight: [
    'One candle, floating.',
    'Two milkshakes.',
    'Moxa and Blorp, one table over, staring.',
  ],
};

export const TEXT = {
  shop: 'The A★ Diner',
  shopNote: 'Open until the end of time',
  bill: 'Trip so far',
  billNote: 'Please settle on your next visit',
  dilation: 'The crew aged {ship} years. Back home, {galaxy} years went by.',
  held: 'The reservation was held.',
  gamma: 'time factor {gamma}',
  lines: {
    speed: 'Speed gained',
    flawless: 'Systems without a scratch',
    beatPar: 'Systems left above par',
    perfects: 'Perfect slings',
    pickups: 'Things picked up',
    rings: 'Clean rings',
    demolished: 'Debris smashed',
    flow: 'Seconds in the flow',
    style: 'Perfect slings, pickups and stunts',
    win: 'Made it to the diner',
    snacks: 'Snacks left over',
  },
  best: 'Best so far',
  newBest: 'New best!',
  daily: 'Daily run, {date}',
  dailyBest: 'Best today',
  seed: 'Galaxy {seed}',
  lesson: 'What would have helped',
  toGo: 'light-years short of the burger',
  share: 'Copy result',
  shared: 'Copied',
  shareFailed: 'Select and copy this:',
  retryDaily: 'Try today again',
};
