import { instead } from './instead';
import '@fontsource-variable/exo-2';
import './film.css';
import { FilmClock } from './clock';
import type { CreateEngine, Cue, Engine, Mouth } from './engine';
import { ChipTimer, type Report, report, type Sample } from './meter';
import { Mix } from './mix';
import { layersOf, lineOf, linesIn, type Plan, readied, shotAt } from './plan';
import { windowOf } from './window';

/** The whole film in one page, live. Each engine draws on its own canvas, and only those of the current shot draw. */

const TUNING = {
  /** The most pixels across that anything is drawn at, and how many for each pixel of the page. */
  wide: 1920,
  dpr: 2,
  /** Behind the start screen each shot is drawn at these shares of its length, as large as in the film. */
  tries: [0, 0.5, 0.97],
  /** This long before a cut the next engine starts to get ready, in seconds. */
  ahead: 1,
  /** No step of movement is longer than this, in seconds. */
  longest: 0.1,
  /** The bar goes away after the mouse has been still for so long, in milliseconds. */
  quiet: 2500,
  /** The meter shows a new number this often, in milliseconds. */
  tell: 250,
  /** A shot whose slowest second has fewer pictures than this is marked in the table. */
  goal: 55,
} as const;

/** Beside the page: which engines there are, and the stills that stand in for the rest. */
interface Parts {
  engines: Record<string, string>;
  stills: Record<string, string[]>;
  /** Engines that draw with WebGL although the browser has WebGPU. */
  webgl?: string[];
  /** Files that are kept under another name: see instead.ts. */
  instead?: Record<string, string>;
  /** The module that works a mouth out from a track, and the tracks by the name of their line. */
  mouths?: { module: string; tracks: string };
}
interface Layer {
  canvas: HTMLCanvasElement;
  engine: Engine;
  chip: ChipTimer | null;
  isOn: boolean;
  /** The size it was last told. */
  size: string;
}

/** Clear, not gone: a canvas that is taken off the page has to be set up again, and that stops the film for a moment. */
const OFF = 'is-off';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.search);
const read = async <T>(file: string): Promise<T> => {
  const answer = await fetch(file);
  if (!answer.ok) throw new Error(`${file} is missing`);
  return answer.json() as Promise<T>;
};
type MouthAt = (seconds: number) => Mouth;
/** One mouth for each line that has a track. */
async function readMouths(parts: Parts): Promise<Map<string, { at: MouthAt; track: unknown }>> {
  if (!parts.mouths) return new Map();
  const url = new URL(parts.mouths.module, location.href).href;
  const [{ mouthOf }, tracks] = await Promise.all([
    import(/* @vite-ignore */ url) as Promise<{ mouthOf: (track: unknown) => MouthAt }>,
    read<Record<string, unknown>>(parts.mouths.tracks),
  ]);
  return new Map(Object.entries(tracks).map(([id, track]) => [id, { at: mouthOf(track), track }]));
}
const clockText = (t: number) =>
  `${Math.floor(t / 60)}:${(Math.floor((t % 60) * 10) / 10).toFixed(1).padStart(4, '0')}`;

async function start(): Promise<void> {
  const [plan, parts] = await Promise.all([read<Plan>('film.json'), read<Parts>('parts.json')]);
  if (parts.instead)
    window.fetch = instead(window.fetch.bind(window), location.href, parts.instead);
  const { shots } = plan;
  const load = $<HTMLProgressElement>('load');
  const layers = new Map<string, Layer>();
  const failed: string[] = [];
  const names = Object.keys(parts.engines);
  // Each engine draws with what suits it best, unless a test or the film's parts ask for WebGL.
  const isOld = query.has('webgl') || !('gpu' in navigator);
  const canDraw = (name: string, id: string) =>
    layers.get(name)?.engine.shots.includes(id) ?? false;

  const begin = async (name: string, i: number, webgl: boolean) => {
    const canvas = document.createElement('canvas');
    canvas.className = OFF;
    $('layers').append(canvas);
    try {
      const url = new URL(parts.engines[name]!, location.href).href;
      const { create } = (await import(/* @vite-ignore */ url)) as { create: CreateEngine };
      const engine = await create({
        ...{ canvas, base: url.slice(0, url.lastIndexOf('/') + 1), ...(webgl ? { webgl } : {}) },
        onProgress: (share) => {
          load.value = (i + share) / names.length;
        },
      });
      const mine = shots.filter((s) => s.engine.split('+').includes(name)).map((s) => s.id);
      if (!query.has('step')) await engine.warm(mine.filter((id) => engine.shots.includes(id)));
      const gl = canvas.getContext('webgl2');
      // The chip works through its orders later than the code gives them. Nothing may be left of them after the start.
      gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      layers.set(name, {
        canvas,
        engine,
        chip: gl ? new ChipTimer(gl) : null,
        isOn: false,
        size: '',
      });
    } catch (e) {
      canvas.remove();
      throw e;
    }
  };

  // One after another: each needs the whole graphics chip while it gets ready.
  for (const [i, name] of names.entries()) {
    $('wait').textContent = `Getting everything ready: ${name}…`;
    try {
      const isWebgl = isOld || Boolean(parts.webgl?.includes(name));
      await begin(name, i, isWebgl).catch((e) => {
        if (isWebgl) throw e;
        console.warn(`The engine ${name} did not start with WebGPU, so it gets WebGL`, e);
        return begin(name, i, true);
      });
    } catch (e) {
      // The film plays on without it, with stills.
      console.warn(`The engine ${name} did not start`, e);
      failed.push(name);
    }
    load.value = (i + 1) / names.length;
  }
  const stills = new Map<string, HTMLImageElement>();
  await Promise.all(
    [...new Set(Object.values(parts.stills).flat())].map(async (file) => {
      const image = new Image();
      image.src = file;
      await image.decode().catch(() => undefined);
      stills.set(file, image);
    }),
  );
  const mix = new Mix();
  if (plan.mix) await mix.load(plan.mix);
  const mouths = await readMouths(parts);

  const clock = new FilmClock();
  const samples: Sample[] = [];
  let [at, playing, isWorded, full] = [-1, false, true, { w: 2, h: 2 }];
  let showing: { name: string; layer: Layer }[] = [];

  const fit = () => {
    const box = $('screen').getBoundingClientRect();
    const across = Math.min(TUNING.wide, box.width * Math.min(devicePixelRatio, TUNING.dpr));
    full = { w: Math.round(across), h: Math.round((across * 9) / 16) };
    size();
  };
  /** Every engine always draws at full size, also when a shot runs slowly: PG wants no picture softer to win speed. */
  const size = () => {
    for (const { layer } of showing) {
      // A new size means new pictures in the chip's memory, so only when there is one.
      const next = `${full.w} ${full.h}`;
      if (layer.size === next) continue;
      layer.size = next;
      layer.engine.resize(full.w, full.h, 1);
    }
  };

  const cueAt = (engine: string, time: number): Cue => {
    const line = plan.voice.find((v) => time >= v.at && time < v.at + v.dur);
    const own = lineOf(plan.voice, engine, time);
    const mouth = (own && mouths.get(own.id)?.at(time - own.at + (own.from ?? 0))) ?? null;
    return { mouth, speaking: line?.who ?? null, level: mouth?.level ?? (line ? 1 : 0) };
  };
  /** A shot that an engine could not draw shows nothing, and the film goes on. */
  const broken = new Map<string, string>();
  const trying = (id: string, what: () => void) => {
    try {
      what();
    } catch (e) {
      if (!broken.has(id)) console.warn(`Shot ${id} stopped`, e);
      broken.set(id, e instanceof Error ? e.message : String(e));
      for (const { layer } of showing) layer.canvas.className = OFF;
    }
  };
  let cut: Sample['cut'];
  const enter = (next: number) => {
    at = next;
    const shot = shots[at]!;
    const wanted = layersOf(shot);
    const isLive = wanted.every((name) => canDraw(name, shot.id));
    const was = showing;
    showing = isLive ? wanted.map((name) => ({ name, layer: layers.get(name)! })) : [];
    for (const { layer } of was)
      if (!showing.some((s) => s.layer === layer)) {
        layer.isOn = false;
        layer.canvas.className = OFF;
        layer.engine.sleep();
      }
    const began = performance.now();
    size();
    const sized = performance.now();
    showing.forEach(({ name, layer }, i) => {
      layer.canvas.style.zIndex = String(i);
      layer.canvas.className = '';
      layer.isOn = true;
      const voice = linesIn(plan.voice, name, shot).flatMap((v) => {
        const track = mouths.get(v.id)?.track;
        return track ? [{ id: v.id, at: v.at - (v.from ?? 0) - shot.at, track }] : [];
      });
      trying(shot.id, () =>
        layer.engine.enter(shot.id, {
          ...{ dur: shot.dur, ...(voice.length ? { voice } : {}) },
          ...windowOf(shot.id),
        }),
      );
    });
    cut = { size: sized - began, enter: performance.now() - sized };
    const has = parts.stills[shot.id]?.length;
    $('still').hidden = isLive || !has;
    $('card').hidden = isLive || Boolean(has);
    $('card').textContent = `Shot ${shot.id} is not drawn yet`;
  };
  /** Draws the film at a time. Gives back the sample that this picture's times go into. */
  const draw = (time: number, passed: number): Sample => {
    const began = performance.now();
    cut = undefined;
    const next = shotAt(shots, time);
    if (next !== at) enter(next);
    const shot = shots[at]!;
    const t = time - shot.at;
    const sample: Sample = { shot: shot.id, gap: 0, code: 0, chip: null };
    if (cut) sample.cut = cut;
    for (const { name, layer } of showing) {
      layer.chip?.begin();
      trying(shot.id, () => layer.engine.draw(shot.id, t, passed, cueAt(name, time)));
      layer.chip?.end((ms) => {
        sample.chip = (sample.chip ?? 0) + ms;
      });
    }
    if (!showing.length) {
      const list = parts.stills[shot.id] ?? [];
      const file = list[Math.min(list.length - 1, Math.floor((t / shot.dur) * list.length))];
      const still = $<HTMLImageElement>('still');
      if (file && still.dataset.file !== file) {
        still.dataset.file = file;
        still.src = stills.get(file)!.src;
      }
    }
    const [soon, left] = [shots[at + 1], shot.dur - t];
    if (soon && left < TUNING.ahead)
      for (const name of readied(shot, soon))
        if (canDraw(name, soon.id))
          trying(soon.id, () => layers.get(name)!.engine.ahead?.(soon.id, left));
    sample.code = performance.now() - began;
    return sample;
  };

  const reports = (): Report[] =>
    shots
      .map((s) =>
        report(
          s.id,
          samples.filter((q) => q.shot === s.id),
        ),
      )
      .filter((r) => r.pictures > 1);
  addEventListener('resize', () => {
    fit();
    if (!playing) draw(clock.now, 0);
  });
  fit();
  // For tests and for the render service.
  Object.assign(window, {
    film: { plan, draw, reports, samples, layers, fit, broken, clock, mix },
  });
  if (query.has('step')) {
    $('start').hidden = true;
    return;
  }

  // Once through the film, cut by cut, so that the first real cut finds everything on the chip.
  const nextPicture = () => new Promise((done) => requestAnimationFrame(done));
  for (const [i, shot] of shots.entries()) {
    $('wait').textContent = 'Getting everything ready: once through the film…';
    load.value = i / shots.length;
    for (const share of TUNING.tries) {
      draw(shot.at + share * shot.dur, 1 / 60);
      for (const { layer } of showing) layer.chip?.collect();
      await nextPicture();
    }
  }
  const tried = [...broken.keys()];
  broken.clear();
  at = -1;

  const seek = $<HTMLInputElement>('seek');
  seek.max = String(plan.length);
  let last = 0;
  let before: Sample | null = null;
  const play = async (on: boolean) => {
    if (on && clock.now >= plan.length) clock.set(0);
    if (on) await mix.play(clock.now);
    else mix.stop();
    playing = on;
    before = null;
    last = performance.now();
    $('play').textContent = on ? 'Pause' : 'Play';
  };
  const go = (time: number) => {
    clock.set(Math.min(plan.length - 0.01, Math.max(0, time)));
    before = null;
    if (playing) void play(true);
    else draw(clock.now, 0);
  };
  const press = (id: string, on: boolean) => $(id).setAttribute('aria-pressed', String(on));

  const showTable = () => {
    const table = document.createElement('table');
    const row = (cells: string[], tag: 'th' | 'td', isSlow = false) => {
      const tr = table.insertRow();
      tr.classList.toggle('is-slow', isSlow);
      for (const text of cells)
        tr.append(Object.assign(document.createElement(tag), { textContent: text }));
    };
    row(['Shot', 'Average', 'Slowest second', 'Slowest picture', 'Dip', 'Chip', 'Code'], 'th');
    for (const r of reports()) {
      const chip = r.chip === null ? 'not known' : `${r.chip.toFixed(1)} ms`;
      row(
        [
          ...[r.shot, r.fps.toFixed(1), r.slowest.toFixed(1), `${r.worst.toFixed(0)} ms`],
          ...[`${r.dip.toFixed(0)} ms`, chip, `${r.code.toFixed(1)} ms`],
        ],
        'td',
        r.slowest < TUNING.goal,
      );
    }
    $('table').replaceChildren(table);
  };

  $('play').addEventListener('click', () => void play(!playing));
  seek.addEventListener('input', () => go(Number(seek.value)));
  $('says').addEventListener('click', () => {
    isWorded = !isWorded;
    press('says', isWorded);
  });
  $('speed').addEventListener('click', () => {
    $('meter').hidden = !$('meter').hidden;
    press('speed', !$('meter').hidden);
  });
  $('list').addEventListener('click', () => {
    $('table').hidden = !$('table').hidden;
    press('list', !$('table').hidden);
    showTable();
  });
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLButtonElement || e.target === seek || !$('start').hidden) return;
    if (e.key === ' ') void play(!playing);
    else if (e.key === 'ArrowLeft') go(shots[Math.max(0, at - 1)]!.at);
    else if (e.key === 'ArrowRight') go(shots[Math.min(shots.length - 1, at + 1)]!.at);
    else return;
    e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) void play(false);
  });
  let moved = 0;
  addEventListener('pointermove', () => {
    moved = performance.now();
  });

  let told = 0;
  const tell = (now: number) => {
    told = now;
    seek.value = String(clock.now);
    $('now').textContent = clockText(clock.now);
    $('bar').classList.toggle('is-quiet', playing && now - moved > TUNING.quiet);
    const line = isWorded && plan.voice.find((v) => clock.now >= v.at && clock.now < v.at + v.dur);
    const words = line ? (line.words ?? '') : '';
    if ($('words').textContent !== words) $('words').textContent = words;
    const shot = shots[at]!;
    const mine = report(
      shot.id,
      samples.filter((s) => s.shot === shot.id),
    );
    const how = showing.length ? showing.map((s) => s.name).join(' and ') : 'still picture';
    $('meter').textContent = [
      `Shot ${shot.id} (${how})`,
      `${mine.fps.toFixed(0)} pictures a second`,
      `Slowest picture ${mine.worst.toFixed(0)} ms, ${full.w} by ${full.h}`,
    ].join('\n');
  };
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    if (!playing) return;
    const gap = Math.max(0, now - last);
    last = now;
    for (const { layer } of showing) layer.chip?.collect();
    if (before) {
      before.gap = gap;
      samples.push(before);
    }
    const time = clock.step(gap / 1000, mix.time);
    if (time >= plan.length) {
      void play(false);
      clock.set(plan.length);
      $('table').hidden = false;
      press('list', true);
      showTable();
      return;
    }
    before = draw(time, Math.min(TUNING.longest, gap / 1000));
    if (now - told > TUNING.tell) tell(now);
  };

  $('wait').textContent = 'Ready.';
  load.hidden = true;
  const ready = shots.filter((s) => layersOf(s).every((name) => canDraw(name, s.id))).length;
  $('missing').textContent =
    ready === shots.length
      ? ''
      : `${ready} of ${shots.length} shots play live. The others show a still picture for now.${failed.length ? ` Did not start: ${failed.join(', ')}.` : ''}`;
  if (tried.length) $('missing').textContent += ` Shots that stopped: ${tried.join(', ')}.`;
  $('go').hidden = false;
  $('go').focus();
  $('go').addEventListener('click', () => {
    $('start').hidden = true;
    $('bar').hidden = false;
    $('meter').hidden = false;
    clock.set(Number(query.get('t') ?? 0));
    void play(true).then(() => requestAnimationFrame(tick));
  });
}
start().catch((e: unknown) => {
  $('wait').textContent = `This did not start: ${e instanceof Error ? e.message : String(e)}`;
  throw e;
});
