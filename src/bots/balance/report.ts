import type { RunTrace } from './types';

const TUNING = {
  /** Two-sided 95% normal quantile. */
  z: 1.96,
};

export const isWin = (t: RunTrace): boolean => t.status === 'won';
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const percent = (x: number): string => `${Math.round(x * 100)}%`;

/** Wilson score interval for `hits` out of `n`. */
export function interval(hits: number, n: number): [number, number] {
  const { z } = TUNING;
  const p = hits / n;
  const middle = p + (z * z) / (2 * n);
  const spread = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  const scale = 1 + (z * z) / n;
  return [(middle - spread) / scale, (middle + spread) / scale];
}

function table(head: readonly string[], rows: ReadonlyArray<readonly string[]>): string {
  const line = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}

function groups<T>(items: readonly T[], keyOf: (item: T) => string): Array<[string, T[]]> {
  const found = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = found.get(key);
    if (group) group.push(item);
    else found.set(key, [item]);
  }
  return [...found];
}
const byProfile = (traces: readonly RunTrace[]) => groups(traces, (t) => t.profile);

function winRates(traces: readonly RunTrace[]): string {
  return table(
    ['Profile', 'Runs', 'Won', '95% interval', 'Rations left', 'Fuel left', 'Tows', 'Play, min'],
    byProfile(traces).map(([name, all]) => {
      const won = all.filter(isWin);
      const [low, high] = interval(won.length, all.length);
      const tows = all.map((t) => t.stages.filter((s) => s.cruise?.towed).length);
      return [
        name,
        `${all.length}`,
        percent(won.length / all.length),
        `${percent(low)} to ${percent(high)}`,
        won.length ? mean(won.map((t) => t.final.snacks)).toFixed(1) : '-',
        won.length ? mean(won.map((t) => t.final.fuel)).toFixed(0) : '-',
        mean(tows).toFixed(1),
        (mean((won.length ? won : all).map((t) => t.seconds)) / 60).toFixed(1),
      ];
    }),
  );
}

function losses(traces: readonly RunTrace[]): string {
  return table(
    ['Profile', 'How', 'Where', 'Layer', 'Runs'],
    byProfile(traces).flatMap(([name, all]) => {
      const lost = all.filter((t) => !isWin(t));
      const kinds = groups(lost, (t) => `${t.status}|${t.endedIn}|${t.layer}`);
      return kinds
        .sort((a, b) => b[1].length - a[1].length)
        .map(([key, group]) => [name, ...key.split('|'), `${group.length}`]);
    }),
  );
}

/** Averages over the runs still alive at each layer. */
function curves(traces: readonly RunTrace[]): string {
  return byProfile(traces)
    .map(([name, all]) => {
      const layers = Math.max(...all.map((t) => t.layer + 1));
      const rows = Array.from({ length: layers }, (_, k) => {
        const here = all.flatMap((t) => t.stages.filter((s) => s.layer === k));
        const of = (pick: (s: (typeof here)[number]) => number, digits = 1): string =>
          mean(here.map(pick)).toFixed(digits);
        const legs = here.flatMap((s) => (s.cruise ? [s.cruise] : []));
        return [
          `${k}`,
          `${here.length}`,
          of((s) => s.parIn, 2),
          of((s) => s.wIn, 2),
          of((s) => s.wOut, 2),
          of((s) => s.wIn - s.parIn, 2),
          of((s) => s.after.snacks),
          of((s) => s.after.fuel, 0),
          of((s) => s.after.hull),
          of((s) => s.tethers),
          of((s) => s.damage),
          of((s) => s.seconds, 0),
          of((s) => s.snacksFound),
          mean(legs.map((c) => c.rations)).toFixed(2),
          mean(legs.map((c) => c.damage)).toFixed(1),
        ];
      });
      const head = [
        'Layer',
        'Stages',
        'Par w',
        'w in',
        'w out',
        'w in - par',
        'Rations',
        'Fuel',
        'Hull',
      ];
      head.push('Swings', 'Damage', 'Seconds', 'Rations found', 'Leg cost', 'Leg damage');
      return `### ${name}\n\n${table(head, rows)}`;
    })
    .join('\n\n');
}

/** The balance report as Markdown (07-economy §8). */
export function report(title: string, traces: readonly RunTrace[]): string {
  return [
    `# ${title}`,
    '## Win rates',
    winRates(traces),
    '## Losses',
    losses(traces),
    '## Averages per layer',
    curves(traces),
    '',
  ].join('\n\n');
}
