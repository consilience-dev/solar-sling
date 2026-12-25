import '../tokens.css';
import '../base.css';
import './race.css';
import { type Signal, signal } from '@preact/signals';
import { type ComponentChildren, render } from 'preact';
import { Digits } from './digits';
import type {
  FlightData,
  KeyRow,
  Notice,
  Prompt,
  RaceActions,
  ResultData,
  ResultKeys,
} from './model';
import { Notices, type Shown } from './notices';
import { Result } from './result';
import {
  addedText,
  type CrossingText,
  chargeText,
  clockText,
  crossingText,
  percent,
  takesText,
} from './text';

export type * from './model';

const TUNING = {
  /** The ship's speed is shown in steps, so that the number can be read while it changes. */
  speedStep: 5,
  /** Steps the fuel bar moves in, over its whole length. */
  fuelSteps: 200,
  /** And the bar of the charge. */
  chargeSteps: 100,
  /** The gate's mark is so far along it, and so many doublings of the charge fit on the rest. */
  gate: 0.4,
  levels: 3,
  /** Rings are drawn one by one up to this many, and only counted above it. */
  ringPips: 8,
  /** Milliseconds a notice stays up, and how many are up at once. */
  noticeMs: 2000,
  /** A result that has just come up takes no press of Space or Enter for so long: Space is the engine. */
  freshMs: 1000,
  /** What going back has cost stays beside the clock for so long, s. */
  addedFor: 2,
  notices: 2,
};

const STEPS: Readonly<Record<string, 1 | -1>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** What is on the screen, already in words. A signal is written on every frame and redraws only when it changes. */
interface Shows {
  isRace: Signal<boolean>;
  isUp: Signal<boolean>;
  speed: Signal<string>;
  clock: Signal<string>;
  /** The seconds flown, where the clock shows the arrival, or nothing. */
  flown: Signal<string>;
  /** The arrival is not yet one that the pilot can have. */
  isDim: Signal<boolean>;
  /** A second in this light takes more than a second off it. */
  isFalling: Signal<boolean>;
  /** What going back to a ring has just put on the clock, or nothing. */
  added: Signal<string>;
  taken: Signal<number>;
  of: Signal<number>;
  /** 1 at the gate's mark, or null on a course with rings. */
  charge: Signal<number | null>;
  asks: Signal<number>;
  /** Starlight comes in at this moment. */
  isLit: Signal<boolean>;
  /** What the line to a star takes from it, in words, or nothing. */
  takes: Signal<string>;
  light: Signal<string>;
  fuel: Signal<number>;
  isReserve: Signal<boolean>;
  hull: Signal<number>;
  hullOf: Signal<number>;
  hits: Signal<number>;
  isFolded: Signal<boolean>;
  crossing: Signal<CrossingText | null>;
  prompt: Signal<Prompt | null>;
  keys: Signal<readonly KeyRow[] | null>;
  notices: Signal<readonly Shown[]>;
  result: Signal<ResultData | null>;
  resultKeys: Signal<ResultKeys>;
}

export interface RaceDisplay {
  /** Call it on every frame. It touches the page only where a shown value has changed. */
  update(data: Readonly<FlightData>): void;
  /** Something has just happened. */
  notice(notice: Notice): void;
  /** The one line low in the middle, or null to take it away. It may be set again on every frame. */
  prompt(prompt: Prompt | null): void;
  /** Opens the list of keys, or folds it away with null. */
  keys(rows: readonly KeyRow[] | null): void;
  /** Puts up the result, or takes it away with null. The flight's display is out of sight meanwhile. */
  result(result: ResultData | null, keys?: ResultKeys): void;
  /** Moves the choice among the buttons of the result, for a controller. */
  move(step: 1 | -1): void;
  /** Presses the chosen button of the result, for a controller. */
  press(): void;
  /** Hides everything, for the start card and for pictures without a display. */
  show(isUp: boolean): void;
  dispose(): void;
}

const Pips = ({ on, of, kind }: { on: Signal<number>; of: Signal<number>; kind: string }) => (
  <span class={`race-pips race-pips--${kind}`} aria-hidden="true">
    {Array.from({ length: of.value }, (_, i) => (
      <i key={i} class={i < on.value ? 'is-on' : ''} />
    ))}
  </span>
);

const Fuel = ({ level, isReserve }: { level: Signal<number>; isReserve: Signal<boolean> }) => (
  <div class={`race-fuel ${isReserve.value ? 'is-reserve' : ''}`}>
    <span class="race-label">{isReserve.value ? 'reserve' : 'fuel'}</span>
    <span class="race-bar">
      <i style={{ transform: `scaleX(${level.value / TUNING.fuelSteps})` }} />
    </span>
  </div>
);

const Hull = ({ on, of }: { on: Signal<number>; of: Signal<number> }) => (
  <div class="race-hull">
    <span class="race-label">hull</span>
    <Pips on={on} of={of} kind="hull" />
    <span class="ui-sr">
      {on} of {of}
    </span>
  </div>
);

const Rings = ({ on, of }: { on: Signal<number>; of: Signal<number> }) => (
  <div class="race-rings">
    <span class="race-label">rings</span>
    {of.value <= TUNING.ringPips && <Pips on={on} of={of} kind="ring" />}
    <span class="race-count">
      {on}/{of}
    </span>
  </div>
);

const Hits = ({ hits }: { hits: Signal<number> }) => (
  <div class="race-hits">
    <span class="race-label">hits</span>
    <span class="race-count">{hits}</span>
  </div>
);

/** The gate's mark stands at `gate` of the bar, and each doubling of the charge above it is one more step. */
const MARKS = Array.from({ length: TUNING.levels + 1 }, (_, i) => placeOf(2 ** i));

function placeOf(level: number): number {
  const { gate, levels } = TUNING;
  if (level < 1) return Math.max(0, level) * gate;
  return Math.min(1, gate + ((1 - gate) * Math.log2(level)) / levels);
}

const Charge = ({
  level,
  asks,
  isLit,
  isFolded,
  takes,
}: Pick<Shows, 'isLit' | 'isFolded' | 'takes'> & { level: number; asks: number }) => {
  const isOpen = level >= asks;
  const label = isOpen ? 'gate open' : 'charge';
  return (
    <div class={`race-charge ${isLit.value ? 'is-lit' : ''} ${isOpen ? 'is-open' : ''}`}>
      <span class={`race-label ${takes.value ? 'is-taken' : ''}`}>
        {isFolded.value ? 'collector folded' : takes.value || label}
      </span>
      <span class="race-gauge">
        <span class="race-bar">
          <i style={{ transform: `scaleX(${placeOf(level / asks)})` }} />
        </span>
        {MARKS.slice(0, -1).map((at) => (
          <b key={at} style={{ left: `${100 * at}%` }} />
        ))}
      </span>
      <span class="race-count">{chargeText(level, asks)}</span>
    </div>
  );
};

const CrossingLine = ({ line }: { line: Signal<CrossingText | null> }) =>
  line.value && (
    <div class="race-crossing">
      <p>
        {line.value.what} {line.value.seconds && <b>{line.value.seconds}</b>}
      </p>
      <p class={line.value.tone}>{line.value.rate}</p>
    </div>
  );

const Keys = ({ rows }: { rows: Signal<readonly KeyRow[] | null> }) =>
  rows.value && (
    <dl class="race-keys race-plate">
      {rows.value.map(({ keys, does }) => (
        <div key={does}>
          <dt>
            {keys.map((key) => (
              <kbd key={key}>{key}</kbd>
            ))}
          </dt>
          <dd>{does}</dd>
        </div>
      ))}
    </dl>
  );

const PromptLine = ({ prompt }: { prompt: Signal<Prompt | null> }) => (
  <p class="race-prompt" role="status">
    {prompt.value && (
      <span class="race-plate">
        {prompt.value.map((part, i) => {
          if (typeof part === 'string') return part;
          if ('alarm' in part) return <strong key={i}>{part.alarm}</strong>;
          return <kbd key={i}>{part.key}</kbd>;
        })}
      </span>
    )}
  </p>
);

const Added = ({ text }: { text: Signal<string> }) =>
  text.value ? <b class="race-added">{text}</b> : null;

/** What the large number is, and the small one beside it. */
const Flown = ({ text }: { text: Signal<string> }) =>
  text.value ? (
    <span class="race-flown">
      <span>
        arrival <i aria-hidden="true">▼</i>
      </span>
      <span>flown {text}</span>
    </span>
  ) : null;

const Race = ({ shows, children }: { shows: Shows; children: ComponentChildren }) =>
  shows.isRace.value ? (
    <div class={`race-top race-plate ${shows.charge.value === null ? '' : 'is-system'}`}>
      {children}
    </div>
  ) : null;

const Flight = ({ shows }: { shows: Shows }) =>
  shows.isUp.value && !shows.result.value ? (
    <div class="race-flight">
      <Race shows={shows}>
        <div
          class={`race-clock ${shows.isDim.value ? 'is-dim' : ''} ${shows.isFalling.value ? 'is-falling' : ''}`}
        >
          <Digits text={shows.clock} />
          <Flown text={shows.flown} />
          <Added text={shows.added} />
        </div>
        {shows.charge.value === null ? (
          <Rings on={shows.taken} of={shows.of} />
        ) : (
          <Charge
            level={shows.charge.value}
            asks={shows.asks.value}
            isLit={shows.isLit}
            isFolded={shows.isFolded}
            takes={shows.takes}
          />
        )}
        <CrossingLine line={shows.crossing} />
        <p class="race-light">
          <b>{shows.light}</b> of light speed
        </p>
      </Race>
      <div class="race-middle">
        <Notices shown={shows.notices} />
      </div>
      <div class="race-ship race-plate">
        <div class="race-speed">
          <span class="race-label">speed</span>
          <Digits text={shows.speed} />
        </div>
        <Fuel level={shows.fuel} isReserve={shows.isReserve} />
        {shows.hullOf.value > 0 ? (
          <Hull on={shows.hull} of={shows.hullOf} />
        ) : (
          <Hits hits={shows.hits} />
        )}
      </div>
      <PromptLine prompt={shows.prompt} />
      <Keys rows={shows.keys} />
    </div>
  ) : null;

/**
 * The display of a race and its result. It holds no rules: the page hands it values, and it words and draws them.
 * `mount` should cover the picture. Nothing here takes the pointer except the buttons of the result.
 */
export function createRaceDisplay(mount: HTMLElement, actions: RaceActions): RaceDisplay {
  const shows: Shows = {
    isRace: signal(false),
    isUp: signal(true),
    speed: signal('0'),
    clock: signal(clockText(0)),
    flown: signal(''),
    isDim: signal(false),
    isFalling: signal(false),
    added: signal(''),
    taken: signal(0),
    of: signal(0),
    charge: signal(null),
    asks: signal(1),
    isLit: signal(false),
    takes: signal(''),
    light: signal(''),
    fuel: signal(TUNING.fuelSteps),
    isReserve: signal(false),
    hull: signal(0),
    hullOf: signal(0),
    hits: signal(0),
    isFolded: signal(false),
    crossing: signal(null),
    prompt: signal(null),
    keys: signal(null),
    notices: signal([]),
    result: signal(null),
    resultKeys: signal({ again: '', next: '' }),
  };
  const root = document.createElement('div');
  root.className = 'ui-root race';
  mount.append(root);
  render(
    <>
      <Flight shows={shows} />
      <Result result={shows.result} keys={shows.resultKeys} actions={actions} />
    </>,
    root,
  );

  // A key held since the flight must not press what the result has just chosen.
  const pressed = new Set<string>();
  let openedAt = 0;
  const isFresh = (): boolean => performance.now() - openedAt < TUNING.freshMs;
  const onKey = (e: KeyboardEvent) => {
    if (!shows.result.value) return;
    const isPress = e.key === ' ' || e.key === 'Enter';
    if (isPress && isFresh()) {
      // It was meant for the ship. Its release must not press the button either.
      e.preventDefault();
      return;
    }
    if (e.type === 'keyup') {
      if (isPress && !pressed.delete(e.key)) e.preventDefault();
      return;
    }
    if (isPress && e.repeat) e.preventDefault();
    else if (isPress) pressed.add(e.key);
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    display.move(step);
  };
  root.addEventListener('keydown', onKey);
  root.addEventListener('keyup', onKey);

  let nextId = 0;
  let lastPrompt = 'null';
  let added = 0;
  let addedUntil = 0;
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const clear = () => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    shows.notices.value = [];
  };
  const drop = (id: number) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    shows.notices.value = shows.notices.value.filter((n) => n.id !== id);
  };

  const display: RaceDisplay = {
    update(data) {
      const { rings, charge } = data;
      shows.isRace.value = rings !== null;
      shows.speed.value = String(Math.round(data.speed / TUNING.speedStep) * TUNING.speedStep);
      const arrival = data.crossing?.arrival;
      const flown = clockText(data.seconds ?? 0);
      shows.clock.value = arrival === undefined ? flown : clockText(arrival);
      shows.flown.value = arrival === undefined ? '' : flown;
      shows.isFalling.value = arrival !== undefined && (data.crossing?.rate ?? 0) > 1;
      shows.isDim.value = arrival !== undefined && data.crossing?.seconds === null;
      const cost = (data.added ?? 0) - added;
      added += cost;
      // By the clock beside it, so that a pause or a slow computer does not swallow it.
      const seconds = data.seconds ?? 0;
      if (cost > 0) {
        shows.added.value = addedText(cost);
        addedUntil = seconds + TUNING.addedFor;
      } else if (cost < 0 || seconds >= addedUntil) shows.added.value = '';
      shows.taken.value = rings?.taken ?? 0;
      shows.of.value = rings?.of ?? 0;
      // Rounded down, so that it reaches the mark only when the gate is open.
      const { chargeSteps } = TUNING;
      shows.charge.value = charge
        ? Math.floor(charge.level * chargeSteps + 1e-6) / chargeSteps
        : null;
      // The arrival says more than the crossing alone.
      const crossing = data.crossing && arrival === undefined ? crossingText(data.crossing) : null;
      if (crossing?.key !== shows.crossing.value?.key) shows.crossing.value = crossing;
      shows.asks.value = charge?.asks ?? 1;
      shows.isFolded.value = charge?.isFolded ?? false;
      shows.isLit.value = (charge?.light ?? 0) > 0;
      shows.takes.value = takesText(charge?.takes ?? 0);
      shows.light.value = percent(data.lightShare);
      shows.fuel.value = Math.ceil(Math.max(0, Math.min(1, data.fuel)) * TUNING.fuelSteps);
      shows.isReserve.value = data.isReserve;
      shows.hull.value = data.hull;
      shows.hullOf.value = data.hullOf;
      shows.hits.value = data.hits;
    },
    notice(notice) {
      // The same news again takes the place of the old one.
      for (const old of shows.notices.value) if (old.notice.kind === notice.kind) drop(old.id);
      const all = shows.notices.value;
      for (const old of all.slice(0, Math.max(0, all.length + 1 - TUNING.notices))) drop(old.id);
      const id = nextId++;
      shows.notices.value = [...shows.notices.value, { id, notice }];
      const own = notice.kind === 'note' ? notice.seconds : undefined;
      timers.set(
        id,
        setTimeout(() => drop(id), own === undefined ? TUNING.noticeMs : own * 1000),
      );
    },
    prompt(prompt) {
      const now = JSON.stringify(prompt);
      if (now === lastPrompt) return;
      lastPrompt = now;
      shows.prompt.value = prompt;
    },
    keys(rows) {
      shows.keys.value = rows;
    },
    result(result, keys = { again: '', next: '' }) {
      clear();
      pressed.clear();
      if (result && !shows.result.value) openedAt = performance.now();
      shows.resultKeys.value = keys;
      shows.result.value = result;
    },
    move(step) {
      const buttons = [...root.querySelectorAll<HTMLElement>('.race-result button')];
      const at = buttons.indexOf(document.activeElement as HTMLElement);
      buttons[at < 0 ? 0 : (at + step + buttons.length) % buttons.length]?.focus();
    },
    press() {
      const chosen = document.activeElement;
      if (chosen instanceof HTMLElement && root.contains(chosen)) chosen.click();
    },
    show(isUp) {
      shows.isUp.value = isUp;
    },
    dispose() {
      clear();
      render(null, root);
      root.remove();
    },
  };
  return display;
}
