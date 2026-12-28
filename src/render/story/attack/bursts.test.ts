import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bursts, exitPoint, isShown } from './bursts';
import {
  beamEnd,
  beamOn,
  CUT,
  camera,
  clawPose,
  cutPoint,
  shieldAt,
  TAKES,
  takeAt,
  WHEN,
} from './script';

describe('the script of the attack', () => {
  it('puts its moments in order', () => {
    const w = WHEN;
    const order: number[] = [w.warp, w.warnCharge, w.warn, w.warnEnd, w.charge, w.beam];
    order.push(w.shieldFails, w.pierce, w.shieldGone, w.sweep, w.sweepEnd, w.beamEnd);
    order.push(w.rightDark, w.rightOut, w.spread, w.spreadEnd, w.inner, w.launch, w.last);
    // The ship stays whole until its fuel goes up.
    order.push(w.plume, w.blast, w.breakAft, w.breakFore, w.dark, w.again, w.end);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('has a camera for every moment', () => {
    for (let t = 0; t < WHEN.end; t += 0.25) expect(TAKES[takeAt(t)]).toBeDefined();
  });

  it('plans no picture for longer than five seconds, and none runs into the next', () => {
    for (const [i, k] of TAKES.entries()) {
      expect(k.long - (SPARE[`s${k.shot}` as keyof typeof SPARE] ?? 0)).toBeLessThanOrEqual(5);
      expect(k.from + k.long).toBeLessThanOrEqual((TAKES[i + 1]?.from ?? WHEN.end) + 1e-9);
    }
  });

  it('never holds a picture still from its start to its end', () => {
    const [a, b] = [0, 1].map(() => ({ at: new Vector3(), to: new Vector3(), fov: 0 }));
    for (const k of TAKES) {
      camera(k.from, a!);
      camera(k.from + k.long - 0.01, b!);
      expect(a!.at.distanceTo(b!.at) + a!.to.distanceTo(b!.to), k.shot).toBeGreaterThan(0.3);
    }
  });
});

describe('a clip of one picture', () => {
  it('has half a second to spare at both ends, with the camera going on as it moved', () => {
    const [a, b, c] = [0, 1, 2].map(() => ({ at: new Vector3(), to: new Vector3(), fov: 0 }));
    for (const k of TAKES)
      for (const [t, way] of [
        [k.from, -1],
        [k.from + k.long, 1],
      ] as const) {
        camera(t - way * 0.1, a!, k.shot);
        camera(t, b!, k.shot);
        camera(t + way * 0.1, c!, k.shot);
        const [before, after] = [a!.at.distanceTo(b!.at), b!.at.distanceTo(c!.at)];
        expect(after, k.shot).toBeLessThan(before * 2 + 0.2);
      }
  });
});

describe('the second shot', () => {
  it('goes on into the ship while the shield is still going out', () => {
    expect(WHEN.pierce - WHEN.shieldFails).toBeLessThan(0.4);
    expect(WHEN.pierce).toBeLessThan(WHEN.shieldGone);
    // A torn shield is gone in less than half a second: loose pieces that hang about look like stickers.
    expect(WHEN.shieldGone - WHEN.shieldFails).toBeLessThanOrEqual(0.5);
    const hull = beamEnd(WHEN.pierce + 0.2, new Vector3());
    expect(hull.distanceTo(CUT.from)).toBeLessThan(0.01);
  });

  it('goes in at the top and out at the bottom, between the two side hulls', () => {
    for (let u = 0; u <= 1; u += 0.1) {
      const [into, out] = [cutPoint(u), exitPoint(u)];
      expect(into.y).toBeGreaterThan(1);
      expect(out.y).toBeLessThan(-1);
      for (const p of [into, out]) {
        expect(p.x).toBeGreaterThan(-2.2);
        expect(p.x).toBeLessThan(2.4);
      }
    }
  });

  it('lights the shield with the beam and not before it', () => {
    const s = { on: 0, press: 0, load: 0, gone: 0, since: 0 };
    for (const from of [WHEN.warn, WHEN.beam])
      for (const after of [0, 0.01, 0.03, 0.06])
        expect(shieldAt(from + after, s).press).toBeLessThanOrEqual(beamOn(from + after) + 1e-9);
  });

  it('finds the shield whole, though the first shot has tried it', () => {
    const s = { on: 0, press: 0, load: 0, gone: 0, since: 0 };
    for (let t = WHEN.warn; t < WHEN.shieldFails; t += 0.1) expect(shieldAt(t, s).gone).toBe(0);
    expect(shieldAt(WHEN.charge, s).on).toBeLessThan(0.05);
  });
});

describe('the claw', () => {
  it('is there all of a sudden', () => {
    const at = (t: number) => {
      const p = new Vector3();
      clawPose(t, p, new Quaternion());
      return p;
    };
    const there = at(WHEN.warp + 2);
    expect(at(WHEN.warp).distanceTo(there)).toBeGreaterThan(10000);
    expect(at(WHEN.warp + 0.3).distanceTo(there)).toBeLessThan(70);
  });
});

describe('bursts', () => {
  it('are the same every time, so that the scene can be wound back', () => {
    expect(JSON.stringify(bursts())).toBe(JSON.stringify(bursts()));
  });

  it('never start before the first shot', () => {
    const { jets, balls, sprays } = bursts();
    for (const b of [...jets, ...balls, ...sprays])
      expect(b.from).toBeGreaterThanOrEqual(WHEN.warn);
  });

  it('mix real holes with one great ball of fire at the end', () => {
    const shown = bursts().balls.filter((b) => isShown(b, 'mix') && b.style === 'film');
    expect(shown.length).toBeGreaterThan(4);
    for (const b of shown) expect(b.from).toBeGreaterThanOrEqual(WHEN.blast);
  });

  it('keep the great balls of fire for the movie look', () => {
    const { balls } = bursts();
    const of = (s: string) => balls.filter((b) => b.style !== s).map((b) => b.size);
    expect(Math.max(...of('film'))).toBeLessThan(Math.max(...of('real')));
  });
});
