import { describe, expect, it } from 'vitest';
import { ARCHETYPE_IDS } from '@/contracts';
import { sliceFor } from './slices';
import { markSketch, paperSketch, type Sketch, sceneSketch } from './system-paint';

const SIZE = 48;
const paint = (s: Sketch) => {
  const out = new Uint8ClampedArray(s.width * s.height * 4);
  for (let j = 0; j < s.height; j++) s.row(j, out);
  s.finish(out);
  return out;
};
const share = (
  out: Uint8ClampedArray,
  test: (r: number, g: number, b: number, a: number) => boolean,
) => {
  let n = 0;
  for (let p = 0; p < out.length; p += 4) {
    if (test(out[p]!, out[p + 1]!, out[p + 2]!, out[p + 3]!)) n++;
  }
  return n / (out.length / 4);
};

const marks = ARCHETYPE_IDS.map((id) => [id, paint(markSketch(id, SIZE))] as const);

describe('system paintings', () => {
  it.each(marks)('%s fills enough of its mark, with clear corners', (_, out) => {
    const cover = share(out, (_r, _g, _b, a) => a > 200);
    expect(cover).toBeGreaterThan(0.1);
    expect(cover).toBeLessThan(0.85);
    expect(out[3]).toBeLessThan(40);
  });

  it('gives every kind of system a picture of its own', () => {
    for (const [a, one] of marks) {
      for (const [b, two] of marks) {
        if (a >= b) continue;
        let gap = 0;
        for (let p = 0; p < one.length; p++) {
          const alpha = (o: Uint8ClampedArray) => (p % 4 === 3 ? 1 : o[p | 3]! / 255);
          gap += Math.abs(one[p]! * alpha(one) - two[p]! * alpha(two));
        }
        expect(gap / one.length, `${a} against ${b}`).toBeGreaterThan(8);
      }
    }
  });

  it('keeps the ink outline around solid things', () => {
    const planet = paint(markSketch('hotJupiter', SIZE * 3));
    expect(share(planet, (r, g, b, a) => a > 200 && r < 45 && g < 30 && b < 70)).toBeGreaterThan(
      0.03,
    );
  });

  it('takes the colour of the region', () => {
    const mean = (out: Uint8ClampedArray, c: number) =>
      out.reduce((sum, v, p) => sum + (p % 4 === c ? v : 0), 0);
    const green = paint(sceneSketch('pulsar', 'scutumArm', 84, SIZE));
    const red = paint(sceneSketch('pulsar', 'sagittariusArm', 84, SIZE));
    expect(mean(green, 1) / mean(green, 0)).toBeGreaterThan(1.2);
    expect(mean(red, 0) / mean(red, 1)).toBeGreaterThan(1.2);
  });

  it('keeps the paper light enough for ink where there is text', () => {
    const paper = paint(paperSketch('localArm', 40, 80));
    for (let p = 0; p < 40 * 60 * 4; p += 4) expect(paper[p + 1]).toBeGreaterThan(170);
  });
});

it('paints for longer in slow frames, so that the map never stays empty', () => {
  expect(sliceFor(16)).toBeLessThan(8);
  expect(sliceFor(200)).toBeGreaterThan(60);
  expect(sliceFor(5000)).toBeLessThanOrEqual(120);
});
