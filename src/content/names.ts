import type { ArchetypeId, Rng } from '@/contracts';

/**
 * Names for places that explorers and astronomers might have charted. No jokes here: the humour of the
 * game lives in the crew and the diner.
 */
const TUNING = {
  /** Share of systems known by a survey number, such as "HD 441790 Ashfall". */
  surveyChance: 0.25,
  /** Share of survey systems that also carry an epithet. */
  surveyEpithetChance: 0.6,
  /** Relative weights of "Tycho's Wake", "Erebus Drift", "Lantern of Ix" and "The Cinder Twins". */
  patternWeights: [3, 4, 3, 1],
  /** Draws per system before a run may use a word twice. */
  freshTries: 40,
  /** Planet letters run b to z, as in real exoplanet names; `a` is the star. */
  lettersInUse: 25,
};

/** The scripted first system, where the crew comes from. */
export const HOME_SYSTEM_NAME = 'Halcyon';
/** Its four planets, innermost first (06-galaxy-and-systems §5). The names suit any kind of planet. */
const HOME_PLANETS = ['Aster', 'Solace', 'Vesper', 'Meridian'] as const;

/**
 * Myth, old constellations, astronomers, and words invented to sit beside them. None is the proper
 * name of a single real star.
 */
// biome-ignore format: a grid is easier to scan
export const NAME_ROOTS = [
  // Myth
  'Erebus', 'Charon', 'Calypso', 'Ariadne', 'Orpheus', 'Eurydice', 'Nyx', 'Hecate', 'Asteria', 'Theia',
  'Morrigan', 'Lethe', 'Acheron', 'Tartarus', 'Persephone', 'Icarus', 'Daedalus', 'Selene', 'Anansi', 'Inanna',
  // Sky and surveyors
  'Vela', 'Carina', 'Lyra', 'Tycho', 'Hypatia', 'Leavitt', 'Cassini', 'Herschel', 'Aryabhata', 'Alhazen',
  'Halley', 'Galileo', 'Hevelius', 'Messier',
  // Invented
  'Ix', 'Sable', 'Ophira', 'Kestrel', 'Isolde', 'Oriel', 'Tamsin', 'Vantar', 'Corvane', 'Ysolt',
  'Maelis', 'Thessaly', 'Auren', 'Caldera', 'Elarion', 'Nerith', 'Solenne', 'Umbriel', 'Zephyra', 'Arkady',
] as const;

interface Survey {
  prefix: string;
  from: number;
  to: number;
}

/**
 * Survey prefixes, with number ranges beyond the end of the real catalogues, so a made-up system never
 * carries the number of a real star.
 */
const SURVEYS: Record<'star' | 'cloud', readonly Survey[]> = {
  star: [
    { prefix: 'HD', from: 400_000, to: 989_999 },
    { prefix: 'HIP', from: 200_000, to: 899_999 },
  ],
  cloud: [{ prefix: 'NGC', from: 8_000, to: 9_899 }],
};

interface NameParts {
  /** Follow a proper name or a number: "Erebus Drift", "HD 441790 Drift". */
  epithets: readonly string[];
  /** Things a proper name can own: "Tycho's Wake", "Wake of Tycho". */
  relics: readonly string[];
  /** Descriptions that stand alone after "The". */
  titles: readonly string[];
  survey?: keyof typeof SURVEYS;
}

const PARTS: Record<Exclude<ArchetypeId, 'sgrA'>, NameParts> = {
  sunlike: {
    epithets: ['Reach', 'Meridian', 'Haven', 'Dawn', 'Expanse', 'Prime'],
    relics: ['Hearth', 'Light', 'Promise', 'Morning', 'Landfall', 'Crown'],
    titles: ['Golden Meridian', 'Long Morning', 'First Harbour', 'Amber Shore', 'Quiet Sun'],
  },
  redDwarf: {
    epithets: ['Ember', 'Vigil', 'Dusk', 'Cinder', 'Hollow', 'Watch'],
    relics: ['Ember', 'Vigil', 'Coal', 'Last Watch', 'Red Candle', 'Patience'],
    titles: ['Crimson Vigil', 'Undying Ember', 'Red Threshold', 'Low Fire', 'Garnet Watch'],
  },
  hotJupiter: {
    epithets: ['Forge', 'Descent', 'Scorch', 'Ashfall', 'Furnace', 'Crucible'],
    relics: ['Fall', 'Pyre', 'Forge', 'Chariot', 'Burning World', 'Crucible'],
    titles: ['Falling Giant', 'Glass Tempest', 'Burning Tide', 'Iron Rain', 'Scorched Crown'],
  },
  brownDwarf: {
    epithets: ['Dusk', 'Shade', 'Hush', 'Gloaming', 'Penumbra', 'Veil'],
    relics: ['Shadow', 'Slumber', 'Unlit Star', 'Silence', 'Shroud', 'Dream'],
    titles: ['Unlit Star', 'Violet Hush', 'Sleeping Giant', 'Dark Lantern', 'Umber Shade'],
  },
  binary: {
    epithets: ['Twins', 'Pair', 'Accord', 'Concord', 'Mirror', 'Gemini'],
    relics: ['Twins', 'Mirror', 'Two Crowns', 'Vow', 'Balance', 'Oath'],
    titles: ['Cinder Twins', 'Gilded Pair', 'Silver Accord', 'Mirrored Suns', 'Sworn Lights'],
  },
  triple: {
    epithets: ['Triad', 'Trine', 'Crossing', 'Trinity', 'Concord', 'Knot'],
    relics: ['Three Crowns', 'Triad', 'Knot', 'Daughters', 'Trident', 'Court'],
    titles: ['Three Sovereigns', 'Broken Triad', 'Tangled Crown', 'Sable Trine', 'Third Light'],
  },
  redGiant: {
    epithets: ['Colossus', 'Sunset', 'Bloom', 'Ruin', 'Twilight', 'Swell'],
    relics: ['Breath', 'Last Summer', 'Heart', 'Sunset', 'Long Exhale', 'Throne'],
    titles: ['Scarlet Colossus', 'Last Summer', 'Dying King', 'Crimson Bloom', 'Red Cathedral'],
  },
  blueGiant: {
    epithets: ['Tempest', 'Blaze', 'Gale', 'Zenith', 'Fury', 'Spire'],
    relics: ['Fury', 'Blade', 'Gale', 'Sapphire', 'Banner', 'Bright Hour'],
    titles: ['Cobalt Tempest', 'Sapphire Gale', 'Azure Throne', 'Brief Glory', 'White Fury'],
  },
  whiteDwarf: {
    epithets: ['Relic', 'Remnant', 'Frost', 'Requiem', 'Shard', 'Vestige'],
    relics: ['Pearl', 'Diamond', 'Ghost', 'Winter', 'Requiem', 'Memory'],
    titles: ['Pale Relic', 'Diamond Tomb', 'Winter Star', 'Cold Requiem', 'Ivory Ghost'],
  },
  protoDisk: {
    epithets: ['Cradle', 'Nursery', 'Genesis', 'Spiral', 'Confluence', 'Foundry'],
    relics: ['Cradle', 'Loom', 'Wheel', 'First Dust', 'Anvil', 'Garden'],
    titles: ['Turning Wheel', 'Dust Cathedral', 'Unborn Worlds', 'Copper Cradle', 'Slow Genesis'],
    survey: 'cloud',
  },
  supernovaRemnant: {
    epithets: ['Ashfall', 'Shroud', 'Veil', 'Echo', 'Ruin', 'Bloom'],
    relics: ['Wake', 'Shroud', 'Echo', 'Broken Crown', 'Last Word', 'Ashes'],
    titles: ['Shattered Veil', 'Ashen Bloom', 'Hollow Crown', 'Thousand-Year Echo', 'Torn Sky'],
    survey: 'cloud',
  },
  pulsar: {
    epithets: ['Beacon', 'Pulse', 'Signal', 'Cadence', 'Sweep', 'Pharos'],
    relics: ['Lantern', 'Heartbeat', 'Lighthouse', 'Metronome', 'Signal Fire', 'Watchfire'],
    titles: ['Sleepless Lantern', 'Iron Heartbeat', 'Pale Pharos', 'Turning Blade', 'White Signal'],
  },
  blackHole: {
    epithets: ['Deep', 'Abyss', 'Maw', 'Drift', 'Threshold', 'Oblivion'],
    relics: ['Gate', 'Silence', 'Well', 'Last Horizon', 'Eye', 'Descent'],
    titles: ['Silent Threshold', 'Sable Abyss', 'Drowned Light', 'Last Horizon', 'Black Meridian'],
  },
  xrayBinary: {
    epithets: ['Maelstrom', 'Torrent', 'Cascade', 'Siphon', 'Tithe', 'Lance'],
    relics: ['Tithe', 'Lance', 'Hunger', 'Bargain', 'Torrent', 'Thread'],
    titles: ['Devoured Sun', 'Burning Thread', 'Violet Lance', 'Endless Tithe', 'Stolen Fire'],
  },
  binaryBlackHole: {
    epithets: ['Convergence', 'Spiral', 'Eclipse', 'Resonance', 'Collapse', 'Tremor'],
    relics: ['Last Dance', 'Two Gates', 'Spiral', 'Reckoning', 'Dark Twins', 'Tremor'],
    titles: ['Sable Twins', 'Closing Spiral', 'Double Eclipse', 'Final Accord', 'Trembling Dark'],
  },
  cluster: {
    epithets: ['Cluster', 'Assembly', 'Host', 'Lattice', 'Hoard', 'Archive'],
    relics: ['Hoard', 'Choir', 'Thousand Lamps', 'Host', 'Treasury', 'Procession'],
    titles: ['Ancient Choir', 'Thousand Lamps', 'Jewelled Host', 'Crowded Dark', 'Elder Assembly'],
    survey: 'cloud',
  },
  outpost: {
    epithets: ['Waystation', 'Anchorage', 'Landing', 'Crossing', 'Halt', 'Station'],
    relics: ['Rest', 'Harbour', 'Lamp', 'Landing', 'Refuge', 'Crossing'],
    titles: ['Last Lamp', 'Far Harbour', 'Wayfarer Light', 'Long Halt', 'Midnight Anchorage'],
  },
};

/** "HD 441790", from the ranges no real catalogue reaches. */
function surveyNumber(rng: Rng, kind: keyof typeof SURVEYS): string {
  const { prefix, from, to } = rng.pick(SURVEYS[kind]);
  return `${prefix} ${rng.int(from, to)}`;
}

const possessive = (root: string): string => (root.endsWith('s') ? `${root}’` : `${root}’s`);

/**
 * A name for a star system: "Erebus Drift", "Tycho’s Wake", "Lantern of Ix", "The Cinder Twins" or a
 * survey number with or without an epithet. The galactic centre always has its real name.
 */
export function systemName(rng: Rng, archetype: ArchetypeId): string {
  if (archetype === 'sgrA') return 'Sagittarius A*';
  const { epithets, relics, titles, survey = 'star' } = PARTS[archetype];
  // Somebody runs an outpost, so it always has a proper name.
  if (archetype !== 'outpost' && rng.chance(TUNING.surveyChance)) {
    const number = surveyNumber(rng, survey);
    return rng.chance(TUNING.surveyEpithetChance) ? `${number} ${rng.pick(epithets)}` : number;
  }
  const root = rng.pick(NAME_ROOTS);
  switch (rng.weighted(TUNING.patternWeights)) {
    case 0:
      return `${possessive(root)} ${rng.pick(relics)}`;
    case 1:
      return `${root} ${rng.pick(epithets)}`;
    case 2:
      return `${rng.pick(relics)} of ${root}`;
    default:
      return `The ${rng.pick(titles)}`;
  }
}

/** The words of a name that a player would notice hearing twice: "Tycho’s Wake" has Tycho and Wake. */
export const nameWords = (name: string): string[] =>
  name
    .replace(/’s?(?= )/g, '')
    .split(' ')
    .filter((word) => !/^(The|of|HD|HIP|NGC)$/.test(word));

/**
 * Names the systems of one run, so that no word comes up twice: after "Erebus Drift" there is neither
 * another Erebus nor another Drift. Make a new one for each run, and call it once per system.
 */
export function runNamer(): (rng: Rng, archetype: ArchetypeId) => string {
  const used = new Set<string>();
  const repeats = (name: string) => nameWords(name).filter((word) => used.has(word)).length;
  return (rng, archetype) => {
    let best = systemName(rng, archetype);
    if (archetype === 'sgrA') return best;
    for (let i = 1; i < TUNING.freshTries && repeats(best) > 0; i++) {
      const next = systemName(rng, archetype);
      if (repeats(next) < repeats(best)) best = next;
    }
    for (const word of nameWords(best)) used.add(word);
    return best;
  };
}

/** The number alone, because astronomers do not repeat the epithet for each planet. */
const SURVEY_NAME = /^((?:HD|HIP|NGC) \d+)\b/;

/** Name of the planet at `index`, counted outward from the star starting at 0. */
export function planetName(system: string, index: number): string {
  if (system === HOME_SYSTEM_NAME) {
    const planet = HOME_PLANETS[index];
    if (planet) return planet;
  }
  const letter =
    index < TUNING.lettersInUse ? String.fromCharCode('b'.charCodeAt(0) + index) : `${index + 1}`;
  return `${SURVEY_NAME.exec(system)?.[1] ?? system} ${letter}`;
}
