import { describe, expect, it } from 'vitest';
import { codexEntry } from '@/content';
import {
  DEFAULT_BALANCE as B,
  type BalanceConfig,
  type GalaxyMap,
  type RunConfig,
  type RunState,
  type StageResult,
} from '@/contracts';
import { hashString, wOfBeta } from '@/core';
import { defaultQuality } from '@/render/core/quality';
import { run as runLogic } from '@/sim';
import { DEFAULT_BINDINGS } from '@/ui/bindings/model';
import { fixtureContent } from '../content';
import { KeyStore } from '../persist';
import { FakeStorage } from '../persist/test-kit';
import { CONFIG } from '../test-kit';
import { dailyConfig, PAINTS, Progress, REASON_RULES, type Unlock, utcDate } from '.';
import { parTimes, reasonBonus } from './reasons';

const mapOf = (config: RunConfig): GalaxyMap => fixtureContent(B, 4).map(config);
const hash = (run: RunState): number => hashString(JSON.stringify(run));

function open(web = new FakeStorage(), over = {}) {
  const unlocks: Unlock[] = [];
  const progress = new Progress({
    balance: B,
    storage: new KeyStore(() => web),
    onUnlock: (u) => unlocks.push(u),
    ...over,
  });
  return { web, progress, unlocks };
}

const stage = (over: Partial<StageResult> = {}): StageResult => ({
  nodeId: 0,
  archetype: 'sunlike',
  wIn: 0.3,
  wOut: 0.5,
  dwPar: 0.2,
  dwAce: 0,
  damageTaken: 0,
  tethers: 2,
  bestSling: 0.1,
  systemSeconds: 40,
  rationsUsed: 0.2,
  pickups: { scrap: 3 },
  exitBearing: 0.1,
  ...over,
});

/** The rules with hunger on, where a tow costs rations. */
const HUNGRY: BalanceConfig = {
  ...B,
  difficulty: { ...B.difficulty, main: { ...B.difficulty.main, hungerMul: 1, starve: 'death' } },
};

/** A run waiting on the map after its first system, with awkward decimals in it. */
function midRun(config: RunConfig = CONFIG, balance = B) {
  const map = mapOf(config);
  const run = runLogic.createRun(config, balance);
  run.phase = 'map';
  run.w = run.maxW = 0.1 + 0.4 / 3;
  run.res.snacks = 3.1000000000000005;
  run.shipYears = 1234.5678901234567;
  run.history.push(stage({ archetype: map.nodes[0]!.archetype }));
  run.targetNodeId = map.edges.find((e) => e.from === run.nodeId)!.to;
  return { run, map };
}

const ended = (run: RunState, over: Partial<RunState> = {}): RunState => ({
  ...run,
  status: 'won',
  phase: 'ended',
  offer: null,
  ...over,
});

describe('resume', () => {
  it('gives back exactly the run that was saved, after a reload', () => {
    const { web, progress } = open();
    const { run, map } = midRun();
    progress.begin(run, map);
    progress.checkpoint(run, map);
    const before = hash(run);
    run.res.fuel = 0; // the live run goes on and must not reach the save
    const resumed = open(web).progress.resume(mapOf)!;
    expect(hash(resumed.run)).toBe(before);
    expect(resumed.map).toEqual(map);
  });

  it('keeps an offer, so a reload cannot draw other cards', () => {
    const { web, progress } = open();
    const { run, map } = midRun();
    run.phase = 'upgrade';
    run.offer = {
      cards: [
        { kind: 'upgrade', id: 'tank', level: 1, cost: { scrap: 5, exotic: 0 }, affordable: true },
      ],
    };
    progress.begin(run, map);
    expect(open(web).progress.resume(mapOf)!.run.offer).toEqual(run.offer);
  });

  it('charges one tow for leaving in mid-flight, once', () => {
    const over = { balance: HUNGRY };
    const { web, progress } = open(undefined, over);
    const { run, map } = midRun(CONFIG, HUNGRY);
    progress.begin(run, map);
    progress.takeOff();
    const cost = HUNGRY.hunger.towRations;
    for (let reload = 0; reload < 2; reload++) {
      const { res } = open(web, over).progress.resume(mapOf)!.run;
      expect(res.snacks).toBeCloseTo(run.res.snacks - cost, 12);
      expect(res.hull).toBe(run.res.hull - 1);
    }
  });

  it('never takes the last hull pip for leaving, and needs no snacks while hunger is off', () => {
    const { web, progress } = open();
    const { run, map } = midRun();
    run.res.hull = 1;
    run.res.snacks = 0;
    progress.begin(run, map);
    progress.takeOff();
    expect(open(web).progress.resume(mapOf)!.run.res).toMatchObject({ hull: 1, snacks: 0 });
  });

  it('drops a run flown under other numbers, and keeps the records', () => {
    const { web, progress } = open();
    const { run, map } = midRun();
    progress.begin(run, map);
    progress.end(ended(run, { score: 900 }), map);
    progress.begin(run, map);
    const balance = { ...B, transit: { ...B.transit, reelK: B.transit.reelK + 0.1 } };
    const later = open(web, { balance }).progress;
    expect(later.savedRun.peek()).toBeNull();
    expect(later.bestsFor(run).score).toBeGreaterThanOrEqual(900);
  });

  it('never lets that tow end the run, even when the next leg starts with one', () => {
    const { run, map } = midRun(CONFIG, HUNGRY);
    const cost = HUNGRY.hunger.towRations;
    for (const [snacks, bearing, left] of [
      [1.2, 0, 1],
      [0.4, 0, 0.4],
      [1.2, 3, 1.2],
    ] as const) {
      const { progress } = open(undefined, { balance: HUNGRY });
      run.res.snacks = snacks;
      run.exitBearing = bearing;
      progress.begin(run, map);
      progress.takeOff();
      const resumed = progress.resume(mapOf)!.run;
      expect(resumed.res.snacks).toBeCloseTo(left, 12);
      if (snacks > cost) {
        runLogic.beginCruise(resumed, map, HUNGRY);
        expect(resumed.status).toBe('active');
      }
    }
  });

  it('never saves a flight or a finished run', () => {
    const { progress } = open();
    const { run, map } = midRun();
    progress.begin(run, map);
    const saved = progress.savedRun.peek();
    progress.checkpoint({ ...run, phase: 'cruise' }, map);
    progress.checkpoint(ended(run), map);
    expect(progress.savedRun.peek()).toBe(saved);
  });

  it('fills in fields that were added to runs after the save', () => {
    const { web, progress } = open();
    const { run, map } = midRun();
    progress.begin(run, map);
    const key = 'solar-sling:v1:run';
    const envelope = JSON.parse(web.items.get(key)!);
    delete envelope.d.run.entryQuality;
    delete envelope.d.run.upgrades.tank;
    web.items.set(key, JSON.stringify(envelope));
    const { run: resumed } = open(web).progress.resume(mapOf)!;
    expect(resumed.entryQuality).toBe(1);
    expect(resumed.upgrades.tank).toBe(0);
  });

  it.each<[string, (run: Record<string, never> & RunState) => void]>([
    ['a phase that cannot be resumed', (run) => (run.phase = 'cruise')],
    ['a run that is over', (run) => (run.status = 'starved')],
    ['a number that is gone', (run) => (run.w = null as never)],
    ['a perk that no longer exists', (run) => run.perks.push('teapot')],
    ['a broken stage', (run) => run.history.push({} as never)],
    ['a broken offer', (run) => (run.offer = { cards: [null as never] })],
    ['an unknown difficulty', (run) => (run.config.difficulty = 'raw' as never)],
  ])('drops only the run after finding %s', (_, damage) => {
    const { web, progress } = open();
    const { run, map } = midRun();
    progress.begin(run, map);
    progress.updateSettings({ tetherMode: 'toggle' });
    const key = 'solar-sling:v1:run';
    const envelope = JSON.parse(web.items.get(key)!);
    damage(envelope.d.run);
    web.items.set(key, JSON.stringify(envelope));
    const again = open(web).progress;
    expect(again.savedRun.peek()).toBeNull();
    expect(again.resume(mapOf)).toBeNull();
    expect(again.settings.peek().tetherMode).toBe('toggle');
    expect(again.codexUnlocked.peek()).toContain('slingshot');
  });

  it('drops a run whose map has changed', () => {
    const { progress } = open();
    const { run, map } = midRun();
    progress.begin(run, map);
    const moved = { ...map, edges: map.edges.filter((e) => e.to !== run.targetNodeId) };
    expect(progress.resume(() => moved)).toBeNull();
    expect(progress.savedRun.peek()).toBeNull();
  });
});

describe('with storage blocked', () => {
  it('plays a whole session from memory', async () => {
    const web = new FakeStorage();
    web.broken = 'all';
    const { progress } = open(web);
    expect(progress.isPersistent.peek()).toBe(false);
    const { run, map } = midRun();
    progress.setQuality({ tier: 'low' });
    progress.begin(run, map);
    progress.takeOff();
    expect(progress.resume(mapOf)).not.toBeNull();
    expect(progress.end(ended(run), map)?.newPaints).toEqual(['mustard', 'pickle']);
    expect(await progress.importCode(await progress.exportCode())).toBe(true);
    expect(progress.profile.peek().stats.wins).toBe(1);
  });
});

describe('settings', () => {
  it('survive a reload', () => {
    const { web, progress } = open();
    const bindings = structuredClone(DEFAULT_BINDINGS);
    bindings.desk.transit.anchor = ['KeyJ'];
    bindings.pad.cruise.dodge = ['Pad4', 'Axis2+'];
    progress.updateSettings({ bindings, volumes: { master: 0, music: 0.5, sfx: 1 } });
    expect(progress.setQuality({ exactBeaming: true, resolutionScale: 0.6 }).exactBeaming).toBe(
      true,
    );
    const again = open(web).progress;
    expect(again.settings.peek()).toEqual(progress.settings.peek());
    expect(again.quality).toEqual({ ...defaultQuality('high'), exactBeaming: true });
  });

  it('follow the tier except where the player chose otherwise', () => {
    const { progress } = open();
    expect(progress.setQuality({ tier: 'low' })).toEqual(defaultQuality('low'));
    expect(progress.setQuality({ painterly: true }).painterly).toBe(true);
    expect(progress.setQuality({ tier: 'medium' }).painterly).toBe(true);
  });

  it('turn camera shake off for reduced motion unless the player wants it', () => {
    const { progress } = open(undefined, { reducedMotion: true });
    expect(progress.quality.shake).toBe(0);
    expect(progress.setQuality({ shake: 0.4 }).shake).toBe(0.4);
  });

  it('repair bad fields one at a time', () => {
    const web = new FakeStorage();
    const desk = { transit: { anchor: ['KeyA'] }, cruise: { targetCam: ['KeyV'] } };
    const bindings = { desk, pad: { transit: { boost: ['Pad9'] } } };
    const controls = { stickDeadZone: 7, stickSensitivity: 'fast', padNames: 'playstation' };
    const d = {
      tier: 'max',
      volumes: { master: 9, music: 'loud' },
      colorSafe: true,
      bindings,
      controls,
    };
    web.items.set('solar-sling:v1:settings', JSON.stringify({ v: 1, d }));
    const settings = open(web).progress.settings.peek();
    expect(settings.tier).toBe('high');
    expect(settings.volumes).toEqual({ master: 1, music: 0.7, sfx: 0.9 });
    expect(settings.colorSafe).toBe(true);
    // KeyA would have grabbed and steered at once.
    expect(settings.bindings.desk.transit).toEqual(DEFAULT_BINDINGS.desk.transit);
    expect(settings.bindings.desk.cruise.targetCam).toEqual(['KeyV']);
    // The Menu button has to stay free for the pause.
    expect(settings.bindings.pad).toEqual(DEFAULT_BINDINGS.pad);
    expect(settings.controls).toMatchObject({
      stickDeadZone: 0.5,
      stickSensitivity: 1,
      padNames: 'playstation',
    });
  });
});

describe('unlocks', () => {
  it('opens codex entries on the first visit only, and all of them exist', () => {
    const { web, progress, unlocks } = open();
    const { run, map } = midRun();
    progress.begin(run, map);
    const node = map.nodes[0]!;
    expect(progress.codexUnlocked.peek()).toEqual([
      'slingshot',
      `region-${node.region}`,
      node.archetype,
    ]);
    progress.checkpoint(run, map);
    expect(unlocks).toHaveLength(3);
    progress.checkpoint({ ...run, maxW: 3, phase: 'finale' }, map);
    progress.end(ended(run), map);
    const keys = open(web).progress.codexUnlocked.peek();
    for (const key of ['relativity-aberration', 'relativity-doppler', 'relativity-time'])
      expect(keys).toContain(key);
    expect(keys).toContain('sgr-a-star');
    expect(keys).toContain('the-diner');
    for (const key of keys) expect(codexEntry(key), key).toBeDefined();
  });

  it('gives a paint for each milestone', () => {
    const { run } = midRun();
    const earned = (r: RunState, trip: 'short' | 'snack' = 'snack') =>
      PAINTS.filter((p) => p.isEarned(r, trip)).map((p) => p.id);
    expect(earned(run)).toEqual(['classic']);
    for (const [difficulty, paint] of [
      ['appetizer', 'mint'],
      ['main', 'pickle'],
      ['spicy', 'chili'],
    ] as const)
      expect(earned(ended({ ...run, config: { ...CONFIG, difficulty } }))).toEqual([
        'classic',
        'mustard',
        paint,
      ]);
    const spicy = ended({ ...run, config: { ...CONFIG, difficulty: 'spicy' } });
    expect(earned(spicy, 'short')).toEqual(['classic', 'mustard']);
    expect(earned(ended(run), 'short')).toContain('pickle');
    expect(earned({ ...run, history: [stage({ wOut: 0.61 })] })).toContain('chrome');
    expect(earned({ ...run, history: [stage({ wOut: 0.61, damageTaken: 1 })] })).toEqual([
      'classic',
    ]);
    expect(earned({ ...run, maxW: wOfBeta(0.9901) })).toContain('starlight');
    expect(earned({ ...run, maxW: wOfBeta(0.9899) })).not.toContain('starlight');
  });

  it('only paints the saucer in colours the player has', () => {
    const { progress } = open();
    progress.choosePaint('chili');
    expect(progress.profile.peek().paint).toBe('classic');
  });

  it('opens the other reasons with the first win', () => {
    const { progress } = open();
    const { run, map } = midRun();
    const wanted: RunConfig = { ...CONFIG, reason: 'dateNight' };
    expect(progress.reasons.peek()).toEqual(['hungry']);
    expect(progress.configFor(wanted).reason).toBe('hungry');
    progress.begin(run, map);
    progress.end(ended(run), map);
    expect(progress.reasons.peek()).toEqual(['hungry', 'delivery', 'reservation', 'dateNight']);
    expect(progress.configFor(wanted)).toEqual(wanted);
  });
});

describe('reasons', () => {
  const won = (reason: RunConfig['reason'], over: Partial<RunState> = {}) =>
    ended(midRun({ ...CONFIG, reason }).run, over);

  it.each(['snack', 'full'] as const)('rewards arriving at par on a %s run', (length) => {
    const par = parTimes(length, B);
    const at = { shipYears: par.shipYears, galaxyYears: par.lightYears + par.delayYears };
    for (const reason of ['delivery', 'reservation'] as const) {
      const run = won(reason, at);
      run.config.length = length;
      expect(reasonBonus(run, B)).toEqual({
        points: REASON_RULES[reason].arrivalBonus,
        onTime: true,
      });
      expect(reasonBonus({ ...run, status: 'starved' }, B).points).toBe(0);
    }
  });

  it('makes a late delivery and an early table worthless', () => {
    const par = parTimes('snack', B);
    expect(reasonBonus(won('delivery', { shipYears: par.shipYears * 1.4 }), B).points).toBe(0);
    const early = { galaxyYears: par.lightYears + par.delayYears * 0.6 };
    const late = { galaxyYears: par.lightYears + par.delayYears * 1.2 };
    expect(reasonBonus(won('reservation', early), B).onTime).toBe(false);
    expect(reasonBonus(won('reservation', late), B).onTime).toBe(false);
  });

  it('pays date night for clean stages and takes points for damage, never below zero', () => {
    const points = (...damage: number[]) =>
      reasonBonus(won('dateNight', { history: damage.map((d) => stage({ damageTaken: d })) }), B)
        .points;
    expect(points(0, 0, 1)).toBe(2 * B.score.flawlessStage - 100);
    expect(points(5)).toBe(0);
  });
});

describe('daily run', () => {
  it.each([
    ['2026-12-23', 1193553915],
    ['2026-12-24', 1277442010],
    ['2027-01-01', 1431789288],
  ])('is the same for everyone on %s', (date, seed) => {
    expect(dailyConfig(date)).toEqual({
      seed,
      difficulty: 'main',
      length: 'full',
      reason: 'hungry',
      daily: date,
    });
  });

  it('changes at midnight UTC', () => {
    expect(utcDate(new Date('2026-12-23T23:59:59-06:00'))).toBe('2026-12-24');
  });

  it('scores the first attempt and marks the others as practice', () => {
    const { web, progress } = open();
    const date = '2026-12-23';
    const { run, map } = midRun(dailyConfig(date));
    progress.begin(run, map);
    const first = progress.end(ended(run, { status: 'starved', score: 1500 }), map)!;
    expect(first.practice).toBe(false);
    progress.begin(run, map);
    // Practice survives a reload.
    const again = open(web).progress;
    again.resume(mapOf);
    const second = again.end(ended(run, { score: 12500 }), map)!;
    expect(second.practice).toBe(true);
    expect(second.shareText).toContain('(practice)');
    expect(second.shareText).toContain('12,500');
    expect(again.profile.peek().daily[date]).toEqual({
      status: 'starved',
      score: 1500,
      best: 12500,
    });
  });

  it('uses up the scored attempt when another run is started over it', () => {
    const { progress } = open();
    const daily = midRun(dailyConfig('2026-12-23'));
    const other = midRun();
    progress.begin(daily.run, daily.map);
    progress.begin(other.run, other.map);
    expect(progress.profile.peek().daily['2026-12-23']!.status).toBe('abandoned');
    expect(progress.profile.peek().stats.runs).toBe(1);
    progress.begin(daily.run, daily.map);
    expect(progress.savedRun.peek()!.practice).toBe(true);
  });

  it('forgets old days', () => {
    const { progress } = open();
    for (let i = 0; i < 70; i++) {
      const date = utcDate(new Date(Date.UTC(2026, 0, 1 + i)));
      const { run, map } = midRun(dailyConfig(date));
      progress.begin(run, map);
    }
    const days = Object.keys(progress.profile.peek().daily);
    expect(days).toHaveLength(60);
    expect(days.at(-1)).toBe('2026-03-11');
  });
});

describe('stats', () => {
  it('add up over runs, and a run counts once', () => {
    const { web, progress } = open();
    const { run, map } = midRun();
    const total = runLogic.createRun(CONFIG, B).distanceLy;
    progress.begin(run, map);
    progress.noteFlow(12);
    progress.noteFlow(7);
    const over = { score: 900, maxW: 2, distanceLy: 0, shipYears: 10, galaxyYears: 20 };
    expect(progress.end(ended(run, over), map)!.isBest).toBe(true);
    expect(progress.end(ended(run, over), map)).toBeNull();
    progress.begin(run, map);
    const worse = ended(run, { ...over, status: 'destroyed', score: 100, maxW: 1 });
    expect(progress.end(worse, map)!.isBest).toBe(false);
    const { stats, best } = open(web).progress.profile.peek();
    expect(stats).toEqual({
      runs: 2,
      wins: 1,
      topW: 2,
      longestFlow: 12,
      lightYears: 2 * total,
      shipYears: 20,
      galaxyYears: 40,
    });
    expect(best.main).toEqual({ short: 0, snack: 900, full: 0 });
  });
});

describe('save code', () => {
  it('carries settings, progress and the open run to another browser', async () => {
    const { progress } = open();
    const { run, map } = midRun();
    progress.setQuality({ tier: 'ultra', pixelMode: true });
    progress.begin(run, map);
    progress.end(ended(run), map);
    progress.begin(run, map);
    const other = open();
    expect(await other.progress.importCode(await progress.exportCode())).toBe(true);
    const reloaded = open(other.web).progress;
    for (const p of [other.progress, reloaded]) {
      expect(p.settings.peek()).toEqual(progress.settings.peek());
      expect(p.profile.peek()).toEqual(progress.profile.peek());
      expect(p.savedRun.peek()).toEqual(progress.savedRun.peek());
    }
  });

  it('changes nothing when the code is damaged', async () => {
    const { progress } = open();
    progress.setQuality({ tier: 'low' });
    const code = await open().progress.exportCode();
    expect(await progress.importCode(code.slice(0, -2))).toBe(false);
    expect(progress.quality.tier).toBe('low');
  });
});
