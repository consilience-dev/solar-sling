/**
 * node tools/audio-render.mjs [--filter <substr>] [--out <dir>] [--no-pictures]
 * Renders every audio scenario offline in headless Chrome, writes WAVs, spectrograms and
 * report.json, checks the loudness budgets, and exits 1 if any is broken.
 */
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { parseArgs, promisify } from 'node:util';
import { build } from 'vite';
import { launch, watchErrors } from './browser.mjs';

const run = promisify(execFile);
const ROOT = join(import.meta.dirname, '..');
const RATE = 48000;
const CHANNELS = 2;
/** Budgets from the A1 brief, dBFS. */
const BUDGET = {
  sfxPeak: [-12, -3],
  musicRms: [-24, -16],
  layerPeakMax: -3,
  mixPeakMax: -1,
  dcMax: 0.005,
};

const { values: args } = parseArgs({
  options: {
    filter: { type: 'string', default: '' },
    out: { type: 'string', default: 'out/audio' },
    'no-pictures': { type: 'boolean', default: false },
  },
});

async function bundle() {
  const result = await build({
    root: ROOT,
    logLevel: 'warn',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: join(ROOT, 'src/audio/offline/page.ts'),
        formats: ['iife'],
        name: 'audioOffline',
      },
    },
  });
  return [result].flat()[0].output[0].code;
}

function wav(pcm) {
  const head = Buffer.alloc(44);
  const block = CHANNELS * 2;
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(CHANNELS, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * block, 28);
  head.writeUInt16LE(block, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

function judge(kind, m, voices, cap) {
  const out = [];
  const within = (name, value, [lo, hi]) => {
    if (value < lo || value > hi) out.push(`${name} ${value.toFixed(1)} outside ${lo}..${hi} dBFS`);
  };
  if (m.clipped > 0) out.push(`${m.clipped} clipped samples`);
  if (m.dc > BUDGET.dcMax) out.push(`DC offset ${m.dc.toFixed(4)}`);
  if (voices > cap) out.push(`${voices} voices, cap ${cap}`);
  if (kind === 'sfx') within('peak', m.peakDb, BUDGET.sfxPeak);
  if (kind === 'music') within('RMS', m.rmsDb, BUDGET.musicRms);
  const max = { layer: BUDGET.layerPeakMax, mix: BUDGET.mixPeakMax, music: BUDGET.mixPeakMax }[
    kind
  ];
  if (max !== undefined && m.peakDb > max)
    out.push(`peak ${m.peakDb.toFixed(1)} above ${max} dBFS`);
  return out;
}

async function picture(name) {
  const file = join(args.out, name);
  await run('ffmpeg', [
    ...['-y', '-loglevel', 'error', '-i', `${file}.wav`],
    ...['-lavfi', 'showspectrumpic=s=960x480:scale=log:fscale=log:legend=1:drange=90'],
    `${file}.png`,
  ]);
}

mkdirSync(args.out, { recursive: true });
const code = await bundle();
const browser = await launch();
const report = [];

async function openPage() {
  const page = await browser.newPage();
  const errors = watchErrors(page);
  await page.addScriptTag({ content: code });
  return { page, errors };
}

async function renderOne({ page, errors }, index, { name, kind, seconds }) {
  const r = await page.evaluate((n) => globalThis.audioRender.render(n), name);
  writeFileSync(join(args.out, `${name}.wav`), wav(Buffer.from(r.pcm, 'base64')));
  if (!args['no-pictures']) await picture(name);
  const { metrics, peakVoices, droppedVoices, voiceCap } = r;
  const failures = judge(kind, metrics, peakVoices, voiceCap);
  failures.push(...errors.splice(0));
  report[index] = { name, kind, seconds, ...metrics, peakVoices, droppedVoices, failures };
  const n = (x) => x.toFixed(1).padStart(6);
  const levels = `peak ${n(metrics.peakDb)}  rms ${n(metrics.rmsDb)}  lufs ${n(metrics.lufs)}`;
  const voices = `voices ${peakVoices}/${voiceCap} dropped ${droppedVoices}`;
  console.log(`${failures.length ? 'FAIL' : 'ok  '} ${name.padEnd(26)} ${levels}  ${voices}`);
  for (const f of failures) console.log(`       ${f}`);
}

try {
  const first = await openPage();
  const list = (await first.page.evaluate(() => globalThis.audioRender.list)).filter((s) =>
    s.name.includes(args.filter),
  );
  if (list.length === 0) throw new Error(`no scenario matches '${args.filter}'`);
  // One page per CPU core pulls from a shared queue.
  let next = 0;
  const work = async (page) => {
    while (next < list.length) {
      const index = next++;
      await renderOne(page, index, list[index]);
    }
  };
  const extra = Math.min(availableParallelism(), list.length) - 1;
  const pages = [first, ...(await Promise.all(Array.from({ length: extra }, openPage)))];
  await Promise.all(pages.map(work));
} finally {
  await browser.close();
}
const failed = report.filter((r) => r.failures.length > 0).length;
writeFileSync(
  join(args.out, 'report.json'),
  `${JSON.stringify({ budget: BUDGET, failed, report }, null, 2)}\n`,
);
console.log(`audio: ${report.length - failed}/${report.length} ok, written to ${args.out}`);
process.exit(failed > 0 ? 1 : 0);
