import { breath } from '../scene.js';

/** What he leaves on the glass of his door: where his hands press, their prints, and his breath. */
const TUNING = {
  /** The front of the glass, where his finger tips already are when he leans on it (cm). */
  glass: 48.2,
  /** How near a finger tip must be before it counts as pressing, and over what distance that comes and goes (cm). */
  near: 4.4,
  over: 1.4,
  /** His hands leave prints at these seconds, both each time. The older ones have dried a little. */
  prints: [
    [7.4, 0.5],
    [31, 0.85],
  ],
  /** The patch of his breath: half its width at most, how long it stays (s), how far his mouth may be (cm). */
  breath: { wide: 12, stays: 1.7, far: 34, step: 0.08, back: 5, gain: 0.95, below: 8.2 },
};
const STROKES = ['index', 'middle', 'ring', 'pinky', 'thumb'];

/** `path` gives his recorded movement. Returns { marks, breath, play }: the first two are for look.js, play sets them. */
export function hands({ THREE, T }, lab, path, heard) {
  const { human } = lab;
  const rig = new human.rig.constructor(human.rig.d);
  const strokes = Array.from({ length: 36 }, () => new THREE.Vector4(0, -999, 0, -999));
  const pressed = Array.from({ length: 6 }, () => new THREE.Vector4());
  const marks = {
    strokes: T.uniformArray(strokes, 'vec4'),
    hands: T.uniformArray(pressed, 'vec4'),
  };
  const fog = { at: T.uniform(new THREE.Vector2(0, 150)), wide: T.uniform(10), much: T.uniform(0) };

  /** Where a joint is in the set, with him standing at `x`, `z` and turned by `yaw`. */
  const placed = (r, { x, y, z, yaw }) => {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    return (name) => {
      const j = r.J[name] * 3;
      const [a, b, d] = [r.t[j], r.t[j + 1], r.t[j + 2]];
      return [x + a * c + d * s, y + b, z - a * s + d * c];
    };
  };
  /** Puts one hand on the glass as hand `h`. Returns how hard it presses, 0 to 1. */
  function lay(h, side, where) {
    const line = (k, a, b) => strokes[h * 6 + k].set(a[0], a[1], b[0], b[1]);
    const [wrist, knuckle] = [where(`${side}_wrist`), where(`${side}_middle1`)];
    line(
      0,
      wrist.map((v, i) => v + (knuckle[i] - v) * 0.4),
      knuckle,
    );
    let sum = 0;
    STROKES.forEach((f, k) => {
      const [a, b] = [where(`${side}_${f}1`), where(`${side}_${f}_null`)];
      line(k + 1, a, b);
      if (f !== 'thumb') sum += b[2] / 4;
    });
    return Math.min(1, Math.max(0, (sum - (TUNING.glass - TUNING.near)) / TUNING.over));
  }
  const p = new Float32Array(human.p.length);
  TUNING.prints.forEach(([t], i) => {
    const [x, y, z, yaw] = path.at(t, p);
    rig.fk(p);
    ['l', 'r'].forEach((side, k) => {
      lay(2 + i * 2 + k, side, placed(rig, { x, y, z, yaw }));
    });
  });

  /** `t` is his second. `clean` is true while the glass has not been touched. */
  function play(t, { clean = false } = {}) {
    const m = human.motion;
    const where = placed(human.rig, { ...m.pos, yaw: m.yaw });
    ['l', 'r'].forEach((side, k) => {
      pressed[k].x = clean ? 0 : lay(k, side, where);
      pressed[k].y = 0;
    });
    TUNING.prints.forEach(([from, much], i) => {
      for (const k of [0, 1]) pressed[2 + i * 2 + k].y = !clean && t > from + 0.3 ? much : 0;
    });
    const { wide, stays, far, step, back, gain, below } = TUNING.breath;
    const [l, r] = [where('l_eye'), where('r_eye')];
    const gap = TUNING.glass - (l[2] + r[2]) / 2;
    fog.at.value.set((l[0] + r[0]) / 2, (l[1] + r[1]) / 2 - below);
    // Each breath out adds to the cloud, and it dries at its own pace.
    let much = 0;
    for (let s = back; s > 0; s -= step) {
      const out = Math.max(0, breath(t - s, heard) - breath(t - s + step, heard));
      much = (much + out * gain) * Math.exp(-step / stays);
    }
    const near = Math.min(1, Math.max(0, (far - gap) / 12));
    fog.much.value = clean ? 0 : Math.min(1, much) * near;
    fog.wide.value = wide * (0.6 + 0.4 * Math.min(1, much));
  }
  /** The place between his eyes. */
  const eyes = () => {
    const m = human.motion;
    const where = placed(human.rig, { ...m.pos, yaw: m.yaw });
    const [l, r] = [where('l_eye'), where('r_eye')];
    return l.map((v, i) => (v + r[i]) / 2);
  };
  return { marks, breath: fog, play, eyes };
}
