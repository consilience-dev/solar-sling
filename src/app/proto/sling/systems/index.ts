/**
 * The systems of the slingshot prototype: home first, always the same, then dangerous ones without end. The same
 * seed gives the same trip, and the name on each gate is that of the system behind it.
 */
import { HOME_SYSTEM_NAME, runNamer } from '@/content/names';
import { derive, makeRng } from '@/core';
import type { ProtoSystem } from '../types';
import { dangerSling, TURNS } from './danger';
import { homeSling } from './home';

export { dangerSling } from './danger';
export { homeSling } from './home';

function nameOf(seed: number, index: number): string {
  if (index === 0) return HOME_SYSTEM_NAME;
  const namer = runNamer();
  let name = '';
  for (let i = 1; i <= index; i++) name = namer(makeRng(derive(seed, 'name', i)), 'sunlike');
  return name;
}

/** System number `index` of a trip, from 0. */
export function slingSystem(index: number, seed: number): ProtoSystem {
  const next = nameOf(seed, index + 1);
  if (index === 0) return homeSling(next);
  // The traits of the boards go round from a random start, so that no two in a row share them.
  const turn = index + makeRng(derive(seed, 'turn')).int(0, TURNS - 1);
  return dangerSling(derive(seed, 'system', index), next, nameOf(seed, index), turn);
}
