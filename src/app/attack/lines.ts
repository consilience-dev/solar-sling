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
const [officer, captain] = ['Bridge officer', 'Captain'];
export const LINES: readonly Line[] = [
  {
    ...{ at: 8.6, long: 2.9, who: officer },
    says: 'Captain... something just came out of warp. It’s huge.',
  },
  {
    ...{ at: 11.7, long: 1.1, who: captain },
    says: 'Whose is it?',
  },
  {
    ...{ at: 13.2, long: 1.2, who: officer },
    says: 'Nobody’s.',
  },
  {
    ...{ at: 15.1, long: 4.2, who: captain },
    says: 'Unknown ship, this is the captain of the Titan. Identify yourself.',
  },
  {
    ...{ at: 22.1, long: 4, who: captain },
    says: 'I say again, this is the Titan. Hold your position and answer us.',
  },
  {
    ...{ at: 26.6, long: 4.6, who: officer },
    says: 'No answer. Captain, their weapons just went hot. They’re locking on to us!',
  },
  {
    ...{ at: 31.2, long: 1, who: captain },
    says: 'Shields up! Now!',
  },
  {
    ...{ at: 35.2, long: 1.6, who: officer },
    says: 'Shields held! They held!',
  },
  {
    ...{ at: 37.2, long: 6.6, who: `${captain}, to the whole ship` },
    says: 'All hands, this is the captain. Get to the hangar, on the left side. If you’re on the right side, cross the Main Hall now. This is not a drill.',
  },
  {
    ...{ at: 60.6, long: 1.5, who: officer },
    says: 'It’s charging again...',
  },
  {
    ...{ at: 62.2, long: 1.2, who: captain },
    says: 'Brace! BRACE!',
  },
  {
    ...{ at: 78.2, long: 2.7, who: officer },
    says: 'We’ve lost the middle of the ship! The right side is cut off!',
  },
  {
    ...{ at: 102.7, long: 6.5, who: captain },
    says: 'This is the captain. The fire is heading for the fuel tanks, and we can’t stop it. Everyone who can reach the hangar, go. Now.',
  },
];
export const lineAt = (t: number) => LINES.find((l) => t >= l.at && t < l.at + l.long);
