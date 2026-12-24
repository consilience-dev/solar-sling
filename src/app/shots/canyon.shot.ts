import '@/ui/fonts';
import { canyonLines, makeCanyon } from '@/gen/momentum/canyon';
import { flight, type Take } from '@/render/momentum/shots/fly';
import { momentum } from '@/sim';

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
  flight('canyon-bridges', at(28.6)),
  flight('canyon-needle', at(36.5)),
  flight('canyon-mouth', at(48)),
  flight('canyon-tunnel', at(51)),
  flight('canyon-sunrise', at(57)),
];
