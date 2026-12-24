import '../../tokens.css';
import '../../base.css';
import '../race.css';
import './timeline.css';
import { type Signal, signal } from '@preact/signals';
import { render } from 'preact';
import { oneDecimal } from '../crossing/text';
import type { Doing, RunPart, RunTimeline, Stretch } from './model';
import {
  calledName,
  differenceText,
  finishText,
  secondsOf,
  toneOf,
  verdict,
  whereText,
  wholeRun,
} from './text';

export type * from './model';

const DOINGS: ReadonlyArray<readonly [Doing, string]> = [
  ['fly', 'flying'],
  ['burn', 'burn'],
  ['coast', 'coast'],
  ['brake', 'brake'],
];

export interface TimelineDisplay {
  /** Puts up the timeline of a run, or takes it away with null. */
  show(run: RunTimeline | null): void;
  dispose(): void;
}

/** One run as a bar. All bars have one scale, so a longer run is a longer bar. */
const Bar = ({
  name,
  stretches,
  longest,
}: {
  name: string;
  stretches: readonly Stretch[];
  longest: number;
}) => (
  <div class="timeline-run">
    <span>{name}</span>
    <div class="timeline-bar" aria-hidden="true">
      {stretches.map(({ doing, seconds }, i) => (
        <i key={i} class={`is-${doing}`} style={{ width: `${(100 * seconds) / longest}%` }} />
      ))}
    </div>
    <b>{oneDecimal(secondsOf(stretches))} s</b>
  </div>
);

const Cell = ({ time, difference }: { time: string; difference: number | undefined }) => (
  <td>
    <b>{time}</b>
    {difference !== undefined && (
      <small class={toneOf(difference)}>{differenceText(difference)}</small>
    )}
  </td>
);

const Row = ({ part }: { part: RunPart }) => (
  <tr>
    <th scope="row">
      {part.name}
      <small>{part.note}</small>
    </th>
    <Cell time={`${oneDecimal(secondsOf(part.stretches))} s`} difference={part.difference?.ship} />
    <Cell time={finishText(part.finish)} difference={part.difference?.finish} />
  </tr>
);

const Card = ({ run }: { run: RunTimeline }) => {
  const { parts, against, tip, uncounted } = run;
  const whole = wholeRun(parts);
  const stretches = parts.flatMap((part) => part.stretches);
  const longest = Math.max(whole.seconds, against ? secondsOf(against.stretches) : 0);
  const where = against && whereText(parts);
  return (
    <section class="race-over timeline-over" aria-label="The run">
      <div class="race-result race-plate" data-interactive="">
        <div class="race-scroll">
          <header class="race-head">
            <p class="race-time">
              {oneDecimal(whole.seconds)}
              <small>s for the whole run, aboard</small>
            </p>
          </header>
          {against && <p class="race-headline">{verdict(whole.difference, calledName(against))}</p>}
          {where && <p>{where}</p>}
          {uncounted && <p>{uncounted}</p>}
          <div class="timeline-bars">
            <Bar name="This run" stretches={stretches} longest={longest} />
            {against && <Bar name={against.name} stretches={against.stretches} longest={longest} />}
            <p class="timeline-key">
              {DOINGS.map(([doing, name]) => (
                <span key={doing}>
                  <i class={`is-${doing}`} />
                  {name}
                </span>
              ))}
            </p>
          </div>
          <table class="timeline-table">
            <thead>
              <tr>
                <td />
                <th scope="col">Ship's clock</th>
                <th scope="col">Finish line's clock</th>
              </tr>
            </thead>
            <tbody>
              {parts.map((part, i) => (
                <Row key={i} part={part} />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Whole run</th>
                <Cell
                  time={`${oneDecimal(whole.seconds)} s`}
                  difference={against ? whole.difference.ship : undefined}
                />
                <Cell
                  time={finishText(whole.finish)}
                  difference={against ? whole.difference.finish : undefined}
                />
              </tr>
            </tfoot>
          </table>
          {tip && <p class="race-tip">{tip}</p>}
        </div>
      </div>
    </section>
  );
};

const Timeline = ({ run }: { run: Signal<RunTimeline | null> }) =>
  run.value && <Card run={run.value} />;

/** The result of a run through the stars: where its time went, on both clocks, and against another run. */
export function createTimeline(mount: HTMLElement): TimelineDisplay {
  const run = signal<RunTimeline | null>(null);
  const root = document.createElement('div');
  root.className = 'ui-root race';
  mount.append(root);
  render(<Timeline run={run} />, root);
  return {
    show(next) {
      run.value = next;
    },
    dispose() {
      render(null, root);
      root.remove();
    },
  };
}
