import { describe, expect, it } from 'vitest';
import { GUIDE_LINES } from '@/content';
import type { TransitInput } from '@/contracts';
import type { Control } from '@/ui/tutorial/model';
import { Coach } from './coach';
import { LESSON_IDS } from './guide';
import { createSeenStore, parseSeen, type SeenBackend } from './seen';
import { createTutorialStore } from './store';
import type { Candidate } from './tags';
import { homeState, sim, TICK_SECONDS } from './test-kit';

function setUp(backend?: SeenBackend) {
  const used = new Set<Control>();
  const view = createTutorialStore();
  const seen = createSeenStore(backend);
  const devices = { asks: (c: Control) => used.has(c), reset: () => used.clear() };
  return { used, view, seen, coach: new Coach(sim, view, seen, devices) };
}

/** Flies home and does what each stop asks. Returns the stops in order. */
function playHome(
  kit: ReturnType<typeof setUp>,
  seconds: number,
  things: Candidate[] = [],
  /** Steers this way all the time, as somebody trying out the keys. */
  steer = 0,
) {
  const { coach, view, used } = kit;
  const s = homeState();
  const input: TransitInput = { anchor: false, steer: 0, boost: false, reel: 0 };
  const texts: string[] = [];
  coach.startRun(true);
  coach.enterMode('transit');
  coach.enterTransit(s);
  for (let t = 0; t < seconds && s.outcome === null; t += TICK_SECONDS) {
    const stop = view.stop.peek();
    if (stop && texts.at(-1) !== stop.text) texts.push(stop.text);
    if (coach.isHalted) {
      if (stop?.until === 'next') coach.next();
      else if (stop?.until === 'letGo') used.clear();
      else if (stop) used.add(stop.until);
    } else {
      input.anchor = used.has('anchor');
      input.steer = steer;
      coach.readTransit(s, input);
      sim.step(s, input);
      coach.afterTransit(s);
      coach.see(things, null);
    }
    coach.frame(TICK_SECONDS);
  }
  return { state: s, texts };
}

describe('the first run', () => {
  it('teaches to hold, to let go at a good moment, and what the speed is for', () => {
    const kit = setUp();
    const { texts, state } = playHome(kit, 14);
    expect(texts.slice(0, 3)).toEqual([
      GUIDE_LINES.hold.text,
      GUIDE_LINES.letGo.text,
      GUIDE_LINES.speed.text,
    ]);
    expect(state.w, 'the first sling pays').toBeGreaterThan(homeState().w);
  });

  it.each([-1, 1])('takes a ship back that was steered past the first world (%i)', (steer) => {
    const { texts, state } = playHome(setUp(), 40, [], steer);
    expect(texts.slice(0, 3)).toEqual([
      GUIDE_LINES.missed.text,
      GUIDE_LINES.hold.text,
      GUIDE_LINES.letGo.text,
    ]);
    expect(state.w).toBeGreaterThan(homeState().w);
    // Once, and only for that lesson.
    expect(texts.filter((t) => t === GUIDE_LINES.missed.text)).toHaveLength(1);
  });

  it('takes nobody back who already knows how to hold on', () => {
    const kit = setUp();
    kit.seen.update({ guide: new Set(LESSON_IDS) });
    const { texts, state } = playHome(kit, 40, [], 1);
    expect(texts).toEqual([]);
    expect(state.outcome).toBe('exited');
  });

  it('offers the line again when it snapped before anybody could learn to let go', () => {
    const kit = setUp();
    const { coach, view, used } = kit;
    const s = homeState();
    coach.startRun(true);
    coach.enterMode('transit');
    coach.enterTransit(s);
    const seen: string[] = [];
    // Holds on whatever happens, and skips the lesson that says to let go only after the snap.
    for (let i = 0; i < 20_000 && seen.length < 2; i++) {
      const stop = view.stop.peek();
      if (stop && seen.at(-1) !== stop.text) seen.push(stop.text);
      if (stop) used.add('anchor');
      if (!coach.isHalted) {
        if (seen.length === 1)
          s.events.push({
            type: 'tetherRelease',
            body: 0,
            dw: -0.02,
            w: s.w,
            bearing: 0,
            forced: true,
            quality: 'bad',
          });
        coach.afterTransit(s);
        sim.step(s, { anchor: false, steer: 0, boost: false });
      }
      coach.frame(TICK_SECONDS);
    }
    expect(seen).toEqual([GUIDE_LINES.hold.text, GUIDE_LINES.holdAgain.text]);
  });

  it('gives each lesson once, also after a reload', () => {
    let saved: string | null = null;
    const backend = {
      read: () => saved,
      write: (text: string) => {
        saved = text;
      },
    };
    playHome(setUp(backend), 14);
    expect(playHome(setUp(backend), 14).texts).toEqual([]);
  });

  it('explains a pickup when it is near, then its counter, and shows the counter from then on', () => {
    const kit = setUp();
    const fuel: Candidate = {
      id: 'pickup0',
      word: 'FUEL',
      tone: 'good',
      x: 0.5,
      y: 0.5,
      r: 0.02,
      distance: 20,
    };
    kit.coach.startRun(true);
    expect(kit.view.shown.peek()?.has('fuel')).toBe(false);
    expect(kit.view.shown.peek()?.has('hull')).toBe(true);
    playHome(kit, 20);
    const { texts } = playHome(kit, 20, [fuel]);
    expect(texts).toEqual([GUIDE_LINES.fuel.text, GUIDE_LINES.fuelGauge.text]);
    expect(kit.view.shown.peek()?.has('fuel')).toBe(true);
  });

  it('explains the cards, the shop and the map when they open', () => {
    const { coach, view } = setUp();
    coach.startRun(true);
    for (const screen of ['cards', 'shop', 'route'] as const) {
      coach.enterMode(screen === 'route' ? 'map' : 'upgrade');
      coach.openMenu(screen);
      expect(view.stop.peek()?.text).toBe(GUIDE_LINES[screen].text);
      coach.next(true);
      expect(coach.isHalted).toBe(false);
      coach.openMenu(screen);
      expect(coach.isHalted).toBe(false);
    }
  });

  it('shows every counter once a run was played to its end', () => {
    const { coach, view } = setUp();
    coach.startRun(true);
    coach.enterMode('ending');
    coach.startRun(true);
    expect(view.shown.peek()).toBeNull();
  });

  it('leaves scripted runs alone', () => {
    const { coach, view } = setUp();
    coach.startRun(false);
    coach.enterMode('map');
    coach.openMenu('route');
    expect(view.stop.peek()).toBeNull();
  });
});

it('drops what it does not know from the saved text', () => {
  const seen = parseSeen(
    '{"guide":["hold","nonsense"],"tags":{"FUEL":2,"ROCK":"x"},"hasFinished":1}',
  );
  expect([...seen.guide]).toEqual(['hold']);
  expect(seen.tags).toEqual({ FUEL: 2 });
  expect(seen.hasFinished).toBe(false);
  expect(LESSON_IDS).toContain('hold');
});
