/**
 * node tools/contact-sheet.mjs [--filter tr-] [--columns 5] [--width 384] [--dir out/shots] [--out out/shots/sheet.png]
 * Puts rendered shots next to each other, one row per name prefix, so that a camera move reads as a film strip.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';

const GAP = 4;

/** Groups `name-00`, `name-25`… into rows, each sorted by its number. Other names get rows of their own. */
export function planRows(names) {
  const rows = new Map();
  for (const name of names) {
    const [, prefix, at] = /^(.*?)-?(\d+)?$/.exec(name);
    const key = at === undefined ? '' : prefix;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ name, at: Number(at ?? 0) });
  }
  return [...rows.keys()].sort().map((key) =>
    rows
      .get(key)
      .sort((a, b) => a.at - b.at || a.name.localeCompare(b.name))
      .map((s) => s.name),
  );
}

/** Box-filtered copy, `width` pixels wide. */
export function shrink(source, width) {
  const height = Math.round((source.height * width) / source.width);
  const out = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * source.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * source.height) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * source.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * source.width) / width));
      const sum = [0, 0, 0];
      for (let v = y0; v < y1; v++)
        for (let u = x0; u < x1; u++)
          for (let c = 0; c < 3; c++) sum[c] += source.data[(v * source.width + u) * 4 + c];
      const at = (y * width + x) * 4;
      const n = (y1 - y0) * (x1 - x0);
      for (let c = 0; c < 3; c++) out.data[at + c] = Math.round(sum[c] / n);
      out.data[at + 3] = 255;
    }
  }
  return out;
}

export function assemble(rows, columns) {
  const lines = rows.flatMap((row) =>
    Array.from({ length: Math.ceil(row.length / columns) }, (_, i) =>
      row.slice(i * columns, (i + 1) * columns),
    ),
  );
  const width = Math.max(...lines.map((l) => l.reduce((w, p) => w + p.width + GAP, -GAP)));
  const heights = lines.map((l) => Math.max(...l.map((p) => p.height)));
  const height = heights.reduce((h, x) => h + x + GAP, -GAP);
  const out = new PNG({ width, height });
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
  let y = 0;
  lines.forEach((line, i) => {
    let x = 0;
    for (const p of line) {
      PNG.bitblt(p, out, 0, 0, p.width, p.height, x, y);
      x += p.width + GAP;
    }
    y += heights[i] + GAP;
  });
  return out;
}

function main() {
  const { values: args } = parseArgs({
    options: {
      filter: { type: 'string', default: 'tr-' },
      columns: { type: 'string', default: '5' },
      width: { type: 'string', default: '384' },
      dir: { type: 'string', default: 'out/shots' },
      out: { type: 'string', default: 'out/shots/sheet.png' },
    },
  });
  const names = readdirSync(args.dir)
    .filter((f) => f.endsWith('.png') && f.includes(args.filter) && f !== 'sheet.png')
    .map((f) => f.slice(0, -4));
  if (names.length === 0) {
    console.error(`no pictures matching "${args.filter}" in ${args.dir}. Run npm run shots first.`);
    process.exit(1);
  }
  const rows = planRows(names).map((row) =>
    row.map((n) =>
      shrink(PNG.sync.read(readFileSync(join(args.dir, `${n}.png`))), Number(args.width)),
    ),
  );
  mkdirSync(dirname(args.out), { recursive: true });
  writeFileSync(args.out, PNG.sync.write(assemble(rows, Number(args.columns))));
  console.log(`${names.length} pictures, written to ${args.out}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
