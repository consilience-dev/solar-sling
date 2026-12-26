/** Plays the movement that tools/people/motion baked: his whole body at any second of the scene. */

/** Reads moves.bin: a line of JSON, then where he stands (x, y, z, turn) and the pose of every frame. */
export async function moves(url) {
  const data = await (await fetch(url)).arrayBuffer();
  const end = new Uint8Array(data).indexOf(10) + 1;
  const { fps, door, frames, fine, params, still } = JSON.parse(
    new TextDecoder().decode(new Uint8Array(data, 0, end)),
  );
  const where = new Float32Array(data, end, frames * 4);
  const pose = new Int16Array(data, end + where.byteLength, frames * params.length);
  /** Writes the pose at `t` into `p` and returns x, y, z and his turn (radians). */
  const at = (t, p) => {
    const f = Math.max(0, Math.min(frames - 1.001, t * fps));
    const i = Math.floor(f);
    const k = f - i;
    for (let q = 0; q < still.length; q++) p[q] = still[q];
    const row = i * params.length;
    params.forEach((q, n) => {
      const [a, b] = [pose[row + n], pose[row + n + params.length]];
      p[q] = (a + (b - a) * k) / fine;
    });
    return [0, 1, 2, 3].map((n) => {
      const [a, b] = [where[i * 4 + n], where[i * 4 + 4 + n]];
      return a + (b - a) * k;
    });
  };
  return { at, door, length: frames / fps };
}
