import './ending.css';
import { useSignal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { CREW, DIFFICULTIES, ENDINGS, fill, RUN_LENGTHS, UI } from '@/content';
import { DEFAULT_BALANCE, type GalaxyMap, type RunState } from '@/contracts';
import { cosh, tanh } from '@/core';
import { Button, Panel, Screen } from '../../components/controls';
import { MEDAL_NAMES, type Medal, MedalStar, StageStars } from '../../components/medal';
import { useStore } from '../../context';
import { formatBeta, formatDw, formatGamma, formatInt, formatLy, formatStock } from '../../format';
import { Backdrop } from '../../paint/backdrop';
import type { TripLength } from '../../store';
import { isShortRun } from '../map/route';
import { lessonOf } from './lesson';
import { type Ending, paintEnding, paletteOf } from './scenes';
import { scoreLines } from './score';
import { shareText } from './share';
import { bests, isTowed, missesSpicyPaint, type Seat, seat, type Table, tally } from './state';
import { ARRIVAL, TABLES, TEXT, TOWED } from './text';

export { type Bests, bests, type Seat, seat, type Table, type Tally, tally } from './state';

const TUNING = {
  /** Presses this soon after the screen appears were meant for the ship. */
  armMs: 400,
  countUpMs: 1100,
  sceneWidth: 960,
  sceneHeight: 540,
};

/** The accessible name the interface shell announces. */
const LABEL = 'Run over';

const isStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Counts up to a number inside the space of the final one, so nothing around it moves. */
function CountUp({ value }: { value: number }) {
  const shown = useSignal(isStill() ? value : 0);
  useEffect(() => {
    if (isStill()) {
      shown.value = value;
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, now - start) / TUNING.countUpMs);
      shown.value = Math.round(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, shown]);
  const final = formatInt(value);
  return (
    <span class="count">
      <span class="count-final">{final}</span>
      <span class="count-now" aria-hidden="true">
        {formatInt(shown.value)}
      </span>
    </span>
  );
}

function Scene({ ending, table }: { ending: Ending; table: Table }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (ref.current) paintEnding(ref.current, ending, table);
  }, [ending, table]);
  return (
    <span class="ending-scene" aria-hidden="true">
      <canvas ref={ref} width={TUNING.sceneWidth} height={TUNING.sceneHeight} />
    </span>
  );
}

function Row({
  label,
  note,
  strong = false,
  fold,
  children,
}: {
  label: string;
  note?: string | null;
  strong?: boolean;
  /** `small` rows give way to the one `sum` row on short screens. */
  fold?: 'small' | 'sum';
  children: ComponentChildren;
}) {
  return (
    <div class="receipt-row" data-strong={strong ? '' : undefined} data-fold={fold}>
      <dt>
        {label}
        {note && <small>{note}</small>}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Which table the stars bought, and how far away the next one was. */
function TableCard({ table, stars, onOffer, towed }: Seat & { towed: boolean }) {
  const [, booth, chef] = DEFAULT_BALANCE.medals.tableFractions;
  const goal = { counter: booth, booth: chef, chef: null }[table];
  // More stars would not have changed the seat of a towed crew.
  const missing = goal === null || towed ? 0 : Math.ceil(goal * onOffer) - stars;
  return (
    <div class="ending-table" data-table={table}>
      <h3>{TABLES[table].name}</h3>
      <p class="ending-stars ui-num">
        <MedalStar />
        <b>{fill(TEXT.stars, { n: stars, total: onOffer })}</b>
        {missing > 0 && (
          <small>
            {fill(table === 'counter' ? TEXT.nextBooth : TEXT.nextChef, { n: missing })}
          </small>
        )}
      </p>
      {!towed && (
        <div class="ending-meter" aria-hidden="true">
          <i style={{ width: `${Math.min(100, (stars / onOffer) * 100)}%` }} />
          {[booth, chef].map((at) => (
            <s key={at} style={{ left: `${at * 100}%` }} />
          ))}
        </div>
      )}
      <p data-flavour={towed ? undefined : ''}>{towed ? TOWED.table : TABLES[table].note}</p>
    </div>
  );
}

/** How many of each medal the run won, best first. */
function Medals({ run }: { run: RunState }) {
  // The stars for docking at the diner are not a medal.
  const systems = run.history.filter((s) => s.archetype !== 'sgrA');
  const won = ([3, 2, 1] as const)
    .map((medal: Medal) => ({ medal, n: systems.filter((s) => s.medal === medal).length }))
    .filter(({ n }) => n > 0);
  if (won.length === 0) return null;
  return (
    <Row label={TEXT.medals}>
      <span class="receipt-medals">
        {won.map(({ medal, n }) => (
          <span key={medal}>
            <StageStars medal={medal} />
            <span class="ui-sr">{MEDAL_NAMES[medal]}</span>×{n}
          </span>
        ))}
      </span>
    </Row>
  );
}

/** The bill for the trip: speed, both clocks, and the score line by line. */
function Receipt({ run, map }: { run: RunState; map: GalaxyMap | null }) {
  const { config } = run;
  const isWon = run.status === 'won';
  const score = Math.round(run.score);
  const lines = scoreLines(run, map, tally.value, DEFAULT_BALANCE);
  const small = lines.filter((line) => line.isSmall);
  const best = config.daily ? bests.value.daily : bests.value.score;
  const isBest = score > 0 && (best === null || score > best);
  const bestSling = Math.max(0, ...run.history.map((stage) => stage.bestSling));
  return (
    <section class="receipt ui-num" data-interactive>
      <header>
        <h3>{isWon ? TEXT.shop : TEXT.bill}</h3>
        <p>{isWon ? TEXT.shopNote : TEXT.billNote}</p>
        <p>
          {config.daily
            ? fill(TEXT.daily, { date: config.daily })
            : `${RUN_LENGTHS[tripOf(run, map)].name}, ${DIFFICULTIES[config.difficulty].name}`}
          <br />
          {fill(TEXT.seed, { seed: config.seed })}
        </p>
      </header>
      <dl>
        <Row label={UI.ending.shipYears}>{formatInt(run.shipYears)}</Row>
        <Row label={UI.ending.galaxyYears}>{formatInt(run.galaxyYears)}</Row>
        <Row
          label={UI.ending.topSpeed}
          note={fill(TEXT.gamma, { gamma: formatGamma(cosh(run.maxW)) })}
        >
          {formatBeta(tanh(run.maxW))} c
        </Row>
        <Row label={UI.ending.bestSling}>{formatDw(bestSling)}</Row>
        <Row label={UI.ending.systems}>{new Set(run.history.map((s) => s.nodeId)).size}</Row>
        <Medals run={run} />
        {run.stars !== undefined && <Row label={TEXT.starsEarned}>{formatInt(run.stars)}</Row>}
        {!isWon && run.status !== 'starved' && (
          <Row label={UI.ending.snacksLeft}>{formatStock(run.res.snacks)}</Row>
        )}
      </dl>
      <dl class="receipt-score">
        {lines.map((line) => (
          <Row
            key={line.label}
            label={line.label}
            note={line.count}
            fold={line.isSmall ? 'small' : undefined}
          >
            {formatInt(line.points)}
          </Row>
        ))}
        {small.length > 0 && (
          <Row label={TEXT.lines.style} fold="sum">
            {formatInt(small.reduce((sum, line) => sum + line.points, 0))}
          </Row>
        )}
        <Row strong label={UI.ending.score}>
          <CountUp value={score} />
        </Row>
        {isBest ? (
          <p class="receipt-stamp">{TEXT.newBest}</p>
        ) : (
          best !== null && (
            <Row label={config.daily ? TEXT.dailyBest : TEXT.best}>{formatInt(best)}</Row>
          )
        )}
      </dl>
    </section>
  );
}

function Share({ run, trip }: { run: RunState; trip: TripLength }) {
  const state = useSignal<'idle' | 'done' | 'failed'>('idle');
  const text = shareText(run, trip);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      state.value = 'done';
    } catch {
      // Not allowed inside some frames. The text can still be copied by hand.
      state.value = 'failed';
    }
  };
  return (
    <>
      <Button onClick={copy}>
        <span aria-live="polite">{state.value === 'done' ? TEXT.shared : TEXT.share}</span>
      </Button>
      {state.value === 'failed' && (
        <label class="ending-copy">
          {TEXT.shareFailed}
          <textarea readOnly rows={4} value={text} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </>
  );
}

/** A short run is a snack run by its config. Only its map tells. */
const tripOf = ({ config }: RunState, map: GalaxyMap | null): TripLength =>
  config.length === 'snack' && map && isShortRun(map) ? 'short' : config.length;

/** Runs one of several actions, once, and not in the first moment. */
function useOnce() {
  const openedAt = useRef(performance.now());
  const isDone = useRef(false);
  return (action: () => void) => () => {
    if (isDone.current || performance.now() - openedAt.current < TUNING.armMs) return;
    isDone.current = true;
    action();
  };
}

/** How the trip ended: the meal or the mishap, the bill, and what to do next. */
export function EndingScreen() {
  const { actions, data } = useStore();
  const once = useOnce();
  const { run, map } = data.value;
  if (!run) {
    return (
      <Screen label={LABEL} dim>
        <Panel>
          <Button autofocus onClick={once(() => actions.backToTitle())}>
            {UI.ending.title}
          </Button>
        </Panel>
      </Screen>
    );
  }
  const { seed, difficulty, length, daily, reason } = run.config;
  const ending = run.status === 'active' ? 'abandoned' : run.status;
  const isWon = ending === 'won';
  const towed = isTowed(run);
  const towLine = TOWED.lines[Math.abs(seed) % TOWED.lines.length]!;
  const text = ENDINGS[ending];
  const summary = text.summaries[Math.abs(seed) % text.summaries.length];
  const trip = tripOf(run, map);
  const start = (again: boolean) =>
    once(() =>
      actions.startRun({
        seed: again && !daily ? seed : null,
        difficulty,
        // Whoever has found the Diner on the short way is ready for a longer one.
        length: again || !isWon ? trip : length,
        daily: again && daily !== null,
      }),
    );
  return (
    <Screen label={LABEL} class="ending">
      <Backdrop palette={paletteOf(ending)} seed={seed} />
      <div class="ending-page" data-ending={towed ? 'towed' : ending} data-interactive>
        <div class="ending-story">
          <Scene ending={towed ? 'towed' : ending} table={seat.value?.table ?? 'booth'} />
          <div class="ending-words">
            <h2 class="ui-heading">{towed ? TOWED.heading : text.heading}</h2>
            {isWon ? (
              <>
                {towed ? (
                  <p class="ending-quote">
                    <b>{CREW[towLine.speaker].name}</b> {towLine.text}
                  </p>
                ) : (
                  <ul class="ending-order">
                    {ARRIVAL[reason].map((line, i) => (
                      <li key={line} style={{ '--i': i }}>
                        {line}
                      </li>
                    ))}
                  </ul>
                )}
                {seat.value ? <TableCard {...seat.value} towed={towed} /> : <p>{summary}</p>}
                <p class="ending-time">
                  {fill(TEXT.dilation, {
                    ship: formatInt(run.shipYears),
                    galaxy: formatInt(run.galaxyYears),
                  })}{' '}
                  <b>{TEXT.held}</b>
                </p>
                {missesSpicyPaint.value && <p>{TEXT.spicyPaint}</p>}
              </>
            ) : (
              <>
                <p class="ending-far ui-num">
                  <b>{formatLy(run.distanceLy)}</b> {TEXT.toGo}
                </p>
                <p>{summary}</p>
                <div class="ending-lesson">
                  <h3>{TEXT.lesson}</h3>
                  <p>{lessonOf(run, map) ?? text.hint}</p>
                </div>
              </>
            )}
          </div>
          <div class="ending-actions">
            <Button variant="primary" autofocus onClick={start(false)}>
              {UI.ending.newRun}
            </Button>
            <Button onClick={start(true)}>{daily ? TEXT.retryDaily : UI.ending.sameSeed}</Button>
            <Share run={run} trip={trip} />
            <Button onClick={once(() => actions.backToTitle())}>{UI.ending.title}</Button>
          </div>
        </div>
        <Receipt run={run} map={map} />
      </div>
    </Screen>
  );
}
