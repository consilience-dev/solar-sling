/** A leg through one cycle of a sprint, from the rows of SPRINT.cycle in stage.mjs. */
const rad = Math.PI / 180;

/** The rows at `phase`, on a smooth curve that closes. */
export function angles(rows, phase) {
  const u = ((phase % 1) + 1) % 1;
  const n = rows.length;
  const row = (i) => {
    const q = rows[((i % n) + n) % n];
    return [q[0] + Math.floor(i / n), ...q.slice(1)];
  };
  const i = rows.findLastIndex((q) => q[0] <= u);
  const [a, b, c, d] = [row(i - 1), row(i), row(i + 1), row(i + 2)];
  const long = c[0] - b[0];
  const k = (u - b[0]) / long;
  return [1, 2, 3].map((j) => {
    const from = ((c[j] - a[j]) / (c[0] - a[0])) * long;
    const to = ((d[j] - b[j]) / (d[0] - b[0])) * long;
    const [k2, k3] = [k * k, k * k * k];
    return (
      (2 * k3 - 3 * k2 + 1) * b[j] +
      (k3 - 2 * k2 + k) * from +
      (3 * k2 - 2 * k3) * c[j] +
      (k3 - k2) * to
    );
  });
}

/** Knee, ankle and ball from the hip, as [forward, up] in cm. `bones` are thigh, shank and ankle to ball. */
export function stride(rows, phase, [thigh, shank, foot]) {
  const [t, bend, heel] = angles(rows, phase).map((v) => v * rad);
  const knee = [Math.sin(t) * thigh, -Math.cos(t) * thigh];
  const s = t - bend;
  const ankle = [knee[0] + Math.sin(s) * shank, knee[1] - Math.cos(s) * shank];
  // Flat on the floor the ankle is already this much higher than the ball.
  const tip = heel + 0.39;
  return [knee, ankle, [ankle[0] + Math.cos(tip) * foot, ankle[1] - Math.sin(tip) * foot]];
}
