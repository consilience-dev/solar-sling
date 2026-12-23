import { describe, expect, it } from 'vitest';
import { GUIDE_LINES } from '@/content';
import type { TransitState } from '@/contracts';
import { ShipMode } from '@/contracts';
import { cruise } from '@/sim';
import { generatedContent } from '../generated';
import { InputState } from '../input/state';
import { runRules } from '../rules';
import { BALANCE, CONFIG } from '../test-kit';
import { Coach } from './coach';
import { LESSON_IDS } from './guide';
import { createSeenStore, parseSeen, type SeenBackend } from './seen';
import { createTutorialStore } from './store';
import type { Candidate } from './tags';
import { homeState, sim, TICK_SECONDS } from './test-kit';

function setUp(backend?: SeenBackend) {
  const view = createTutorialStore();
  const seen = createSeenStore(backend);
  const devices = new InputState();
  return { devices, view, seen, coach: new Coach(sim, view, seen, devices) };
}

/** Flies home and does what each stop asks. Returns the stops in order. */
function playHome(
  kit: ReturnType<typeof setUp>,
  seconds: number,
  things: Candidate[] = [],
  /** Steers this way all the time, as somebody trying out the keys. */
  steer = 0,
) {
  const { coach, view, devices } = kit;
  const s = homeState();
  const input = { anchor: false, steer: 0, boost: false, reel: 0 };
  const texts: string[] = [];
  coach.startRun(true);
  coach.enterMode('transit');
  coach.enterTransit(s);
  for (let t = 0; t < seconds && s.outcome === null; t += TICK_SECONDS) {
    const stop = view.stop.peek();
    if (stop && texts.at(-1) !== stop.text) texts.push(stop.text);
    if (coach.isHalted) {
      if (stop?.until === 'next') coach.next();
      else devices.key('Space', stop?.until === 'anchor');
    } else {
      devices.readTransit(input);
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

/** Home as a new player's first run has it: its first world already pays 0.08 for a tap. */
function realHome(): TransitState {
  const rules = runRules(BALANCE, true);
  const content = generatedContent(BALANCE);
  const { w, stats, res } = homeState();
  const spec = content.system(content.map(CONFIG, rules), 0);
  const lane = spec.entryLanes.findIndex((l) => l.label === 'centre');
  return sim.create(spec, { lane, w }, stats, res, rules);
}

/** Flies into the rocks of a flight. The first one that comes close is where `at` says. */
function meetRock(at: { x: number; y: number }) {
  const { coach, view } = setUp();
  const { stats, res, balance } = homeState();
  const leg = generatedContent(BALANCE).leg(generatedContent(BALANCE).map(CONFIG), 0);
  const hazards = [{ kind: 'debris' as const, x: 0, y: 0, z: 1500, radius: 12, damage: 1 }];
  const start = { bearing: 0, w: 1, targetNode: leg.destinations[0]!.nodeId };
  const s = cruise.cruiseSim.create({ ...leg, hazards, pickups: [] }, start, stats, res, balance);
  coach.startRun(true);
  coach.enterMode('cruise');
  while (s.outcome === null && s.t < 20 && !coach.isHalted) {
    cruise.cruiseSim.step(s, { yaw: 0, pitch: 0, boost: false });
    s.x = 0;
    s.y = 0;
    coach.see([{ ...at, id: 'hazard0', word: 'ROCK', tone: 'bad', r: 0.05, distance: 9 }], null);
    coach.afterCruise(s);
    coach.frame(TICK_SECONDS);
  }
  return view.stop.peek()?.text;
}

describe('the first run', () => {
  it('points at a rock in plain sight, never at one behind a panel', () => {
    expect(meetRock({ x: 0.5, y: 0.5 })).toBe(GUIDE_LINES.rock.text);
    expect(meetRock({ x: 0.5, y: 0.2 })).not.toBe(GUIDE_LINES.rock.text);
  });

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
    const { coach, view, devices } = kit;
    const s = homeState();
    coach.startRun(true);
    coach.enterMode('transit');
    coach.enterTransit(s);
    const seen: string[] = [];
    // Holds on whatever happens, and skips the lesson that says to let go only after the snap.
    for (let i = 0; i < 20_000 && seen.length < 2; i++) {
      const stop = view.stop.peek();
      if (stop && seen.at(-1) !== stop.text) seen.push(stop.text);
      if (stop) devices.key('Space', true);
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

  /**
   * Flies home and presses the key at each stop about the line. At first the key goes up again after `held`
   * seconds of flight. After "Keep holding" it stays down until the crew says to let go.
   */
  function playTaps(kit: ReturnType<typeof setUp>, held: number, s: TransitState) {
    const { coach, view, devices } = kit;
    const input = { anchor: false, steer: 0, boost: false, reel: 0 };
    const texts: string[] = [];
    const modes: ShipMode[] = [];
    let age = 0;
    coach.startRun(true);
    coach.enterMode('transit');
    coach.enterTransit(s);
    for (let t = 0; t < 40 && s.outcome === null; t += TICK_SECONDS) {
      const stop = view.stop.peek();
      if (stop && texts.at(-1) !== stop.text) {
        texts.push(stop.text);
        modes.push(s.mode);
        age = 0;
      }
      age += TICK_SECONDS;
      if (stop?.until === 'next') coach.next();
      else if (stop?.until === 'letGo') devices.key('Space', false);
      else if (stop) {
        // Up first, or the press would not be a new one.
        if (age > 0.2) devices.key('Space', age > 0.5);
        if (view.stop.peek() && age > 0.5) age = 0.4;
      } else if (texts.at(-1) === GUIDE_LINES.hold.text && age > 0.4 + held)
        devices.key('Space', false);
      if (!coach.isHalted) {
        devices.readTransit(input);
        coach.readTransit(s, input);
        sim.step(s, input);
        coach.afterTransit(s);
      }
      coach.frame(TICK_SECONDS);
    }
    return { texts, modes };
  }

  const starts = { sample: homeState, real: realHome };
  it.each([
    ['sample', 0],
    ['sample', 0.1],
    ['sample', 0.5],
    ['real', 0],
    ['real', 0.05],
    ['real', 0.2],
    ['real', 0.5],
  ] as const)(
    'in the %s first system asks who lets go after %f s to keep holding',
    (home, held) => {
      const { texts, modes } = playTaps(setUp(), held, starts[home]());
      expect(texts.slice(0, 4)).toEqual([
        GUIDE_LINES.hold.text,
        GUIDE_LINES.keepHolding.text,
        GUIDE_LINES.letGo.text,
        GUIDE_LINES.speed.text,
      ]);
      expect(modes[2]).toBe(ShipMode.Tethered);
    },
  );

  it('asks nobody to keep holding who has just let go well', () => {
    const { coach, view, seen } = setUp();
    const s = homeState();
    coach.startRun(true);
    coach.enterMode('transit');
    coach.enterTransit(s);
    s.mode = ShipMode.Tethered;
    s.tSweep = 4;
    s.tBody = 0;
    s.tWIn = 9;
    coach.afterTransit(s);
    s.mode = ShipMode.Free;
    s.events.push({
      type: 'tetherRelease',
      body: 0,
      dw: 0.2,
      w: s.w,
      bearing: 0,
      forced: false,
      quality: 'good',
    });
    coach.afterTransit(s);
    expect(view.stop.peek()?.text).toBe(GUIDE_LINES.speed.text);
    coach.next(true);
    expect([...seen.get().guide].sort()).toEqual(['hold', 'letGo', 'speed']);
  });

  it('takes one press to hold on and one to let go from those who asked for it', () => {
    const { coach, view, devices, seen } = setUp();
    view.assists.value = { ...view.assists.peek(), toggleTether: true };
    const s = homeState();
    const input = { anchor: false, steer: 0, boost: false, reel: 0 };
    coach.startRun(true);
    coach.enterMode('transit');
    coach.enterTransit(s);
    const fly = (seconds: number) => {
      for (let t = 0; t < seconds; t += TICK_SECONDS) {
        if (!coach.isHalted) {
          devices.readTransit(input);
          coach.readTransit(s, input);
          sim.step(s, input);
          coach.afterTransit(s);
        }
        coach.frame(TICK_SECONDS);
      }
    };
    const press = () => {
      devices.key('Space', true);
      fly(0.1);
      devices.key('Space', false);
      fly(0.1);
    };
    fly(6);
    expect(view.stop.peek()?.text).toBe(GUIDE_LINES.hold.text);
    press();
    expect(s.mode, 'the key is up and the line holds').toBe(ShipMode.Tethered);
    fly(10);
    expect(view.stop.peek()?.text, 'and it waits').toBe(GUIDE_LINES.letGo.text);
    press();
    expect(s.mode).toBe(ShipMode.Free);
    expect(seen.get().guide.has('letGo')).toBe(true);
  });

  it('sees a press at a stop as a new one, although the key came up unseen', () => {
    const { coach, devices } = setUp();
    const s = homeState();
    s.anchorWasDown = true;
    coach.startRun(true);
    coach.enterMode('transit');
    coach.enterTransit(s);
    devices.key('Space', true);
    coach.stop({ text: 'Hold', speaker: 'pilot', subject: null, until: 'anchor' });
    coach.frame(0.1);
    devices.key('Space', false);
    coach.frame(0.5);
    devices.key('Space', true);
    coach.frame(0.1);
    expect(coach.isHalted).toBe(false);
    const input = { anchor: false, steer: 0, boost: false, reel: 0 };
    devices.readTransit(input);
    coach.readTransit(s, input);
    expect({ now: input.anchor, before: s.anchorWasDown }).toEqual({ now: true, before: false });
  });

  it('gives a lesson again that was cut short, and counts it once it was read', () => {
    const { coach, view, seen } = setUp();
    const open = () => {
      coach.startRun(true);
      coach.enterMode('map');
      coach.openMenu('route');
      return view.stop.peek()?.text;
    };
    expect(open()).toBe(GUIDE_LINES.route.text);
    expect(seen.get().guide.has('route'), 'still being read').toBe(false);
    coach.endRun();
    expect(open()).toBe(GUIDE_LINES.route.text);
    coach.next(true);
    expect(seen.get().guide.has('route')).toBe(true);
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
