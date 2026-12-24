import { canyonLines, makeCanyon } from '@/gen/momentum/canyon';
import { momentum } from '@/sim';
import { flight, type Take } from './fly';

const leg = makeCanyon();
/** On the way of the game's own ghost, at a moment of its flight. */
const at = (seconds: number, take: Take = {}): Take => ({
  ...{ leg, seconds, w: 0, pilot: momentum.linePilot(canyonLines().pilot), fuel: 100, lead: 240 },
  ...take,
});

export default [
  flight('canyon-plain', at(0.6)),
  flight('canyon-rim', at(3.2)),
  flight('canyon-bend', at(9.5)),
  flight('canyon-wreck', at(15.5)),
  flight('canyon-bridges', at(26)),
  flight('canyon-needle', at(38)),
  flight('canyon-mouth', at(45.5)),
  flight('canyon-tunnel', at(48.5)),
  flight('canyon-sunrise', at(57)),
];
