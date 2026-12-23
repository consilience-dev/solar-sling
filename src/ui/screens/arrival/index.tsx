import './arrival.css';
import { useSignal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { ARCHETYPE_NAMES } from '@/content';
import { DEFAULT_BALANCE, type SystemSpec } from '@/contracts';
import { Screen } from '../../components/controls';
import { useStore } from '../../context';
import { useDevice, useNames } from '../../tutorial/device';
import { CHART, defaultLane, layOut, nameTags } from './chart';
import { Drawing } from './drawing';
import { TEXT } from './text';

const TUNING = {
  /** Where "ways out" is lettered, measured from its arrow in drawing units. */
  wayOutGap: 22,
  wayOutRise: 10,
};

const across = (x: number) => `${((x + CHART.half) / (2 * CHART.half)) * 100}%`;
const down = (y: number) => `${((y - CHART.top) / CHART.height) * 100}%`;

function Sheet({ system }: { system: SystemSpec }) {
  const { actions, data, mode } = useStore();
  const { startW } = DEFAULT_BALANCE.run;
  const w = data.value.run?.w ?? startW;
  const { chart, tags } = useMemo(() => {
    const laidOut = layOut(system, w);
    return { chart: laidOut, tags: nameTags(laidOut, system) };
  }, [system, w]);
  const first = defaultLane(chart);
  const lit = useSignal(first);
  const lane = chart.lanes.find((l) => l.index === lit.value);
  const danger = lane?.isRisky ? TEXT.risky : lane?.isSwept ? TEXT.rays : null;
  // Named once, beside the rightmost arrow.
  const wayOut = chart.exits.reduce<(typeof chart.exits)[number] | null>(
    (best, e) => (best && best.x >= e.x ? best : e),
    null,
  );
  const device = useDevice();
  const keys = useNames(device).of('anchor').join(' or ');
  const hold = device === 'touch' ? TEXT.firstTouch : TEXT.first.replace('{keys}', keys);
  const isFirst = data.value.run?.layer === 0;
  const job = mode.value === 'finale' ? TEXT.finale : isFirst ? hold : TEXT.other;
  return (
    <Screen label={`${TEXT.title} ${system.name}`} class="arrival" dim modal>
      <div class="arrival-sheet">
        <header class="arrival-head">
          <h2>
            <small>{TEXT.title}</small> {system.name}
          </h2>
          <p>{ARCHETYPE_NAMES[system.archetype]}</p>
        </header>
        <div class="arrival-chart">
          <Drawing chart={chart} lit={lit.value} />
          {wayOut && (
            <span
              class="arrival-name arrival-name--start"
              style={{
                left: across(wayOut.x + TUNING.wayOutGap),
                top: down(wayOut.y - TUNING.wayOutRise),
              }}
            >
              {TEXT.waysOut}
            </span>
          )}
          {tags.map(({ index, text, x, y, align }) => (
            <span
              key={index}
              class={`arrival-name arrival-name--${align}`}
              style={{ left: across(x), top: down(y) }}
            >
              {text}
            </span>
          ))}
        </div>
        <p class={`arrival-note ${danger ? 'is-risky' : ''}`}>{danger ?? job}</p>
        <div class="arrival-stubs">
          {chart.lanes.map(({ index, label, isRisky, isSwept }) => {
            const light = () => {
              lit.value = index;
            };
            return (
              <button
                key={index}
                type="button"
                class={index === lit.value ? 'is-lit' : ''}
                data-autofocus={index === first ? '' : undefined}
                onFocus={light}
                onPointerEnter={light}
                onClick={() => actions.chooseLane(index)}
              >
                {TEXT.lanes[label]}
                {(isRisky || isSwept) && <small>{isRisky ? TEXT.hot : TEXT.swept}</small>}
              </button>
            );
          })}
        </div>
      </div>
    </Screen>
  );
}

/** The navigator's chart, shown while the game waits for a lane into the next system. */
export function ArrivalScreen() {
  const { choosingLane, data } = useStore();
  const system = data.value.nextSystem;
  if (!choosingLane?.value || !system) return null;
  return <Sheet key={system.nodeId} system={system} />;
}
