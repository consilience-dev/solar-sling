import type { BackdropSpec } from '@/contracts';

/** What kind of place a sky shows. Stays here until the shared contract has it. */
export type PlaceKind =
  'nebula' | 'open' | 'plane' | 'cluster' | 'halo' | 'bulge' | 'darkCloud' | 'remnant';

/** A backdrop with an optional kind of place. Without one it is a nebula. */
export interface SkySpec extends BackdropSpec {
  kind?: PlaceKind;
}
