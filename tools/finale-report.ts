/**
 * Flies the reference pilot through many finales and draws some of the flights.
 *
 *   npx tsx tools/finale-report.ts [--seeds 200] [--w 0.6,1.2,2,2.6,3,3.3,3.6] [--draw 0] [--fuel 60]
 *
 * Prints one table row per arrival rapidity and lane: docked flights, time, rations, fuel and heat.
 * `--draw n` also writes out/finale/sheet.svg with n seeds, each flown at rapidity 1.2 and 3.0.
 * `--fuel 0` starts every flight with an empty tank.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { DEFAULT_BALANCE as B } from '../src/contracts/balance';
import type { SystemSpec } from '../src/contracts/system';
import type { TransitInput } from '../src/contracts/transit';
import { generateSystem } from '../src/gen/systems/index';
import { createBrakePolicy } from '../src/gen/systems/sgrA-brake';
import { SAMPLE_CONTEXT, sampleNode } from '../src/gen/systems/testing';
import { transitSim } from '../src/sim/transit';

const LANES = ['port', 'centre', 'starboard'];
const MAX_SECONDS = 150;

const { values } = parseArgs({
  options: {
    seeds: { type: 'string', default: '200' },
    w: { type: 'string', default: '0.6,1.2,2,2.6,3,3.3,3.6' },
    draw: { type: 'string', default: '0' },
    fuel: { type: 'string', default: String(B.run.start.fuel) },
  },
});

const finale = (seed: number) => generateSystem(sampleNode('sgrA', seed, 1), SAMPLE_CONTEXT);
const policy = createBrakePolicy();
const tank = Number(values.fuel);

function fly(spec: SystemSpec, lane: number, w: number) {
  const s = transitSim.create(spec, { lane, w }, B.ship, { ...B.run.start, fuel: tank }, B);
  const input: TransitInput = { anchor: false, steer: 0, boost: false };
  const path: string[] = [];
  let heat = 0;
  policy.reset(s);
  while (s.outcome === null && s.t < MAX_SECONDS) {
    policy.act(s, input);
    transitSim.step(s, input);
    heat = Math.max(heat, s.heat);
    if (s.tick % 12 === 0) path.push(`${s.x.toFixed(1)} ${s.y.toFixed(1)}`);
  }
  const fuel = tank + s.collected.fuel - s.res.fuel;
  return { s, heat, fuel, path };
}

function report(seeds: number, arrivals: number[]): void {
  const specs = Array.from({ length: seeds }, (_, seed) => finale(seed));
  console.log('| Arrival | Lane | Docked | Damage | Slowest, s | Rations | Fuel | Peak heat |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const w of arrivals) {
    for (const [lane, label] of LANES.entries()) {
      const flights = specs.map((spec) => fly(spec, lane, w));
      const docked = flights.filter((f) => f.s.outcome === 'docked').length;
      const damage = flights.reduce((sum, f) => sum + f.s.damageTaken, 0);
      const most = (of: (f: (typeof flights)[number]) => number) =>
        Math.max(...flights.map(of)).toFixed(2);
      console.log(
        `| ${w} | ${label} | ${docked}/${seeds} | ${damage} | ${most((f) => f.s.t)} | ${most((f) => f.s.rationsUsed)} | ${most((f) => f.fuel)} | ${most((f) => f.heat)} |`,
      );
    }
  }
}

const LOOT = {
  fuel: '#5cd6ff',
  snacks: '#ffd35c',
  scrap: '#c9d3e0',
  exotic: '#ff5cf0',
  boost: '#b6ff5c',
  hull: '#ff6b8a',
};
const PATHS = [
  { w: 1.2, colour: '#7dffb0' },
  { w: 3, colour: '#ff9ccb' },
];

function draw(seed: number): string {
  const spec = finale(seed);
  const parts: string[] = [];
  const ring = (x: number, y: number, r: number, style: string) =>
    parts.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" ${style}/>`);
  const line = (points: string[], style: string) =>
    parts.push(`<polyline points="${points.join(' ')}" fill="none" ${style}/>`);
  const at = (body: number, t: number) =>
    transitSim.bodyState(spec, body, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });

  ring(0, 0, spec.radius, 'fill="#0a0a22" stroke="#5a5a9c" stroke-width="2"');
  for (const f of spec.fields) {
    if (f.kind !== 'drag') continue;
    const r = (f.inner + f.outer) / 2;
    ring(
      0,
      0,
      r,
      `fill="none" stroke="#8a3fd6" stroke-opacity=".22" stroke-width="${f.outer - f.inner}"`,
    );
  }
  for (const b of spec.bodies) {
    const now = at(b.id, 0);
    if (b.orbit) {
      const turn = Array.from({ length: 121 }, (_, i) => {
        const p = at(b.id, (i * b.orbit!.period) / 120);
        return `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      });
      line(turn, 'stroke="#fff" stroke-opacity=".2"');
      const next = at(b.id, 5);
      line(
        [`${now.x} ${now.y}`, `${next.x} ${next.y}`],
        'stroke="#fff" stroke-width="3" marker-end="url(#tip)"',
      );
    }
    if (b.heat) ring(now.x, now.y, b.heat.radius, 'fill="#ff7a3c" fill-opacity=".16"');
    if (b.anchor)
      ring(now.x, now.y, b.anchor.ringRadius, 'fill="none" stroke="#6ff2ff" stroke-opacity=".7"');
    const colour = b.kind === 'blackHole' ? '#000' : b.kind === 'station' ? '#ff9ccb' : '#cfe0ff';
    ring(now.x, now.y, b.radius, `fill="${colour}" stroke="#fff"`);
  }
  for (const k of spec.pickups) {
    ring(k.r * Math.cos(k.angle0), k.r * Math.sin(k.angle0), 5, `fill="${LOOT[k.kind]}"`);
  }
  const notes = PATHS.map(({ w, colour }, i) => {
    const lane = (seed + i) % LANES.length;
    const { s, path } = fly(spec, lane, w);
    line(path, `stroke="${colour}" stroke-width="4"`);
    ring(s.x, s.y, spec.dock!.radius, `fill="none" stroke="${colour}" stroke-width="3"`);
    return `<text x="-690" y="${-690 + i * 34}" font-size="28" fill="${colour}">in at ${w}, ${LANES[lane]}: ${s.outcome} at ${s.t.toFixed(0)} s</text>`;
  });
  return `<g transform="scale(1 -1)">${parts.join('')}</g>${notes.join('')}<text x="560" y="-680" font-size="28">seed ${seed}</text>`;
}

function sheet(count: number): string {
  const size = 1480;
  const columns = 3;
  const [w, h] = [columns * size, Math.ceil(count / columns) * size];
  const cells = Array.from({ length: count }, (_, i) => {
    const [x, y] = [(i % columns) + 0.5, Math.floor(i / columns) + 0.5];
    return `<g transform="translate(${x * size} ${y * size})">${draw(i)}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w / 2}" height="${h / 2}" font-family="sans-serif" fill="#dfe3ff"><defs><marker id="tip" viewBox="0 0 6 6" refX="4" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#fff"/></marker></defs><rect width="${w}" height="${h}" fill="#05051a"/>${cells.join('')}</svg>`;
}

const seeds = Number(values.seeds);
if (seeds > 0) report(seeds, values.w.split(',').map(Number));
const drawings = Number(values.draw);
if (drawings > 0) {
  mkdirSync('out/finale', { recursive: true });
  writeFileSync('out/finale/sheet.svg', sheet(drawings));
  console.log(`${drawings} finales drawn to out/finale/sheet.svg`);
}
