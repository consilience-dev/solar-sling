import { derive, makeRng } from '@/core/prng';

const TUNING = {
  /** One burst per slot, moved by at most `jitter`, so gaps stay within slot ± 2 jitter = 4..9 s. */
  slot: 6.5,
  jitter: 1.25,
  strength: [0.7, 1] as const,
  normal: { rise: 0.03, decay: 0.5, gain: 1 },
  /** Reduced flashing: a slow, dim swell. */
  reduced: { rise: 0.6, decay: 1.1, gain: 0.3 },
  ringSpeed: 13,
  ringDecay: 0.45,
  ringGain: 1.1,
};

export interface Burst {
  /** 0..1 brightness. */
  flash: number;
  /** Radius of the expanding ring in star radii, and its brightness. */
  ring: number;
  ringGain: number;
}

/** Start time of the burst in a slot. Consecutive starts are 4 to 9 s apart. */
export function burstStart(seed: number, slot: number): number {
  const rng = makeRng(derive(seed, 'magnetar-burst', slot));
  return slot * TUNING.slot + rng.range(-TUNING.jitter, TUNING.jitter);
}

/** State of the latest burst at `time`. Depends only on the arguments. */
export function burstAt(seed: number, time: number, reduced: boolean, out: Burst): Burst {
  let slot = Math.round(time / TUNING.slot);
  if (burstStart(seed, slot) > time) slot--;
  const age = time - burstStart(seed, slot);
  const { rise, decay, gain } = reduced ? TUNING.reduced : TUNING.normal;
  const [lo, hi] = TUNING.strength;
  const strength = makeRng(derive(seed, 'magnetar-strength', slot)).range(lo, hi);
  out.flash = gain * strength * (1 - Math.exp(-age / rise)) * Math.exp(-age / decay);
  out.ring = 1 + TUNING.ringSpeed * age;
  out.ringGain = gain * strength * TUNING.ringGain * Math.exp(-age / TUNING.ringDecay);
  return out;
}
