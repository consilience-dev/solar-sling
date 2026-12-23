import type { Signal } from '@preact/signals';
import type { Notice } from './model';
import { gapText, noticeText } from './text';

export interface Shown {
  id: number;
  notice: Notice;
}

const TONES: Record<Notice['kind'], string> = {
  ring: 'good',
  missed: 'bad',
  hit: 'bad',
  charge: 'good',
  empty: 'warn',
  gasIn: 'plain',
  gasOut: 'plain',
  camera: 'plain',
  note: 'plain',
};

const Line = ({ notice }: { notice: Notice }) => {
  const gap = notice.kind === 'ring' ? notice.gap : undefined;
  if (!gap) return <>{noticeText(notice)}</>;
  return (
    <>
      <b class={gap.seconds > 0 ? 'race-behind' : 'race-ahead'}>{gapText(gap.seconds)}</b>
      <span class="race-dot" style={{ background: gap.color }} />
      <small>{gap.name}</small>
    </>
  );
};

/** What has just happened, newest at the bottom, for about two seconds. */
export const Notices = ({ shown }: { shown: Signal<readonly Shown[]> }) => (
  <ul class="race-notices" role="log">
    {shown.value.map(({ id, notice }) => (
      <li key={id} class={`race-plate is-${TONES[notice.kind]}`}>
        <Line notice={notice} />
      </li>
    ))}
  </ul>
);
