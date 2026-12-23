import { hashString } from '@/core';

const MAX_SEED = 0xffffffff;

/** A typed seed: a number is used as it is, any other text is turned into one, empty means random. */
export function parseSeed(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (/^\d+$/.test(trimmed) && Number(trimmed) <= MAX_SEED) return Number(trimmed);
  return hashString(trimmed.toLowerCase());
}
