/**
 * npm run inventory -- [--stills <text>] [--ask <happening>]
 *
 * Writes the sheet of all assets to out/inventory/index.html, from src/pieces/assets.
 *   --stills <text>  first takes the stills that have this in their name. `all` takes every one, in about 15 minutes.
 *   --ask <what>     prints instead what every thing answers, such as `--ask broken`: the work list of a new ability.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ASSETS, HAPPENINGS } from '../src/pieces/assets/index';
import { launch } from './browser.mjs';
import { everything } from './inventory-view';

const OUT = 'out/inventory';
const TAKEN = join(OUT, 'taken');
const TUNING = { size: '1280x720', scale: '0.5', width: 640, height: 360, quality: 0.86 };

/**
 * PG's example of a new ability, as the test case: what a laser that destroys planets and stars would have to touch.
 * It is a list of work and not a plan. Nothing of it is built.
 */
const LASER: readonly (readonly [title: string, text: string])[] = [
  [
    'Ask it of every asset',
    'Add "destroyed" to the questions in the inventory. The game then does not build until every thing in space has answered, for its rule, its look and its sound.',
  ],
  [
    'One rule, from numbers',
    'Compare the energy of the shot with the energy that holds the body together. Mass and size give it for every body, so nobody writes a rule for each. A black hole swallows the shot and grows.',
  ],
  [
    'A map that can change',
    'Today a map never changes in a flight. Each ship only remembers which rocks it broke itself. A destroyed star has to be written into the flight: what, when and by whom, so that every pilot, ghost and replay sees it gone at the same moment.',
  ],
  [
    'What goes when a star goes',
    'Its pull and its light come from the same body and can go with it. The gas that flows round it, the hoops and the light that a race asks a ship to collect belong to the map, and the planets lose what they circle. Each of these needs an answer.',
  ],
  [
    'A look for the end',
    'No star or planet has one. Start with one plain look that works on any body: glowing, in pieces, gone to gas. The pieces of a broken rock, the shell of a nova and the clouds of a supernova are there to build on.',
  ],
  [
    'A sound for it',
    'A crash for smashed rock is already made, and the race does not use it: a broken rock there plays the sound of a pickup. Nothing larger than a rock has a sound of breaking.',
  ],
];

const { values: args } = parseArgs({
  options: { stills: { type: 'string' }, ask: { type: 'string' } },
});
const all = everything();

if (args.ask !== undefined) {
  if (!(args.ask in HAPPENINGS)) {
    console.error(`--ask knows: ${Object.keys(HAPPENINGS).join(', ')}`);
    process.exit(2);
  }
  for (const { id, happens } of all.assets) {
    const answers = happens?.[args.ask];
    if (!answers) continue;
    console.log(id);
    answers.forEach(([verdict, words], i) => {
      console.log(`  ${Object.values(all.parts)[i]!.padEnd(6)}${verdict.padEnd(6)} ${words}`);
    });
  }
  process.exit(0);
}

const UI = 'ui:';
const stills = [...new Set(ASSETS.flatMap((a) => a.still ?? []))];
const plain = (still: string) => still.replace(UI, '');
/** The two tools name their files in their own ways. */
const taken = (still: string) =>
  join(TAKEN, still.startsWith(UI) ? `${plain(still)}-${TUNING.size}.png` : `${still}.png`);

mkdirSync(TAKEN, { recursive: true });
if (args.stills !== undefined) {
  const wanted = stills.filter((s) => args.stills === 'all' || s.includes(args.stills!));
  const take = (tool: string, ids: string[], ...more: string[]) => {
    if (ids.length === 0) return;
    const only = ids.map(plain).join(',');
    const run = spawnSync(
      process.execPath,
      [join(import.meta.dirname, tool), '--only', only, '--out', TAKEN, ...more],
      { stdio: 'inherit' },
    );
    if (run.status !== 0) process.exitCode = 1;
  };
  take(
    'shots.mjs',
    wanted.filter((s) => !s.startsWith(UI)),
    '--scale',
    TUNING.scale,
  );
  take(
    'ui-shots.mjs',
    wanted.filter((s) => s.startsWith(UI)),
    '--size',
    TUNING.size,
  );
}

cpSync(join(import.meta.dirname, 'inventory'), OUT, { recursive: true });

/** Smaller files for the sheet. Chrome does it, so that no library is needed. */
const files: Record<string, string> = {};
const browser = await launch();
const page = await browser.newPage();
for (const still of stills) {
  const from = taken(still);
  if (!existsSync(from)) continue;
  const name = `${plain(still)}.webp`;
  const to = join(OUT, name);
  files[still] = name;
  if (existsSync(to) && statSync(to).mtimeMs > statSync(from).mtimeMs) continue;
  const data = await page.evaluate(
    async ({ png, width, height, quality }) => {
      const image = new Image();
      image.src = png;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      canvas.getContext('2d')!.drawImage(image, 0, 0, width, height);
      return canvas.toDataURL('image/webp', quality);
    },
    { ...TUNING, png: `data:image/png;base64,${readFileSync(from).toString('base64')}` },
  );
  writeFileSync(to, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
}
await browser.close();

const { assets, ...lists } = all;
const lines = assets.map((a) => `  ${JSON.stringify(a)}`).join(',\n');
writeFileSync(
  join(OUT, 'data.js'),
  `window.INVENTORY = ${JSON.stringify({ ...lists, laser: LASER, stills: files })};\nwindow.INVENTORY.assets = [\n${lines}\n];\n`,
);
const without = stills.filter((s) => !(s in files));
console.log(
  `${assets.length} assets, ${Object.keys(files).length} pictures: ${join(OUT, 'index.html')}`,
);
if (without.length > 0) console.log(`Not taken yet (--stills all): ${without.join(', ')}`);
