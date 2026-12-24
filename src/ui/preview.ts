/** Dev-only page that shows one interface state over a busy, bright stand-in for the game. */
import { GUIDE_LINES, type GuideLineId, HINT_IDS, type LessonLineId } from '@/content';
import type { Overlay } from './context';
import type { FlightHud } from './cruise-moves';
import './fonts';
import { APPROACH_PREVIEWS } from './race/approach/previews';
import { CROSSING_PREVIEWS, showCrossingPreview } from './race/crossing/previews';
import { RACE_PREVIEWS, showRacePreview } from './race/previews';
import { showTimelinePreview, TIMELINE_PREVIEWS } from './race/timeline/previews';
import { ARRIVAL_PREVIEWS } from './screens/arrival/mock';
import { CODEX_PREVIEWS } from './screens/codex/mock';
import { ENDING_PREVIEWS } from './screens/ending/mock';
import { MAP_PREVIEWS } from './screens/map/previews';
import { UPGRADE_PREVIEWS } from './screens/upgrade/mock';
import { createMockStore, mountUi, type UiStore } from './store';
import { pushEvents, pushPickup, pushToast } from './toasts/queue';
import { createMockTutorial } from './tutorial/mock';
import type { Prompt, Spot, Stop } from './tutorial/model';

declare global {
  interface Window {
    __ui?: { ready: boolean; store?: UiStore; names: string[] };
  }
}

const PREVIEWS: Record<string, (s: UiStore) => Overlay | undefined> = {
  title: (s) => {
    s.tutorial = createMockTutorial();
    return undefined;
  },
  goal: () => undefined,
  settings: () => 'settings',
  controls: () => 'controls',
  'controls-playstation': (s) => {
    s.controls.padId.value = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c)';
    return 'controls';
  },
  ...ARRIVAL_PREVIEWS,
  ...CODEX_PREVIEWS,
  ...MAP_PREVIEWS,
  ...UPGRADE_PREVIEWS,
  ...ENDING_PREVIEWS,
  'hud-transit': (s) => {
    pushToast(s, { kind: 'sling', text: 'PERFECT', detail: '+0.082', tone: 'good' });
    pushPickup(s, 'scrap', 15);
    pushToast(s, {
      kind: 'crew',
      text: 'Tight orbit, big smile. Hold on to your fries.',
      speaker: 'pilot',
    });
    return mode(s, 'transit');
  },
  'hud-cruise-ready': (s) => {
    s.hud.value = {
      ...s.hud.value,
      mode: 'cruise',
      tethered: false,
      dwPreview: null,
      legCostPreview: 0.9,
      ringsPassed: 1,
      ringsTotal: 5,
    };
    pushEvents(s, [
      { type: 'ringPass', destination: 0, index: 0, clean: true },
      { type: 'demolish', hazard: 0 },
    ]);
    return mode(s, 'cruise');
  },
  'hud-medal': (s) => {
    const hud: FlightHud = { ...s.hud.value, hungerOff: true, medalNow: 2, stars: 11, limitW: 2.1 };
    s.hud.value = hud;
    return mode(s, 'transit');
  },
  'hud-danger': (s) => {
    s.hud.value = {
      ...s.hud.value,
      hull: 1,
      snacks: 1.2,
      fuel: 12,
      heat: 0.86,
      tetherHeat: 0.92,
      dwPreview: -0.14,
      parW: 2.1,
      boost: 0,
    };
    pushToast(s, { kind: 'warning', text: 'Flare building', tone: 'bad' });
    pushToast(s, { kind: 'warning', text: 'Hit an asteroid', detail: 'Hull 1', tone: 'bad' });
    return mode(s, 'transit');
  },
  'hud-cruise': (s) => {
    const hud: FlightHud = {
      ...s.hud.value,
      mode: 'cruise',
      beta: 0.99505,
      gamma: 10.07,
      w: 3.0,
      parW: 3.15,
      tethered: false,
      dwPreview: null,
      legCostPreview: 1.3,
      hungerOff: true,
      stars: 12,
      limitW: 3.0,
      flow: true,
      dodgeReady: 0.6,
      ringsPassed: 3,
      ringsTotal: 5,
      systemName: 'Old Ember',
      regionName: 'Galactic Bulge',
    };
    s.hud.value = hud;
    return mode(s, 'cruise');
  },
  pause: (s) => {
    s.paused.value = true;
    return mode(s, 'transit');
  },
};

/** How each lesson card looks in the game: its mode, and what goes with the sentence. */
const LESSON_CARDS: Record<LessonLineId, [UiStore['mode']['value'], Partial<Prompt>]> = {
  coast: ['transit', { step: 0 }],
  grab: ['transit', { step: 1, control: 'anchor', note: 'missedRing', tone: 'bad' }],
  spin: ['transit', { step: 1, control: 'anchor' }],
  release: ['transit', { step: 1, control: 'anchor', note: 'now', tone: 'good', now: true }],
  steer: ['transit', { step: 2, control: 'steer', note: 'good', tone: 'good' }],
  grabLoot: ['transit', { step: 3, control: 'anchor', note: 'missedLoot', tone: 'bad' }],
  reel: ['transit', { step: 3, control: 'reel' }],
  releaseCore: ['transit', { step: 3, control: 'anchor', note: 'watch' }],
  medal: ['transit', { step: 4, note: 'sweptLoot', tone: 'good' }],
  exit: ['transit', { step: 5, control: 'steer' }],
  upgrade: ['upgrade', { step: 0, steps: 2 }],
  map: ['map', { step: 1, steps: 2 }],
  flightSteer: ['cruise', { step: 0, steps: 5, control: 'flightSteer' }],
  wisps: ['cruise', { step: 1, steps: 5, control: 'flightSteer' }],
  dodge: ['cruise', { step: 2, steps: 5, control: 'dodge' }],
  gap: ['cruise', { step: 3, steps: 5, control: 'flightSteer' }],
  rings: ['cruise', { step: 4, steps: 5, control: 'flightSteer' }],
  arrived: ['cruise', { step: 0, steps: 1 }],
};
for (const line of Object.keys(LESSON_CARDS) as LessonLineId[]) {
  const [m, extra] = LESSON_CARDS[line];
  PREVIEWS[`lesson-${line}`] = (s) => {
    s.tutorial = createMockTutorial();
    s.tutorial.prompt.value = {
      line,
      note: null,
      tone: 'neutral',
      control: null,
      now: false,
      step: 0,
      steps: 6,
      ...extra,
    };
    if (m === 'cruise') PREVIEWS['hud-cruise']!(s);
    if (m === 'transit') PREVIEWS['hud-medal']!(s);
    return mode(s, m);
  };
}
for (const id of HINT_IDS) {
  PREVIEWS[`hint-${id}`] = (s) => {
    s.tutorial = createMockTutorial();
    s.tutorial.hint.value = id;
    return PREVIEWS['hud-medal']!(s);
  };
}
/** The game stands still and points: at something in the world, at a counter, at a choice. */
const STOPS: Record<string, [string, Omit<Stop, 'speaker' | 'text'>, Spot | null]> = {
  hold: [
    'hud-medal',
    { subject: { kind: 'body', id: 1 }, until: 'anchor' },
    { x: 0.62, y: 0.42, r: 0.17 },
  ],
  letGo: [
    'hud-medal',
    { subject: { kind: 'release' }, until: 'letGo' },
    { x: 0.5, y: 0.5, r: 0.17 },
  ],
  speed: ['hud-medal', { subject: { kind: 'panel', name: 'speed' }, until: 'next' }, null],
  fuelGauge: ['hud-medal', { subject: { kind: 'panel', name: 'fuel' }, until: 'next' }, null],
  rock: [
    'hud-cruise',
    { subject: { kind: 'hazard', index: 0 }, until: 'dodge' },
    { x: 0.55, y: 0.45, r: 0.08 },
  ],
  cards: ['upgrade', { subject: { kind: 'panel', name: 'offers' }, until: 'next' }, null],
  route: ['map', { subject: { kind: 'panel', name: 'choices' }, until: 'next' }, null],
};
for (const [id, [behind, stop, spot]] of Object.entries(STOPS)) {
  PREVIEWS[`stop-${id}`] = (s) => {
    s.tutorial = createMockTutorial();
    s.tutorial.stop.value = { ...GUIDE_LINES[id as GuideLineId], ...stop };
    s.tutorial.spot.value = spot;
    return PREVIEWS[behind]!(s);
  };
}
/** A first run after its first lessons: two counters, and names on what is new. */
PREVIEWS['first-run'] = (s) => {
  s.tutorial = createMockTutorial();
  s.tutorial.shown.value = new Set(['speed', 'hull', 'place', 'route', 'fuel']);
  s.tutorial.tags.value = [
    { id: 'a', word: 'FUEL', tone: 'good', x: 0.4, y: 0.4, r: 0.02 },
    { id: 'b', word: 'ROCK', tone: 'bad', x: 0.6, y: 0.5, r: 0.03 },
    { id: 'c', word: 'HOLD', tone: 'neutral', x: 0.52, y: 0.7, r: 0.05 },
  ];
  return PREVIEWS['hud-medal']!(s);
};
/** Fuel, boost and gains beside a ship that is drawn by the game, not here. */
for (const behind of ['hud-medal', 'hud-cruise'])
  PREVIEWS[`ship-${behind}`] = (s) => {
    s.tutorial = createMockTutorial();
    s.tutorial.ship.value = { x: 0.5, y: 0.55, r: behind === 'hud-cruise' ? 0.05 : 0.03 };
    const result = PREVIEWS[behind]!(s);
    pushPickup(s, 'fuel', 12);
    pushPickup(s, 'boost', 1);
    return result;
  };
PREVIEWS.school = (s) => {
  s.tutorial = createMockTutorial();
  s.tutorial.seenHints.value = new Set(HINT_IDS);
  return 'school';
};
PREVIEWS['school-new'] = (s) => {
  s.tutorial = createMockTutorial();
  return 'school';
};

function mode(s: UiStore, m: UiStore['mode']['value']): undefined {
  s.mode.value = m;
}

/** Overlapping bright clouds and stars: the worst case for reading text on top. */
function paintBackdrop(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w;
  canvas.height = h;
  let s = 7;
  const rnd = () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
  ctx.fillStyle = '#2a1466';
  ctx.fillRect(0, 0, w, h);
  const colours = ['#ff6a5c', '#ffd08a', '#6fe3f2', '#d98cff', '#ffffff', '#ff9ccb', '#1596b8'];
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 90; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (0.05 + rnd() * 0.16) * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `${colours[i % colours.length]}aa`);
    g.addColorStop(1, `${colours[i % colours.length]}00`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.fillStyle = '#ffffff';
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 900; i++) {
    const r = rnd() ** 6 * 3 + 0.4;
    ctx.fillRect(rnd() * w, rnd() * h, r, r);
  }
}

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const ui = document.querySelector<HTMLElement>('#ui');
if (!canvas || !ui) throw new Error('preview.html is missing #game or #ui');
const name = new URLSearchParams(window.location.search).get('ui') ?? 'title';
const names = [
  ...Object.keys(PREVIEWS),
  ...Object.keys(RACE_PREVIEWS),
  ...Object.keys(CROSSING_PREVIEWS),
  ...Object.keys(TIMELINE_PREVIEWS),
  ...Object.keys(APPROACH_PREVIEWS),
];
window.__ui = { ready: false, names };
const isRace = [RACE_PREVIEWS, CROSSING_PREVIEWS, TIMELINE_PREVIEWS, APPROACH_PREVIEWS].some(
  (previews) => name in previews,
);
const setup = PREVIEWS[name];
if (!setup && !isRace) throw new Error(`unknown preview '${name}', try: ${names.join(', ')}`);

paintBackdrop(canvas);
window.addEventListener('resize', () => paintBackdrop(canvas));
const store = createMockStore();
if (setup) mountUi(ui, store, { overlay: setup(store) });
else if (name in RACE_PREVIEWS) showRacePreview(ui, name);
else if (name in CROSSING_PREVIEWS) showCrossingPreview(ui, name);
else if (name in APPROACH_PREVIEWS) APPROACH_PREVIEWS[name]!(ui);
else showTimelinePreview(ui, name);
if (name === 'goal') document.querySelector<HTMLElement>('.title-start')?.click();
await document.fonts.ready;
// The galaxy map paints itself over several frames.
while (document.querySelector('.map-galaxy:not([data-painted]), .map-art:not([data-painted])'))
  await new Promise(requestAnimationFrame);
window.__ui = { ready: true, store, names };
