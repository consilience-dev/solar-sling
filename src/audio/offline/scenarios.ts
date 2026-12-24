/** Named situations for `tools/audio-render.mjs`. Each drives the real engine, only offline. */
import type { DamageCause, DeathCause, GameEvent, SlingQuality } from '@/contracts/events';
import { REGION_IDS } from '@/contracts/galaxy';
import type { ResourceKind } from '@/contracts/run';
import type { AudioParams } from '@/contracts/view';
import { clamp, tanh } from '@/core/dmath';
import { ARRANGEMENTS, type MusicMode } from '../compose';
import type { AudioEngine } from '../engine';
import type { FlightParams } from '../layers';
import { EVENT_SOUNDS, soundId, type UiSound } from '../sfx';

export type ScenarioKind = 'sfx' | 'layer' | 'music' | 'mix';
export interface Scenario {
  name: string;
  kind: ScenarioKind;
  seconds: number;
  /** Called before every scheduler tick with the time and the step length. */
  drive: (engine: AudioEngine, t: number, dt: number) => void;
}

const QUIET: AudioParams = {
  beta: 0,
  w: 0,
  tetherOmega: 0,
  tetherHeat: 0,
  heat: 0,
  danger: 0,
  hunger: 0,
  dwPreview: 0,
};
export const params = (p: Partial<FlightParams>): FlightParams => ({
  ...QUIET,
  beta: tanh(p.w ?? 0),
  ...p,
});

const at = { x: 0, y: 0, z: 0 };
const QUALITIES: SlingQuality[] = ['perfect', 'good', 'ok', 'bad'];
const PICKUPS: ResourceKind[] = ['fuel', 'snacks', 'scrap', 'exotic', 'boost', 'hull'];
const DAMAGE: DamageCause[] = [
  'planet',
  'star',
  'asteroid',
  'beam',
  'flare',
  'heat',
  'shell',
  'dust',
  'rogue',
  'debris',
];
const DEATHS: DeathCause[] = ['hull', 'horizon', 'starved'];
export const UI_IDS: UiSound[] = ['uiHover', 'uiSelect', 'uiBack', 'uiPurchase'];

/** At least one example of every event type and flavour. */
export const SAMPLE_EVENTS: GameEvent[] = [
  { type: 'tetherEngage', body: 0, radius: 20, wRel: 0.5 },
  ...QUALITIES.map(
    (quality, i): GameEvent => ({
      type: 'tetherRelease',
      body: 0,
      dw: [0.4, 0.22, 0.08, -0.1][i]!,
      w: 1,
      bearing: 0,
      forced: false,
      quality,
    }),
  ),
  { type: 'tetherOverheat', body: 0 },
  { type: 'collision', body: 0, x: 0, y: 0 },
  { type: 'flareWarn', hazard: 0, event: 0 },
  { type: 'shellHit', hazard: 0, kick: 0.1 },
  { type: 'exit', bearing: 0, w: 1.5 },
  { type: 'dockProgress', fraction: 0.5 },
  { type: 'docked', body: 0 },
  { type: 'ringPass', destination: 0, index: 1, clean: false },
  { type: 'ringPass', destination: 0, index: 1, clean: true },
  { type: 'dodge', x: 1, y: 0, z: 0 },
  { type: 'dodgeReset' },
  { type: 'demolish', hazard: 0 },
  { type: 'flowStart' },
  { type: 'flowEnd', seconds: 6 },
  { type: 'ringMiss', destination: 0, index: 1 },
  { type: 'flyby', hazard: 0, dw: 0.1 },
  { type: 'arrive', nodeId: 1, entryQuality: 0.9, missDistance: 0, towed: false },
  { type: 'arrive', nodeId: 1, entryQuality: 0, missDistance: 400, towed: true },
  ...PICKUPS.map((kind, id): GameEvent => ({ type: 'pickup', kind, amount: 1, id, ...at })),
  { type: 'scoop', kind: 'fuel', amount: 0.1 },
  { type: 'boost', dw: 0.12, oberth: 1.5 },
  ...DAMAGE.map((cause): GameEvent => ({ type: 'damage', amount: 1, cause, hull: 3 })),
  { type: 'bumper', cause: 'planet' },
  { type: 'heatWarning', level: 0.8 },
  { type: 'stun', seconds: 0.8 },
  { type: 'fuelEmpty' },
  { type: 'snacksLow', rations: 1 },
  ...DEATHS.map((cause): GameEvent => ({ type: 'death', cause })),
];

/** True on the one step that contains `time`. */
const hits = (time: number, t: number, dt: number): boolean => time >= t && time < t + dt;
const START = 0.1;

const solo = (event: GameEvent): Scenario => ({
  name: `sfx-${soundId(event)}`,
  kind: 'sfx',
  seconds: event.type === 'death' ? 6 : 2.5,
  drive: (e, t, dt) => {
    if (hits(START, t, dt)) e.handleEvents([event]);
  },
});
const ui = (name: UiSound): Scenario => ({
  name: `sfx-${name}`,
  kind: 'sfx',
  seconds: 1.5,
  drive: (e, t, dt) => {
    if (hits(START, t, dt)) e.playUi(name);
  },
});

const layers: Scenario[] = [
  {
    // One long hold: the line reels in fast, spin climbs from 1.3 to 14 rad/s, heat runs to overheat.
    name: 'tether-windup',
    kind: 'layer',
    seconds: 7,
    drive: (e, t, dt) => {
      e.setMode('transit');
      e.setVolumes({ master: 1, music: 0, sfx: 1 });
      const pace = 1.4;
      const k = clamp((t - 0.5) / 4, 0, 1);
      const on = t >= 0.5 && t < 4.5;
      const tetherOmega = 1.3 + 12.7 * k;
      const angle = pace * 4 * (1.3 * k + 6.35 * k * k);
      const dwBest = 0.2 + 0.35 * k;
      const dwPreview = dwBest * (0.5 - 0.5 * Math.cos(angle));
      const hold = { w: 0.6, tetherOmega, dwPreview, dwBest, tetherHeat: k, pace };
      e.setParams(params(on ? hold : { w: 0.6 }));
      if (hits(4.5, t, dt)) e.handleEvents([{ type: 'tetherOverheat', body: 0 }]);
    },
  },
  ...[0.05, 0.3, 0.6].map(
    (dw): Scenario => ({
      name: `release-whip-${dw}`,
      kind: 'sfx',
      seconds: 2.5,
      drive: (e, t, dt) => {
        if (hits(START, t, dt))
          e.handleEvents([
            {
              type: 'tetherRelease',
              body: 0,
              dw,
              w: 1,
              bearing: 0,
              forced: false,
              quality: 'good',
            },
          ]);
      },
    }),
  ),
  ...([1, 2, 3] as const).map(
    (medal): Scenario => ({
      name: `medal-${medal}`,
      kind: 'sfx',
      seconds: 3,
      drive: (e, t, dt) => {
        if (hits(START, t, dt)) e.playMedal(medal);
      },
    }),
  ),
  {
    // Flow comes and goes twice at a steady speed; only the rush should change.
    name: 'flow-rush',
    kind: 'layer',
    seconds: 8,
    drive: (e, t) => {
      e.setMode('cruise');
      e.setVolumes({ master: 1, music: 0, sfx: 1 });
      e.setParams(params({ w: 1, flow: Math.floor(t / 2) % 2 }));
    },
  },
  {
    // One turn each on a small, medium and big sling. The swell must top out mid-turn: 1.5, 4.5, 7.5 s.
    name: 'tether-first-turn',
    kind: 'layer',
    seconds: 9,
    drive: (e, t) => {
      e.setMode('transit');
      e.setVolumes({ master: 1, music: 0, sfx: 1 });
      const turn = t % 3;
      const on = turn > 0.25 && turn < 2.75;
      const dwBest = [0.1, 0.25, 0.5][Math.min(Math.floor(t / 3), 2)]!;
      const angle = ((turn - 0.25) / 2.5) * 2 * Math.PI;
      const dwPreview = dwBest * (0.5 - 0.5 * Math.cos(angle));
      e.setParams(params(on ? { w: 0.3, tetherOmega: 2.5, dwPreview, dwBest } : { w: 0.3 }));
    },
  },
  {
    // Three turns around a planet: pitch climbs, and the hum blooms each time the gain peaks.
    name: 'tether-sweep',
    kind: 'layer',
    seconds: 8,
    drive: (e, t) => {
      e.setMode('transit');
      e.setVolumes({ master: 1, music: 0, sfx: 1 });
      const k = clamp((t - 0.3) / 6.5, 0, 1);
      const on = t > 0.3 && t < 6.8;
      e.setParams(
        params({
          w: 0.6,
          tetherOmega: on ? 1 + 5 * k : 0,
          dwPreview: on ? 0.35 * k * (0.5 - 0.5 * Math.cos(k * 6 * Math.PI)) : 0,
          dwBest: 0.35 * k,
          tetherHeat: k,
        }),
      );
    },
  },
  {
    name: 'speed-bed',
    kind: 'layer',
    seconds: 8,
    drive: (e, t) => {
      e.setMode('cruise');
      e.setVolumes({ master: 1, music: 0, sfx: 1 });
      e.setParams(params({ w: (3.5 * t) / 8 }));
    },
  },
  {
    // As a crossing of 4.2 light-years at charge 1 is shown: burn, two seconds of quiet, brake.
    name: 'crossing',
    kind: 'layer',
    seconds: 13,
    drive: (e, t) => {
      e.setMode('cruise');
      e.setVolumes({ master: 1, music: 0.55, sfx: 1 });
      const { burn, coast } = { burn: 3.5, coast: 2 };
      const past = t - 1;
      if (past < 0 || past > 2 * burn + coast) e.setCrossing(null);
      else if (past < burn) e.setCrossing({ part: 'burn', speed: past / burn });
      else if (past < burn + coast) e.setCrossing({ part: 'coast', speed: 1 });
      else e.setCrossing({ part: 'brake', speed: (2 * burn + coast - past) / burn });
    },
  },
  {
    name: 'heat-danger',
    kind: 'layer',
    seconds: 12,
    drive: (e, t) => {
      e.setMode('transit');
      e.setVolumes({ master: 1, music: 0, sfx: 1 });
      e.setParams(
        params({
          w: 0.3,
          heat: clamp(t / 4, 0, 1),
          danger: clamp((t - 3) / 5, 0, 1),
          hunger: 0.95,
        }),
      );
    },
  },
  {
    name: 'pickup-streak',
    kind: 'sfx',
    seconds: 5,
    drive: (e, t, dt) => {
      for (let i = 0; i < 12; i++)
        if (hits(START + i * 0.25, t, dt))
          e.handleEvents([{ type: 'pickup', kind: PICKUPS[i % 3]!, amount: 1, id: i, ...at }]);
    },
  },
];

const DEMO_REGION: Record<MusicMode, (typeof REGION_IDS)[number]> = {
  title: 'localArm',
  map: 'sagittariusArm',
  cruise: 'localArm',
  transit: 'normaArm',
  upgrade: 'scutumArm',
  finale: 'sgrA',
  ending: 'sgrA',
};
const music: Scenario[] = [
  ...(Object.keys(ARRANGEMENTS) as MusicMode[]).map(
    (mode): Scenario => ({
      name: `music-${mode}`,
      kind: 'music',
      seconds: 30,
      drive: (e) => {
        e.setVolumes({ master: 1, music: 1, sfx: 0 });
        e.setRegion(DEMO_REGION[mode]);
        e.setMode(mode);
        e.setParams(params({ w: 1.2, danger: 0.3 }));
      },
    }),
  ),
  ...REGION_IDS.map(
    (region): Scenario => ({
      name: `region-${region}`,
      kind: 'music',
      seconds: 20,
      drive: (e) => {
        e.setVolumes({ master: 1, music: 1, sfx: 0 });
        e.setRegion(region);
        e.setMode('transit');
        e.setParams(params({ w: 1.2, danger: 0.3 }));
      },
    }),
  ),
  {
    // Quietest and busiest ends of the adaptive mix, back to back.
    name: 'music-intensity',
    kind: 'music',
    seconds: 40,
    drive: (e, t) => {
      e.setVolumes({ master: 1, music: 1, sfx: 0 });
      e.setMode('cruise');
      const k = clamp((t - 8) / 24, 0, 1);
      e.setParams(params({ w: 0.15 + 3.2 * k, danger: k }));
    },
  },
  {
    // The clock speeds up from 1.25 to 3.5 times; the beat follows, bar by bar.
    name: 'music-pace',
    kind: 'music',
    seconds: 40,
    drive: (e, t) => {
      e.setVolumes({ master: 1, music: 1, sfx: 0 });
      e.setMode('transit');
      const k = clamp((t - 5) / 25, 0, 1);
      e.setParams(params({ w: 0.6 + 2.4 * k, danger: 0.3, pace: 1.25 + 2.25 * k }));
    },
  },
  {
    name: 'music-transitions',
    kind: 'music',
    seconds: 40,
    drive: (e, t) => {
      e.setVolumes({ master: 1, music: 1, sfx: 0 });
      const modes: MusicMode[] = ['title', 'map', 'cruise', 'transit', 'upgrade'];
      e.setRegion(t < 30 ? 'localArm' : 'cmz');
      e.setMode(modes[Math.min(Math.floor(t / 8), modes.length - 1)]!);
      e.setParams(params({ w: 1, danger: 0.2 }));
    },
  },
];

/** A believable stretch of play: three slings, pickups between them, a boost and an exit. */
const FLIGHT_SLINGS: Array<{ from: number; to: number; quality: SlingQuality }> = [
  { from: 4, to: 6.4, quality: 'good' },
  { from: 10, to: 12.2, quality: 'perfect' },
  { from: 17, to: 19.6, quality: 'perfect' },
];
const flight: Scenario = {
  name: 'mix-flight',
  kind: 'mix',
  seconds: 30,
  drive: (e, t, dt) => {
    e.setRegion('localArm');
    e.setMode('transit');
    const events: GameEvent[] = [];
    let w = 0.6;
    let sling: Partial<FlightParams> = {};
    for (const [i, s] of FLIGHT_SLINGS.entries()) {
      if (hits(s.from, t, dt))
        events.push({ type: 'tetherEngage', body: i, radius: 25 - 5 * i, wRel: w });
      if (hits(s.to, t, dt))
        events.push({
          type: 'tetherRelease',
          body: i,
          dw: 0.35,
          w,
          bearing: 0,
          forced: false,
          quality: s.quality,
        });
      if (t >= s.to) w += 0.45;
      if (t >= s.from && t < s.to) {
        const k = (t - s.from) / (s.to - s.from);
        sling = {
          tetherOmega: 2.4 + i * 0.8,
          dwPreview: 0.35 * k * k,
          dwBest: 0.35,
          tetherHeat: k * 0.7,
        };
      }
      for (let p = 0; p < 5; p++)
        if (hits(s.to + 1 + p * 0.28, t, dt))
          events.push({ type: 'pickup', kind: PICKUPS[(i + p) % 4]!, amount: 1, id: p, ...at });
    }
    if (hits(23.5, t, dt)) events.push({ type: 'boost', dw: 0.12, oberth: 1.6 });
    if (hits(26, t, dt)) events.push({ type: 'exit', bearing: 0, w });
    e.setParams(params({ w, danger: t > 15 && t < 20 ? 0.7 : 0.15, ...sling }));
    e.handleEvents(events);
  },
};

/** Showing off in the 3D flight: chained dodges, smashed debris, a fuel trail, flow, clean rings. */
const cruise: Scenario = {
  name: 'mix-cruise',
  kind: 'mix',
  seconds: 26,
  drive: (e, t, dt) => {
    e.setRegion('sagittariusArm');
    e.setMode('cruise');
    const events: GameEvent[] = [];
    const cue = (time: number, ...list: GameEvent[]) => {
      if (hits(time, t, dt)) events.push(...list);
    };
    const dodge: GameEvent = { type: 'dodge', x: 1, y: 0, z: 0 };
    const reset: GameEvent = { type: 'dodgeReset' };
    for (const at of [4, 5, 6]) {
      cue(at, dodge);
      cue(at + 0.25, { type: 'demolish', hazard: at }, reset);
    }
    for (let i = 0; i < 7; i++)
      cue(8 + i * 0.32, { type: 'pickup', kind: 'fuel', amount: 3, id: i, ...at });
    cue(11, { type: 'flowStart' });
    for (let i = 0; i < 5; i++)
      cue(14 + i * 1.3, { type: 'ringPass', destination: 0, index: i, clean: i > 1 }, reset);
    cue(18.6, dodge);
    cue(21.5, { type: 'flowEnd', seconds: 10.5 });
    cue(23, { type: 'arrive', nodeId: 1, entryQuality: 1, missDistance: 0, towed: false });
    e.setParams(params({ w: 1.1, danger: 0.15, flow: t >= 11 && t < 21.5 ? 1 : 0 }));
    e.handleEvents(events);
  },
};

const mix: Scenario[] = [
  cruise,
  flight,
  {
    name: 'mix-busy',
    kind: 'mix',
    seconds: 12,
    drive: (e, t, dt) => {
      e.setRegion('nuclearCluster');
      e.setMode('transit');
      e.setParams(
        params({
          w: 3,
          tetherOmega: 5,
          dwPreview: 0.3,
          dwBest: 0.3,
          tetherHeat: 0.9,
          heat: 0.9,
          danger: 1,
          pace: 3.5,
        }),
      );
      const loud: GameEvent[] = SAMPLE_EVENTS.filter((x) =>
        [
          'tetherRelease-perfect',
          'boost',
          'damage-planet',
          'damage-shell',
          'shellHit',
          'exit',
          'pickup-exotic',
          'pickup-hull',
          'flyby',
          'stun',
          'docked',
          'heatWarning',
        ].includes(soundId(x)),
      );
      for (const start of [4, 7, 9])
        loud.forEach((event, i) => {
          // Twelve at once, then spread over half a second, then at once again.
          if (hits(start + (start === 7 ? i * 0.045 : 0), t, dt)) e.handleEvents([event]);
        });
    },
  },
];

export const SCENARIOS: Scenario[] = [
  ...SAMPLE_EVENTS.filter((e) => EVENT_SOUNDS[e.type]).map(solo),
  ...UI_IDS.map(ui),
  ...[0, 5].map(
    (step): Scenario => ({
      name: `sfx-lamp-${step}`,
      kind: 'sfx',
      seconds: 1.5,
      drive: (e, t, dt) => {
        if (hits(START, t, dt)) e.playLamp(step, 0);
      },
    }),
  ),
  ...layers,
  ...music,
  ...mix,
];
