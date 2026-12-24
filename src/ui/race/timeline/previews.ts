import { createTimeline, type RunPart, type RunTimeline } from './index';

/** The Lighthouse and 4.2 light-years, flown slowly for a full drive, against a hasty run before it. */
const PARTS: RunPart[] = [
  {
    name: 'The Lighthouse',
    where: 'at the Lighthouse',
    note: 'left with charge 4.0',
    stretches: [{ doing: 'fly', seconds: 17.2 }],
    finish: { years: 0, seconds: 17.2 },
    difference: { ship: 3.4, finish: 3.4 },
  },
  {
    name: '4.2 light-years',
    where: 'on the crossing',
    note: 'top level 26.6',
    stretches: [
      { doing: 'burn', seconds: 6.14 },
      { doing: 'coast', seconds: 2 },
      { doing: 'brake', seconds: 6.14 },
    ],
    finish: { years: 4.2, seconds: 0.67 },
    difference: { ship: -7.08, finish: 0 },
  },
];
export const RUN: RunTimeline = {
  parts: PARTS,
  against: {
    name: 'Last time',
    isOwn: true,
    stretches: [
      { doing: 'fly', seconds: 13.8 },
      { doing: 'burn', seconds: 5.68 },
      { doing: 'coast', seconds: 10 },
      { doing: 'brake', seconds: 5.68 },
    ],
  },
  tip: 'With twice the charge, the 4.2 light-years take 13.5 s.',
  uncounted: '',
};
const LONG: RunTimeline = {
  ...RUN,
  against: {
    name: 'Legend',
    isOwn: false,
    stretches: [...RUN.against!.stretches, ...RUN.against!.stretches],
  },
  parts: [
    ...PARTS,
    { ...PARTS[0]!, name: 'The Pair', where: 'at the Pair', note: 'left with charge 1.3' },
    {
      ...PARTS[1]!,
      name: '9,000 light-years',
      where: 'on the long crossing',
      finish: { years: 9000, seconds: 0.67 },
    },
  ],
};

export const TIMELINE_PREVIEWS: Record<string, RunTimeline> = {
  'timeline-first': {
    ...RUN,
    against: null,
    parts: PARTS.map((part) => ({ ...part, difference: null })),
  },
  'timeline-last': RUN,
  'timeline-long': LONG,
};

export function showTimelinePreview(mount: HTMLElement, name: string): void {
  createTimeline(mount).show(TIMELINE_PREVIEWS[name] ?? null);
}
