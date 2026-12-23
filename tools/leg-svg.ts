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
import type { CruiseHazard, CruisePickup, LegSpec } from '../src/contracts/cruise';
import type { GalaxyMap } from '../src/contracts/galaxy';
import { generateMap } from '../src/gen/galaxy';
import { generateLeg, legTier } from '../src/gen/leg';
import { meetTime, positionAt } from '../src/gen/leg/drift';
import { balance } from '../src/gen/leg/testing';

const VIEW = {
  /** Pixels per cruise unit, the same on both axes so that turns look as steep as they are. */
  scale: 0.2,
  margin: 24,
  header: 30,
  topReach: 2700,
  sideReach: 1350,
  /** Drift arrows show the way a rock covers in this time, s. */
  arrowSeconds: 5,
};
const COLOURS = {
  back: '#0a0c1c',
  text: '#c9d3e0',
  faint: '#3a4270',
  ring: '#6ff2ff',
  gap: '#7dffb0',
  drift: '#ffd9c2',
  rogue: '#8d7bff',
  debris: '#ff7a3c',
  dust: '#b8763a',
  darkCloud: '#5b5f8a',
  flyby: '#7dffb0',
  fuel: '#5cd6ff',
  snacks: '#ffd35c',
  scrap: '#c9d3e0',
  boost: '#ff6fd8',
  exotic: '#ffffff',
};

type Project = (p: { x: number; y: number; z: number }) => [number, number];

const n = (value: number): string => value.toFixed(1);
const circle = (at: [number, number], r: number, style: string): string =>
  `<circle cx="${n(at[0])}" cy="${n(at[1])}" r="${n(r)}" ${style}/>`;
const line = (a: [number, number], b: [number, number], style: string): string =>
  `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" ${style}/>`;

/** A hazard where a par ship meets it, and which way it drifts. */
function drawHazard(start: CruiseHazard, at: Project, parW: number): string {
  const t = meetTime(start.z, parW, balance);
  const h = { ...start, ...positionAt(start, t) };
  const r = h.radius * VIEW.scale;
  const fill = `fill="${COLOURS[h.kind]}"`;
  if (h.kind === 'dust' || h.kind === 'darkCloud')
    return circle(at(h), r, `${fill} opacity="0.45"`);
  if (h.kind === 'debris') {
    const tip = positionAt(start, t + VIEW.arrowSeconds);
    return circle(at(h), Math.max(r, 2), fill) + line(at(h), at(tip), `stroke="${COLOURS.drift}"`);
  }
  const ring = `fill="none" stroke="${COLOURS.flyby}" stroke-dasharray="3 2"`;
  return circle(at(h), r, fill) + circle(at(h), h.flybyRadius * VIEW.scale, ring);
}

/** Outline and name of each place, and its gap as a wide band. */
function drawPlaces({ landmarks = [] }: LegSpec, at: Project): string {
  return landmarks
    .map((place) => {
      const [x, y] = at(place);
      const { ax, ay, az, bx, by, bz, radius } = place.gap;
      const width = n(2 * radius * VIEW.scale);
      const band = `stroke="${COLOURS.gap}" stroke-width="${width}" opacity="0.25"`;
      const outline = `fill="none" stroke="${COLOURS.text}" stroke-dasharray="4 4" opacity="0.5"`;
      const name = `<text x="${n(x)}" y="${n(y - place.radius * VIEW.scale - 5)}" fill="${COLOURS.text}" font-family="sans-serif" font-size="12" text-anchor="middle">${place.kind}</text>`;
      return (
        circle([x, y], place.radius * VIEW.scale, outline) +
        line(at({ x: ax, y: ay, z: az }), at({ x: bx, y: by, z: bz }), band) +
        name
      );
    })
    .join('\n');
}

function drawPickup(p: CruisePickup, at: Project): string {
  const colour = COLOURS[p.kind as 'fuel' | 'snacks' | 'scrap' | 'boost' | 'exotic'];
  if (p.kind === 'exotic')
    return circle(at(p), 7, `fill="#ff4fd8" stroke="#ffffff" stroke-width="2"`);
  const isBloom = p.kind === 'fuel' && p.amount > balance.cruise.padWispFuel;
  if (isBloom) return circle(at(p), 6, `fill="${colour}" stroke="#ffffff"`);
  return circle(at(p), 2.4, `fill="${colour}"`);
}

function drawView(leg: LegSpec, at: Project, level: boolean, parW: number): string {
  const parts: string[] = [];
  const start = at({ x: 0, y: 0, z: 0 });
  for (const f of [0.15, 0.7]) {
    const reach = level ? VIEW.topReach : VIEW.sideReach;
    const z = f * leg.length;
    const style = `stroke="${COLOURS.faint}" stroke-dasharray="2 6"`;
    parts.push(line(at({ x: -reach, y: -reach, z }), at({ x: reach, y: reach, z }), style));
  }
  parts.push(drawPlaces(leg, at));
  parts.push(...leg.hazards.map((h) => drawHazard(h, at, parW)));
  for (const d of leg.destinations) {
    const end = { x: d.x, y: d.y, z: leg.length };
    parts.push(line(start, at(end), `stroke="${COLOURS.text}" opacity="0.6"`));
    parts.push(line(start, at({ ...end, y: 0 }), `stroke="${COLOURS.faint}"`));
    for (let k = 0; k < d.rings.length; k += 3) {
      const p = { x: d.rings[k]!, y: d.rings[k + 1]!, z: d.rings[k + 2]! };
      const [px, py] = at(p);
      const isLast = k + 3 === d.rings.length;
      const ringRadius = (isLast && leg.lastRingRadius) || leg.ringRadius;
      const half = ringRadius * VIEW.scale;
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

function legToSvg(leg: LegSpec, title: string, parW: number): string {
  const { scale, margin, header, topReach, sideReach } = VIEW;
  const width = leg.length * scale + 2 * margin + balance.cruise.captureRadius * scale;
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
${drawView(leg, top, true, parW)}
${label(sideMiddle - sideReach * scale - 8, 'From the side')}
${drawView(leg, side, false, parW)}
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
  balance,
);
const nodes = values.node?.split(',').map(Number) ?? onePerRegion(map);
mkdirSync(values.out, { recursive: true });
for (const node of nodes) {
  const leg = generateLeg(map, node, { balance: balance });
  const { regionFrom, regionTo } = leg.backdrop;
  const file = join(values.out, `leg-${values.seed}-${node}.svg`);
  const tier = legTier(map, node).toFixed(2);
  writeFileSync(
    file,
    legToSvg(
      leg,
      `${regionFrom} to ${regionTo}, tier ${tier}`,
      map.parW[map.nodes[node]!.layer + 1]!,
    ),
  );
  console.log(file);
}
