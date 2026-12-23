import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameEventType } from '@/contracts/events';
import { AudioEngine, softClip } from './engine';
import { createAudio } from './index';
import { humHz, sweetness } from './layers';
import { params, SAMPLE_EVENTS, SCENARIOS, UI_IDS } from './offline/scenarios';
import { EVENT_SOUNDS } from './sfx';
import { ONE_SHOT_VOICES, VoicePool } from './synth';
import { asContext, FakeContext } from './testing';

const TICK = 0.04;
function setup() {
  const ctx = new FakeContext();
  const engine = new AudioEngine(asContext(ctx));
  const run = (seconds: number, each?: () => void) => {
    const end = ctx.currentTime + seconds;
    while (ctx.currentTime < end) {
      each?.();
      engine.tick();
      ctx.currentTime += TICK;
    }
  };
  return { ctx, engine, run };
}

describe('voice pool', () => {
  const slot = (start: number, end: number, priority: number, log: string[], name: string) => ({
    start,
    end,
    priority,
    cost: 1,
    kill: () => log.push(name),
  });

  it('steals the least important voice first, then the one ending soonest', () => {
    const log: string[] = [];
    const pool = new VoicePool(3);
    for (const s of [slot(0, 9, 5, log, 'a'), slot(0, 8, 1, log, 'b'), slot(0, 7, 1, log, 'c')]) {
      expect(pool.reserve(s.start, 1, s.priority)).toBe(true);
      pool.add(s);
    }
    expect(pool.reserve(1, 1, 3)).toBe(true);
    expect(log).toEqual(['c']);
    expect(pool.load()).toBe(2);
  });

  it('refuses a voice when everything playing matters more, and frees finished ones', () => {
    const log: string[] = [];
    const pool = new VoicePool(1);
    pool.add(slot(0, 2, 5, log, 'a'));
    expect(pool.reserve(1, 1, 4)).toBe(false);
    expect(log).toEqual([]);
    expect(pool.reserve(3, 1, 1)).toBe(true);
    expect(pool.load()).toBe(0);
  });
});

describe('events', () => {
  it('has a sample for every event type, and each one sounds unless marked silent', () => {
    const covered = new Set(SAMPLE_EVENTS.map((e) => e.type));
    expect([...covered].sort()).toEqual((Object.keys(EVENT_SOUNDS) as GameEventType[]).sort());
    for (const event of SAMPLE_EVENTS) {
      const { ctx, engine } = setup();
      const before = ctx.sources.length;
      engine.handleEvents([event]);
      const made = ctx.sources.length - before;
      if (EVENT_SOUNDS[event.type]) expect(made, event.type).toBeGreaterThan(0);
      else expect(made, event.type).toBe(0);
    }
  });

  it('plays every interface sound', () => {
    for (const id of UI_IDS) {
      const { ctx, engine } = setup();
      const before = ctx.sources.length;
      engine.playUi(id);
      expect(ctx.sources.length, id).toBeGreaterThan(before);
    }
  });

  it('limits sounds that the sims emit on every tick', () => {
    const { ctx, engine } = setup();
    const before = ctx.sources.length;
    for (let i = 0; i < 120; i++) {
      engine.handleEvents([{ type: 'scoop', kind: 'fuel', amount: 0.1 }]);
      ctx.currentTime += 1 / 120;
    }
    expect(ctx.sources.length - before).toBeLessThanOrEqual(14);
    expect(ctx.sources.length - before).toBeGreaterThan(5);
  });
});

describe('engine', () => {
  it('stays under the voice cap in the busiest scenario', () => {
    const { ctx, engine } = setup();
    const busy = SCENARIOS.find((s) => s.name === 'mix-busy')!;
    for (; ctx.currentTime < busy.seconds; ctx.currentTime += TICK) {
      busy.drive(engine, ctx.currentTime, TICK);
      engine.tick();
      expect(engine.synth.pool.load()).toBeLessThanOrEqual(ONE_SHOT_VOICES);
    }
    expect(engine.synth.pool.peak).toBe(ONE_SHOT_VOICES);
  });

  it('creates no nodes for continuous layers', () => {
    const { ctx, engine } = setup();
    engine.setMode('transit');
    const before = ctx.nodes;
    for (let i = 0; i < 300; i++) {
      ctx.currentTime += 1 / 60;
      engine.setParams(params({ w: i / 100, tetherOmega: 1 + i / 60, dwPreview: i / 900 }));
    }
    expect(ctx.nodes).toBe(before);
  });

  it('stops every one-shot voice it starts', () => {
    const { ctx, engine, run } = setup();
    const permanent = ctx.sources.length;
    engine.setMode('transit');
    run(10, () => engine.setParams(params({ w: 2, danger: 1, hunger: 1 })));
    for (const s of ctx.sources.slice(permanent)) {
      expect(s.stopAt).toBeLessThan(Number.POSITIVE_INFINITY);
      expect(s.stopAt).toBeGreaterThan(0);
    }
  });

  it('changes songs on a bar line, and the last request wins', () => {
    const { engine, run } = setup();
    engine.setMode('map');
    run(1);
    expect(engine.song?.mode).toBe('map');
    engine.setMode('transit');
    engine.setMode('cruise');
    run(0.2);
    expect(engine.song?.mode).toBe('map');
    // One map bar is 4 * 60 / 68 = 3.53 s.
    run(3);
    expect(engine.song?.mode).toBe('cruise');
  });

  it('falls silent in boot mode and starts again', () => {
    const { ctx, engine, run } = setup();
    engine.setMode('cruise');
    run(1);
    engine.setMode('boot');
    run(8);
    const quiet = ctx.sources.length;
    run(4);
    expect(ctx.sources.length).toBe(quiet);
    engine.setMode('title');
    run(1);
    expect(engine.song?.mode).toBe('title');
  });

  it('resumes after a long stall without a burst of late notes', () => {
    const { ctx, engine, run } = setup();
    engine.setMode('transit');
    run(2);
    const before = ctx.sources.length;
    ctx.currentTime += 60;
    engine.tick();
    expect(ctx.sources.length - before).toBeLessThan(20);
  });

  it('plays the wistful ending after a death and the diner band after a win', () => {
    const { engine, run } = setup();
    engine.setRegion('bulge');
    engine.setMode('transit');
    run(1);
    engine.handleEvents([{ type: 'death', cause: 'starved' }]);
    engine.setMode('ending');
    run(5);
    expect(engine.song).toMatchObject({ mode: 'map', region: 'bulge' });
    engine.setMode('title');
    run(8);
    engine.setMode('ending');
    run(5);
    expect(engine.song).toMatchObject({ mode: 'ending', region: 'sgrA' });
  });
});

describe('shaping', () => {
  it('soft clip is linear below the knee, monotonic, and never passes -1 dBFS', () => {
    expect(softClip(0.5)).toBe(0.5);
    let last = -2;
    for (let x = -3; x <= 3; x += 0.01) {
      const y = softClip(x);
      expect(y).toBeGreaterThanOrEqual(last);
      expect(Math.abs(y)).toBeLessThanOrEqual(10 ** (-1 / 20));
      last = y;
    }
  });

  it('sweetness rises all the way to the best release on a first turn, then falls', () => {
    for (const best of [0.1, 0.25, 0.5]) {
      const at = (deg: number) =>
        sweetness(best * (0.5 - 0.5 * Math.cos((deg * Math.PI) / 180)), best);
      for (let deg = 10; deg <= 180; deg += 10) {
        expect(at(deg), `${best} at ${deg}`).toBeGreaterThan(at(deg - 10));
        expect(at(180 + deg), `${best} at ${180 + deg}`).toBeLessThan(at(170 + deg));
      }
      expect(at(180)).toBe(1);
      expect(at(90)).toBeLessThan(0.1);
    }
  });

  it('the hum itself is loudest at the best release, for small and big slings', () => {
    for (const best of [0.1, 0.25, 0.5]) {
      const { ctx, engine } = setup();
      engine.setMode('transit');
      const levels: number[] = [];
      for (let deg = 0; deg <= 360; deg += 10) {
        ctx.currentTime += 0.02;
        const dwPreview = best * (0.5 - 0.5 * Math.cos((deg * Math.PI) / 180));
        engine.setParams(params({ w: 0.3, tetherOmega: 2, dwPreview, dwBest: best }));
        levels.push(engine.humLevel);
      }
      expect(levels.indexOf(Math.max(...levels)), `peak ${best}`).toBe(18);
      expect(levels[9]!).toBeLessThan(levels[18]! * 0.75);
    }
  });

  it('hum rises with angular speed, and a circle with nothing to gain never blooms', () => {
    expect(humHz(6) / humHz(1)).toBeGreaterThan(2);
    expect(humHz(-3)).toBe(humHz(3));
    expect(sweetness(-0.2, 0.4)).toBe(0);
    expect(sweetness(0, 0)).toBe(0);
  });
});

describe('createAudio', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('is safe before init and where Web Audio is missing', async () => {
    const audio = createAudio();
    const useAll = () => {
      audio.setVolumes({ master: 0.5, music: 0.5, sfx: 0.5 });
      audio.setMode('title');
      audio.setRegion('cmz');
      audio.setSeed(3);
      audio.handleEvents(SAMPLE_EVENTS);
      audio.setParams(params({ w: 1 }));
      audio.playUi('uiSelect');
      audio.suspend();
      audio.resume();
    };
    expect(useAll).not.toThrow();
    await audio.init();
    expect(useAll).not.toThrow();
  });

  it('creates one context and pauses while hidden or suspended', async () => {
    vi.useFakeTimers();
    const made: FakeContext[] = [];
    vi.stubGlobal(
      'AudioContext',
      class extends FakeContext {
        constructor() {
          super();
          made.push(this);
        }
      },
    );
    let onVisibility = () => {};
    const page = {
      hidden: false,
      addEventListener: (_: string, f: () => void) => {
        onVisibility = f;
      },
    };
    vi.stubGlobal('document', page);
    const audio = createAudio();
    await audio.init();
    await audio.init();
    expect(made).toHaveLength(1);
    page.hidden = true;
    onVisibility();
    expect(made[0]!.state).toBe('suspended');
    audio.suspend();
    page.hidden = false;
    onVisibility();
    expect(made[0]!.state).toBe('suspended');
    audio.resume();
    expect(made[0]!.state).toBe('running');
  });

  it('init resolves even when the browser keeps resume pending', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'AudioContext',
      class extends FakeContext {
        override resume = () => new Promise<void>(() => {});
      },
    );
    vi.stubGlobal('document', { hidden: false, addEventListener: () => {} });
    await expect(createAudio().init()).resolves.toBeUndefined();
  });
});
