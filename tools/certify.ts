/**
 * Certifies systems in bulk and reports how many are fair.
 *
 *   npm run certify -- [--archetype sunlike] [--count 20] [--tier 0.5] [--w 1.2] [--first 0] [--fly 20]
 *
 * Without --tier the systems are spread over all tiers. Without --w each is entered at par rapidity.
 * With --fly every passing system is flown that often by a careful beginner with shaky timing.
 * Uses the generators once they exist and the hand-made fixtures otherwise (or with --fixtures).
 * Systems that needed their fallback are drawn to out/certify/<archetype>-<seed>.svg.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  type CertifiedSystem,
  certify,
  certifyNode,
  flyPolicy,
  medalBars,
  planFollower,
  SystemSolver,
  type SystemSource,
} from '../src/bots';
import { shakyPilot } from '../src/bots/testing';
import {
  ARCHETYPE_IDS,
  type ArchetypeId,
  type BalanceConfig,
  type BodyState,
  DEFAULT_BALANCE,
  type MapNode,
  type SystemSpec,
} from '../src/contracts';
import { makeRng } from '../src/core/prng';
import { TRANSIT_FIXTURES, transitSim } from '../src/sim/transit';
import type { SimState } from '../src/sim/transit/state';

/** The slingshot numbers of contracts v7, so that this tool can test the reel before they land. */
const BALANCE: BalanceConfig = {
  ...DEFAULT_BALANCE,
  run: { ...DEFAULT_BALANCE.run, startW: 0.6 },
  transit: { ...{ reelAuto: 0.3, reelK: 0.5, windK: 0.1 }, ...DEFAULT_BALANCE.transit },
};
const OUT = 'out/certify';
const { values } = parseArgs({
  options: {
    archetype: { type: 'string', default: 'all' },
    count: { type: 'string', default: '20' },
    first: { type: 'string', default: '0' },
    tier: { type: 'string' },
    w: { type: 'string' },
    fly: { type: 'string', default: '0' },
    fixtures: { type: 'boolean', default: false },
  },
});
const count = Number(values.count);
const first = Number(values.first);
const { startW, endParW, diskLayers } = BALANCE.run;

/** The parts of src/gen/systems this tool needs. Loaded by path, because it may not be there yet. */
interface Generators {
  generateSystem: SystemSource['generate'];
  ARCHETYPES: Record<ArchetypeId, { fallback(p: object): SystemSpec }>;
  sampleNode(archetype: ArchetypeId, seed: number, tier: number): MapNode;
}
const GEN = new URL('../src/gen/systems/', import.meta.url);

async function loadGenerators(): Promise<Generators | null> {
  if (values.fixtures || !existsSync(new URL('testing.ts', GEN))) return null;
  const main = await import(new URL('index.ts', GEN).href);
  return { ...main, ...(await import(new URL('testing.ts', GEN).href)) };
}

interface Row extends CertifiedSystem {
  id: string;
  target: number;
  ms: number;
}

const quantile = (list: number[], q: number): number =>
  [...list].sort((a, b) => a - b)[Math.round(q * (list.length - 1))] ?? Number.NaN;
const times = (x: number): string => `${x.toFixed(2)}x`;
const spread = (list: number[], show: (x: number) => string): string =>
  [0.1, 0.5, 0.9].map((q) => show(quantile(list, q))).join(' / ');

function steadySilver({ certificate, spec, target }: Row): boolean {
  const entry = { lane: certificate.ace?.lane ?? 1, w: certificate.wIn };
  const need = medalBars(BALANCE).silver * target;
  const solver = new SystemSolver(spec, BALANCE.ship, BALANCE);
  return solver.simple(entry, BALANCE.par.simpleJitterMs, { need }) !== null;
}

function report(name: string, rows: Row[]): void {
  const passed = rows.filter((r) => r.certificate.ok);
  const within3 = rows.filter((r) => !r.usedFallback && r.attempts <= 3);
  const share = (n: number) => `${((100 * n) / rows.length).toFixed(0)}%`;
  const gains = (pick: (r: Row) => number) =>
    rows.map((r) => (r.target > 0 ? pick(r) / r.target : 0));
  const tries = new Map<string, number>();
  for (const r of rows) {
    const key = r.usedFallback ? 'fallback' : String(r.attempts);
    tries.set(key, (tries.get(key) ?? 0) + 1);
  }
  const line = [
    `${name.padEnd(17)} ok ${share(passed.length).padStart(4)}`,
    `within 3 ${share(within3.length).padStart(4)}`,
    `ace ${spread(
      gains((r) => r.certificate.ace?.earned ?? 0),
      times,
    )}`,
    `simple ${spread(
      gains((r) => r.certificate.simpleWorstDw),
      times,
    )}`,
    `ms ${spread(
      rows.map((r) => r.ms),
      (x) => x.toFixed(0),
    )}`,
    `tries ${[...tries]
      .sort()
      .map(([k, n]) => `${k}:${n}`)
      .join(' ')}`,
  ];
  console.log(line.join(' | '));
  const reach = (bar: number, pick: (r: Row) => number) =>
    share(rows.filter((r) => pick(r) >= bar * r.target).length);
  // Certificates stop at bronze, so silver gets a proof of its own.
  const silver = share(rows.filter(steadySilver).length);
  const bronze = share(rows.filter((r) => r.certificate.simple !== null).length);
  const gold = reach(medalBars(BALANCE).gold, (r) => r.certificate.ace?.earned ?? 0);
  console.log(
    `    medals: beginner bronze ${bronze}, beginner silver ${silver}, expert gold ${gold}`,
  );
  // Rejections grouped by reason, with the numbers taken out.
  const causes = new Map<string, string[]>();
  for (const r of rows) {
    for (const reason of r.rejected) {
      const cause = reason.replace(/-?\d+\.\d+/g, '#');
      causes.set(cause, [...(causes.get(cause) ?? []), r.id]);
    }
  }
  for (const [cause, ids] of causes) {
    const some = [...new Set(ids)].slice(0, 4).join(', ');
    console.log(`    ${ids.length} rejected: ${cause} (${some})`);
  }
}

/** Share of flights that keep the promise of the certificate, at the timings it covers and in between. */
function flyAll(rows: Row[], flights: number): void {
  const tally = { corners: 0, cornersShort: 0, any: 0, anyShort: 0 };
  for (const { certificate, spec, target } of rows) {
    if (!certificate.ok || certificate.simple === null || spec.dock !== null) continue;
    const gain = Math.min(target * medalBars(BALANCE).bronze, certificate.simpleWorstDw) - 1e-6;
    const entry = { lane: certificate.simple.lane, w: certificate.wIn };
    const fly = shakyPilot(new SystemSolver(spec, BALANCE.ship, BALANCE), entry, gain);
    const rng = makeRng(spec.seed);
    for (let i = 0; i < flights; i++) {
      const corners = i % 2 === 0;
      const { state, stuck } = fly(rng, corners);
      const short = stuck || state.damageTaken > 0 || (state as SimState).dwEarned < gain;
      tally[corners ? 'corners' : 'any']++;
      if (short) tally[corners ? 'cornersShort' : 'anyShort']++;
    }
  }
  const { corners, cornersShort, any, anyShort } = tally;
  console.log(`    flown: ${cornersShort} of ${corners} short at -80, 0, +80 ms`);
  console.log(`    flown: ${anyShort} of ${any} short at any timing in between`);
}

/** The system at t = 0 with the ace line, for a look at what went wrong. */
function draw(row: Row): string {
  const { spec, certificate } = row;
  const at: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  const circle = (x: number, y: number, r: number, style: string) =>
    `<circle cx="${x.toFixed(1)}" cy="${(-y).toFixed(1)}" r="${r.toFixed(1)}" ${style}/>`;
  const parts = [circle(0, 0, spec.radius, 'fill="#0b1020" stroke="#445"')];
  for (const b of spec.bodies) {
    if (b.parent < 0 && b.orbit)
      parts.push(circle(0, 0, b.orbit.a, 'fill="none" stroke="#333c60"'));
    transitSim.bodyState(spec, b.id, 0, at);
    parts.push(circle(at.x, at.y, at.radius, `fill="${b.collide === 'burn' ? '#fc6' : '#8cf'}"`));
    if (b.anchor) {
      parts.push(circle(at.x, at.y, b.anchor.ringRadius, 'fill="none" stroke="#6ff"'));
    }
  }
  if (certificate.ace) {
    const solver = new SystemSolver(spec, BALANCE.ship, BALANCE);
    const s = solver.launch({ lane: certificate.ace.lane, w: certificate.wIn });
    const follow = planFollower(certificate.ace);
    const path: string[] = [];
    flyPolicy(s, {
      reset: follow.reset,
      act(state, out) {
        if (state.tick % 6 === 0) path.push(`${state.x.toFixed(1)},${(-state.y).toFixed(1)}`);
        follow.act(state, out);
      },
    });
    parts.push(`<polyline points="${path.join(' ')}" fill="none" stroke="#fff" stroke-width="2"/>`);
  }
  const R = spec.radius;
  const text = certificate.reasons
    .map(
      (r, i) => `<text x="${-R}" y="${-R + 20 * (i + 1)}" fill="#fff" font-size="16">${r}</text>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" width="900">${parts.join('')}${text}</svg>\n`;
}

const gen = await loadGenerators();
if (gen === null) {
  console.log('hand-made fixtures, one certificate each');
  for (const [name, { spec }] of Object.entries(TRANSIT_FIXTURES)) {
    const w = Number(values.w ?? startW);
    const t0 = performance.now();
    const c = certify(spec, w, BALANCE.ship, BALANCE);
    const ms = performance.now() - t0;
    const gain = `ace +${(c.ace?.earned ?? 0).toFixed(3)}, simple +${c.simpleWorstDw.toFixed(3)}`;
    console.log(
      `${name.padEnd(12)} ${c.ok ? 'ok  ' : 'FAIL'} ${gain}, ${ms.toFixed(0)} ms ${c.reasons.join('; ')}`,
    );
  }
} else {
  const { generateSystem, ARCHETYPES, sampleNode } = gen;
  const source: SystemSource = {
    generate: generateSystem,
    fallback: (node, ctx) => ARCHETYPES[node.archetype].fallback({ ...ctx, node }),
  };
  const wanted = ARCHETYPE_IDS.filter((a) => [a, 'all'].includes(values.archetype));
  if (wanted.length === 0) throw new Error(`unknown archetype '${values.archetype}'`);
  console.log(`${count} systems each. Gains in units of par times boost: 10% / median / 90%.`);
  for (const archetype of wanted) {
    const rows: Row[] = [];
    for (let i = 0; i < count; i++) {
      const tier = values.tier === undefined ? (i + 0.5) / count : Number(values.tier);
      const node = sampleNode(archetype, first + i, tier);
      const dwPar = archetype === 'outpost' ? 0 : (endParW - startW) / (diskLayers + 2);
      const wIn = values.w === undefined ? startW + (endParW - startW) * tier : Number(values.w);
      const ctx = {
        dwPar,
        exitBearings: [-0.12, 0.15],
        balance: BALANCE,
        stats: BALANCE.ship,
        wIn,
      };
      const t0 = performance.now();
      const result = certifyNode(node, ctx, source);
      const ms = performance.now() - t0;
      const row = {
        ...result,
        id: `${archetype}-${first + i}`,
        target: dwPar * node.boostFactor,
        ms,
      };
      rows.push(row);
      if (!result.usedFallback) continue;
      mkdirSync(OUT, { recursive: true });
      writeFileSync(`${OUT}/${row.id}.svg`, draw(row));
      console.log(
        `  ${row.id}: fallback, ${result.certificate.ok ? 'ok' : result.certificate.reasons.join('; ')}`,
      );
    }
    report(archetype, rows);
    if (Number(values.fly) > 0) flyAll(rows, Number(values.fly));
  }
}
