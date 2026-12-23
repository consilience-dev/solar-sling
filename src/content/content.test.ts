import { describe, expect, it } from 'vitest';
import { ARCHETYPE_IDS, type ArchetypeId, REGION_IDS, type Rng, UPGRADE_IDS } from '@/contracts';
import * as content from './index';
import {
  ARCHETYPE_NAMES,
  archetypeCodexKey,
  type BarkTrigger,
  CODEX,
  COMMON_LINES,
  CONCEPT_KEYS,
  CREW_LINES,
  codexEntry,
  ENDINGS,
  fill,
  HOME_SYSTEM_NAME,
  LOADING_FACTS,
  NO_REPEAT_WINDOW,
  nameWords,
  PERKS,
  pickLine,
  planetName,
  REGION_NAMES,
  regionCodexKey,
  rememberLine,
  systemName,
  TUTORIAL,
  UPGRADES,
} from './index';

/** Content may not import core, so the tests bring their own small generator. */
function testRng(seed: number): Rng {
  let s = seed >>> 0;
  const float = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(float() * (hi - lo + 1));
  return {
    float,
    int,
    chance: (p: number) => float() < p,
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error('pick from an empty array');
      return items[int(0, items.length - 1)] as T;
    },
    weighted: (weights: readonly number[]) => {
      let left = float() * weights.reduce((sum, w) => sum + w, 0);
      return weights.findIndex((w) => {
        left -= w;
        return left < 0;
      });
    },
  } as unknown as Rng;
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const TRIGGERS = Object.keys(COMMON_LINES) as BarkTrigger[];

/** Every string in the content folder with a path for error messages. */
function allText(): Array<[path: string, text: string]> {
  const out: Array<[string, string]> = [];
  const walk = (value: unknown, path: string) => {
    if (typeof value === 'string') out.push([path, value]);
    else if (value && typeof value === 'object' && !(value instanceof Map))
      for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
  };
  walk(content, 'content');
  return out;
}

describe('codex', () => {
  it('has an entry for every archetype, region and concept', () => {
    for (const id of ARCHETYPE_IDS) expect(codexEntry(archetypeCodexKey(id)), id).toBeDefined();
    for (const id of REGION_IDS) expect(codexEntry(regionCodexKey(id)), id).toBeDefined();
    for (const id of CONCEPT_KEYS) expect(codexEntry(id), id).toBeDefined();
    expect(CODEX).toHaveLength(ARCHETYPE_IDS.length + REGION_IDS.length + 6);
  });

  it('has unique keys', () => {
    expect(new Set(CODEX.map((e) => e.key)).size).toBe(CODEX.length);
  });

  it.each(CODEX.map((e) => [e.key, e] as const))('%s is complete and short', (_key, e) => {
    expect(words(e.body)).toBeLessThanOrEqual(110);
    expect(words(e.body)).toBeGreaterThan(40);
    expect(e.title && e.tagline && e.howItPlays).toBeTruthy();
    expect(e.howItPlays.split(/[.!?](?:\s|$)/).filter(Boolean).length).toBeLessThanOrEqual(3);
    expect(e.licence).not.toBe('');
    expect(e.realExamples.length).toBeLessThanOrEqual(3);
    for (const example of e.realExamples) {
      expect(example.name).toBeTruthy();
      expect(example.note).toMatch(/\.$/);
    }
  });

  it('gives every kind of system two or three real examples', () => {
    for (const id of ARCHETYPE_IDS) {
      expect(codexEntry(archetypeCodexKey(id))!.realExamples.length, id).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('crew lines', () => {
  it('has enough lines for every trigger', () => {
    for (const t of TRIGGERS) {
      expect(COMMON_LINES[t].length, t).toBeGreaterThanOrEqual(t === 'systemEnter' ? 12 : 8);
    }
  });

  it('has entry lines for every archetype', () => {
    for (const id of ARCHETYPE_IDS) {
      const own = CREW_LINES.filter((l) => l.trigger === 'systemEnter' && l.archetype === id);
      expect(own.length, id).toBeGreaterThanOrEqual(2);
    }
  });

  it('keeps lines short, unique and all three voices busy', () => {
    for (const l of CREW_LINES) expect(l.text.length, l.text).toBeLessThanOrEqual(90);
    expect(new Set(CREW_LINES.map((l) => l.id)).size).toBe(CREW_LINES.length);
    expect(new Set(CREW_LINES.map((l) => l.text)).size).toBe(CREW_LINES.length);
    for (const t of TRIGGERS) {
      const voices = new Set(CREW_LINES.filter((l) => l.trigger === t).map((l) => l.speaker));
      expect(voices.size, t).toBe(3);
    }
  });
});

describe('pickLine', () => {
  it('never uses a line for another archetype or region, and never repeats too soon', () => {
    const rng = testRng(7);
    for (const trigger of TRIGGERS) {
      let recent: string[] = [];
      for (let i = 0; i < 400; i++) {
        const archetype = rng.pick(ARCHETYPE_IDS);
        const region = rng.pick(REGION_IDS);
        const line = pickLine(trigger, { archetype, region, recent }, rng);
        expect(line.trigger).toBe(trigger);
        expect([undefined, archetype]).toContain(line.archetype);
        expect([undefined, region]).toContain(line.region);
        expect(recent).not.toContain(line.id);
        recent = rememberLine(recent, line.id);
        expect(recent.length).toBeLessThanOrEqual(NO_REPEAT_WINDOW);
      }
    }
  });

  it('only uses general lines when the place is unknown', () => {
    const rng = testRng(3);
    for (let i = 0; i < 200; i++) {
      const line = pickLine('systemEnter', {}, rng);
      expect(line.archetype).toBeUndefined();
    }
  });

  it('does use the lines written for the place', () => {
    const rng = testRng(11);
    const picked = Array.from({ length: 50 }, () =>
      pickLine('systemEnter', { archetype: 'pulsar' }, rng),
    );
    expect(picked.some((l) => l.archetype === 'pulsar')).toBe(true);
    expect(picked.some((l) => l.archetype === undefined)).toBe(true);
  });

  it('ignores history older than the window', () => {
    const all = COMMON_LINES.boost.map((_, i) => `boost.${i + 1}`);
    expect(() => pickLine('boost', { recent: all }, testRng(1))).not.toThrow();
  });

  it('is deterministic', () => {
    const run = () => {
      const rng = testRng(42);
      return Array.from({ length: 30 }, () => pickLine('cruiseStart', { region: 'cmz' }, rng).id);
    };
    expect(run()).toEqual(run());
  });
});

describe('names', () => {
  const sample = (archetype: ArchetypeId, seed: number, n: number) => {
    const rng = testRng(seed);
    return Array.from({ length: n }, () => systemName(rng, archetype));
  };

  it('is deterministic, tidy and never empty', () => {
    for (const id of ARCHETYPE_IDS) {
      const names = sample(id, 5, 300);
      expect(names).toEqual(sample(id, 5, 300));
      for (const name of names) {
        expect(name).toMatch(/^\S.*\S$/);
        expect(name).not.toMatch(/undefined| {2}/);
        expect(name.length).toBeLessThanOrEqual(28);
      }
    }
  });

  it('gives every kind of system at least 400 different names', () => {
    for (const id of ARCHETYPE_IDS.filter((a) => a !== 'sgrA')) {
      const names = new Set(sample(id, 9, 4000));
      expect(names.size, id).toBeGreaterThan(400);
      // Survey numbers alone would make that easy, so the proper names have to reach it too.
      const proper = [...names].filter((n) => !/\d/.test(n));
      expect(proper.length, id).toBeGreaterThan(400);
    }
  });

  it('uses both survey numbers and proper names, but never a number for an outpost', () => {
    const isSurvey = (n: string) => /^(HD|HIP|NGC) \d+( [A-Z][a-z]+)?$/.test(n);
    for (const id of ARCHETYPE_IDS.filter((a) => a !== 'sgrA' && a !== 'outpost')) {
      const share = sample(id, 9, 1000).filter(isSurvey).length / 1000;
      expect(share, id).toBeGreaterThan(0.15);
      expect(share, id).toBeLessThan(0.35);
    }
    expect(sample('outpost', 9, 500).some((n) => /\d/.test(n))).toBe(false);
  });

  it('never takes the name or number of a real star', () => {
    const real =
      /\b(Sol|Sirius|Vega|Rigel|Mira|Altair|Deneb|Polaris|Antares|Arcturus|Spica|Castor|Pollux|Capella|Aldebaran|Betelgeuse|Procyon|Regulus|Bellatrix|Algol|Mizar|Proxima|Barnard|Wolf|Ross|Luyten|Kepler|Gliese|Kapteyn|Lalande|Lacaille|Groombridge|Struve|Teegarden|TRAPPIST|WASP|TOI|HR|GJ|PSR)\b/i;
    // The last entry of each real catalogue.
    const lastReal: Record<string, number> = { HD: 359083, HIP: 120416, NGC: 7840 };
    for (const id of ARCHETYPE_IDS)
      for (const name of sample(id, 2, 1000)) {
        expect(name).not.toMatch(real);
        const survey = /^([A-Z]+) (\d+)/.exec(name);
        if (survey) expect(Number(survey[2]), name).toBeGreaterThan(lastReal[survey[1]!]!);
      }
  });

  it('splits a name into the words that must not repeat', () => {
    expect(nameWords('Eurydice’s Dark Twins')).toEqual(['Eurydice', 'Dark', 'Twins']);
    expect(nameWords('Lantern of Erebus')).toEqual(['Lantern', 'Erebus']);
    expect(nameWords('The Cinder Twins')).toEqual(['Cinder', 'Twins']);
    expect(nameWords('Erebus’ Shroud')).toEqual(['Erebus', 'Shroud']);
    expect(nameWords('HD 441790 Ashfall')).toEqual(['441790', 'Ashfall']);
  });

  it('names planets', () => {
    expect(planetName('HD 441790', 0)).toBe('HD 441790 b');
    expect(planetName('HD 441790 Ashfall', 1)).toBe('HD 441790 c');
    expect(planetName('Erebus Drift', 2)).toBe('Erebus Drift d');
    expect(planetName(HOME_SYSTEM_NAME, 0)).toBe('Aster');
    expect(planetName(HOME_SYSTEM_NAME, 3)).toBe('Meridian');
    const many = Array.from({ length: 40 }, (_, i) => planetName('Vela Reach', i));
    expect(new Set(many).size).toBe(many.length);
  });
});

describe('strings', () => {
  it('covers every upgrade, archetype and region', () => {
    for (const id of UPGRADE_IDS) {
      expect(UPGRADES[id].name, id).toBeTruthy();
      expect(UPGRADES[id].description.length, id).toBeLessThanOrEqual(70);
    }
    for (const id of ARCHETYPE_IDS) expect(ARCHETYPE_NAMES[id], id).toBeTruthy();
    for (const id of REGION_IDS) expect(REGION_NAMES[id], id).toBeTruthy();
  });

  it('has enough perks, facts, endings and tutorial prompts', () => {
    // The perks listed in 07-economy-and-difficulty §4.
    expect(PERKS.map((p) => p.id).sort()).toEqual([
      'afterburner',
      'bumperCar',
      'chainLightning',
      'coldFusion',
      'coldLine',
      'cometTail',
      'doubleDodge',
      'flywheel',
      'gourmet',
      'gravitySurfer',
      'haggler',
      'heatSink',
      'leftovers',
      'longLine',
      'magnetBoots',
      'oneMoreLine',
      'ricochetPlating',
      'scanner',
      'secondBreakfast',
      'secondHelping',
      'solarSail',
      'tailwind',
      'tipJar',
      'whipcrack',
      'winchMotor',
      'wreckingBall',
    ]);
    expect(LOADING_FACTS).toHaveLength(20);
    for (const ending of Object.values(ENDINGS))
      expect(ending.summaries.length).toBeGreaterThanOrEqual(2);
    expect(Object.keys(TUTORIAL)).toHaveLength(8);
    for (const key of Object.keys(TUTORIAL)) expect(key).toMatch(/^tutorial\./);
  });

  it('fills placeholders and leaves unknown ones visible', () => {
    expect(fill('Rings {passed}/{total}', { passed: 0, total: 5 })).toBe('Rings 0/5');
    expect(fill('{missing}', {})).toBe('{missing}');
  });
});

describe('all text', () => {
  it('has no stray spaces, straight apostrophes or doubled words', () => {
    for (const [path, text] of allText()) {
      expect(text, path).toBe(text.trim());
      expect(text, path).not.toMatch(/ {2}|'|"/);
      expect(text, path).not.toMatch(/\b(the|a|an|of|to|and|is|in|it) \1\b/i);
    }
  });
});
