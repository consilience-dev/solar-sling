/** Packs the movement that build.mjs wrote for the page: a line of JSON, then the numbers. See scene/moves.js. */
import { readFileSync, writeFileSync } from 'node:fs';

/** Steps to a radian (or decimetre). */
const FINE = 8000;
const [from, to] = process.argv.slice(2);
const { fps, door, p, pos } = JSON.parse(readFileSync(from, 'utf8'));
const head = { fps, door, frames: p.length, fine: FINE, params: [] };
for (let i = 0; i < p[0].length; i++)
  if (p.some((q) => Math.abs(q[i] - p[0][i]) > 1e-4)) head.params.push(i);
head.still = p[0];
const text = `${JSON.stringify(head)}`;
const line = Buffer.from(`${text.padEnd(Math.ceil((text.length + 1) / 4) * 4 - 1)}\n`);
const where = new Float32Array(pos.flat());
const turns = new Int16Array(
  p.flatMap((q) => head.params.map((i) => Math.round(Math.max(-4, Math.min(4, q[i])) * FINE))),
);
writeFileSync(to, Buffer.concat([line, Buffer.from(where.buffer), Buffer.from(turns.buffer)]));
console.log(head.params.length, 'of', p[0].length, 'params,', head.frames, 'frames');
