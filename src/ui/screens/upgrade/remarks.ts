/** What the crew says about the stage they just flew. Chosen from the result, so it is never off topic. */
import type { Speaker } from '@/content';
import type { StageResult } from '@/contracts';
import { makeRng } from '@/core';

const TUNING = {
  /** Gain over par from which the crew is impressed. */
  greatRatio: 1.3,
};

export interface Remark {
  speaker: Speaker;
  text: string;
}
type Mood = 'great' | 'ahead' | 'behind' | 'damaged' | 'kiosk' | 'gift';

const REMARKS: Record<Mood, Remark[]> = {
  great: [
    { speaker: 'pilot', text: 'Did everyone see that? I would like everyone to have seen that.' },
    { speaker: 'navigator', text: 'That was well above the plan. I have framed the numbers.' },
    { speaker: 'hungry', text: 'So fast that my lunch is still in the last system. Worth it.' },
  ],
  ahead: [
    { speaker: 'navigator', text: 'Ahead of schedule. I will pretend this was my route.' },
    { speaker: 'pilot', text: 'Smooth. The planet barely noticed we robbed it.' },
    { speaker: 'hungry', text: 'Good flying. I only spilled the small things.' },
  ],
  behind: [
    { speaker: 'navigator', text: 'Slower than planned. The planet had more to give.' },
    { speaker: 'pilot', text: 'That planet was pointing the wrong way. You all saw it.' },
    { speaker: 'hungry', text: 'At this speed the diner will be serving breakfast again.' },
  ],
  damaged: [
    { speaker: 'navigator', text: 'We have a new window. It was not on the drawings.' },
    { speaker: 'hungry', text: 'Something fell off. It was not food, so I let it go.' },
    { speaker: 'pilot', text: 'A few scratches. They make us look experienced.' },
  ],
  kiosk: [
    { speaker: 'hungry', text: 'It smells of onions and hope. Can we live here?' },
    { speaker: 'navigator', text: 'We are here for parts. Blorp, put the menu down.' },
    { speaker: 'pilot', text: 'Nice parking, if I say so myself. And I do.' },
  ],
  gift: [
    { speaker: 'hungry', text: 'They gave us a bag. A whole bag. I may cry on it.' },
    { speaker: 'navigator', text: 'Free food. That puts the sums right for the next leg.' },
  ],
};

const MEDAL_MOOD: Record<NonNullable<StageResult['medal']>, Mood> = {
  0: 'behind',
  1: 'behind',
  2: 'ahead',
  3: 'great',
};

function moodOf(stage: StageResult): Mood {
  if (stage.damageTaken > 0) return 'damaged';
  if (stage.medal !== undefined) return MEDAL_MOOD[stage.medal];
  const gain = stage.wOut - stage.wIn;
  if (gain < stage.dwPar) return 'behind';
  return gain >= stage.dwPar * TUNING.greatRatio ? 'great' : 'ahead';
}

/** The same stage always gets the same remark, so a redraw does not change it. */
export function remarkOn(
  stage: StageResult,
  seed: number,
  shop: { isKiosk: boolean; isGift: boolean },
): Remark {
  const mood = shop.isGift ? 'gift' : shop.isKiosk ? 'kiosk' : moodOf(stage);
  return makeRng(seed + stage.nodeId)
    .fork('remark')
    .pick(REMARKS[mood]);
}
