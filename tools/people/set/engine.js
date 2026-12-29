import * as gfx from '../js/gfx.js';
import { Unseen } from '../js/unseen.js';
import { change, early } from './change.js';
import { parts } from './parts.js';
import { play } from './play.js';
import { SHOTS } from './shots.js';

/**
 * The inside of the ship as one engine of the live film (joined/film/CONTRACT.md): the hallway, the hall and him, and the
 * parts that others build into it (parts.js). It has no clock, no loop and no sound of its own.
 */
const TUNING = {
  /** The size at which every shot is drawn once while the page loads. */
  small: [320, 180],
  /** When a shot is warmed, these shares of it are drawn. */
  warm: [0.02, 0.6],
  /** His hair and clothes are stepped ahead for a shot from so long before it (s). */
  ahead: 1,
  /** The shots with beams of light in the dust (haze.js), and how strong. */
  beams: { 46: 1, 49: 1 },
  /** The same for the sun in the torn hall: its dust leaves with the air, and this is how long that takes (s). */
  shafts: { 24: 1.3 },
};
const HOME = new URL('../', import.meta.url).href;

/** Returns { shots, warm, enter, draw, sleep, resize, ahead, s }. `s` is what play.js gives, for tests. */
export async function create({ canvas, onProgress = () => {}, webgl = false }) {
  const json = (f) => fetch(`${HOME}${f}`).then((r) => r.json());
  const [lines, env] = await Promise.all([json('lines.json'), json('env.json')]);
  const s = await play(canvas, { webgl, progress: (f) => onProgress(f * 0.8), lines, env });
  const { stage, lab } = s.s;
  const { human } = lab;
  // Hair that lies hidden under other hair is not drawn. His hands touch the glass and stay in what it mirrors.
  stage.him = human.group;
  human.armPart.mesh.userData.touches = true;
  const hidden = new Unseen(human.hair, human.headPart.mesh, stage.renderer);
  await hidden.find();
  hidden.light([stage.key, stage.rim]);
  human.hair.unseen = hidden;
  /** Shot by shot, the part that draws it. */
  const owner = new Map();
  for (const [i, make] of parts.entries()) {
    const part = await make({ gfx, stage, human, home: HOME, s, canvas });
    for (const id of part.ids) owner.set(id, part);
    onProgress(0.8 + (0.2 * (i + 1)) / parts.length);
  }
  const all = new Set(owner.values());
  const shots = [...new Set([...Object.keys(SHOTS), ...owner.keys()])];
  const longOf = (id) => SHOTS[id]?.long ?? 3;
  let size = [canvas.clientWidth || 1280, canvas.clientHeight || 720, 1];
  let [now, long] = [null, 1];
  let part = null;
  /** How long each shot was the last time it was on, for the one that goes on where another stopped. */
  const lasted = new Map();
  const since = (id) => {
    const first = SHOTS[id]?.goesOn;
    return first ? (lasted.get(first) ?? longOf(first)) : 0;
  };

  function enter(id, { dur, state = null } = {}) {
    [now, long] = [id, dur || longOf(id)];
    if (dur) lasted.set(id, dur);
    s.air.show(TUNING.beams[id] ?? 0);
    part = change(part, owner.get(id) ?? null, { s, human });
    part?.enter(id, { dur: long, state });
  }
  function draw(id, t, dt = 1 / 60, cue = null) {
    if (id !== now) enter(id);
    if (TUNING.shafts[id]) s.air.show(Math.exp(-t / TUNING.shafts[id]), true);
    if (part) part.draw(id, t, dt, cue);
    else {
      s.cue = cue?.mouth ?? null;
      for (const p of all) p.beside?.(id, t);
      s.shot(id, Math.min(1, Math.max(0, t / long)), t + since(id));
    }
    s.moment = { id, t };
    if (!part?.draws) s.draw();
  }
  function resize(w, h, scale = 1) {
    size = [w, h, scale];
    s.resize(w, h, scale);
    for (const p of all) p.resize?.(w, h, scale);
  }
  async function warm(ids = shots) {
    const own = size;
    for (const p of all) await p.warm?.();
    resize(...TUNING.small, 1);
    for (const [i, id] of ids.entries()) {
      for (const k of TUNING.warm) {
        enter(id);
        draw(id, k * long);
        // The browser stays awake between two shots.
        await new Promise((go) => setTimeout(go));
      }
      onProgress((i + 1) / ids.length);
    }
    resize(...own);
    sleep();
  }
  function sleep() {
    part?.leave();
    [part, now] = [null, null];
  }
  /** The page calls this for every picture of the last second before shot `id`: he plays towards it in small steps. */
  function ahead(id, left) {
    if (now !== null && !SHOTS[now]?.alone) return;
    if (left > TUNING.ahead) return;
    const next = owner.get(id);
    if (next) early(next, id, left, now !== null);
    else if (!SHOTS[id].alone) s.ahead(id, left, since(id));
  }
  return { shots, warm, enter, draw, resize, sleep, ahead, s };
}
