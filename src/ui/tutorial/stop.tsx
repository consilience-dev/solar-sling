import './tags.css';
import { useCallback, useLayoutEffect, useState } from 'preact/hooks';
import { UI } from '@/content';
import { useStore, useUi } from '../context';
import { type Hole, type Size, Spotlight } from '../guide';
import { CONTROL_KEYS, SKIP_KEY, useDevice } from './device';
import type { Spot, Stop, TutorialStore } from './model';
import { speakerName } from './pictures';

const TUNING = {
  /** Air between a thing and the edge of the light on it, CSS pixels. */
  air: 10,
  round: 14,
};

const windowSize = (): Size => ({ w: window.innerWidth, h: window.innerHeight });

/** A wrapper without a size of its own is as large as what lies in it. */
function boxOf(el: Element | null) {
  if (!el) return null;
  const own = el.getBoundingClientRect();
  const boxes =
    own.width > 0 && own.height > 0
      ? [own]
      : [...el.querySelectorAll('*')].map((c) => c.getBoundingClientRect());
  const solid = boxes.filter((b) => b.width > 0 && b.height > 0);
  if (solid.length === 0) return null;
  const x = Math.min(...solid.map((b) => b.left));
  const y = Math.min(...solid.map((b) => b.top));
  const width = Math.max(...solid.map((b) => b.right)) - x;
  return { x, y, width, height: Math.max(...solid.map((b) => b.bottom)) - y };
}

/** The part of the screen that stays lit. */
function holeFor(stop: Stop, spot: Spot | null, view: Size): Hole | null {
  const { subject } = stop;
  const { air, round } = TUNING;
  if (subject?.kind === 'panel') {
    const box = boxOf(document.querySelector(`[data-point="${subject.name}"]`));
    if (!box) return null;
    const { x, y, width, height } = box;
    return { x: x - air, y: y - air, w: width + 2 * air, h: height + 2 * air, round };
  }
  if (!subject || !spot) return null;
  const r = spot.r * view.h + air;
  return { x: spot.x * view.w - r, y: spot.y * view.h - r, w: 2 * r, h: 2 * r, round: r };
}

const VERB: Partial<Record<Stop['until'], string>> = {
  anchor: 'Hold',
  letGo: 'Let go of',
  flightSteer: 'Steer with',
  steer: 'Steer with',
};

function StopCard({ stop, tutorial }: { stop: Stop; tutorial: TutorialStore }) {
  const { paused } = useStore();
  const { syncFocus } = useUi();
  const spot = tutorial.spot.value;
  const [view, setView] = useState(windowSize);
  const [hole, setHole] = useState<Hole | null>(null);
  const skip = useCallback(() => {
    if (!paused.peek()) tutorial.actions.next(true);
  }, [tutorial, paused]);
  const device = useDevice(skip);

  useLayoutEffect(() => {
    const resize = () => setView(windowSize());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useLayoutEffect(() => setHole(holeFor(stop, spot, view)), [stop, spot, view]);
  useLayoutEffect(syncFocus, [stop, syncFocus]);

  const { until } = stop;
  const control = until === 'letGo' ? 'anchor' : until;
  const keys = control === 'next' ? [] : CONTROL_KEYS[control][device];
  // A device without the control gets a button, so that nobody is ever stuck.
  const hasButton = keys.length === 0;
  return (
    <Spotlight
      speaker={stop.speaker}
      name={speakerName(stop.speaker)}
      text={stop.text}
      hole={hole}
      view={view}
      isDialog={hasButton}
      skip={
        // Out of the tab order: while flying, a focused button would swallow the anchor key.
        <button type="button" class="stop-skip" tabIndex={-1} onClick={skip}>
          Skip
          {SKIP_KEY.label[device] && <kbd>{SKIP_KEY.label[device]}</kbd>}
        </button>
      }
    >
      {hasButton ? (
        <button
          type="button"
          class="stop-next"
          data-autofocus=""
          onClick={() => tutorial.actions.next()}
        >
          {UI.common.continue}
        </button>
      ) : (
        <p class="stop-do">
          {VERB[until] ?? 'Press'}{' '}
          {keys.map((key, i) => (
            <span key={key}>
              {i > 0 && ' or '}
              <kbd>{key}</kbd>
            </span>
          ))}
        </p>
      )}
    </Spotlight>
  );
}

/** The game stands still, and somebody from the crew points at one thing. */
export function StopLayer() {
  const { tutorial } = useStore();
  const stop = tutorial?.stop.value;
  if (!tutorial || !stop) return null;
  return <StopCard key={stop.text} stop={stop} tutorial={tutorial} />;
}

/** One word beside each thing in the world that is still new. */
export function TagLayer() {
  const tags = useStore().tutorial?.tags.value ?? [];
  return (
    <div class="tags" aria-hidden="true">
      {tags.map(({ id, word, tone, x, y, r }) => (
        <span
          key={`${word}${id}`}
          class={`tag tag--${tone}`}
          style={{ left: `${x * 100}%`, top: `${(y - r) * 100}%` }}
        >
          {word}
        </span>
      ))}
    </div>
  );
}
