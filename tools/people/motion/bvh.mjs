/** Reads a recorded movement (.bvh) and works out where every joint is. */
const ROT = { X: [0, 1, 2], Y: [1, 2, 0], Z: [2, 0, 1] };

const mul = (a, b) => {
  const o = new Float64Array(9);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6];
  return o;
};
export const turn = (m, v) =>
  [0, 1, 2].map((r) => m[r * 3] * v[0] + m[r * 3 + 1] * v[1] + m[r * 3 + 2] * v[2]);
const about = (axis, degrees) => {
  const [i, j, k] = ROT[axis];
  const a = (degrees * Math.PI) / 180;
  const m = new Float64Array(9);
  m[i * 4] = 1;
  m[j * 4] = m[k * 4] = Math.cos(a);
  m[j * 3 + k] = -Math.sin(a);
  m[k * 3 + j] = Math.sin(a);
  return m;
};

/** Returns { fps, frames, at(frame) }; `at` gives { pos, rot } by joint name. Frame 0 is the T-pose. */
export function parse(text) {
  const [tree, motion] = text.split('MOTION');
  const joints = [];
  const stack = [];
  let last = null;
  for (const line of tree.split('\n')) {
    const w = line.trim().split(/\s+/);
    if (w[0] === 'ROOT' || w[0] === 'JOINT' || w[0] === 'End') {
      const parent = stack.at(-1) ?? null;
      const name = w[0] === 'End' ? `${parent.name}End` : w[1];
      last = { name, parent, off: [0, 0, 0], ch: [] };
      joints.push(last);
    } else if (w[0] === 'OFFSET') last.off = w.slice(1, 4).map(Number);
    else if (w[0] === 'CHANNELS') last.ch = w.slice(2);
    else if (w[0] === '{') stack.push(last);
    else if (w[0] === '}') stack.pop();
  }
  const rows = motion.trim().split('\n');
  const data = rows.slice(2).map((r) => r.trim().split(/\s+/).map(Number));
  const at = (f) => {
    const row = data[Math.max(0, Math.min(data.length - 1, f))];
    const [pos, rot] = [{}, {}];
    let c = 0;
    for (const j of joints) {
      const t = j.parent ? [...j.off] : [0, 0, 0];
      let m = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      for (const ch of j.ch) {
        const v = row[c++];
        // Only the hips travel; the other bones keep their length.
        if (!ch.endsWith('position')) m = mul(m, about(ch[0], v));
        else if (!j.parent) t['XYZ'.indexOf(ch[0])] = v;
      }
      if (j.parent) {
        const w = turn(rot[j.parent.name], t);
        pos[j.name] = pos[j.parent.name].map((v, i) => v + w[i]);
        rot[j.name] = mul(rot[j.parent.name], m);
      } else {
        pos[j.name] = t;
        rot[j.name] = m;
      }
    }
    return { pos, rot };
  };
  return { fps: Math.round(1 / Number(rows[1].split(':')[1])), frames: data.length, at };
}
