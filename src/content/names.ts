import type { ArchetypeId, Rng } from '@/contracts';

const TUNING = {
  /** Share of systems with a catalogue-style name; the rest get nicknames. */
  catalogueChance: 0.4,
  /** Share of nicknames like "Old Ember"; the rest are like "The Ember of Kora". */
  adjectiveChance: 0.5,
  catalogueMin: 100,
  catalogueMax: 9899,
  /** Planet letters run b to z, as in real exoplanet names; `a` is the star. */
  lettersInUse: 25,
};

/** The scripted first system, where the crew comes from. */
export const HOME_SYSTEM_NAME = 'Ploob';
/** Its four planets, innermost first (06-galaxy-and-systems §5). The names suit any kind of planet. */
const HOME_PLANETS = ['Nibble', 'Crumb', 'Dollop', 'Ladle'] as const;

/** Invented surveyors and places. None is a real star name or catalogue prefix. */
// biome-ignore format: a grid is easier to scan
export const NAME_ROOTS = [
  'Vesh', 'Kora', 'Tolu', 'Brask', 'Ondry', 'Quill', 'Zemmer', 'Yarrow', 'Obbin', 'Drell',
  'Fennow', 'Garrup', 'Hesk', 'Ilvo', 'Jorrin', 'Kesh', 'Lomma', 'Murr', 'Nubb', 'Orsk',
  'Pellow', 'Quern', 'Rasp', 'Skiv', 'Tarn', 'Umber', 'Vorn', 'Wexel', 'Yob', 'Zanth',
  'Bimble', 'Corvo', 'Dunmar', 'Eskle', 'Frob', 'Glim', 'Hoon', 'Jask', 'Plonk', 'Sprool',
] as const;

type NickParts = { adjectives: readonly string[]; nouns: readonly string[] };

const NICKNAMES: Record<ArchetypeId, NickParts> = {
  sunlike: {
    adjectives: ['Old', 'Gentle', 'Golden', 'Honest', 'Quiet', 'Sunday'],
    nouns: ['Lantern', 'Yolk', 'Porch Light', 'Marigold', 'Hearth', 'Butterpat'],
  },
  redDwarf: {
    adjectives: ['Little', 'Grumpy', 'Smoulder', 'Stubborn', 'Ruby', 'Pocket'],
    nouns: ['Coal', 'Cinder', 'Radish', 'Ember', 'Cherry', 'Match'],
  },
  hotJupiter: {
    adjectives: ['Roasted', 'Hasty', 'Sizzling', 'Scorched', 'Dizzy', 'Toasted'],
    nouns: ['Giant', 'Dumpling', 'Marble', 'Meatball', 'Balloon', 'Onion'],
  },
  brownDwarf: {
    adjectives: ['Sleepy', 'Dim', 'Lukewarm', 'Drowsy', 'Shy', 'Faded'],
    nouns: ['Truffle', 'Bun', 'Chestnut', 'Teapot', 'Almost', 'Nightlight'],
  },
  binary: {
    adjectives: ['Waltzing', 'Quarrelling', 'Matching', 'Merry', 'Twirling', 'Golden'],
    nouns: ['Twins', 'Pair', 'Sisters', 'Spoons', 'Partners', 'Buttons'],
  },
  triple: {
    adjectives: ['Bickering', 'Juggling', 'Tangled', 'Merry', 'Crowded', 'Gossiping'],
    nouns: ['Trio', 'Cousins', 'Aunts', 'Triplets', 'Jugglers', 'Three'],
  },
  redGiant: {
    adjectives: ['Old', 'Great', 'Swollen', 'Weary', 'Sighing', 'Rusty'],
    nouns: ['Ember', 'Furnace', 'Tomato', 'Bellows', 'Grandfather', 'Pumpkin'],
  },
  blueGiant: {
    adjectives: ['Roaring', 'Howling', 'Blue', 'Furious', 'Blinding', 'Restless'],
    nouns: ['Trumpet', 'Gale', 'Anvil', 'Sapphire', 'Kettle', 'Diva'],
  },
  whiteDwarf: {
    adjectives: ['Pale', 'Frosted', 'Heavy', 'Last', 'Polished', 'Tiny'],
    nouns: ['Pearl', 'Mint', 'Button', 'Peppercorn', 'Tooth', 'Sugar Cube'],
  },
  protoDisk: {
    adjectives: ['Dusty', 'Unfinished', 'Swirling', 'Newborn', 'Floury', 'Spinning'],
    nouns: ['Cradle', 'Pancake', 'Nursery', 'Platter', 'Batter', 'Kiln'],
  },
  supernovaRemnant: {
    adjectives: ['Shattered', 'Glowing', 'Burst', 'Ragged', 'Echoing', 'Broken'],
    nouns: ['Lampshade', 'Crown', 'Popcorn', 'Curtain', 'Bonfire', 'Veil'],
  },
  pulsar: {
    adjectives: ['Ticking', 'Whirling', 'Frantic', 'Sleepless', 'Blinking', 'Spinning'],
    nouns: ['Lighthouse', 'Metronome', 'Whisk', 'Drummer', 'Beacon', 'Egg Timer'],
  },
  blackHole: {
    adjectives: ['Silent', 'Hungry', 'Bottomless', 'Patient', 'Polite', 'Dark'],
    nouns: ['Well', 'Plughole', 'Pocket', 'Pupil', 'Letterbox', 'Pantry'],
  },
  xrayBinary: {
    adjectives: ['Greedy', 'Slurping', 'Crackling', 'Messy', 'Spitting', 'Ravenous'],
    nouns: ['Eater', 'Straw', 'Fountain', 'Noodle', 'Gobbler', 'Soup Bowl'],
  },
  binaryBlackHole: {
    adjectives: ['Trembling', 'Spiralling', 'Doomed', 'Humming', 'Hungry', 'Circling'],
    nouns: ['Duet', 'Tango', 'Whirlpools', 'Rivals', 'Drains', 'Abyss'],
  },
  cluster: {
    adjectives: ['Crowded', 'Glittering', 'Noisy', 'Ancient', 'Packed', 'Buzzing'],
    nouns: ['Jam Jar', 'Sprinkles', 'Ballroom', 'Market', 'Sugar Bowl', 'Chandelier'],
  },
  outpost: {
    adjectives: ['Lucky', 'Greasy', 'Friendly', 'Rusty', 'Midnight', 'Second'],
    nouns: ['Spoon', 'Kettle', 'Griddle', 'Napkin', 'Pickle', 'Toastie'],
  },
  sgrA: { adjectives: [], nouns: [] },
};

/**
 * A name for a star system: either catalogue style ("Vesh 4471") or a nickname
 * ("Old Ember", "The Twins of Kora"). The galactic centre always has its real name.
 */
export function systemName(rng: Rng, archetype: ArchetypeId): string {
  if (archetype === 'sgrA') return 'Sagittarius A*';
  const root = rng.pick(NAME_ROOTS);
  const { adjectives, nouns } = NICKNAMES[archetype];
  if (archetype === 'outpost') {
    return `The ${rng.pick(adjectives)} ${rng.pick(nouns)}`;
  }
  if (rng.chance(TUNING.catalogueChance)) {
    return `${root} ${rng.int(TUNING.catalogueMin, TUNING.catalogueMax)}`;
  }
  const noun = rng.pick(nouns);
  return rng.chance(TUNING.adjectiveChance)
    ? `${rng.pick(adjectives)} ${noun}`
    : `The ${noun} of ${root}`;
}

/** Name of the planet at `index`, counted outward from the star starting at 0. */
export function planetName(system: string, index: number): string {
  if (system === HOME_SYSTEM_NAME) {
    const planet = HOME_PLANETS[index];
    if (planet) return planet;
  }
  const letter =
    index < TUNING.lettersInUse ? String.fromCharCode('b'.charCodeAt(0) + index) : `${index + 1}`;
  return `${system} ${letter}`;
}
