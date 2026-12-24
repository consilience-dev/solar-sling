import { type Signal, useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { RaceActions, ResultData, ResultKeys, Rival, SystemResult } from './model';
import {
  bestText,
  chargeText,
  clockText,
  gapText,
  gapTone,
  headline,
  hitsText,
  lightRange,
  parText,
  partsText,
  returnsText,
  rivalNote,
  titleOf,
} from './text';

const COPY = { idle: 'Copy the numbers', done: 'Copied', failed: 'Select the line and copy it' };

/** The flight in numbers, for a pilot who wants to pass it on. */
function Copy({ report }: { report: string }) {
  const state = useSignal<keyof typeof COPY>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report);
      state.value = 'done';
    } catch {
      state.value = 'failed';
    }
  };
  return (
    <>
      <button type="button" class="race-copy" onClick={copy}>
        {COPY[state.value]}
      </button>
      {state.value === 'failed' && (
        <p class="race-report" data-interactive="">
          {report}
        </p>
      )}
    </>
  );
}

const Row = ({ rival, watch }: { rival: Rival; watch: () => void }) => (
  <tr>
    <th scope="row">
      <span class="race-dot" style={{ background: rival.color }} />
      {rival.name}
    </th>
    <td class="race-note">{rivalNote(rival)}</td>
    <td>{clockText(rival.seconds)}</td>
    <td class={gapTone(rival.gap)}>{gapText(rival.gap)}</td>
    <td>
      {rival.canWatch && (
        <button type="button" class="race-watch" aria-label={`Watch ${rival.name}`} onClick={watch}>
          Watch
        </button>
      )}
    </td>
  </tr>
);

const Splits = ({ splits }: Pick<SystemResult, 'splits'>) => (
  <ol class="race-splits">
    {splits.map(({ name, seconds, gap }) => (
      <li key={name}>
        <small>{name}</small> {clockText(seconds)}
        {gap !== null && <span class={gapTone(gap)}> {gapText(gap)}</span>}
      </li>
    ))}
  </ol>
);

const Key = ({ name }: { name: string }) => (name ? <kbd>{name}</kbd> : null);

function Card({
  result,
  keys,
  actions,
}: {
  result: ResultData;
  keys: ResultKeys;
  actions: RaceActions;
}) {
  const again = useRef<HTMLButtonElement>(null);
  // Fly again is chosen whenever a result opens, so one press starts the next flight.
  useLayoutEffect(() => again.current?.focus({ preventScroll: true }), []);
  const { outcome, medal, rivals, system } = result;
  const isFull = outcome === 'arrived' && result.rings.taken >= result.rings.of;
  const best = bestText(result);
  // Rings bring the ship nearer to the speed of light. In a system there are none, and the charge says what it won.
  const facts = system ? [] : lightRange(result.start, result.end);
  // Where a ship cannot be wrecked the title has the hits.
  if (!result.isSafe) facts.push(hitsText(result.hits));
  if (result.returns) facts.push(returnsText(result.returns));
  const par = parText(result);
  return (
    <div
      class="race-result race-plate"
      role="dialog"
      aria-modal="true"
      aria-label={titleOf(result)}
      data-interactive=""
    >
      <div class="race-scroll">
        <header class="race-head">
          <div>
            <h2>{titleOf(result)}</h2>
            <p class="race-time">
              {clockText(result.seconds)}
              <small>s</small>
            </p>
          </div>
          {system ? (
            <p class="race-stamp">
              {partsText(result, system.gate)}
              <small>charge {chargeText(system.charge)}</small>
            </p>
          ) : (
            <p class={`race-stamp ${isFull ? '' : 'is-short'}`}>
              {result.rings.taken} of {result.rings.of} rings
              <small>{isFull ? 'full time' : 'not a full time'}</small>
            </p>
          )}
          {medal && (
            <p class={`race-medal is-${medal.tone}`}>
              <i aria-hidden="true">★</i>
              {medal.name}
            </p>
          )}
        </header>
        <p class="race-headline">{headline(result)}</p>
        {par && <p>{par}</p>}
        {best && <p>{best}</p>}
        {rivals.length > 0 && (
          <table class="race-rivals">
            <tbody>
              {rivals.map((rival) => (
                <Row key={rival.id} rival={rival} watch={() => actions.watch(rival.id)} />
              ))}
            </tbody>
          </table>
        )}
        {system && <Splits splits={system.splits} />}
        <p class="race-facts">
          {facts.map((fact) => (
            <span key={fact}>{fact}</span>
          ))}
        </p>
        {result.tip && <p class="race-tip">{result.tip}</p>}
      </div>
      <footer class="race-buttons">
        <button ref={again} type="button" class="ui-btn ui-btn--primary" onClick={actions.again}>
          Fly again <Key name={keys.again} />
        </button>
        <button type="button" class="ui-btn" onClick={actions.next}>
          Next track <Key name={keys.next} />
        </button>
        {result.report && <Copy report={result.report} />}
      </footer>
    </div>
  );
}

export const Result = ({
  result,
  keys,
  actions,
}: {
  result: Signal<ResultData | null>;
  keys: Signal<ResultKeys>;
  actions: RaceActions;
}) =>
  result.value && (
    <div class="race-over">
      <Card result={result.value} keys={keys.value} actions={actions} />
    </div>
  );
