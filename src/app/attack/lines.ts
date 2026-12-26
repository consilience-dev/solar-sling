/**
 * What is said over the attack: shown as words until the voices are recorded. `at` is when a line starts and `long` how
 * long it may take, in seconds. The words are those of the list of lines, numbers 1 to 12.
 */
export interface Line {
  at: number;
  long: number;
  who: string;
  says: string;
}
const [officer, captain] = ['Bridge officer', 'Captain'];
export const LINES: readonly Line[] = [
  { at: 1.2, long: 3, who: officer, says: 'Titan bridge. All quiet out here.' },
  {
    ...{ at: 7.8, long: 5, who: officer },
    says: 'Captain... something just came out of warp. It’s huge.',
  },
  { at: 13.1, long: 1.2, who: captain, says: 'Whose is it?' },
  { at: 14.7, long: 1.2, who: officer, says: 'Nobody’s.' },
  {
    ...{ at: 16.8, long: 4.4, who: captain },
    says: 'Unknown ship, this is the captain of the Titan. Identify yourself.',
  },
  {
    ...{ at: 23.8, long: 5, who: captain },
    says: 'I say again, this is the Titan. We have families on board. Please respond.',
  },
  {
    ...{ at: 30.2, long: 3.7, who: officer },
    says: 'No answer. Captain, their weapons just went hot. They’re locking on to us!',
  },
  { at: 33.9, long: 1.3, who: captain, says: 'Shields up! Now!' },
  { at: 37, long: 2, who: officer, says: 'Shields held! They held!' },
  {
    ...{ at: 39.5, long: 6.9, who: `${captain}, to the whole ship` },
    says: 'All hands, this is the captain. Get to the escape ships. This is not a drill.',
  },
  { at: 46.5, long: 1.7, who: officer, says: 'It’s charging again...' },
  { at: 48.3, long: 1.2, who: captain, says: 'Brace! Brace!' },
];
export const lineAt = (t: number) => LINES.find((l) => t >= l.at && t < l.at + l.long);
