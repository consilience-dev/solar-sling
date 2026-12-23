import { describe, expect, it } from 'vitest';
import { DT, type LegLandmark, ShipMode, type TransitState } from '@/contracts';
import { cruise } from '@/sim';
import { canGrab, lootAround } from './pilot';
import { lessonBodies } from './swing-lesson';
import { flyHome, homeState, type Player, setUp, sim, TICK_SECONDS } from './test-kit';

/** Does what the card says, when it says it. */
const perfect: Player = (input, prompt, s) => {
  if (prompt?.line === 'grab') input.anchor = true;
  else if (prompt?.line === 'grabLoot') input.anchor = true;
  else if (s.mode === ShipMode.Tethered) input.anchor = !prompt?.now;
  // Two keys: in, out, or nothing.
  if (prompt?.line !== 'reel') return;
  // The arc nearest to the ship.
  const wanted = lootAround(s, s.tBody)
    .map((p) => p.r)
    .reduce((a, b) => (Math.abs(b - s.tRadius) < Math.abs(a - s.tRadius) ? b : a));
  input.reel = s.tRadius > wanted + 0.5 ? 1 : s.tRadius < wanted - 0.5 ? -1 : 0;
};
const idle: Player = () => {};

/** Letting go now would throw speed away, wherever the planets lie. */
const isBadMoment = (s: TransitState) => {
  const preview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };
  return sim.releasePreview(s, preview) && preview.dw < 0;
};

const LINES = [
  'coast',
  'grab',
  'spin',
  'release',
  'steer',
  'grabLoot',
  'reel',
  'releaseCore',
  'medal',
  'exit',
];

describe('the first system', () => {
  it('teaches on the planets whose rings an untouched ship crosses, in that order', () => {
    const { first, second } = lessonBodies(sim, homeState())!;
    const s = homeState();
    const crossed: number[] = [];
    const input = { anchor: false, steer: 0, boost: false };
    while (crossed.length < 2 && s.outcome === null) {
      sim.step(s, input);
      for (const { id, kind } of s.spec.bodies)
        if (kind === 'planet' && !crossed.includes(id) && canGrab(sim, s, id)) crossed.push(id);
    }
    expect([first.id, second.id]).toEqual(crossed);
  });

  it('takes a player who follows the card less than 90 seconds, without a single retry', () => {
    const kit = setUp();
    const trip = flyHome(kit, perfect);
    expect(trip.rewinds).toBe(0);
    expect(trip.state.outcome).toBe('exited');
    expect(trip.seconds).toBeLessThan(90);
    expect(trip.state.damageTaken).toBe(0);
    expect([...new Set(trip.prompts.map((p) => p.line))]).toEqual(LINES);
    expect([...kit.seen.get().lessons]).toEqual(['swing']);
  });

  it.each([0.15, 0.25, 0.3])('forgives a player who lets go %s s after the call', (reaction) => {
    let since = -1;
    const kit = setUp();
    const human: Player = (input, prompt, s) => {
      perfect(input, prompt, s);
      if (s.mode !== ShipMode.Tethered) since = -1;
      else if (prompt?.now || since >= 0)
        since = Math.max(since, 0) + TICK_SECONDS / kit.coach.pace();
      if (s.mode === ShipMode.Tethered) input.anchor = since < reaction;
    };
    const trip = flyHome(kit, human);
    expect(trip.rewinds).toBe(0);
    // Two swings of a chain that is five long. The call comes early, so a quick hand gains the most.
    const share = (trip.state.w - homeState().w) / trip.state.spec.dwPar;
    expect(share).toBeGreaterThan(reaction < 0.2 ? 0.4 : 0.3);
    expect(trip.state.outcome).toBe('exited');
  });

  it('brings a player who does nothing through: a miss, a retry, then the pilot shows how', () => {
    const kit = setUp();
    const trip = flyHome(kit, idle);
    expect(trip.state.outcome).toBe('exited');
    expect(trip.seconds).toBeLessThan(120);
    expect(trip.state.damageTaken).toBe(0);
    const notes = trip.prompts.map((p) => p.note);
    expect(notes.indexOf('missedRing')).toBeGreaterThan(0);
    expect(notes.indexOf('watch')).toBeGreaterThan(notes.indexOf('missedRing'));
    // The pilot is flying, so nobody is asked to let go.
    expect(trip.prompts.some((p) => p.now)).toBe(false);
    expect([...new Set(trip.prompts.map((p) => p.line))]).toEqual(LINES);
  });

  const stubborn: Record<string, Player> = {
    'never lets go': (input) => {
      input.anchor = true;
    },
    'hammers the key': (input, _, s) => {
      input.anchor = s.tick % 60 < 30;
    },
    'circles for ever': (input) => {
      input.steer = -1;
    },
    'lets go too late': (input, prompt, s) => {
      input.anchor = s.mode === ShipMode.Tethered ? s.tSweep < 4.2 : prompt?.control === 'anchor';
    },
  };
  it.each(Object.keys(stubborn))('is never a dead end for a player who %s', (name) => {
    const trip = flyHome(setUp(), stubborn[name]!);
    expect(trip.state.outcome).toBe('exited');
    expect(trip.seconds).toBeLessThan(180);
  });

  it('takes hold again after a retry when the key is still down', () => {
    let hasMissed = false;
    const holder: Player = (input, prompt, s) => {
      perfect(input, prompt, s);
      const line = prompt?.line;
      hasMissed ||= prompt?.tone === 'bad';
      if (prompt?.line === 'grabLoot' || prompt?.line === 'reel') input.anchor = true;
      if (!hasMissed && s.mode === ShipMode.Tethered && (line === 'reel' || line === 'releaseCore'))
        input.anchor = !isBadMoment(s);
    };
    const trip = flyHome(setUp(), holder);
    expect(trip.rewinds).toBe(1);
    expect(trip.prompts.map((p) => p.note)).not.toContain('missedRing');
    expect([...new Set(trip.prompts.map((p) => p.line))]).toEqual(LINES);
  });

  it('goes on with the next step when no swing around a planet can be shown', () => {
    const kit = setUp();
    const { second } = lessonBodies(sim, homeState())!;
    // The planet slips out of reach once its step has begun.
    const trip = flyHome(kit, perfect, (s) => {
      if (kit.view.prompt.peek()?.line !== 'grabLoot') return;
      const spec = structuredClone(s.spec);
      spec.bodies[second.id]!.anchor!.ringRadius = 1;
      s.spec = spec;
    });
    expect(trip.state.outcome).toBe('exited');
    const lines = trip.prompts.map((p) => p.line);
    expect(lines).toContain('medal');
    expect(lines).toContain('exit');
  });

  it('says what went wrong, goes back to before the swing and draws the ghost line', () => {
    const kit = setUp();
    let isFirst = true;
    let grabbedAt = 0;
    let missed: TransitState | null = null;
    const hasty: Player = (input, prompt, s) => {
      if (missed) return perfect(input, prompt, s);
      if (prompt?.line === 'grab') input.anchor = true;
      if (s.mode !== ShipMode.Tethered) return;
      if (isFirst) grabbedAt = s.t;
      isFirst = false;
      input.anchor = !isBadMoment(s);
    };
    const trip = flyHome(kit, hasty, (s) => {
      if (missed || !kit.coach.ghost) return;
      missed = sim.clone(s);
      expect(kit.view.prompt.peek()).toMatchObject({ line: 'grab', note: 'tooEarly', tone: 'bad' });
      expect(s.mode).toBe(ShipMode.Free);
      expect(s.t).toBeLessThan(grabbedAt);
    });
    expect(missed).not.toBeNull();
    expect(trip.rewinds).toBe(1);
    expect(kit.coach.ghost).toBeNull();
  });

  it('only calls for a release that the simulation grades good or better', () => {
    const kit = setUp();
    let checked = 0;
    flyHome(kit, perfect, (s) => {
      for (const e of s.events) {
        if (e.type !== 'tetherRelease') continue;
        checked++;
        expect(['good', 'perfect']).toContain(e.quality);
      }
    });
    expect(checked).toBe(2);
  });

  it('teaches the reel: a sweep around the second planet picks up its loot', () => {
    const kit = setUp();
    const trip = flyHome(kit, perfect);
    const { second } = lessonBodies(sim, homeState())!;
    const before = lootAround(homeState(), second.id).length;
    const swept = before - lootAround(trip.state, second.id).length;
    expect(swept).toBeGreaterThan(1);
    expect(swept).toBeGreaterThanOrEqual(Math.min(5, before));
    expect(trip.prompts.some((p) => p.control === 'reel')).toBe(true);
    expect(trip.prompts.some((p) => p.note === 'sweptLoot')).toBe(true);
  });

  it('sends a player who keeps the line too long back for the loot once, and no more', () => {
    const wide: Player = (input, prompt, s) => {
      perfect(input, prompt, s);
      input.reel = -1;
    };
    const trip = flyHome(setUp(), wide);
    expect(trip.rewinds).toBe(1);
    expect(trip.prompts.some((p) => p.note === 'missedLoot')).toBe(true);
    expect(trip.state.outcome).toBe('exited');
  });

  it('keeps a verdict up for real seconds, however fast the game runs', () => {
    const kit = setUp();
    let shown = 0;
    flyHome(kit, perfect, () => {
      if (kit.view.prompt.peek()?.note === 'good') shown += TICK_SECONDS / kit.coach.pace();
    });
    expect(shown).toBeGreaterThan(2);
  });

  it('slows time before the anchor holds and while the line is explained, and for the call to let go', () => {
    const kit = setUp();
    const paces = new Map<string, Set<number>>();
    flyHome(kit, perfect, (s) => {
      const prompt = kit.view.prompt.peek();
      if (!prompt || s.outcome !== null) return;
      const line = prompt.now ? 'now' : prompt.line;
      paces.set(line, (paces.get(line) ?? new Set()).add(kit.coach.pace()));
    });
    for (const line of ['spin', 'reel', 'now'])
      expect(paces.get(line), line).toEqual(new Set([0.5]));
    for (const line of ['release', 'releaseCore', 'steer', 'medal'])
      expect(paces.get(line), line).toEqual(new Set([1]));
    expect(paces.get('grab')).toEqual(new Set([1, 0.5]));
  });

  it.each(LINES)('can be skipped at "%s"', (line) => {
    const kit = setUp();
    let isSkipped = false;
    flyHome(
      kit,
      (input, prompt, s) => {
        if (prompt?.line === line) {
          kit.coach.skip();
          isSkipped = true;
        }
        perfect(input, prompt, s);
      },
      (s) => {
        if (!isSkipped) return;
        expect(kit.view.prompt.peek()).toBeNull();
        expect(kit.coach.pace()).toBe(1);
        expect(kit.coach.ghost).toBeNull();
        s.outcome ??= 'exited';
      },
    );
    expect(isSkipped).toBe(true);
    expect([...kit.seen.get().lessons].sort()).toEqual(['flight', 'swing']);
    expect(kit.coach.picksLane).toBe(false);
  });

  it('lets go of a system that does not suit the lesson', () => {
    const kit = setUp();
    const state = sim.clone(homeState());
    // Both planets are out of reach.
    state.spec = structuredClone(state.spec);
    for (const b of state.spec.bodies) if (b.orbit) b.orbit.a += 2000;
    kit.coach.startRun(true, true);
    kit.coach.enterMode('transit');
    kit.coach.enterTransit(state);
    const input = { anchor: false, steer: 0, boost: false };
    for (let i = 0; i < 200 / DT && state.outcome === null; i++) {
      Object.assign(input, { anchor: false, steer: 0 });
      kit.coach.readTransit(state, input);
      sim.step(state, input);
      kit.coach.afterTransit(state);
    }
    expect(state.outcome).not.toBeNull();
    expect(kit.view.prompt.peek()).toBeNull();
  });

  it('stays away from runs that nobody plays', () => {
    const kit = setUp();
    kit.coach.startRun(false);
    kit.coach.enterMode('transit');
    kit.coach.enterTransit(homeState());
    kit.coach.frame(TICK_SECONDS);
    expect(kit.coach.picksLane).toBe(false);
    expect(kit.view.prompt.peek()).toBeNull();
  });
});

/** One flight on autopilot. The player may answer the call to dodge. */
function fly(dodges: boolean, landmarks?: LegLandmark[]) {
  const kit = setUp();
  kit.seen.update({ lessons: new Set(['swing']) });
  const fxFork = { ...cruise.fxFork, landmarks };
  const home = homeState();
  const s = cruise.cruiseSim.create(
    fxFork,
    { bearing: 0, w: 0.5, targetNode: fxFork.destinations[1]!.nodeId },
    home.stats,
    { ...home.res },
    home.balance,
  );
  const pilot = cruise.createAutopilot();
  pilot.reset(s);
  kit.coach.startRun(true, true);
  kit.coach.enterMode('cruise');
  const lines: string[] = [];
  const input = { yaw: 0, pitch: 0, boost: false, dodge: false };
  while (s.outcome === null) {
    pilot.act(s, input);
    const line = kit.view.prompt.peek()?.line;
    if (dodges && line === 'dodge') Object.assign(input, { yaw: 1, dodge: true });
    if (line && line !== lines.at(-1)) lines.push(line);
    cruise.cruiseSim.step(s, input);
    kit.coach.afterCruise(s);
    kit.coach.frame(TICK_SECONDS);
  }
  return { kit, lines, s };
}

describe('the first flight', () => {
  it.each([true, false])('shows every step whether or not it is answered (%s)', (dodges) => {
    const { kit, lines, s } = fly(dodges);
    expect(s.outcome).toBe('arrived');
    expect(lines).toEqual(['flightSteer', 'wisps', 'dodge', 'rings']);
    expect([...kit.seen.get().lessons]).toEqual(['swing', 'flight']);
    // The last word comes in the next system, because the flight is over at once.
    kit.coach.enterMode('transit');
    kit.coach.enterTransit(homeState());
    expect(kit.view.prompt.peek()?.line).toBe('arrived');
    for (let i = 0; i < 5 / TICK_SECONDS; i++) kit.coach.frame(TICK_SECONDS);
    expect(kit.view.prompt.peek()).toBeNull();
  });
});

describe('a field with a marked gap', () => {
  const field = (x: number): LegLandmark => ({
    kind: 'asteroids',
    x,
    y: 0,
    z: 1500,
    radius: 400,
    gap: { ax: x, ay: 0, az: 1100, bx: x, by: 0, bz: 1900, radius: 150 },
  });

  it('is pointed out until the ship is through, and then the lesson goes on', () => {
    const { lines, s } = fly(true, [field(0)]);
    expect(s.outcome).toBe('arrived');
    expect(lines).toContain('gap');
    expect(lines.at(-1)).toBe('rings');
  });

  it('is not mentioned when it is off to the side', () => {
    expect(fly(true, [field(3000)]).lines).not.toContain('gap');
  });
});

describe('the shop and the map', () => {
  it('get one sentence each, which leaves by itself', () => {
    const { coach, view } = setUp();
    coach.startRun(true, true);
    for (const mode of ['upgrade', 'map'] as const) {
      coach.enterMode(mode);
      expect(view.prompt.peek()?.line).toBe(mode);
      for (let i = 0; i < 10 / TICK_SECONDS; i++) coach.frame(TICK_SECONDS);
      expect(view.prompt.peek()).toBeNull();
    }
  });
});

describe('flying help', () => {
  const kitWith = (assist: 'toggleTether' | 'slowFirstSling' | 'longPreview') => {
    const kit = setUp();
    kit.coach.skip();
    kit.coach.setAssists({ [assist]: true });
    kit.coach.startRun(true, true);
    kit.coach.enterMode('transit');
    return kit;
  };

  it('is off to begin with', () => {
    const { view, coach } = setUp();
    expect(Object.values(view.assists.peek())).toEqual([false, false, false]);
    expect(coach.previewSeconds(1.5)).toBe(1.5);
  });

  it('turns one press into holding on and the next into letting go', () => {
    const kit = kitWith('toggleTether');
    const s = homeState();
    kit.coach.enterTransit(s);
    const pressed = [false, true, true, false, false, true, false, true, false];
    const held = pressed.map((anchor) => {
      const input = { anchor, steer: 0, boost: false };
      kit.coach.readTransit(s, input);
      return input.anchor;
    });
    expect(held).toEqual([false, true, true, true, true, false, false, true, true]);
    s.events.push({
      type: 'tetherRelease',
      body: 2,
      dw: 0,
      w: 1,
      bearing: 0,
      forced: true,
      quality: 'ok',
    });
    const input = { anchor: false, steer: 0, boost: false };
    kit.coach.readTransit(s, input);
    expect(input.anchor, 'an overheated anchor must be pressed again').toBe(false);
  });

  it('slows time near the first planet only', () => {
    const kit = kitWith('slowFirstSling');
    const s = homeState();
    kit.coach.enterTransit(s);
    const input = { anchor: false, steer: 0, boost: false };
    let slow = 0;
    while (s.outcome === null) {
      if (kit.coach.pace() < 1) slow += DT;
      sim.step(s, input);
      kit.coach.afterTransit(s);
    }
    expect(slow).toBeGreaterThan(1);
    expect(slow).toBeLessThan(5.1);
  });

  it('looks further ahead', () => {
    expect(kitWith('longPreview').coach.previewSeconds(1.5)).toBeGreaterThan(3);
  });
});
