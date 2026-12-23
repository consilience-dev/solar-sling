/**
 * Draws generated star systems as SVG, to judge layouts without the renderer.
 *
 *   npx tsx tools/system-svg.ts [archetype|home|all] [--seeds 6] [--tier 0.5] [--sheet]
 *
 * Writes out/systems/<archetype>-<seed>.svg, or one contact sheet per archetype with --sheet.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ARCHETYPE_IDS, type ArchetypeId } from '../src/contracts/galaxy';
import type { BodySpec, HazardSpec, SystemSpec } from '../src/contracts/system';
import { passThroughLane } from '../src/gen/systems/checks';
import { generateSystem, homeSystem } from '../src/gen/systems/index';
import { orbitBeta } from '../src/gen/systems/rails';
import { SAMPLE_CONTEXT, sampleNode } from '../src/gen/systems/testing';
import { transitSim } from '../src/sim/transit';

const OUT = 'out/systems';
const LOOT = {
  fuel: '#5cd6ff',
  snacks: '#ffd35c',
  scrap: '#c9d3e0',
  exotic: '#ff5cf0',
  boost: '#b6ff5c',
  hull: '#ff6b8a',
};
const HAZARD = '#ff7a3c';

const at = (spec: SystemSpec, body: number, t: number) =>
  transitSim.bodyState(spec, body, t, { x: 0, y: 0, vx: 0, vy: 0, radius: 0 });
const n = (x: number) => x.toFixed(1);
const circle = (x: number, y: number, r: number, style: string) =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${style}/>`;
/** Annular wedge around (x, y). */
function wedge(x: number, y: number, r0: number, r1: number, mid: number, half: number): string {
  const p = (r: number, a: number) => `${n(x + r * Math.cos(a))} ${n(y + r * Math.sin(a))}`;
  const [a, b] = [mid - half, mid + half];
  const big = half > Math.PI / 2 ? 1 : 0;
  return `<path d="M${p(r0, a)} L${p(r1, a)} A${n(r1)} ${n(r1)} 0 ${big} 1 ${p(r1, b)} L${p(r0, b)} A${n(r0)} ${n(r0)} 0 ${big} 0 ${p(r0, a)}Z" fill="${HAZARD}" fill-opacity=".25" stroke="${HAZARD}"/>`;
}

function colourOf(b: BodySpec): string {
  const v = b.visual;
  if (v.type === 'planet') return v.palette[1];
  if (v.type === 'station') return '#ff9ccb';
  if (v.type === 'blackHole') return '#000';
  if (v.type !== 'star') return '#cfe8ff';
  if (v.tempK < 3000) return '#e0603a';
  if (v.tempK < 4500) return '#ff9a4a';
  if (v.tempK < 6500) return '#ffd98a';
  return '#cfe0ff';
}

function drawHazard(spec: SystemSpec, h: HazardSpec): string {
  const { x, y } = at(spec, h.body, 0);
  switch (h.kind) {
    case 'belt':
      return h.rocks
        .map((k) =>
          circle(
            x + k.r * Math.cos(k.angle0),
            y + k.r * Math.sin(k.angle0),
            k.radius,
            `fill="${HAZARD}"`,
          ),
        )
        .join('');
    case 'flare':
      return h.events
        .slice(0, 4)
        .map((e) => wedge(x, y, spec.bodies[h.body]!.radius, e.range, e.angle, e.halfWidth))
        .join('');
    case 'beam':
      return Array.from({ length: h.count }, (_, i) =>
        wedge(x, y, h.innerRadius, h.length, h.phase0 + (i * 2 * Math.PI) / h.count, h.halfWidth),
      ).join('');
    case 'shell':
      return circle(x, y, h.maxRadius, `fill="none" stroke="${HAZARD}" stroke-dasharray="3 8"`);
    case 'jet':
      return wedge(x, y, h.innerRadius, h.length, h.angle, h.halfWidth);
  }
}

/** The system in its own frame, +y up, at t = 0. */
function drawSystem(spec: SystemSpec, safeLane: number): string {
  const R = spec.radius;
  const parts = [circle(0, 0, R, 'fill="#0a0a22" stroke="#5a5a9c" stroke-width="2"')];
  spec.entryLanes.forEach((lane, i) => {
    const y = Math.sqrt(R * R - lane.offset * lane.offset);
    parts.push(
      `<line x1="${n(lane.offset)}" x2="${n(lane.offset)}" y1="${n(-y)}" y2="${n(y)}" stroke="${i === safeLane ? '#7dffb0' : '#8f8cff'}" stroke-opacity=".7" stroke-dasharray="6 8" stroke-width="2"/>`,
    );
  });
  for (const bearing of spec.exitBearings) {
    const [x, y] = [R * Math.sin(bearing), R * Math.cos(bearing)];
    parts.push(circle(x, y, 9, 'fill="none" stroke="#7dffb0" stroke-width="3"'));
  }
  for (const f of spec.fields) {
    const c = at(spec, f.body, 0);
    const r = f.kind === 'drag' ? f.outer : f.kind === 'gravity' ? f.maxRadius : f.radius;
    parts.push(circle(c.x, c.y, r, 'fill="#8a3fd6" fill-opacity=".08" stroke="#8a3fd6"'));
  }
  for (const h of spec.hazards) parts.push(drawHazard(spec, h));
  for (const b of spec.bodies) {
    const c = at(spec, b.id, 0);
    if (b.orbit) {
      const host = b.parent < 0 ? { x: 0, y: 0 } : at(spec, b.parent, 0);
      parts.push(
        circle(host.x, host.y, b.orbit.a, 'fill="none" stroke="#fff" stroke-opacity=".18"'),
      );
      // Arrow: where the body will be in two seconds.
      const next = at(spec, b.id, 2);
      parts.push(
        `<line x1="${n(c.x)}" y1="${n(c.y)}" x2="${n(next.x)}" y2="${n(next.y)}" stroke="#7dffb0" stroke-width="2.5" marker-end="url(#tip)"/>`,
      );
    }
    if (b.heat) parts.push(circle(c.x, c.y, b.heat.radius, `fill="${HAZARD}" fill-opacity=".12"`));
    if (b.anchor) {
      parts.push(
        circle(c.x, c.y, b.anchor.ringRadius, 'fill="none" stroke="#6ff2ff" stroke-opacity=".8"'),
      );
    }
    parts.push(circle(c.x, c.y, b.radius, `fill="${colourOf(b)}" stroke="#fff" stroke-width=".6"`));
    if (b.orbit && b.kind !== 'moon') {
      const cls = b.visual.type === 'planet' ? b.visual.class : b.kind;
      parts.push(
        `<text transform="translate(${n(c.x)} ${n(c.y - b.radius - 13)}) scale(1 -1)" font-size="15" text-anchor="middle">${cls} ${orbitBeta(b.orbit).toFixed(2)}c</text>`,
      );
    }
  }
  for (const k of spec.pickups) {
    const host = k.body < 0 ? { x: 0, y: 0 } : at(spec, k.body, 0);
    parts.push(
      circle(
        host.x + k.r * Math.cos(k.angle0),
        host.y + k.r * Math.sin(k.angle0),
        3,
        `fill="${LOOT[k.kind]}"`,
      ),
    );
  }
  return `<g transform="scale(1 -1)">${parts.join('')}</g>`;
}

function sheet(cells: { spec: SystemSpec; safeLane: number }[], columns: number): string {
  const size = 2 * Math.max(...cells.map((c) => c.spec.radius)) + 70;
  const rows = Math.ceil(cells.length / columns);
  const body = cells.map(({ spec, safeLane }, i) => {
    const x = (i % columns) * size + size / 2;
    const y = Math.floor(i / columns) * size + size / 2;
    const title = `${spec.archetype} seed ${spec.nodeId} · tier ${spec.tier} · R ${n(spec.radius)}`;
    return `<g transform="translate(${x} ${y})"><text x="${-size / 2 + 20}" y="${-size / 2 + 40}" font-size="30">${title}</text>${drawSystem(spec, safeLane)}</g>`;
  });
  const [w, h] = [columns * size, rows * size];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${n(w / 2)}" height="${n(h / 2)}" font-family="sans-serif" fill="#dfe3ff"><defs><marker id="tip" viewBox="0 0 6 6" refX="4" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#7dffb0"/></marker></defs><rect width="${w}" height="${h}" fill="#05051a"/>${body.join('')}</svg>`;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seeds: { type: 'string', default: '6' },
    tier: { type: 'string' },
    sheet: { type: 'boolean', default: false },
  },
});
const which = positionals[0] ?? 'all';
const wanted = [...ARCHETYPE_IDS, 'home' as const].filter((id) => which === 'all' || which === id);
if (wanted.length === 0) {
  console.error(`unknown archetype '${which}', expected home, all or ${ARCHETYPE_IDS.join(', ')}`);
  process.exit(1);
}
const seeds = Number(values.seeds);
mkdirSync(OUT, { recursive: true });
for (const id of wanted) {
  const cells = Array.from({ length: seeds }, (_, seed) => {
    const tier = values.tier === undefined ? seed / Math.max(1, seeds - 1) : Number(values.tier);
    const home = id === 'home';
    const node = sampleNode(home ? 'sunlike' : (id as ArchetypeId), seed, home ? 0 : tier);
    const spec = (home ? homeSystem : generateSystem)(node, SAMPLE_CONTEXT);
    return { spec, safeLane: passThroughLane(spec, { ...SAMPLE_CONTEXT, node }) };
  });
  if (values.sheet) writeFileSync(`${OUT}/${id}.svg`, sheet(cells, 3));
  else
    for (const [seed, c] of cells.entries())
      writeFileSync(`${OUT}/${id}-${seed}.svg`, sheet([c], 1));
}
console.log(`${wanted.length} archetype(s), ${seeds} seed(s) each, written to ${OUT}/`);
