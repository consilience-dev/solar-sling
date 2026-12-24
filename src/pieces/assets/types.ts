/**
 * The inventory: every asset of the game, where it is made, and what it can do. The game never downloads it. It is here
 * so that a new ability or a new look can be carried through everything that there is, with nothing left out.
 */

/** What a thing does by being there. Each has one answer. */
export const DOES = {
  blocks: { ask: 'Stops a ship', long: 'A ship cannot fly through it.' },
  pulls: { ask: 'Pulls', long: 'Its gravity bends the way of a ship.' },
  shines: { ask: 'Gives light', long: 'Its light falls on a ship, or charges it.' },
  carries: { ask: 'Pushes or feeds', long: 'It moves, slows or fuels a ship.' },
  sounds: { ask: 'Has a sound', long: 'It has a sound of its own.' },
} as const;

/**
 * What can happen to a thing. To plan a new ability, add it here: nothing compiles until every asset has answered. Each
 * answer has three parts, since they are made in different places: the rule that lets it happen, the look, the sound.
 */
export const HAPPENINGS = {
  touched: { ask: 'Touched', long: 'A ship runs into it or takes it.' },
  broken: { ask: 'Broken', long: 'It is broken, blown up or shot to pieces.' },
  moved: { ask: 'Knocked away', long: 'A ship or a shot pushes it out of its place.' },
  heated: { ask: 'Heated', long: 'It is heated until it glows, melts or burns.' },
  entered: { ask: 'Entered', long: 'A ship lands on it or flies into it.' },
  lit: { ask: 'Lit', long: 'The light of something near falls on it.' },
} as const;
export const PARTS = { rule: 'Rule', look: 'Look', sound: 'Sound' } as const;
export type Does = keyof typeof DOES;
export type HappeningId = keyof typeof HAPPENINGS;
export type Part = keyof typeof PARTS;

/**
 * `yes` and `part` are true of the game today, and `part` says what is missing. `no`: it could, and does not yet.
 * `never`: it would make no sense, and the words say why.
 */
export type Verdict = 'yes' | 'part' | 'no' | 'never';
export type Answer = `${Verdict}: ${string}`;
/** One answer alone stands for all three parts. */
export type Happening = Answer | Readonly<Record<Part, Answer>>;
export type Answers = Readonly<Record<Does, Answer> & Record<HappeningId, Happening>>;

/** Where a player meets it. `shelf`: finished, and in no map or mode yet. `earlier`: the 2D slingshot game, kept aside. */
export type Place = 'race' | 'crossing' | 'voyage' | 'shelf' | 'earlier';

/** What it is. The first ones stand in space and answer the questions. */
export const THINGS = {
  ship: 'Ships',
  star: 'Stars and black holes',
  pair: 'Systems of several bodies',
  world: 'Planets and moons',
  prop: 'Rocks, hulls, rings and pickups',
  gas: 'Gas and dust',
  danger: 'Dangers of the slingshot game',
} as const;
export const PICTURES = {
  sky: 'Skies',
  effect: 'Effects',
  sign: 'Marks in space',
  screen: 'Screens and displays',
  sound: 'Sounds and music',
  word: 'Words and voices',
  map: 'Maps',
  mode: 'Modes',
  shared: 'Shared by everything',
} as const;
export type ThingKind = keyof typeof THINGS;
export type PictureKind = keyof typeof PICTURES;

interface Common {
  /** Its own for good, and the same as in the list that it comes from, after its kind. */
  readonly id: string;
  readonly name: string;
  readonly about: string;
  readonly places: readonly Place[];
  /**
   * What makes it: files, or folders that end in `/`, from `src/`. Shaders that a file here brings in need no mention. A
   * file may belong to several assets.
   */
  readonly files: readonly string[];
  /** The still that shows it best, of `npm run shots`, or of `tools/ui-shots.mjs` as `ui:`. */
  readonly still?: string;
  /** Whether there are many different ones of it. */
  readonly variety: Answer;
}
export interface Thing extends Common {
  readonly kind: ThingKind;
  readonly answers: Answers;
}
export interface Picture extends Common {
  readonly kind: PictureKind;
}
export type Asset = Thing | Picture;

export const isThing = (asset: Asset): asset is Thing => 'answers' in asset;
export const partOf = (happening: Happening, part: Part): Answer =>
  typeof happening === 'string' ? happening : happening[part];
export const verdictOf = (answer: Answer): Verdict => answer.split(':', 1)[0] as Verdict;
export const wordsOf = (answer: Answer): string => answer.slice(answer.indexOf(':') + 2);
