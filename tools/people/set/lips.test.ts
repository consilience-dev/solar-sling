import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lips } from './lips.js';

/** Two stretches of rim that meet, one far away, and a plate that is cold. */
function torn(inRow = false) {
  const at: number[] = [];
  const facing: number[] = [];
  const index: number[] = [];
  const face = (corners: number[][], n: number[], paint: number) => {
    const k = at.length / 3;
    for (const c of corners) {
      at.push(...c);
      facing.push(...n.map((v) => v * 127), paint);
    }
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const done = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
    g.setAttribute('facing', new THREE.BufferAttribute(new Int8Array(facing), 4, true));
    g.setIndex(index);
    return g;
  };
  const plate = (x: number) =>
    face(
      [
        [x, 0, 0],
        [x + 5, 0, 0],
        [x + 5, 9, 0],
        [x, 9, 0],
      ],
      [0, 0, 1],
      60,
    );
  const rim = (x: number) => {
    const at = (dx: number, y: number, z: number) => [x + dx, y, z];
    face([at(0, 10, -0.7), at(5, 10, -0.7), at(5, 10, 0.7), at(0, 10, 0.7)], [0, 1, 0], -127);
    for (const s of [1, -1])
      face(
        [at(0, 10, 0.7 * s), at(5, 10, 0.7 * s), at(5, 8.5, 0.7 * s), at(0, 8.5, 0.7 * s)],
        [0, 0, s],
        -127,
      );
  };
  /** `rip` makes a long stretch of several strips: first all of the rim, then all of either side. */
  const long = (x: number, y: number) => {
    const row = (corners: (dx: number) => number[][], n: number[]) => {
      for (const dx of [0, 14]) face(corners(x + dx), n, -127);
    };
    row(
      (q) => [
        [q, y, -0.7],
        [q + 14, y, -0.7],
        [q + 14, y, 0.7],
        [q, y, 0.7],
      ],
      [0, 1, 0],
    );
    for (const s of [1, -1])
      row(
        (q) => [
          [q, y, 0.7 * s],
          [q + 14, y, 0.7 * s],
          [q + 14, y - 1.5, 0.7 * s],
          [q, y - 1.5, 0.7 * s],
        ],
        [0, 0, s],
      );
  };
  if (inRow) {
    long(200, 50);
    return done();
  }
  for (const x of [0, 5, 80]) {
    plate(x);
    rim(x);
  }
  return done();
}

type Line = { at: number[][]; out: number[][]; thick: number; long: number };

describe('the melted rims of the torn hall', () => {
  it('are lines along the middle of the rim, joined where they meet', () => {
    const [one, two, ...more] = lips(torn()) as [Line, Line, ...Line[]];
    expect(more).toEqual([]);
    expect(one.at.map((p: number[]) => p.map(Math.round))).toEqual([
      [0, 10, 0],
      [5, 10, 0],
      [10, 10, 0],
    ]);
    expect(one.out[1]).toEqual([0, 1, 0]);
    expect([one.long, two.long].map(Math.round)).toEqual([10, 5]);
    expect(one.thick).toBeCloseTo(1.4);
  });

  it('are found too where a stretch is several strips long', () => {
    const [line, ...more] = lips(torn(true)) as [Line, ...Line[]];
    expect(more).toEqual([]);
    expect(line.at.map((p: number[]) => p.map(Math.round))).toEqual([
      [200, 50, 0],
      [214, 50, 0],
      [228, 50, 0],
    ]);
  });
});
