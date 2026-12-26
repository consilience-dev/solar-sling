import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { Glyph, type Marks } from '../cruise/marks';
import { bounceWords, drawGroove, type GrooveSign, grooveWords, onScale } from './groove-sign';
import type { Labels } from './labels';

const base: GrooveSign = {
  ...{ high: 30, next: 5, reach: 20, verdict: 'steep', crosses: [0, 0, 100], normal: [0, 1, 0] },
  ...{ isClear: null, stick: null, bounce: null },
};

function drawn(sign: Partial<GrooveSign>) {
  const glyphs: { id: number; x: number; y: number; turn: number }[] = [];
  const words: string[] = [];
  const hoops: number[] = [];
  const marks = {
    glyph: (...a: number[]) => glyphs.push({ id: a[0]!, x: a[1]!, y: a[2]!, turn: a[11] ?? 0 }),
    hoop: (...a: number[]) => hoops.push(a[2]!),
  } as unknown as Marks;
  const labels = { add: (text: string) => words.push(text) } as unknown as Labels;
  const camera = new PerspectiveCamera();
  drawGroove({ ...base, ...sign }, { position: new Vector3(0, 0, -30) }, camera, marks, labels);
  return { glyphs, words, hoops };
}

it('has the groove in the middle of its scale, and keeps a ship far off it on the scale', () => {
  expect(onScale(0, 20)).toBe(0);
  expect(onScale(-20, 20)).toBeCloseTo(-onScale(20, 20), 9);
  expect(onScale(40, 20)).toBeGreaterThan(onScale(20, 20));
  expect(onScale(900, 20)).toBe(onScale(9000, 20));
});

it('says in words how the ship comes to the ring, and once it is held only whether the rim is clear', () => {
  expect(grooveWords(base)).toEqual({ text: 'TOO STEEP', isGood: false });
  expect(grooveWords({ ...base, verdict: 'in', isClear: null }).isGood).toBe(true);
  expect(grooveWords({ ...base, verdict: 'high', isClear: true })).toEqual({
    text: 'RIM CLEAR',
    isGood: true,
  });
  expect(grooveWords({ ...base, verdict: 'in', isClear: false }).isGood).toBe(false);
});

it('says that the ship is to be steadied while the arrow points against its swing', () => {
  const sign = { verdict: 'in', isClear: false, steadies: true, bounce: 17 } as const;
  expect(drawn(sign).words.toSorted()).toEqual(['BOUNCE 17', 'STEADY IT']);
  expect(grooveWords({ ...base, ...sign, isMissed: true }).text).toBe('NOT THIS PASS');
  const waits = { verdict: 'in', isClear: false } as const;
  expect(grooveWords({ ...waits, waits: 'steady' })).toEqual({ text: 'STEADY', isGood: true });
  expect(grooveWords({ ...waits, waits: 'swinging' }).text).toBe('RIM AHEAD');
});

it('says how big the bounce is just after the catch, and shows it on the scale', () => {
  const held = { ...base, isClear: false };
  expect(bounceWords({ ...held, bounce: 15.2 })).toEqual({ text: 'BOUNCE 15', isGood: false });
  expect(bounceWords({ ...held, bounce: 4 })).toEqual({
    text: 'FLAT CATCH, BOUNCE 4',
    isGood: true,
  });
  // The word about the rim keeps its place.
  expect(drawn({ isClear: false, bounce: 15 }).words.toSorted()).toEqual([
    'BOUNCE 15',
    'RIM AHEAD',
  ]);
  expect(drawn({ isClear: true, bounce: null }).words).toEqual(['RIM CLEAR']);
  const bars = (bounce: number | null) =>
    drawn({ isClear: false, bounce }).glyphs.filter(({ id }) => id === Glyph.Bar).length;
  expect(bars(15)).toBe(bars(null) + 2);
});

it('marks where the way goes through the plane, and points the stick', () => {
  // Leg axes: z runs the other way in the picture.
  expect(drawn({}).hoops).toEqual([-100]);
  const arrow = (stick: GrooveSign['stick']) =>
    drawn({ stick, isClear: false }).glyphs.find(({ id }) => id === Glyph.Arrow);
  expect(arrow(null)).toBeUndefined();
  const down = arrow({ right: 0, up: -1 })!;
  expect(down.y).toBeLessThan(-5);
  expect(Math.abs(down.turn)).toBeCloseTo(Math.PI, 6);
  const right = arrow({ right: 1, up: 0 })!;
  expect(right.x).toBeGreaterThan(5);
  expect(right.turn).toBeCloseTo(-Math.PI / 2, 6);
});
