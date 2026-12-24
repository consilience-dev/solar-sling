import type { momentum } from '@/sim';
export const load = (): Promise<{ makeCorner(): momentum.FlightLeg }> =>
  import('../gen/momentum/corner');
