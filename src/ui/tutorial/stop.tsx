import './tags.css';
import { useCallback, useLayoutEffect, useState } from 'preact/hooks';
import { UI } from '@/content';
import { useStore, useUi } from '../context';
import { type Hole, type Rect, type Size, Spotlight } from '../guide';
import { type Device, useDevice, useNames } from './device';
import type { Spot, Stop, TutorialStore } from './model';
import { speakerName } from './pictures';

const TUNING = {
  /** Air between a thing and the edge of the light on it, CSS pixels. */
  air: 10,
  round: 14,
  /** Keys named for one control. The controls screen has them all. */
  most: 2,
  /** The drawn saucer, in radii of the ship that hits things. */
  ship: 2.2,
};

const windowSize = (): Size => ({ w: window.innerWidth, h: window.innerHeight });

/** A wrapper without a size of its own is as large as the parts of it that are marked as such. */
function boxOf(el: Element | null) {
  if (!el) return null;
  const own = el.getBoundingClientRect();
  const boxes =
    own.width > 0 && own.height > 0
      ? [own]
      : [...el.querySelectorAll('[data-point-part]')].map((c) => c.getBoundingClientRect());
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
  return { ...squareAt(spot, view, r), round: r };
}

const squareAt = ({ x, y }: Spot, view: Size, r: number): Rect => ({
  x: x * view.w - r,
  y: y * view.h - r,
  w: 2 * r,
  h: 2 * r,
});

const isSameHole = (a: Hole | null, b: Hole | null) =>
  a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);

const VERB: Partial<Record<Stop['until'], string>> = {
  anchor: 'Hold',
  letGo: 'Let go of',
  flightSteer: 'Steer with',
  steer: 'Steer with',
};

interface CardProps {
  stop: Stop;
  tutorial: TutorialStore;
  device: Device;
  onSkip: () => void;
}

function StopCard({ stop, tutorial, device, onSkip }: CardProps) {
  const { syncFocus } = useUi();
  const names = useNames(device);
  const spot = tutorial.spot.value;
  const ship = tutorial.ship.value;
  const [view, setView] = useState(windowSize);
  const [hole, setHole] = useState<Hole | null>(null);

  useLayoutEffect(() => {
    const resize = () => setView(windowSize());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useLayoutEffect(() => {
    // The screen behind may still be moving into place, so its panels are measured until the stop ends.
    let request = 0;
    const measure = () => {
      const next = holeFor(stop, spot, view);
      setHole((old) => (isSameHole(old, next) ? old : next));
      if (stop.subject?.kind === 'panel') request = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(request);
  }, [stop, spot, view]);
  useLayoutEffect(syncFocus, [stop, syncFocus]);

  const { until } = stop;
  const control = until === 'letGo' ? 'anchor' : until;
  // With one press to hold on and one to let go, there is nothing to keep down.
  const isPress = control === 'anchor' && tutorial.assists.value.toggleTether;
  const keys = control === 'next' ? [] : names.of(control).slice(0, TUNING.most);
  // A device without the control gets a button, so that nobody is ever stuck.
  const hasButton = keys.length === 0;
  return (
    <Spotlight
      speaker={stop.speaker}
      name={speakerName(stop.speaker)}
      text={stop.text}
      hole={hole}
      keep={ship && squareAt(ship, view, ship.r * view.h * TUNING.ship)}
      view={view}
      isDialog={hasButton}
      skip={
        // Out of the tab order: while flying, a focused button would swallow the anchor key.
        <button type="button" class="stop-skip" tabIndex={-1} onClick={onSkip}>
          Skip
          {names.skip && <kbd>{names.skip}</kbd>}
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
          {(!isPress && VERB[until]) || 'Press'}{' '}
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
  const { tutorial, paused } = useStore();
  const skip = useCallback(() => {
    if (tutorial?.stop.peek() && !paused.peek()) tutorial.actions.next(true);
  }, [tutorial, paused]);
  // Watched between the stops as well, so a stop names the right keys from its first moment.
  const device = useDevice(skip);
  const stop = tutorial?.stop.value;
  if (!tutorial || !stop) return null;
  return <StopCard key={stop.text} stop={stop} tutorial={tutorial} device={device} onSkip={skip} />;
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
