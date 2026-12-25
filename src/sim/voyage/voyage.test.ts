import { describe, expect, it } from 'vitest';
import type { ShipInput } from '../flight';
import { Ground, groundFor, WORLD_GROUNDS } from '../ground';
import {
  airAt,
  createVoyage,
  findBody,
  floatsAt,
  gearAt,
  lengthOf,
  levelOf,
  openSystem,
  shareOfLight,
  stepVoyage,
  topSpeedAt,
  type Voyage,
  type VoyageEvent,
  wayTo,
} from './index';

const hands = (held: Partial<ShipInput> = {}): ShipInput => ({
  ...{ engine: 'rocket', pitch: 0, yaw: 0, roll: 0, dirX: 0, dirY: 0 },
  ...{ thrust: false, boost: false, dodge: false },
  ...held,
});
/** Without its measured maps, which are files of the page. */
const made = new Map(
  Object.entries(WORLD_GROUNDS).map(([id, w]) => [id, new Ground({ ...w, maps: [] })]),
);
const grounds = (id: string) => made.get(id);
const dt = 1 / 120;

function fly(
  s: Voyage,
  seconds: number,
  input: ShipInput = hands(),
  each?: (s: Voyage) => void,
): VoyageEvent[] {
  const told: VoyageEvent[] = [];
  for (let i = 0; i < seconds * 120; i++) {
    stepVoyage(s, input, grounds, (e) => told.push(e), dt);
    each?.(s);
  }
  return told;
}
function until(s: Voyage, isDone: () => boolean, most: number, each?: (s: Voyage) => void) {
  const told: VoyageEvent[] = [];
  while (!isDone()) {
    if (s.seconds > most) throw new Error(`Not done after ${most} s, ${s.height} m up`);
    told.push(...fly(s, dt, hands(), each));
  }
  return told;
}

describe('the rule of speed', () => {
  it('has no step anywhere from the ground to the way between the stars', () => {
    let last = topSpeedAt(0);
    for (let h = 1; h < 1e17; h *= 1.02) {
      const now = topSpeedAt(h);
      expect(now).toBeGreaterThan(last);
      expect(now / last).toBeLessThan(1.05);
      last = now;
    }
  });

  it('flies like an aeroplane at the ground and like light far out', () => {
    expect(topSpeedAt(0)).toBeLessThan(120);
    expect(shareOfLight(topSpeedAt(1e7))).toBeLessThan(0.1);
    expect(shareOfLight(topSpeedAt(1e10))).toBeGreaterThan(0.99);
    expect(topSpeedAt(7.5e8) / 299_792_458).toBeCloseTo(1, 1);
  });
});

describe('a ship near the ground', () => {
  it('rests until it is pushed', () => {
    const s = createVoyage('mars', grounds);
    const at = [...s.at];
    fly(s, 3);
    expect(s.landed).toBe(true);
    expect(s.at).toEqual(at);
  });

  it('falls as a stone falls on Mars', () => {
    const s = createVoyage('mars', grounds, 600);
    fly(s, 4);
    expect(lengthOf(s.v)).toBeCloseTo(4 * 3.7, 0);
  });

  it('weighs enough to be felt: the engine is a few times as strong as the pull', () => {
    const engine = 120 * gearAt(0);
    expect(engine / 3.711).toBeGreaterThan(3);
    expect(engine / 3.711).toBeLessThan(8);
  });

  it('lands softly on its field from a fall, belly first, and stays', () => {
    const s = createVoyage('mars', grounds, 60);
    const told = fly(s, 25);
    expect(told.map((e) => e.type)).toContain('landed');
    expect(told.map((e) => e.type)).not.toContain('hit');
    expect(s.landed).toBe(true);
    expect(s.height).toBeLessThan(1);
  });

  it('hits when it comes in on its roof, and never goes into the rock', () => {
    const s = createVoyage('mars', grounds, 300);
    s.up = s.up.map((x) => -x) as typeof s.up;
    const told = fly(s, 20, hands(), () => expect(s.height).toBeGreaterThan(-6));
    expect(told.some((e) => e.type === 'hit')).toBe(true);
  });

  it('hovers while the brake is held', () => {
    const s = createVoyage('mars', grounds, 200);
    fly(s, 5, hands({ brake: true }));
    expect(s.height).toBeGreaterThan(198);
  });
});

describe('one flight', () => {
  it('goes from the ground of Mars to the ground of Proxima b in under three minutes, in one curve', () => {
    const s = createVoyage('mars', grounds);
    const start = wayTo(s, 'proxima-b');
    expect(lengthOf(start)).toBeGreaterThan(4e16);
    s.order = { kind: 'drive', body: 'proxima-b' };
    let level = 0;
    let last = lengthOf(s.v);
    const told = until(
      s,
      () => s.order === null,
      130,
      (now) => {
        level = Math.max(level, levelOf(lengthOf(now.v)));
        const speed = lengthOf(now.v);
        // In a hundredth of a second no speed changes by more than an eye can follow.
        if (last > 500 && speed > 500) expect(Math.abs(speed / last - 1)).toBeLessThan(0.09);
        last = speed;
        expect(now.height).toBeGreaterThan(-6);
      },
    );
    expect(told.map((e) => e.type)).toEqual(['lifted', 'system', 'arrived']);
    expect(level).toBeGreaterThan(24);
    expect(s.near.id).toBe('proxima-b');
    expect(s.outside / 31_557_600).toBeGreaterThan(4.24);
    expect(s.outside / 31_557_600).toBeLessThan(4.26);
    s.order = { kind: 'land', body: 'proxima-b' };
    const down = until(s, () => s.landed, 190);
    expect(down.map((e) => e.type)).not.toContain('hit');

    expect(s.seconds).toBeLessThan(160);
  });

  it('lands right below when it is told so, far from the landing place, without going up again', () => {
    const s = createVoyage('mars', grounds, 3000, [90, 40]);
    fly(s, 3, hands({ thrust: true }));
    s.order = { kind: 'land', body: 'mars', isHere: true };
    const from = s.height;
    const down = until(
      s,
      () => s.landed,
      30,
      (now) => expect(now.height).toBeLessThan(from * 1.3 + 50),
    );
    expect(down.map((e) => e.type)).not.toContain('hit');
  });

  it('gives the same flight every time', () => {
    const run = () => {
      const s = createVoyage('mars', grounds);
      s.order = { kind: 'drive', body: 'phobos' };
      fly(s, 20);
      return [...s.at, ...s.v, s.outside];
    };
    expect(run()).toEqual(run());
  });

  it('goes to every body of both systems and arrives', () => {
    for (const id of ['moon', 'jupiter', 'sun', 'proxima', 'europa']) {
      const s = createVoyage('mars', grounds);
      s.order = { kind: 'drive', body: id };
      until(s, () => s.order === null, 120);
      expect(s.near.id).toBe(id);
      expect(s.seconds).toBeLessThan(110);
    }
  });
});

describe('deep gas', () => {
  it('gets denser all the way down, without a step', () => {
    const { body } = findBody('jupiter');
    let last = airAt(body, 60_000);
    for (let h = 60_000; h > -300_000; h -= 500) {
      const now = airAt(body, h);
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now / last).toBeLessThan(1.05);
      last = now;
    }
    // Galileo's probe fell to 22 bar, 130 km under the clouds, and was crushed below that.
    expect(airAt(body, floatsAt(body)!)).toBeCloseTo(5, 1);
  });

  it('carries a ship that sinks into a giant, and lets it go again', () => {
    const s = createVoyage('jupiter', grounds, 200_000);
    s.order = { kind: 'land', body: 'jupiter', isHere: true };
    const told = until(s, () => s.landed, 240);
    expect(told.map((e) => e.type)).not.toContain('hit');
    expect(Math.abs(s.height)).toBeLessThan(50);
    expect(floatsAt(s.near)! / 1000).toBeLessThan(-150);
    s.order = { kind: 'drive', body: 'europa' };
    until(s, () => s.order === null, s.seconds + 200);
    expect(s.near.id).toBe('europa');
  });

  it('holds a ship that nobody flies: it falls in, and comes to rest where it weighs nothing', () => {
    const s = createVoyage('saturn', grounds, -370_000);
    until(s, () => s.landed, 400);
    expect(Math.abs(s.height)).toBeLessThan(50);
  });
});

describe('a whole planet', () => {
  /** A pilot who keeps the engine on and holds a height over the ground with the stick. */
  function hold(s: Voyage, height: number): ShipInput {
    const up = [0, 1, 2].map((i) => s.at[i]! - s.near.at[i]!);
    const far = Math.hypot(...up);
    const along = (v: readonly number[]) => up.reduce((sum, x, i) => sum + (x / far) * v[i]!, 0);
    const climb = along(s.v) / Math.max(1, lengthOf(s.v));
    const want = Math.max(-0.35, Math.min(0.35, (0.6 * (height - s.height)) / height - climb));
    return hands({ thrust: true, pitch: Math.max(-1, Math.min(1, 6 * (want - along(s.nose)))) });
  }

  it('can be flown round by hand, with a landing on the far side on the way', () => {
    const s = createVoyage('mars', grounds);
    const from = [0, 1, 2].map((i) => s.at[i]! - s.near.at[i]!);
    /** Degrees round the planet from the start, and whether the ship is on its way back. */
    const turned = () => {
      const at = [0, 1, 2].map((i) => s.at[i]! - s.near.at[i]!);
      const cos = at.reduce((sum, x, i) => sum + x * from[i]!, 0);
      return (Math.acos(cos / Math.hypot(...at) / Math.hypot(...from)) * 180) / Math.PI;
    };
    const flyTo = (isThere: () => boolean) => {
      while (!isThere()) {
        fly(s, dt, hold(s, 300_000));
        if (s.seconds > 900) throw new Error(`Only ${turned()} degrees round`);
      }
    };
    const land = () => {
      s.order = { kind: 'land', body: 'mars', isHere: true };
      until(s, () => s.landed, s.seconds + 90);
    };
    flyTo(() => turned() > 175);
    land();
    expect(turned()).toBeGreaterThan(170);
    expect(s.near.id).toBe('mars');
    // Up again, and on the same way: home comes from the other side.
    const side = [...s.nose];
    flyTo(() => turned() < 5);
    expect(side.reduce((sum, x, i) => sum + x * s.nose[i]!, 0)).toBeLessThan(0);
    land();
    expect(turned()).toBeLessThan(15);
    expect(s.seconds).toBeLessThan(600);
  });
});

describe('made worlds of gas', () => {
  const STARS = 24;
  const worlds = [
    ...['1-abc', '1-8', '1-26'].flatMap((star) => openSystem(star).bodies),
    ...Array.from({ length: STARS }, (_, i) => openSystem(`1-${i + 100}`).bodies).flat(),
  ].filter((body) => floatsAt(body) !== null);

  it('each let the ship come to rest, also close to their star', () => {
    expect(worlds.map((b) => b.id)).toEqual(expect.arrayContaining(['1-abc-0', '1-8-0', '1-26-0']));
    const failed = worlds.filter((body) => {
      const s = createVoyage(body.id, grounds, floatsAt(body)! + 3000);
      s.order = { kind: 'land', body: body.id, isHere: true };
      while (!s.landed && s.seconds < 90) stepVoyage(s, hands(), grounds, () => {});
      return !s.landed || Math.abs(s.height) > 40;
    });
    expect(failed.map((b) => b.id)).toEqual([]);
  });

  it('hold a ship that nobody flies, too', () => {
    for (const id of ['1-abc-0', '1-8-0', '1-26-0']) {
      const s = createVoyage(id, grounds, floatsAt(findBody(id).body)! + 3000);
      until(s, () => s.landed, 200);
      expect(Math.abs(s.height), id).toBeLessThan(40);
    }
  });

  it('stop the ship well before the rules of their gas end', () => {
    for (const body of worlds) {
      const { kelvin, floats } = body.world!.gas!;
      expect(floats.depth, body.id).toBeGreaterThanOrEqual(0);
      expect(floats.depth * 1000, body.id).toBeLessThan(0.051 * body.radius);
      expect(floats.kelvin, body.id).toBeLessThan(Math.max(kelvin, 1100) + 1);
    }
  });

  it('are reached from one radius up in less than two minutes', () => {
    for (const id of ['1-abc-3', '1-8-0']) {
      const s = createVoyage(id, grounds, findBody(id).body.radius);
      s.order = { kind: 'land', body: id, isHere: true };
      until(s, () => s.landed, 120);
    }
  });
});

describe('a system by its address', () => {
  const system = openSystem('1-1597');
  it('is there once, with its worlds where they belong', () => {
    expect(openSystem('1-1597')).toBe(system);
    const kinds = system.bodies.map((b) => b.world?.kind);
    expect(kinds).toContain('temperate');
    expect(kinds).toContain('giant');
    expect(kinds).toContain('icy');
    const far = lengthOf([...system.at]) / 9.4607e15;
    expect(far).toBeGreaterThan(8);
    expect(far).toBeLessThan(13);
    for (const b of system.bodies) if (b.kind === 'rock') expect(b.site, b.name).toBeDefined();
  });

  it('lies one flight away: from Mars to the ground of its living world', () => {
    const body = system.bodies.find((b) => b.world?.hasLife)!;
    made.set(body.id, new Ground({ ...groundFor(body)!, maps: [] }));
    const s = createVoyage('mars', grounds);
    s.order = { kind: 'drive', body: body.id };
    until(s, () => s.order === null, 150);
    s.order = { kind: 'land', body: body.id };
    until(s, () => s.landed, 300);
    expect(s.near.id).toBe(body.id);
    // Dry, and by day.
    const at = s.at.map((x, i) => x - body.at[i]!) as [number, number, number];
    const r = lengthOf(at);
    made.get(body.id)!.height(at[0] / r, at[1] / r, at[2] / r);
    expect(made.get(body.id)!.depth).toBeLessThan(0);
    const sun = -(at[0] * body.at[0] + at[1] * body.at[1] + at[2] * body.at[2]);
    expect(sun / r / lengthOf([...body.at])).toBeGreaterThan(0.3);
  });
});

describe('the stars of the flight', () => {
  it('weigh what the list of bodies says', () => {
    expect(findBody('sun').body.pull).toBeCloseTo(274, 0);
    // 0.122 Suns within 0.154 of its width.
    expect(Math.abs(findBody('proxima').body.pull / 1408 - 1)).toBeLessThan(0.02);
  });
});
