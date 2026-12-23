import type { Rng } from '@/contracts/core-api';
import type { ArchetypeId } from '@/contracts/galaxy';

/** Names used when the caller passes no `nameOf`: a made-up catalogue word and a number. */
const ONSETS = ['Bel', 'Cor', 'Dra', 'Fen', 'Gli', 'Hux', 'Jor', 'Kep', 'Lum', 'Mir', 'Nab', 'Oph'];
const MIDDLES = ['a', 'e', 'i', 'o', 'u', 'ax', 'el', 'or', 'un'];
const ENDINGS = ['bo', 'dun', 'gax', 'lia', 'mos', 'nix', 'ra', 'sk', 'tis', 'vo', 'zar'];
const CATALOGUE_NUMBER = { min: 2, max: 989 };

export const HOME_NAME = 'Homeworld';
export const FINALE_NAME = 'Sagittarius A*';

export function defaultName(rng: Rng, archetype: ArchetypeId): string {
  const word = rng.pick(ONSETS) + rng.pick(MIDDLES) + rng.pick(ENDINGS);
  const number = rng.int(CATALOGUE_NUMBER.min, CATALOGUE_NUMBER.max);
  return archetype === 'outpost' ? `Kiosk ${word}` : `${word} ${number}`;
}
