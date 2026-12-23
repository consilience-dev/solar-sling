/** Words only this screen uses. Everything else comes from `@/content`. */
import type { Speaker } from '@/content';
import type { ReasonId } from '@/contracts';
import type { Table } from './state';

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

/** The diner sent its tow truck. One of these, by galaxy. */
export const TOWED = {
  heading: 'Towed in',
  lines: [
    { speaker: 'pilot', text: 'I was circling to find the best parking spot. This is it.' },
    { speaker: 'navigator', text: 'Five passes, no docking. The truck driver asked me for a map.' },
    { speaker: 'hungry', text: 'They deliver customers now! Best diner in the galaxy.' },
  ],
  table: 'Whoever comes on the hook sits at the counter.',
} satisfies {
  heading: string;
  lines: ReadonlyArray<{ speaker: Speaker; text: string }>;
  table: string;
};

/** The three tables, from good to best. */
export const TABLES: Record<Table, { name: string; note: string }> = {
  counter: {
    name: 'Seats at the counter',
    note: 'You can see the grill from here. Blorp calls it the front row.',
  },
  booth: {
    name: 'The booth by the window',
    note: 'Soft seats, and a view of the end of everything.',
  },
  chef: {
    name: 'The chef’s table',
    note: 'The chef came out to shake every hand. With Blorp, that took a while.',
  },
};

export const TEXT = {
  stars: '{n} of {total} stars',
  nextBooth: '{n} more for the booth by the window',
  nextChef: '{n} more for the chef’s table',
  starsEarned: 'Stars earned',
  medals: 'Starred stops',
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
    beatPar: 'Quick getaways',
    perfects: 'Perfect slings',
    pickups: 'Things picked up',
    rings: 'Clean rings',
    demolished: 'Debris smashed',
    flow: 'Seconds in the flow',
    style: 'Perfect slings, pickups and stunts',
    other: 'Other',
    win: 'Made it to the diner',
    snacks: 'Snacks left over',
  },
  spicyPaint: 'Extra Spicy paint: finish a Snack Run.',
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
