import './toasts.css';
import { useEffect, useRef } from 'preact/hooks';
import { CrewFace } from '../components/crew';
import { GainIcon, LossIcon, RESOURCE_ICON, WarningIcon } from '../components/icons';
import { useStore } from '../context';
import type { Toast } from '../store';
import { dismissToast, pickupKind, visibleToasts } from './queue';

const TUNING = {
  maxVisible: 3,
  /** While the crew explains something, its card has the room. */
  maxBesideCard: 1,
  visibleMs: 2500,
  /** A pickup count that keeps growing still leaves after this long. */
  pickupMaxMs: 5000,
};

const NAME = {
  pilot: 'Zib',
  navigator: 'Moxa',
  hungry: 'Blorp',
} as const;

function ToastIcon({ toast }: { toast: Toast }) {
  if (toast.kind === 'crew') {
    const speaker = toast.speaker ?? 'pilot';
    return <CrewFace who={speaker} class="toast-portrait" />;
  }
  const kind = pickupKind(toast);
  if (kind) {
    const Icon = RESOURCE_ICON[kind];
    return (
      <span style={{ color: `var(--c-${kind})` }}>
        <Icon />
      </span>
    );
  }
  if (toast.kind === 'warning') return <WarningIcon />;
  if (toast.kind === 'sling') return toast.tone === 'bad' ? <LossIcon /> : <GainIcon />;
  return null;
}

function ToastItem({ toast }: { toast: Toast }) {
  const store = useStore();
  const paused = store.paused.value;
  const firstShown = useRef(performance.now());
  // A merged pickup is a new object with the same id, which restarts its time on screen.
  useEffect(() => {
    if (paused) return;
    const age = performance.now() - firstShown.current;
    const left =
      toast.kind === 'pickup'
        ? Math.max(0, Math.min(TUNING.visibleMs, TUNING.pickupMaxMs - age))
        : TUNING.visibleMs;
    const timer = setTimeout(() => dismissToast(store, toast.id), left);
    return () => clearTimeout(timer);
  }, [toast, paused, store]);
  return (
    <li class={`toast toast--${toast.kind} toast--${toast.tone ?? 'neutral'}`}>
      <ToastIcon toast={toast} />
      <span class="toast-text">
        {toast.kind === 'crew' && <b class="toast-speaker">{NAME[toast.speaker ?? 'pilot']}</b>}
        {toast.text}
      </span>
      {toast.detail && <span class="toast-detail ui-num">{toast.detail}</span>}
    </li>
  );
}

export function ToastLayer() {
  const { toasts, tutorial, choosingLane } = useStore();
  // The arrival chart lies over the flight. Messages keep until the ship flies.
  if (choosingLane?.value) return null;
  const hasCard = Boolean(tutorial?.prompt.value ?? tutorial?.hint.value);
  // What was picked up is shown at the ship while there is one.
  const queue = tutorial?.ship.value
    ? toasts.value.filter((t) => t.kind !== 'pickup')
    : toasts.value;
  const limit = hasCard ? TUNING.maxBesideCard : TUNING.maxVisible;
  return (
    <ul class="toasts" role="status" aria-live="polite">
      {visibleToasts(queue, limit).map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </ul>
  );
}
