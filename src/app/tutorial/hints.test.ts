import { describe, expect, it } from 'vitest';
import { HINT_IDS, type HintId } from '@/content';
import type { DamageCause, LegSpec, SystemSpec } from '@/contracts';
import { DT } from '@/contracts';
import { cruise, transit } from '@/sim';
import { createSeenStore, parseSeen } from './seen';
import { homeState, setUp, sim, TICK_SECONDS } from './test-kit';

type Kit = ReturnType<typeof setUp>;

/** A player who has had the lessons and starts another run. */
function graduate(): Kit {
  const kit = setUp();
  kit.coach.skip();
  kit.coach.startRun(true, true);
  return kit;
}

/** Hints in the order they came up. */
function record(kit: Kit): HintId[] {
  const shown: HintId[] = [];
  kit.view.hint.subscribe((id) => {
    if (id) shown.push(id);
  });
  return shown;
}

/** Coasts through a system. Returns the tick of the first damage per cause. */
function coast(kit: Kit, spec: SystemSpec, lane = 1): Map<DamageCause, number> {
  const { stats, res, balance, w } = homeState();
  const s = sim.create(spec, { lane, w }, stats, { ...res, hull: 9 }, balance);
  const input = { anchor: false, steer: 0, boost: false };
  const damage = new Map<DamageCause, number>();
  kit.coach.enterMode(spec.archetype === 'sgrA' ? 'finale' : 'transit');
  kit.coach.enterTransit(s);
  while (s.outcome === null && s.t < 120) {
    kit.coach.frame(TICK_SECONDS);
    kit.coach.readTransit(s, input);
    sim.step(s, input);
    kit.coach.afterTransit(s);
    for (const e of s.events)
      if (e.type === 'damage' && !damage.has(e.cause)) damage.set(e.cause, s.tick);
  }
  return damage;
}

function flyLeg(kit: Kit, leg: LegSpec): void {
  const { stats, res, balance } = homeState();
  const start = { bearing: 0, w: 1, targetNode: leg.destinations[0]!.nodeId };
  const s = cruise.cruiseSim.create(leg, start, stats, { ...res, hull: 9 }, balance);
  kit.coach.enterMode('cruise');
  while (s.outcome === null) {
    kit.coach.frame(TICK_SECONDS);
    cruise.cruiseSim.step(s, { yaw: 0, pitch: 0, boost: false });
    kit.coach.afterCruise(s);
  }
}

/** Holds on to the first planet until the line burns out, with a snack in hand. */
function holdTooLong(kit: Kit): void {
  const s = homeState();
  const planet = s.spec.bodies.find((b) => b.orbit && b.anchor)!;
  const { x, y } = sim.bodyState(s.spec, planet.id, 0, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
  s.x = x + planet.anchor!.ringRadius - 1;
  s.y = y;
  kit.coach.enterMode('transit');
  kit.coach.enterTransit(s);
  const input = { anchor: true, steer: 0, boost: false };
  for (let i = 0; i < 12 / DT; i++) {
    kit.coach.frame(TICK_SECONDS);
    kit.coach.readTransit(s, input);
    sim.step(s, input);
    if (i === 0) s.events.push({ type: 'pickup', kind: 'snacks', amount: 1, id: 0, x, y, z: 0 });
    kit.coach.afterTransit(s);
  }
}

const { fxPulsar, fxFlare, fxBelt, fxShell, fxJet, fxBlackHole, fxDock, fxSunlike, fxBusy } =
  transit;

const KIOSK: SystemSpec = { ...fxSunlike, archetype: 'outpost' };

describe('first-time hints', () => {
  it('cover everything the crew can explain, each once and only once', () => {
    const kit = graduate();
    const shown = record(kit);
    for (let round = 0; round < 3; round++) {
      for (const spec of [fxPulsar, fxFlare, fxBelt, fxShell, fxJet, fxBlackHole, KIOSK])
        coast(kit, spec);
      for (const spec of [fxSunlike, fxBusy, { ...fxDock, archetype: 'sgrA' } as SystemSpec])
        coast(kit, spec);
      flyLeg(kit, cruise.fxHazards);
      holdTooLong(kit);
      kit.coach.startRun(true, true);
    }
    expect([...shown].sort()).toEqual([...HINT_IDS].sort());
    expect(kit.view.seenHints.peek().size).toBe(HINT_IDS.length);
  });

  const DANGERS: [HintId, DamageCause, SystemSpec][] = [
    ['beam', 'beam', fxPulsar],
    ['flare', 'flare', fxFlare],
    ['belt', 'asteroid', fxBelt],
    ['heat', 'heat', fxSunlike],
  ];
  it.each(DANGERS)('explain "%s" before it can hurt', (id, cause, spec) => {
    for (let lane = 0; lane < spec.entryLanes.length; lane++) {
      const kit = graduate();
      let shownAt = Number.POSITIVE_INFINITY;
      let tick = 0;
      const { frame } = kit.coach;
      kit.coach.frame = (seconds) => {
        tick++;
        frame.call(kit.coach, seconds);
      };
      kit.view.hint.subscribe((shown) => {
        if (shown === id) shownAt = Math.min(shownAt, tick);
      });
      const hurtAt = coast(kit, spec, lane).get(cause);
      if (hurtAt !== undefined) expect(shownAt).toBeLessThan(hurtAt - 1 / DT);
    }
  });

  it('come one at a time, and leave by themselves', () => {
    const kit = graduate();
    const shown = record(kit);
    coast(kit, fxBusy);
    expect(shown.length).toBeGreaterThan(1);
    for (let i = 0; i < 8 / TICK_SECONDS; i++) kit.coach.frame(TICK_SECONDS);
    const count = shown.length;
    for (let i = 0; i < 8 / TICK_SECONDS; i++) kit.coach.frame(TICK_SECONDS);
    expect(kit.view.hint.peek()).toBeNull();
    expect(shown).toHaveLength(count);
  });

  it('go away with their stage, so none lies over the choices on the map', () => {
    const kit = graduate();
    const spec = fxBusy;
    const { stats, res, balance, w } = homeState();
    kit.coach.enterMode('transit');
    kit.coach.enterTransit(sim.create(spec, { lane: 1, w }, stats, res, balance));
    for (let i = 0; i < 8 / TICK_SECONDS && !kit.view.hint.peek(); i++)
      kit.coach.frame(TICK_SECONDS);
    expect(kit.view.hint.peek()).not.toBeNull();
    kit.coach.enterMode('map');
    expect(kit.view.hint.peek()).toBeNull();
  });

  it('are quiet in runs that nobody plays', () => {
    const kit = setUp();
    const shown = record(kit);
    kit.coach.startRun(false);
    coast(kit, fxPulsar);
    flyLeg(kit, cruise.fxHazards);
    expect(shown).toEqual([]);
  });
});

describe('what the player has seen', () => {
  it('survives a reload', () => {
    let saved: string | null = null;
    const backend = {
      read: () => saved,
      write: (text: string) => {
        saved = text;
      },
    };
    const kit = setUp(backend);
    kit.coach.startRun(true, true);
    kit.coach.skip();
    kit.coach.setAssists({ longPreview: true });
    coast(kit, fxPulsar);

    const later = setUp(backend);
    expect(later.seen.get()).toEqual(kit.seen.get());
    expect(later.view.assists.peek().longPreview).toBe(true);
    later.coach.startRun(true, true);
    const shown = record(later);
    coast(later, fxPulsar);
    expect(shown).not.toContain('beam');
    later.coach.forget('swing');
    later.coach.startRun(true, true);
    expect(later.coach.picksLane).toBe(true);
  });

  it('starts empty when the saved text is damaged or from another version', () => {
    const empty = parseSeen(null);
    for (const text of ['', '{', 'null', '7', '[]', '{"hints":3,"assists":"on"}'])
      expect(parseSeen(text), text).toEqual(empty);
    const mixed = parseSeen('{"hints":["beam","ufo"],"lessons":["swing",1],"assists":{"x":true}}');
    expect([...mixed.hints]).toEqual(['beam']);
    expect([...mixed.lessons]).toEqual(['swing']);
    expect(mixed.assists).toEqual(empty.assists);
  });

  it('is kept for the visit when storage is blocked', () => {
    const blocked = () => {
      throw new Error('storage is blocked');
    };
    const seen = createSeenStore({ read: blocked, write: blocked });
    seen.update({ hints: new Set(['beam']) });
    expect(seen.get().hints.has('beam')).toBe(true);
  });
});
