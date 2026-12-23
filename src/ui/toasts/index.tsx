import './toasts.css';
import { useEffect, useRef } from 'preact/hooks';
import { GainIcon, LossIcon, RESOURCE_ICON, WarningIcon } from '../components/icons';
import { useStore } from '../context';
import type { Toast } from '../store';
import { dismissToast, pickupKind, visibleToasts } from './queue';

const TUNING = {
  maxVisible: 3,
  visibleMs: 2500,
  /** A pickup count that keeps growing still leaves after this long. */
  pickupMaxMs: 5000,
};

const SPEAKER = {
  pilot: { name: 'Zib', initial: 'Z' },
  navigator: { name: 'Moxa', initial: 'M' },
  hungry: { name: 'Blorp', initial: 'B' },
} as const;

function ToastIcon({ toast }: { toast: Toast }) {
  if (toast.kind === 'crew') {
    const speaker = toast.speaker ?? 'pilot';
    return (
      <span class={`toast-portrait toast-portrait--${speaker}`} aria-hidden="true">
        {SPEAKER[speaker].initial}
      </span>
    );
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
        {toast.kind === 'crew' && (
          <b class="toast-speaker">{SPEAKER[toast.speaker ?? 'pilot'].name}</b>
        )}
        {toast.text}
      </span>
      {toast.detail && <span class="toast-detail ui-num">{toast.detail}</span>}
    </li>
  );
}

export function ToastLayer() {
  const { toasts } = useStore();
  return (
    <ul class="toasts" role="status" aria-live="polite">
      {visibleToasts(toasts.value, TUNING.maxVisible).map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </ul>
  );
}
