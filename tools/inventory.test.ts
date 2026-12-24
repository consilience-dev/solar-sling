import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARCHETYPE_IDS } from '../src/contracts';
import { MAPS } from '../src/pieces';
import {
  ASSETS,
  CHECKS,
  DOES,
  type FlightAnswer,
  HAPPENINGS,
  isCourse,
  isThing,
  OWNERS,
  PARTS,
  type PhysicsAnswer,
  PLUMBING,
  partOf,
  verdictOf,
  wordsOf,
} from '../src/pieces/assets';
import { loadShots } from '../src/render/shots/registry';
import { bodies, ground, voyage } from '../src/sim';
import { filesOf, foldersIn, isClaimed, watched } from './inventory-files';
import { stepOf } from './inventory-view';

const ids = new Set(ASSETS.map((a) => a.id));
const things = ASSETS.filter(isThing);
const answersOf = (id: string) => things.find((t) => t.id === id)!.answers;
const all = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];

const HOW = `
Every file that draws, sounds or says something belongs to an asset in src/pieces/assets, so that a new ability or a new
look reaches it. Add it to the "files" of the asset it draws, write a new entry if it draws something new, or name it in
PLUMBING (shared.ts) with the reason if a player never sees or hears it. Unclaimed:`;

describe('the inventory has everything', () => {
  it('claims every file that a player sees or hears', () => {
    const lost = watched.filter((f) => !isClaimed(f));
    expect(lost, `${HOW}\n${lost.map((f) => `  src/${f}`).join('\n')}\n`).toEqual([]);
  });
  it('names nothing that is gone', () => {
    const claims = [
      ...ASSETS.flatMap((a) => a.files.map((f) => `${a.id}: ${f}`)),
      ...Object.keys(PLUMBING).map((f) => `PLUMBING: ${f}`),
    ];
    expect(claims.filter((c) => filesOf(c.slice(c.indexOf(': ') + 2)).length === 0)).toEqual([]);
  });
  it('has every body, system, world, map and mode of the lists that the game reads', () => {
    const wanted = [
      ...all(bodies.CATALOGUE).map((id) => `body/${id}`),
      ...all(bodies.SYSTEMS).map((id) => `system/${id}`),
      ...voyage.SYSTEMS.flatMap((s) => s.bodies).map(({ id }) => `voyage/${id}`),
      ...Object.keys(ground.WORLD_GROUNDS).map((id) => `voyage/${id}`),
      ...MAPS.map(({ id }) => `map/${id}`),
      ...ARCHETYPE_IDS.map((id) => `map/sling-${id}`),
      ...foldersIn('sim/modes').map((id) => `mode/${id}`),
    ];
    expect(wanted.filter((id) => !ids.has(id))).toEqual([]);
  });
  it('has one entry for each id, and a way to tell everything about it', () => {
    expect(ids.size).toBe(ASSETS.length);
    expect(ASSETS.filter((a) => !a.name || !a.about || !a.places.length)).toEqual([]);
    const answers = things.flatMap((t) =>
      [
        ...all(DOES).map((d) => t.answers[d]),
        ...all(CHECKS).map((c) => t.checks[c]),
        ...all(HAPPENINGS).flatMap((h) => all(PARTS).map((p) => partOf(t.answers[h], p))),
      ].map((a) => ({ id: t.id, says: wordsOf(a), verdict: verdictOf(a) })),
    );
    expect(answers.filter((a) => !/^[A-Z].+\.$/.test(a.says))).toEqual([]);
  });
});

describe('the inventory tells the truth', () => {
  it('says of each body what its numbers do to a ship', () => {
    for (const id of all(bodies.CATALOGUE)) {
      const body = bodies.bodyOf(id);
      const { rocks, pulls, lamps } = bodies.effectsOf({
        ...{ id, version: 1, scale: bodies.scaleFor(body, 500, 50) },
        charge: 1,
        bodies: body,
      });
      const says = answersOf(`body/${id}`);
      expect([id, verdictOf(says.pulls) === 'yes']).toEqual([id, pulls.length > 0]);
      expect([id, verdictOf(says.blocks) === 'yes']).toEqual([id, rocks.length > 0]);
      expect([id, verdictOf(says.shines) === 'yes']).toEqual([id, lamps.length > 0]);
    }
  });
  it('says that a ship can land just where a world of the flight has ground', () => {
    for (const body of voyage.SYSTEMS.flatMap((s) => s.bodies).filter((b) => b.kind === 'rock')) {
      const entered = answersOf(`voyage/${body.id}`).entered;
      const hasGround = ground.groundFor(body) !== null;
      expect([body.id, verdictOf(partOf(entered, 'rule')) === 'yes']).toEqual([body.id, hasGround]);
    }
  });
  it('shows stills that exist', async () => {
    const { shots } = await loadShots();
    const previews = ['preview.ts', 'race/previews.ts', 'race/crossing/previews.ts']
      .concat(['race/timeline/previews.ts', 'race/approach/previews.ts'])
      .concat(
        ['arrival/mock.ts', 'codex/mock.ts', 'ending/mock.ts', 'upgrade/mock.ts'].map(
          (f) => `screens/${f}`,
        ),
      )
      .concat('screens/map/previews.ts')
      .map((f) => readFileSync(join(import.meta.dirname, '../src/ui', f), 'utf8'))
      .join('\n');
    const hasPreview = (name: string) =>
      new RegExp(`^\\s*'?${name}'?[:(]|PREVIEWS(\\.|\\[')${name}\\b`, 'm').test(previews) ||
      // One for each lesson and hint, made in a loop.
      previews.includes(`PREVIEWS[\`${name.split('-')[0]}-\${`);
    const known = (still: string) =>
      still.startsWith('ui:') ? hasPreview(still.slice(3)) : shots.has(still);
    const shown = ASSETS.flatMap((a) =>
      [a.still, ...(isThing(a) ? [a.far, a.near] : [])].map((still) => ({ id: a.id, still })),
    );
    expect(shown.filter(({ still }) => still && !known(still))).toEqual([]);
    // Everything that stands in space can be seen on the sheet, but for the system that no picture holds.
    expect(things.filter((t) => !t.still).map((t) => t.id)).toEqual(['system/two-suns']);
  });
  it('takes no yes for a check without the place where it stands', () => {
    // These lines are the test: `npm run typecheck` fails once one of them compiles.
    // @ts-expect-error: which part of the rulebook?
    const physics: PhysicsAnswer = 'yes: Its size is right.';
    // @ts-expect-error: which section of the flight notes?
    const flight: FlightAnswer = 'yes: It flies well.';
    expect([physics, flight].map((a) => verdictOf(a))).toEqual(['yes', 'yes']);
  });
  it('says of each map and mode whether it is accepted in flight, and of each asset who has it', () => {
    const flown = ASSETS.filter((a) => a.kind === 'map' || a.kind === 'mode');
    expect(flown.filter((a) => !isCourse(a) || !/^[A-Z].+\.$/.test(wordsOf(a.flight)))).toEqual([]);
    expect(ASSETS.filter((a) => !OWNERS[a.owner])).toEqual([]);
  });
  it('calls a thing flown once physics and flight have both said yes, and not before', () => {
    for (const t of things) {
      const isYes = [t.checks.physics, t.checks.flight].every((a) =>
        ['yes', 'never'].includes(verdictOf(a)),
      );
      expect([t.id, stepOf(t) !== 'listed']).toEqual([t.id, isYes]);
    }
    expect(stepOf(things.find((t) => t.id === 'body/white-dwarf')!)).toBe('flown');
    expect(stepOf(things.find((t) => t.id === 'body/red-giant')!)).toBe('listed');
    expect(stepOf(ASSETS.find((a) => a.kind === 'sound')!)).toBeUndefined();
  });
  it('calls an asset complete only when nothing is missing', () => {
    for (const t of things.filter((t) => stepOf(t) === 'complete')) {
      const open = all(HAPPENINGS).filter((h) =>
        all(PARTS).some((p) => ['no', 'part'].includes(verdictOf(partOf(t.answers[h], p)))),
      );
      expect([t.id, open]).toEqual([t.id, []]);
    }
  });
});
