/** Small busts of the three aliens in the saucer. They match the ones modelled in `render/ship`. */
import type { Speaker } from '@/content';
import { box, oval, type Piece } from '../paint/object';
import { Painting } from '../paint/painting';

const C = {
  ink: '#1b0d26',
  white: '#fffaf0',
  zib: '#6fbf4a',
  moxa: '#9a5fd0',
  blorp: '#ef7a3c',
  steel: '#c3cbe0',
};
const flat = { flat: true } as const;
const small = { depth: 0.5 } as const;
const line = (tube: number) => ({ flat: true, tube }) as const;

/** An eyeball with a ring of iris, a pupil and a shine. */
const eye = (x: number, y: number, r: number, iris: string, look = 0): Piece[] => [
  [oval(x, y, r), C.white, small],
  [oval(x + look, y + r * 0.08, r * 0.6), iris, flat],
  [oval(x + look, y + r * 0.08, r * 0.4), C.ink, flat],
  [oval(x + look - r * 0.25, y - r * 0.25, r * 0.2), C.white, flat],
];

const BUSTS: Record<Speaker, readonly Piece[]> = {
  // Zib: round, two eyes, two bobbly antennae and a very sure smile.
  pilot: [
    ['M20 23L12 8M40 23L48 8', C.zib, { tube: 3 }],
    [oval(11, 7, 4.5) + oval(49, 7, 4.5), '#b9ec7a', small],
    ['M7 62C4 34 14 18 30 18s26 16 23 44z', C.zib],
    ['M19 62c0-12 22-12 22 0z', '#c9ee9a', flat],
    ...eye(20, 31, 9, '#4a4a94'),
    ...eye(40, 31, 9, '#4a4a94'),
    ['M23 46q8 7 15-2', C.ink, line(2.4)],
  ],
  // Moxa: tall, one enormous eye, one antenna.
  navigator: [
    ['M30 14L34 5', C.moxa, { tube: 3 }],
    [oval(35, 5, 4), '#d8a8f5', small],
    ['M12 62C9 28 16 11 30 11s21 17 18 51z', C.moxa],
    ['M21 62c0-10 18-10 18 0z', '#d8b2f0', flat],
    ...eye(30, 29, 13, '#e5962e', 1),
    ['M17 22q12-13 26-1', C.ink, line(2.2)],
    [oval(31, 48, 3, 2.6), C.ink, flat],
  ],
  // Blorp: wide, eyes on stalks, mouth open, fork at the ready.
  hungry: [
    ['M21 28V16M38 28V16', C.blorp, { tube: 5 }],
    ['M3 62C2 36 12 25 29 25s28 11 27 37z', C.blorp],
    ...eye(20, 12, 8, '#4a4a94', 1),
    ...eye(39, 12, 8, '#4a4a94', 1),
    ['M14 38h31c1 12-6 18-15 18S13 50 14 38z', '#7a1238', small],
    ['M20 52c4-7 15-7 19 0-5 5-14 5-19 0z', '#f27ba5', flat],
    [box(20, 38, 6, 5, 1) + box(33, 38, 6, 5, 1), C.white, flat],
    ['M54 58V32M49 24v5q5 5 10 0v-5M54 24v8', C.steel, { tube: 2 }],
    [oval(53, 50, 4.5), C.blorp, small],
  ],
};

/** The bust of one of the crew. `size` is any CSS length; without it the class decides. */
export function CrewFace({
  who,
  size,
  class: name = '',
}: {
  who: Speaker;
  size?: string;
  class?: string;
}) {
  return (
    <span class={`crew-face ${name}`} style={size ? { display: 'block', width: size } : undefined}>
      <Painting pieces={BUSTS[who]} class="crew-face-art" pixels={180} />
    </span>
  );
}
export { BUSTS };
