import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Field, type FieldSpec, PER_ROCK } from './field';
import { finenessOf, levelsOf, net } from './nets';
import { ShadeBoxes } from './shadows';
import { faceWay, heightAt, holesNear, rockShape } from './shape';

const spec: FieldSpec = {
  seed: 3,
  level: 40,
  kinds: [
    {
      ...{ size: [2, 9], many: 60, reach: 900, high: 120, shapes: [0, 3] },
      company: { many: 5, size: [0.02, 0.1], shapes: [3, 4] },
    },
    { size: [0.3, 1.2], many: 200, reach: 420, high: 130, shapes: [3, 4] },
  ],
};

describe('a field of rocks', () => {
  it('never lets a rock appear or jump while the eye flies through it', () => {
    const field = new Field(spec);
    const speed = 100;
    const dt = 1 / 60;
    field.update(0, 40, 0, 0);
    let was = field.data.slice();
    for (let i = 1; i < 900; i++) {
      field.update(0, 40, -speed * dt * i, dt * i);
      const now = field.data;
      for (let o = 0; o < now.length; o += PER_ROCK) {
        const eye = Math.hypot(now[o]!, now[o + 1]! - 40, now[o + 2]! + speed * dt * i);
        // As wide in the picture as it grew since the last frame, in pixels of a tall screen.
        const grew = (Math.abs(now[o + 3]! - was[o + 3]!) * 1650) / eye;
        expect(grew).toBeLessThan(0.35);
        const moved = Math.hypot(
          now[o]! - was[o]!,
          now[o + 1]! - was[o + 1]!,
          now[o + 2]! - was[o + 2]!,
        );
        if (Math.max(now[o + 3]!, was[o + 3]!) > 0.001) expect(moved).toBeLessThan(1);
      }
      was = now.slice();
    }
  });

  it('keeps the way through clear', () => {
    const wide = 12;
    const radius = 2000;
    const field = new Field({ ...spec, way: { middle: [0, 0], radius, wide } });
    for (let t = 0; t < 40; t++) {
      const a = (90 * t) / radius;
      field.update(radius * Math.cos(a), 40, radius * Math.sin(a), t);
      const { data } = field;
      for (let o = 0; o < data.length; o += PER_ROCK) {
        const off = Math.hypot(Math.hypot(data[o]!, data[o + 2]!) - radius, data[o + 1]! - 40);
        expect(off).toBeGreaterThan(data[o + 3]! * 1.6 + wide - 0.01);
      }
    }
  });

  it('is the same at the same time, whatever came before', () => {
    const [a, b] = [new Field(spec), new Field(spec)];
    a.update(500, 0, 9, 3);
    a.update(10, 40, -77, 12.5);
    b.update(10, 40, -77, 12.5);
    expect(a.data).toEqual(b.data);
  });
});

describe('the nets of rocks', () => {
  it('go from one to the next without a step', () => {
    const at = (across: number) => {
      const { level, on } = finenessOf(across, 5, 256, { level: 0, on: 0 });
      return level + on;
    };
    for (let across = 0.2; across < 3000; across *= 1.01)
      expect(Math.abs(at(across * 1.01) - at(across))).toBeLessThan(0.02);
    expect(at(1e5)).toBe(0);
    expect(at(0.01)).toBe(levelsOf(256) - 1);
  });

  it('have six faces that use every corner', () => {
    const g = net(4);
    expect(g.getAttribute('position').count).toBe(6 * 25);
    expect(new Set(g.index!.array).size).toBe(6 * 25);
  });
});

describe('the shape of a rock', () => {
  it('has faces that meet at their edges', () => {
    const [a, b] = [faceWay(4, 1, 0.3), faceWay(0, -1, 0.3)];
    for (const i of [0, 1, 2] as const) expect(a[i]).toBeCloseTo(b[i], 12);
  });

  it('has ground to fly over: hardly any cliffs, and none far in or out', () => {
    const shape = rockShape('stone-7', 1600, 'ground');
    let steep = 0;
    const many = 4000;
    for (let i = 0; i < many; i++) {
      const [x, y] = [Math.sin(i * 12.9898), Math.sin(i * 78.233)];
      const step = 0.004;
      const [a, b] = [faceWay(i % 6, x, y), faceWay(i % 6, x + step, y)];
      const [r, s] = [heightAt(shape, a), heightAt(shape, b)];
      expect(r).toBeGreaterThan(0.75);
      expect(r).toBeLessThan(1.35);
      if (Math.abs(r - s) / Math.hypot(...a.map((v, k) => v - b[k]!)) > 1.7) steep++;
    }
    expect(steep / many).toBeLessThan(0.01);
  });

  it('has few enough craters near any tile for the shader', () => {
    for (let i = 0; i < 8; i++) {
      // The last one is ground, with many more.
      const shape = i < 7 ? rockShape(`stone-${i}`, 230) : rockShape('stone-7', 1600, 'ground');
      for (let face = 0; face < 6; face++)
        for (const x of [-0.75, -0.25, 0.25, 0.75])
          for (const y of [-0.75, -0.25, 0.25, 0.75])
            expect(holesNear(shape, faceWay(face, x, y), 0.3).length).toBeLessThan(96);
    }
  });
});

describe('the shadow boxes', () => {
  it('stay due until they are drawn, however many frames are only worked out', () => {
    const boxes = new ShadeBoxes(
      { size: 64, half: [40, 900], every: [1, 3] },
      new Vector3(1, 1, 0),
    );
    const [eye, nose] = [new Vector3(), new Vector3(0, 0, -1)];
    for (let i = 0; i < 5; i++) {
      boxes.follow(eye, nose);
      expect(boxes.boxes.every((b) => b.isDue)).toBe(true);
    }
    const drawn = [0, 0];
    for (let i = 0; i < 12; i++) {
      boxes.follow(eye, nose);
      boxes.boxes.forEach((b, k) => {
        if (b.isDue) drawn[k]!++;
        b.isDue = false;
      });
    }
    expect(drawn[0]).toBe(12);
    expect(drawn[1]).toBeLessThanOrEqual(5);
  });
});
