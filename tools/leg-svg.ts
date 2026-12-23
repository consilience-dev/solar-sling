/**
 * Draws generated legs: top view (x, z) and side view (y, z), flown from left to right.
 *
 *   npx tsx tools/leg-svg.ts [--seed 7] [--node 0,4,9] [--out out/legs]
 *
 * Without --node it draws one leg per region.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { DEFAULT_BALANCE } from '../src/contracts/balance';
import type { CruiseHazard, CruisePickup, LegSpec } from '../src/contracts/cruise';
import type { GalaxyMap } from '../src/contracts/galaxy';
import { generateMap } from '../src/gen/galaxy';
import { generateLeg, legTier } from '../src/gen/leg';

const VIEW = {
  /** Pixels per cruise unit, the same on both axes so that turns look as steep as they are. */
  scale: 0.25,
  margin: 24,
  header: 30,
  topReach: 1650,
  sideReach: 420,
};
const COLOURS = {
  back: '#0a0c1c',
  text: '#c9d3e0',
  faint: '#3a4270',
  ring: '#6ff2ff',
  rogue: '#8d7bff',
  debris: '#ff7a3c',
  dust: '#b8763a',
  darkCloud: '#5b5f8a',
  flyby: '#7dffb0',
  fuel: '#5cd6ff',
  snacks: '#ffd35c',
  scrap: '#c9d3e0',
};

type Project = (p: { x: number; y: number; z: number }) => [number, number];

const n = (value: number): string => value.toFixed(1);
const circle = (at: [number, number], r: number, style: string): string =>
  `<circle cx="${n(at[0])}" cy="${n(at[1])}" r="${n(r)}" ${style}/>`;
const line = (a: [number, number], b: [number, number], style: string): string =>
  `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" ${style}/>`;

function drawHazard(h: CruiseHazard, at: Project): string {
  const r = h.radius * VIEW.scale;
  const fill = `fill="${COLOURS[h.kind]}"`;
  if (h.kind === 'dust' || h.kind === 'darkCloud')
    return circle(at(h), r, `${fill} opacity="0.45"`);
  if (h.kind === 'debris') return circle(at(h), Math.max(r, 2), fill);
  const ring = `fill="none" stroke="${COLOURS.flyby}" stroke-dasharray="3 2"`;
  return circle(at(h), r, fill) + circle(at(h), h.flybyRadius * VIEW.scale, ring);
}

function drawPickup(p: CruisePickup, at: Project): string {
  const colour = COLOURS[p.kind as 'fuel' | 'snacks' | 'scrap'];
  const isBloom = p.kind === 'fuel' && p.amount > DEFAULT_BALANCE.cruise.padWispFuel;
  if (isBloom) return circle(at(p), 6, `fill="${colour}" stroke="#ffffff"`);
  return circle(at(p), 2.4, `fill="${colour}"`);
}

function drawView(leg: LegSpec, at: Project, level: boolean): string {
  const parts: string[] = [];
  const start = at({ x: 0, y: 0, z: 0 });
  for (const f of [0.15, 0.7]) {
    const reach = level ? VIEW.topReach : VIEW.sideReach;
    const z = f * leg.length;
    const style = `stroke="${COLOURS.faint}" stroke-dasharray="2 6"`;
    parts.push(line(at({ x: -reach, y: -reach, z }), at({ x: reach, y: reach, z }), style));
  }
  parts.push(...leg.hazards.map((h) => drawHazard(h, at)));
  for (const d of leg.destinations) {
    const end = { x: d.x, y: d.y, z: leg.length };
    parts.push(line(start, at(end), `stroke="${COLOURS.text}" opacity="0.6"`));
    parts.push(line(start, at({ ...end, y: 0 }), `stroke="${COLOURS.faint}"`));
    for (let k = 0; k < d.rings.length; k += 3) {
      const p = { x: d.rings[k]!, y: d.rings[k + 1]!, z: d.rings[k + 2]! };
      const [px, py] = at(p);
      const half = leg.ringRadius * VIEW.scale;
      parts.push(
        line([px, py - half], [px, py + half], `stroke="${COLOURS.ring}" stroke-width="2"`),
      );
    }
    const catchStyle = `fill="none" stroke="${COLOURS.ring}" opacity="0.4"`;
    parts.push(circle(at(end), d.captureRadius * VIEW.scale, catchStyle));
  }
  parts.push(...leg.pickups.map((p) => drawPickup(p, at)));
  return parts.join('\n');
}

function legToSvg(leg: LegSpec, title: string): string {
  const { scale, margin, header, topReach, sideReach } = VIEW;
  const width = leg.length * scale + 2 * margin + DEFAULT_BALANCE.cruise.captureRadius * scale;
  const topMiddle = header + topReach * scale;
  const sideMiddle = topMiddle + (topReach + sideReach) * scale + header;
  const height = sideMiddle + sideReach * scale + margin;
  const top: Project = (p) => [margin + p.z * scale, topMiddle - p.x * scale];
  const side: Project = (p) => [margin + p.z * scale, sideMiddle - p.y * scale];
  const label = (y: number, text: string): string =>
    `<text x="${margin}" y="${n(y)}" fill="${COLOURS.text}" font-family="sans-serif" font-size="14">${text}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(width)} ${n(height)}">
<rect width="100%" height="100%" fill="${COLOURS.back}"/>
${label(20, `${title}: from above`)}
${drawView(leg, top, true)}
${label(sideMiddle - sideReach * scale - 8, 'From the side')}
${drawView(leg, side, false)}
</svg>
`;
}

/** The middle node of the first layer that leads into each region. */
function onePerRegion(map: GalaxyMap): number[] {
  const seen = new Set<string>();
  const picked: number[] = [];
  for (let layer = 1; layer < map.layers.length; layer++) {
    const { region } = map.nodes[map.layers[layer]![0]!]!;
    if (seen.has(region)) continue;
    seen.add(region);
    const from = map.layers[layer - 1]!;
    picked.push(from[from.length >> 1]!);
  }
  return picked;
}

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '7' },
    node: { type: 'string' },
    out: { type: 'string', default: 'out/legs' },
  },
});
const map = generateMap(
  { seed: Number(values.seed), difficulty: 'main', length: 'full', reason: 'hungry', daily: null },
  DEFAULT_BALANCE,
);
const nodes = values.node?.split(',').map(Number) ?? onePerRegion(map);
mkdirSync(values.out, { recursive: true });
for (const node of nodes) {
  const leg = generateLeg(map, node, { balance: DEFAULT_BALANCE });
  const { regionFrom, regionTo } = leg.backdrop;
  const file = join(values.out, `leg-${values.seed}-${node}.svg`);
  const tier = legTier(map, node).toFixed(2);
  writeFileSync(file, legToSvg(leg, `${regionFrom} to ${regionTo}, tier ${tier}`));
  console.log(file);
}
