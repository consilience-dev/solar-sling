import '../../tokens.css';
import '../../base.css';
import '../race.css';
import './crossing.css';
import { type Signal, signal } from '@preact/signals';
import { render } from 'preact';
import { Digits } from '../digits';
import type { CrossingNow, CrossingPlan, Racer } from './model';
import {
  type Change,
  computerLine,
  oneDecimal,
  orderBy,
  outsideText,
  SECTIONS,
  secondsAboard,
  yearsOutside,
} from './text';

export type * from './model';

const TUNING = {
  /** A line of the computer stays up so long, s on the ship's clock. */
  line: 2,
  /** One at the gate or at the arrival, which is longer and says more. */
  longLine: 3,
  /** Any other line stands so long before the next may take its place, s. */
  read: 0.9,
  /** Every so many levels the ladder has a number. */
  numbered: 5,
  /** Steps in a level that the filled part of the ladder moves in. */
  fillSteps: 20,
  /** Marks closer than this share of the ladder would cover each other's words. */
  near: 0.08,
  /** The boards stay up so long into the brake, to be read, s. */
  boards: 1.5,
  /** Height of a line on a board, em. */
  row: 1.5,
};

const LONG: ReadonlySet<Change> = new Set<Change>(['leaving', 'arriving', 'there']);

interface Shows {
  isUp: Signal<boolean>;
  isCard: Signal<boolean>;
  plan: Signal<CrossingPlan | null>;
  level: Signal<string>;
  /** The filled part of the ladder, in steps. */
  fill: Signal<number>;
  arrive: Signal<string>;
  outside: Signal<string>;
  clock: Signal<string>;
  /** The boards are up, and the second one has its own order by now. */
  hasBoards: Signal<boolean>;
  isSorted: Signal<boolean>;
  line: Signal<string>;
}

export interface CrossingDisplay {
  /** A crossing begins, for the first time or again. `isUnderway`: it is joined in the middle, and nobody saw it leave. */
  start(plan: CrossingPlan, isUnderway?: boolean): void;
  /**
   * Call it on every frame with the time since the last one, s, by which the computer's lines come and go. It touches
   * the page only where a shown value has changed.
   */
  update(now: Readonly<CrossingNow>, dt?: number): void;
  /** The computer has a line up or waiting. After the arrival the timeline should wait for it. */
  isTalking(): boolean;
  /** Puts up the timeline of the crossing, or takes it away. The readouts are out of sight meanwhile. */
  card(isUp: boolean): void;
  /** Hides everything, for the choices before a crossing. */
  show(isUp: boolean): void;
  dispose(): void;
}

const heightOf = ({ topLevel, fullLevel, ghost }: CrossingPlan): number =>
  Math.ceil(Math.max(topLevel, fullLevel, ghost?.topLevel ?? 0));
const at = (level: number, height: number) => ({ bottom: `${(100 * level) / height}%` });

/** Which way the ghost's words step aside, when its mark is as good as on the pilot's own. */
const sideOf = (above: number, height: number): string => {
  if (Math.abs(above) > height * TUNING.near) return '';
  return above < 0 ? 'is-under' : 'is-over';
};

const Fill = ({ fill, height }: { fill: Signal<number>; height: number }) => (
  <i
    class="crossing-fill"
    style={{ transform: `scaleY(${fill.value / (height * TUNING.fillSteps)})` }}
  />
);

/** Whole levels up to what a full burn would reach, with the marks of this charge and of a ghost. */
const Ladder = ({ plan, fill }: { plan: CrossingPlan; fill: Signal<number> }) => {
  const height = heightOf(plan);
  const { topLevel, ghost } = plan;
  return (
    <div class="crossing-ladder" aria-hidden="true">
      <div class="crossing-scale">
        {Array.from({ length: height + 1 }, (_, level) => {
          const isNumbered = level % TUNING.numbered === 0;
          return (
            <span key={level} class={isNumbered ? 'is-numbered' : ''} style={at(level, height)}>
              {isNumbered && level}
            </span>
          );
        })}
      </div>
      <div class="crossing-well">
        <Fill fill={fill} height={height} />
      </div>
      <div class="crossing-marks">
        <span class="crossing-top" style={at(topLevel, height)}>
          top {oneDecimal(topLevel)}
        </span>
        {ghost && (
          <span
            class={`crossing-ghost ${sideOf(ghost.topLevel - topLevel, height)}`}
            style={{ ...at(ghost.topLevel, height), color: ghost.color }}
          >
            <b>
              {ghost.isOwn ? '' : 'ghost: '}
              {ghost.name} {oneDecimal(ghost.topLevel)}
            </b>
          </span>
        )}
      </div>
    </div>
  );
};

/** `places` is where each line stands now. The lines keep their place in the page, so that they can be seen to move. */
const Board = ({
  title,
  racers,
  places,
  clock,
}: {
  title: string;
  racers: readonly Racer[];
  places: readonly Racer[];
  clock: 'gate' | 'arrival';
}) => (
  <div class="crossing-board">
    <h3 class="race-label">{title}</h3>
    <ol style={{ height: `${racers.length * TUNING.row}em` }}>
      {racers.map((racer) => {
        const place = places.indexOf(racer);
        return (
          <li
            key={racer.name}
            class={racer.isYou ? 'is-you' : ''}
            style={{ transform: `translateY(${place * TUNING.row}em)` }}
          >
            <i>{place + 1}</i>
            <b>{racer.name}</b>
            <span>{oneDecimal(racer[clock])}</span>
          </li>
        );
      })}
    </ol>
  </div>
);

/** Who came to the gate first, and who will have aged least. The second board starts as the first and then changes. */
const Boards = ({ racers, isSorted }: { racers: readonly Racer[]; isSorted: Signal<boolean> }) => {
  const byGate = orderBy(racers, 'gate');
  const byShip = isSorted.value ? orderBy(racers, 'arrival') : byGate;
  return (
    <section class="crossing-boards race-plate" aria-label="The race">
      <Board title="to the gate, s" racers={byGate} places={byGate} clock="gate" />
      <Board title="ship's clock, s" racers={byGate} places={byShip} clock="arrival" />
    </section>
  );
};

const Readouts = ({ shows, plan }: { shows: Shows; plan: CrossingPlan }) => (
  <div class="race-flight">
    <p class="race-arrive race-plate">
      <span>Arrive in</span>
      <Digits text={shows.arrive} />
      <span>s</span>
    </p>
    <div class="race-top race-plate crossing-outside">
      <span class="race-label">time passed outside</span>
      <b>{shows.outside}</b>
      <span class="race-label">ship's clock</span>
      <b>{shows.clock}</b>
    </div>
    {shows.hasBoards.value && plan.racers && (
      <Boards racers={plan.racers} isSorted={shows.isSorted} />
    )}
    <div class="race-ship race-plate crossing-ship">
      <Ladder plan={plan} fill={shows.fill} />
      <div class="race-speed">
        <span class="race-label">speed level</span>
        <Digits text={shows.level} />
      </div>
    </div>
  </div>
);

/** One bar cut into its parts by the ship's clock, with both clocks under each. */
const Card = ({ plan }: { plan: CrossingPlan }) => {
  const parts = SECTIONS.map(([id, name]) => ({ id, name, ...plan.sections[id] })).filter(
    ({ seconds }) => Number(seconds.toFixed(1)) > 0,
  );
  return (
    <section class="race-over crossing-over" aria-label="The crossing">
      <div class="race-result race-plate crossing-card">
        <header>
          <p>
            <span class="race-label">aboard</span>
            <b>{oneDecimal(secondsAboard(plan))} s</b>
          </p>
          <p>
            <span class="race-label">outside</span>
            <b>{outsideText(yearsOutside(plan))}</b>
          </p>
          <p>
            <span class="race-label">top speed</span>
            <b>level {oneDecimal(plan.topLevel)}</b>
          </p>
        </header>
        <div class="crossing-bar" aria-hidden="true">
          {parts.map(({ id, seconds }) => (
            <i key={id} class={`is-${id}`} style={{ flexGrow: seconds }} />
          ))}
        </div>
        <ol class="crossing-parts">
          {parts.map(({ id, name, seconds, years }) => (
            <li key={id} class={`is-${id}`}>
              <b>{name}</b>
              <span>{oneDecimal(seconds)} s aboard</span>
              <small>{outsideText(years)} outside</small>
            </li>
          ))}
        </ol>
        {plan.withTwice !== null && (
          <p class="race-tip">With twice the charge: {oneDecimal(plan.withTwice)} s</p>
        )}
      </div>
    </section>
  );
};

const Line = ({ line }: { line: Signal<string> }) => (
  <p class="race-prompt crossing-line" role="status">
    {line.value && <span class="race-plate">{line.value}</span>}
  </p>
);

const Crossing = ({ shows }: { shows: Shows }) => {
  const plan = shows.plan.value;
  if (!shows.isUp.value || !plan) return null;
  return (
    <>
      {shows.isCard.value ? <Card plan={plan} /> : <Readouts shows={shows} plan={plan} />}
      <Line line={shows.line} />
    </>
  );
};

/**
 * The display of a crossing between two stars. It holds no sums: the page hands it a plan and then the moment, and
 * it words and draws them. `mount` should cover the picture. Nothing here takes the pointer.
 */
export function createCrossingDisplay(mount: HTMLElement): CrossingDisplay {
  const shows: Shows = {
    isUp: signal(true),
    isCard: signal(false),
    plan: signal(null),
    level: signal('0.0'),
    fill: signal(0),
    arrive: signal('0.0'),
    outside: signal(''),
    clock: signal(''),
    hasBoards: signal(false),
    isSorted: signal(false),
    line: signal(''),
  };
  const root = document.createElement('div');
  root.className = 'ui-root race crossing';
  mount.append(root);
  render(<Crossing shows={shows} />, root);

  let last: Pick<CrossingNow, 'part' | 'isTurning'> = { part: 'burn', isTurning: false };
  /** The line that is up, how long it has been, and those that wait for it to be read. */
  let said: Change | null = null;
  let upFor = 0;
  let waiting: Change[] = [];
  /** How long the ship has braked, s. */
  let braked = 0;
  const say = (change: Change | null) => {
    const { value: plan } = shows.plan;
    said = change;
    upFor = 0;
    shows.line.value = change && plan ? computerLine(change, plan) : '';
  };
  /** A line may take the place of one that has been read. At the gate and at the arrival each stands its full time. */
  const isRead = () => !said || upFor >= (LONG.has(said) ? TUNING.longLine : TUNING.read);
  const talk = (dt: number) => {
    upFor += dt;
    if (waiting.length > 0) {
      if (isRead()) say(waiting.shift()!);
    } else if (said && upFor >= (LONG.has(said) ? TUNING.longLine : TUNING.line)) say(null);
  };
  const tell = ({ part, isTurning }: Readonly<CrossingNow>) => {
    if (part !== last.part) {
      // What was not said by now is over.
      if (part === 'coast') waiting = ['coasting'];
      else if (part === 'brake') waiting = ['braking'];
      else if (part === 'arrived')
        waiting = shows.plan.value?.isLast ? ['arriving'] : ['arriving', 'there'];
    }
    // In a short coast the line before it is still being read, and "Braking" follows at once.
    if (part === 'coast' && isTurning && !last.isTurning && waiting.length === 0 && isRead())
      waiting = ['turning'];
    last = { part, isTurning };
  };

  return {
    start(plan, isUnderway = false) {
      last = { part: 'burn', isTurning: false };
      shows.isCard.value = false;
      shows.plan.value = plan;
      waiting = [];
      braked = 0;
      shows.hasBoards.value = shows.isSorted.value = false;
      say(isUnderway ? null : 'leaving');
    },
    update(now, dt = 0) {
      shows.level.value = oneDecimal(now.level);
      shows.fill.value = Math.round(now.level * TUNING.fillSteps);
      shows.arrive.value = oneDecimal(Math.max(0, now.secondsLeft));
      shows.outside.value = outsideText(now.yearsOutside);
      shows.clock.value = `${oneDecimal(now.clock)} s`;
      if (now.part === 'brake') braked += dt;
      shows.hasBoards.value =
        now.part === 'coast' || (now.part === 'brake' && braked < TUNING.boards);
      if (now.isTurning || now.part === 'brake') shows.isSorted.value = true;
      if (now.part !== last.part || now.isTurning !== last.isTurning) tell(now);
      talk(dt);
    },
    isTalking: () => said !== null || waiting.length > 0,
    card(isUp) {
      shows.isCard.value = isUp;
    },
    show(isUp) {
      shows.isUp.value = isUp;
    },
    dispose() {
      render(null, root);
      root.remove();
    },
  };
}
