import type { Toast } from '@/ui';
import { PAINTS, type PaintId } from './milestones';

/** The message for a new paint job. */
export const paintToast = (key: PaintId): Omit<Toast, 'id'> => ({
  kind: 'info',
  tone: 'good',
  text: 'New paint job',
  detail: PAINTS.find((paint) => paint.id === key)?.name ?? key,
});

/** Passes on only the last of the values that arrive together. */
export function latest<T>(show: (value: T) => void): (value: T) => void {
  let waiting: { value: T } | null = null;
  return (value) => {
    if (!waiting)
      queueMicrotask(() => {
        const last = waiting!;
        waiting = null;
        show(last.value);
      });
    waiting = { value };
  };
}
