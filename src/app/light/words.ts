import type { light } from '@/sim';

/** What the page says about a flight, as text. */

export const oneDecimal = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);
const clock = (seconds: number): string => `${oneDecimal(seconds)} s`;

/** Seconds on the ship's own clock until it is there, or nothing where it is as good as there. */
export const etaText = (away: number, pace: number): string =>
  pace > 0 && away / pace < 60 ? clock(away / pace) : '';

export const gatesTaken = ({ taken }: light.YardFlight): number => taken.filter(Boolean).length;

export function eventText(e: light.YardEvent, yard: light.Yard): string {
  if (e.type === 'touch')
    return `Too close to the ${yard.bodies[e.body]!.name.toLowerCase()}. Back to the last gate.`;
  if (e.type === 'gate') return e.isTaken ? `Gate ${e.gate + 1}` : `Missed gate ${e.gate + 1}`;
  return '';
}

/** One line to copy and send. */
export function resultLine(f: light.YardFlight, start: number, by: 'hand' | 'computer'): string {
  const { ship, yard, topLevel, touches } = f;
  const parts = [
    `${yard.name} v${yard.version}${by === 'computer' ? ', flown by the computer' : ''}`,
    `gates ${gatesTaken(f)} of ${yard.gates.length}`,
    `your clock ${clock(ship.seconds)}`,
    `outside ${clock(ship.outside)}`,
    `arrived at level ${start}, top level ${oneDecimal(topLevel)}`,
  ];
  if (touches > 0) parts.push(`too close ${touches} ${touches === 1 ? 'time' : 'times'}`);
  return parts.join(' · ');
}
