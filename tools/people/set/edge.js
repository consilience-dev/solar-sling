/**
 * The broken edge of the floor before his door, as one sees it from his window when he looks down (30): the plate with
 * bent teeth, what keeps the cold out, a second plate, cut pipes, rods and torn cables, two of them still glowing.
 */
const TUNING = {
  /** Where the floor of room.bin ends, along x (cm): [x, z]. */
  line: [
    [-206, 200],
    [-180, 180],
    [-150, 185],
    [-110, 191],
    [-80, 185],
    [-60, 201],
    [-20, 226],
    [20, 251],
    [60, 268],
    [100, 280],
    [150, 281],
    [205, 279],
  ],
  step: 3.2,
  /** Layers: from which depth to which (cm), how far they stick out, how ragged, and their paint. */
  layers: [
    { from: -0.7, to: -3.4, out: 1, ragged: 6, paint: 'frame', bends: 5 },
    { from: -3.4, to: -17, out: 4, ragged: 14, paint: 'foam', bends: 0 },
    { from: -18, to: -21, out: 11, ragged: 13, paint: 'frame', bends: -4 },
    { from: -21, to: -36, out: 14, ragged: 15, paint: 'soot', bends: 0 },
  ],
  pipes: { count: 11, thick: [2.2, 5], out: [30, 62], deep: [-9, -30] },
  rods: { count: 34, thick: [0.5, 1.0], out: [18, 70], deep: [-1.5, -20] },
  cables: { count: 22, thick: [0.6, 1.5], out: [34, 96], deep: [-5, -28] },
  /** Light that is about there: melted metal, sun that is thrown back, red lamps, lamps. */
  light: [0.1, 0.2, 0.06, 0.05],
};
const chance = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const between = ([a, b], k) => a + (b - a) * k;

/** `k` is what look.js gives. Returns { mesh, ends }: `ends` glow. */
export function edge({ THREE }, k) {
  const { line, step, layers, light } = TUNING;
  // The line in equal steps, each with the way out over the drop.
  const path = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [[x0, z0], [x1, z1]] = [line[i], line[i + 1]];
    const long = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(long / step));
    const way = [-(z1 - z0) / long, (x1 - x0) / long];
    for (let j = 0; j < n; j++)
      path.push({ x: x0 + ((x1 - x0) * j) / n, z: z0 + ((z1 - z0) * j) / n, way });
  }
  const parts = [];
  const keep = (g, paint, lights = light) =>
    parts.push(k.solid(g.index ? g.toNonIndexed() : g, paint, lights));

  layers.forEach(({ from, to, out, ragged, paint, bends }, n) => {
    const at = [];
    const row = path.map(({ x, z, way }, i) => {
      // Big bites and small teeth.
      const bite = chance(Math.floor(i / 4), n + 1) * 0.6 + chance(i, n + 11) * 0.4;
      const far = out + ragged * bite ** 1.4;
      const drop = bends * bite * (chance(Math.floor(i / 6), n + 31) - 0.75);
      const p = (o, y) => [x + way[0] * o, y, z + way[1] * o];
      return [
        p(-14, from),
        p(far, from + drop),
        p(far - 1.2 * chance(i, n + 41), to + drop),
        p(-14, to),
      ];
    });
    for (let i = 0; i + 1 < row.length; i++)
      for (let j = 0; j < 3; j++) {
        const [a, b, c, d] = [row[i][j], row[i + 1][j], row[i + 1][j + 1], row[i][j + 1]];
        at.push(...a, ...d, ...b, ...b, ...d, ...c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.computeVertexNormals();
    keep(g, paint);
  });

  /** A bent rod that comes out of the edge at step `i`. Returns where it ends. */
  const rod = (i, seed, { thick, out, deep }, paint, [side, up, sag], sides) => {
    const { x, z, way } = path[i];
    const c = (n) => chance(seed, n);
    const far = between(out, c(1) ** 1.6);
    const y = between(deep, c(2));
    const points = [0, 0.3, 0.65, 1].map((s) => {
      const off = (c(3) - 0.5) * side * s * s;
      return new THREE.Vector3(
        x + way[0] * (far * s - 10) + way[1] * off + (c(5) - 0.5) * 5 * s,
        y + (c(4) - 0.4) * up * s * s - sag * s * s * (0.4 + c(6)),
        z + way[1] * (far * s - 10) - way[0] * off,
      );
    });
    const r = between(thick, c(7));
    const curve = new THREE.CatmullRomCurve3(points);
    keep(new THREE.TubeGeometry(curve, sides > 10 ? 6 : 12, r, sides), paint);
    // Its cut end.
    const cap = new THREE.CircleGeometry(r, sides);
    const turn = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      curve.getTangent(1),
    );
    cap.applyQuaternion(turn).translate(...points[3].toArray());
    keep(cap, 'soot');
    return { at: points[3], r, way: curve.getTangent(1) };
  };
  const somewhere = (n, count, shift) =>
    Math.min(
      path.length - 1,
      Math.floor(((n + 0.15 + 0.7 * chance(n, shift)) / count) * path.length),
    );
  const { pipes, rods, cables } = TUNING;
  for (let n = 0; n < pipes.count; n++)
    rod(
      somewhere(n, pipes.count, 3),
      n + 200,
      pipes,
      ['frame', 'plate', 'orange'][n % 3],
      [8, 6, 3],
      16,
    );
  for (let n = 0; n < rods.count; n++)
    rod(
      somewhere(n, rods.count, 4),
      n + 300,
      rods,
      ['frame', 'soot', 'steel', 'soot'][n % 4],
      [40, 44, 6],
      7,
    );
  const ends = [];
  for (let n = 0; n < cables.count; n++) {
    const end = rod(
      somewhere(n, cables.count, 5),
      n + 400,
      cables,
      ['rubber', 'orange', 'rubber', 'foam'][n % 4],
      [46, 24, 26],
      8,
    );
    // Bare wires fan out of it.
    for (let w = 0; w < 5; w++) {
      const a = (w / 5) * 6.28 + n;
      const to = end.at
        .clone()
        .addScaledVector(end.way, 4 + 2.4 * chance(n, w))
        .add(new THREE.Vector3(Math.cos(a) * 1.8, Math.sin(a) * 1.8, Math.sin(a * 2)));
      keep(new THREE.TubeGeometry(new THREE.LineCurve3(end.at, to), 1, 0.16, 4), 'copper');
    }
    if (n % 6 === 2) ends.push(end);
  }
  const all = new THREE.BufferGeometry();
  for (const name of ['position', 'facing', 'paint', 'glow']) {
    const lists = parts.map((g) => g.attributes[name]);
    const { itemSize } = lists[0];
    const whole = new Float32Array(lists.reduce((sum, a) => sum + a.array.length, 0));
    let i = 0;
    for (const a of lists) {
      whole.set(a.array, i);
      i += a.array.length;
    }
    all.setAttribute(name, new THREE.BufferAttribute(whole, itemSize));
  }
  const mesh = new THREE.Mesh(all, k.room(1));
  const hot = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 12, 8),
    k.plain(k.ember()),
    ends.length,
  );
  const o = new THREE.Object3D();
  ends.forEach(({ at, r }, i) => {
    o.position.copy(at);
    o.scale.setScalar(r * 1.5);
    o.updateMatrix();
    hot.setMatrixAt(i, o.matrix);
  });
  const group = new THREE.Group();
  group.add(mesh, hot);
  return group;
}
