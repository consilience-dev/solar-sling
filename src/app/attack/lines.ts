import { SHOT } from '@/render/story/attack/script';

/**
 * What is said over the attack: shown as words until the voices are recorded. `at` is when a line starts and `long` how
 * long it may take, in seconds. The words are those of the joined film.
 */
export interface Line {
  at: number;
  long: number;
  who: string;
  says: string;
}
const S = SHOT;
const [officer, captain] = ['Bridge officer', 'Captain'];
export const LINES: readonly Line[] = [
  {
    ...{ at: S.s3 + 0.6, long: 2.9, who: officer },
    says: 'Captain... something just came out of warp. It’s huge.',
  },
  {
    ...{ at: S.s4 + 0.4, long: 1.1, who: captain },
    says: 'Whose is it?',
  },
  {
    ...{ at: S.s4 + 1.7, long: 1.2, who: officer },
    says: 'Nobody’s.',
  },
  {
    ...{ at: S.s4 + 3.2, long: 4.2, who: captain },
    says: 'Unknown ship, this is the captain of the Titan. Identify yourself.',
  },
  {
    ...{ at: S.s5b + 0.3, long: 4, who: captain },
    says: 'I say again, this is the Titan. Hold your position and answer us.',
  },
  {
    ...{ at: S.s8 + 0.2, long: 4.6, who: officer },
    says: 'No answer. Captain, their weapons just went hot. They’re locking on to us!',
  },
  {
    ...{ at: S.s9 + 2.3, long: 1, who: captain },
    says: 'Shields up! Now!',
  },
  {
    ...{ at: S.s11 + 0.3, long: 1.6, who: officer },
    says: 'Shields held! They held!',
  },
  {
    ...{ at: S.s12 + 0.6, long: 6.6, who: `${captain}, to the whole ship` },
    says: 'All hands, this is the captain. Get to the hangar, on the left side. If you’re on the right side, cross the Main Hall now. This is not a drill.',
  },
  {
    ...{ at: S.s20 - 0.9, long: 1.5, who: officer },
    says: 'It’s charging again...',
  },
  {
    ...{ at: S.s20 + 0.7, long: 1.2, who: captain },
    says: 'Brace! BRACE!',
  },
  {
    ...{ at: S.s27 + 0.2, long: 2.7, who: officer },
    says: 'We’ve lost the middle of the ship! The right side is cut off!',
  },
  {
    ...{ at: S.s35 + 0.2, long: 6.5, who: captain },
    says: 'This is the captain. The fire is heading for the fuel tanks, and we can’t stop it. Everyone who can reach the hangar, go. Now.',
  },
];
export const lineAt = (t: number) => LINES.find((l) => t >= l.at && t < l.at + l.long);
