import type { ghosts } from '@/sim';

/** A map in which only things changed that no ship touches, such as its buoys. Every flight goes as it did before. */
interface Same {
  kind: string;
  id: string;
  from: Pick<ghosts.GhostRun['course'], 'version' | 'stamp'>;
  to: Pick<ghosts.GhostRun['course'], 'version' | 'stamp'>;
}

/** Add a line only after a run of the old version was flown again on the new one and proven. */
const SAME: readonly Same[] = [
  {
    kind: 'pair',
    id: '1',
    from: { version: 7, stamp: 3558002414 },
    to: { version: 8, stamp: 1062649396 },
  },
];

/** A run of an older version that flies the same on the next one, as a run of that. Any other comes back as it is. */
export function broughtUp(run: ghosts.GhostRun): ghosts.GhostRun {
  let { course } = run;
  for (const { kind, id, from, to } of SAME)
    if (
      course.kind === kind &&
      course.id === id &&
      course.version === from.version &&
      course.stamp === from.stamp
    )
      course = { ...course, ...to };
  return course === run.course ? run : { ...run, course };
}
