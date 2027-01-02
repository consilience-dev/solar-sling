import { Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ballsNow, bursts, exitPoint, isShown, leaves } from './bursts';
import { THROWN } from './debris';
import {
  beamEnd,
  beamOn,
  CUT,
  camera,
  clawPose,
  cutPoint,
  GOES_BY,
  HIS_PUFFS,
  PIECES,
  PROPOSED,
  piecePose,
  SHOT,
  shieldAt,
  TAKES,
  takeAt,
  WHEN,
  WINDOW_62,
} from './script';
import { hisPlace } from './stage';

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

  it('holds no picture for longer than five seconds but the end of the ship, and none runs into the next', () => {
    for (const [i, k] of TAKES.entries()) {
      // The great blast needs its silence after it: six seconds, by the director's list of 28 December.
      expect(k.long).toBeLessThanOrEqual(['60', '1g'].includes(k.shot) ? 6.1 : 5);
      expect(k.from + k.long).toBeLessThanOrEqual((TAKES[i + 1]?.from ?? WHEN.end) + 1e-9);
    }
  });

  it('never holds a picture still from its start to its end', () => {
    const [a, b] = [0, 1].map(() => ({ at: new Vector3(), to: new Vector3(), fov: 0 }));
    for (const k of TAKES) {
      // PG wants 5a's camera to stand still: the people on the bridge move in it.
      // So does the one at the tower before it all begins.
      if (k.shot === '5a' || k.shot === '1h') continue;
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

describe('the wreck in empty space', () => {
  it('flies apart straight on: nothing slows it, and its parts leave the middle', () => {
    const at = (piece: number, after: number) =>
      new Vector3().setFromMatrixPosition(piecePose(piece, WHEN.blast + after, new Matrix4()));
    for (let i = 0; i < PIECES.length; i++) {
      const way = [2, 4, 6].map((s) => at(i, s));
      const [first, then] = [way[1]!.distanceTo(way[0]!), way[2]!.distanceTo(way[1]!)];
      expect(then, PIECES[i]).toBeGreaterThan(first * 0.9);
    }
  });

  it('is white from the first picture of the last blast', () => {
    expect(WHEN.blast).toBeLessThan(SHOT.s60);
  });

  it('leaves his ship in the picture to its end, before all the fire', () => {
    const look = { at: new Vector3(), to: new Vector3(), fov: 0 };
    for (const after of [0.1, 1.5, 3, 4.5, 6]) {
      const t = SHOT.s60 + after;
      camera(t, look, '60');
      const eye = new PerspectiveCamera(look.fov, 16 / 9, 0.1, 1000);
      eye.position.copy(look.at);
      eye.lookAt(look.to);
      eye.updateMatrixWorld();
      const his = hisPlace(t, new Vector3());
      const seen = his.clone().project(eye);
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y)), `${after} s`).toBeLessThan(0.95);
      expect(his.distanceTo(look.at)).toBeLessThan(20);
    }
  });
});

describe('the burnt nose in his window', () => {
  const seen = (s: number) => {
    const look = { at: new Vector3(), to: new Vector3(), fov: 0 };
    const t = SHOT.s62 + s;
    camera(t, look, '62');
    const eye = new PerspectiveCamera(look.fov, 16 / 9, 0.1, 5000);
    eye.position.copy(look.at);
    eye.lookAt(look.to);
    eye.updateMatrixWorld();
    const heart = new Vector3();
    clawPose(t, heart, new Quaternion());
    const middle = GOES_BY.about.clone().applyMatrix4(piecePose(GOES_BY.piece, t, new Matrix4()));
    return { heart: heart.project(eye), piece: middle.project(eye) };
  };

  it('goes by where it is asked to, and never before the heart of the ring', () => {
    const [first, last] = [seen(0), seen(WINDOW_62[1])];
    for (const [{ piece }, [x, y]] of [
      [first, GOES_BY.from],
      [last, GOES_BY.to],
    ] as const) {
      expect(piece.x).toBeCloseTo(x, 1);
      expect(piece.y).toBeCloseTo(y, 1);
    }
    for (let s = 0; s < WINDOW_62[1]; s += 0.1) {
      const { heart, piece } = seen(s);
      expect(Math.hypot(piece.x - heart.x, piece.y - heart.y)).toBeGreaterThan(0.25);
    }
  });
});

describe('his ship as it turns back', () => {
  const at = (s: number) => hisPlace(WHEN.last + s, new Vector3());
  const speed = (s: number) =>
    at(s + 0.02)
      .sub(at(s - 0.02))
      .divideScalar(0.04);

  it('slides on straight while its nose swings round: there is no air to turn in', () => {
    const [a, b] = [speed(1), speed(1.42)];
    expect(b.distanceTo(a)).toBeLessThan(0.05 * a.length());
  });

  it('never jumps, and changes its speed by no more than its engines could', () => {
    for (let s = 0.7; s < 4; s += 0.05) {
      expect(at(s + 0.05).distanceTo(at(s)), `at ${s}`).toBeLessThan(0.9);
      if (s > 1.1) expect(speed(s + 0.05).distanceTo(speed(s)), `at ${s}`).toBeLessThan(2.5);
    }
  });

  it('stays in the picture while it does so', () => {
    const look = { at: new Vector3(), to: new Vector3(), fov: 0 };
    for (const after of [1, 1.2, 1.4, 1.8, 2, 2.4]) {
      const t = SHOT.s56 + after;
      camera(t, look, '56');
      const eye = new PerspectiveCamera(look.fov, 16 / 9, 0.1, 1000);
      eye.position.copy(look.at);
      eye.lookAt(look.to);
      eye.updateMatrixWorld();
      const seen = hisPlace(t, new Vector3()).project(eye);
      expect(Math.max(Math.abs(seen.x), Math.abs(seen.y)), `${after} s`).toBeLessThan(0.9);
    }
  });
});

describe('bursts', () => {
  it('are the same every time, so that the scene can be wound back', () => {
    expect(JSON.stringify(bursts())).toBe(JSON.stringify(bursts()));
  });

  it('let sparks leave from where their part is by then, and fly on with it', () => {
    const late = bursts().sprays.filter((s) => s.piece >= 0 && s.from > WHEN.blast + 3);
    expect(late.length).toBeGreaterThan(5);
    const pose = new Matrix4();
    for (const s of late) {
      const { at, go } = leaves(s);
      expect(
        at.distanceTo(s.at.clone().applyMatrix4(piecePose(s.piece, s.from, pose))),
      ).toBeLessThan(1e-6);
      expect(at.distanceTo(s.at)).toBeGreaterThan(1);
      expect(go.length()).toBeGreaterThan(0.5);
    }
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

  it('let the last fire eat its way through the ship and burn out before the wreck turns in silence', () => {
    // Fire, that is: its smoke may hang about until the picture changes.
    const large = bursts().balls.filter((b) => b.style === 'film' && b.size > 20);
    const last = large.filter((b) => b.bright > 0.2);
    expect(Math.max(...large.map((b) => b.from + b.life))).toBeLessThan(SHOT.s62);
    const from = last.map((b) => b.from - WHEN.blast);
    expect(Math.min(...from)).toBeLessThan(0.3);
    expect(Math.max(...from)).toBeGreaterThan(1.2);
    expect(Math.max(...last.map((b) => b.from + b.life))).toBeLessThan(SHOT.s60 + 5);
    expect(WHEN.passes).toBeGreaterThan(WHEN.second);
  });

  it('let fire stand on thrown wreckage as a short fan that flies along, in the last blast alone', () => {
    const riding = bursts().jets.filter((j) => typeof j.ride === 'number');
    expect(new Set(riding.map((j) => j.ride)).size).toBe(THROWN);
    for (const { from, long, at } of riding) {
      expect(from).toBeGreaterThan(WHEN.blast);
      expect(long).toBeLessThan(9);
      expect(at.length()).toBeLessThan(1);
    }
  });

  it('let nothing out there slow down by itself: pieces and his ship keep their speed', () => {
    const speedOf = (place: (t: number) => Vector3) =>
      [3.2, 4.2, 5.2].map((s) => {
        const t = WHEN.blast + s;
        return place(t + 0.1).distanceTo(place(t)) / 0.1;
      });
    const pose = new Matrix4();
    const ways = PIECES.map((_, i) => (t: number) => {
      piecePose(i, t, pose);
      return new Vector3(0, 0, i === 0 ? -13 : 0).applyMatrix4(pose);
    });
    for (const place of [(t: number) => hisPlace(t, new Vector3()), ...ways]) {
      const [a, b, c] = speedOf(place) as [number, number, number];
      expect(b).toBeGreaterThan(a * 0.85);
      expect(c).toBeGreaterThan(b * 0.85);
    }
  });

  it('stop the tumble of his ship with short puffs, not by itself', () => {
    const puffs = bursts().jets.filter((j) => j.ride === 'his');
    expect(puffs.length).toBe(HIS_PUFFS.length * 2);
    for (const p of puffs) {
      expect(p.life).toBeLessThan(0.6);
      expect(p.from).toBeLessThan(SHOT.s62);
    }
    expect(HIS_PUFFS[HIS_PUFFS.length - 1]!.left).toBe(0);
  });

  it('never have more balls of fire at once than the stage has room for', () => {
    const { balls } = bursts();
    for (let t = WHEN.blast; t < SHOT.s62; t += 0.1)
      expect(balls.filter((b) => t > b.from && t < b.from + b.life).length).toBeLessThan(160);
  });

  it('let the sparks of the great blasts leave in bundles, not evenly like a firework', () => {
    const great = bursts().sprays.filter((s) => s.from >= WHEN.blast && s.many > 1000 && s.hot);
    expect(great.filter((s) => s.rays).length).toBeGreaterThanOrEqual(2);
  });

  it('keep the great balls of fire for the movie look', () => {
    const { balls } = bursts();
    const of = (s: string) => balls.filter((b) => b.style !== s).map((b) => b.size);
    expect(Math.max(...of('film'))).toBeLessThan(Math.max(...of('real')));
  });
});

describe('what waits for a word', () => {
  it('is not in the film unless it is asked for', () => {
    expect(PROPOSED).toEqual({
      space: false,
      fight: false,
      still: false,
      ships: false,
    });
  });
});

describe('the balls of fire of the last blast', () => {
  const { balls } = bursts();
  const eye = new Vector3(-44, -12, -40);
  const at = (t: number, isSteady: boolean) =>
    ballsNow(balls, t, { style: 'mix', eye, isSteady, place: (b) => b.at.clone() });
  /** How many balls change their kind or pass another, from one picture to the next. */
  const changes = (isSteady: boolean) => {
    let n = 0;
    for (let i = 1; i < 60; i++) {
      const [was, is] = [
        at(WHEN.blast + i / 24, isSteady),
        at(WHEN.blast + (i + 1) / 24, isSteady),
      ];
      const left = was.filter((x) => is.some((y) => y.b === x.b));
      const same = is.filter((y) => was.some((x) => x.b === y.b));
      left.forEach((x, k) => {
        const y = same.find((z) => z.b === x.b)!;
        if (x.isCurl !== y.isCurl || same[k]!.b !== x.b) n++;
      });
    }
    return n;
  };

  it('keep their look and their order while they burn, so that the fire does not flicker', () => {
    expect(changes(false)).toBeGreaterThan(50);
    expect(changes(true)).toBe(0);
  });

  it('are never more than can be drawn at once', () => {
    let most = 0;
    for (let s = 0; s < 8; s += 1 / 12) most = Math.max(most, at(WHEN.blast + s, true).length);
    expect(most).toBeLessThanOrEqual(160);
  });
});
