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
    { from: 0.2, to: -1.5, out: 1, ragged: 8, paint: 'plate', bends: 9 },
    { from: -1.9, to: -2.7, out: 0, ragged: 5, paint: 'soot', bends: 3 },
    { from: -3, to: -4.6, out: 3, ragged: 9, paint: 'steel', bends: -6 },
    { from: -5, to: -17, out: 2, ragged: 12, paint: 'foam', bends: -2 },
    { from: -18, to: -19.4, out: 9, ragged: 13, paint: 'plate', bends: 5 },
    { from: -20, to: -21.4, out: 10, ragged: 12, paint: 'steel', bends: -5 },
    { from: -23, to: -36, out: 14, ragged: 15, paint: 'soot', bends: 0 },
  ],
  /** What the fire left of a paint: on the flat side, in the cut, and in a tear that is fresh; and how many tears are. */
  burnt: { flat: 0.05, cut: 0.24, fresh: 1.3, tears: 0.2, rods: 0.14 },
  /** Soot on the floor before the edge: how far it reaches in (cm), how black it is, over how many steps its way in turns, and where
   * by the wall (x) it gets thick. */
  char: { deep: 105, much: 0.96, eased: 9, corner: [-95, -140] },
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
export function edge({ THREE, T }, k) {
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
  /** `burnt` is how much is left of the paint, one number or one for each corner. */
  const keep = (g, paint, burnt = 1) => {
    const one = k.solid(g.index ? g.toNonIndexed() : g, paint, light);
    const ink = one.attributes.paint;
    for (let i = 0; i < ink.count; i++) {
      const much = typeof burnt === 'number' ? burnt : burnt[i];
      // Paints are kept as their roots.
      const s = Math.sqrt(much);
      // As metal it throws back no more than its own dark colour; as paint it would shine white in the sun.
      if (much < 0.5) one.attributes.facing.setW(i, 1);
      ink.setXYZ(i, ink.getX(i) * s, ink.getY(i) * s, ink.getZ(i) * s);
    }
    parts.push(one);
  };
  const { flat, cut, fresh, tears } = TUNING.burnt;

  layers.forEach(({ from, to, out, ragged, paint, bends }, n) => {
    const at = [];
    const burnt = [];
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
        const torn = chance(Math.floor(i / 2), n + 51) < tears;
        const [near, far] =
          j === 1 ? [cut, cut] : j === 0 ? [flat, flat * 0.5] : [flat * 0.5, flat];
        const [s, t] = torn && j === 1 ? [fresh, fresh * 0.5] : [near, far];
        burnt.push(s, t, s, s, t, t);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.computeVertexNormals();
    keep(g, paint, burnt);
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
    keep(new THREE.TubeGeometry(curve, sides > 10 ? 6 : 12, r, sides), paint, TUNING.burnt.rods);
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
  group.add(mesh, hot, soot({ THREE, T }, path));
  return group;
}

/** The floor before the edge is black from the fire: most at the edge, in large patches that reach in. */
function soot({ THREE, T }, path) {
  const { deep, much, eased } = TUNING.char;
  const [at, share, index] = [[], [], []];
  path.forEach(({ x, z }, i) => {
    // The edge turns in corners; the way in from it turns slowly, or the soot would lie in wedges.
    const near = path.slice(Math.max(0, i - eased), i + eased + 1);
    const [a, b] = [0, 1].map((n) => near.reduce((sum, q) => sum + q.way[n], 0));
    const long = Math.hypot(a, b);
    const way = [a / long, b / long];
    for (const s of [1, 0]) {
      const off = s ? 2 : -deep;
      at.push(x + way[0] * off, 0.45, z + way[1] * off);
      share.push(s);
    }
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('share', new THREE.Float32BufferAttribute(share, 1));
  g.setIndex(index);
  const m = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const s = T.varying(T.attribute('share', 'float'));
  // A few large patches, no two alike, that thin out over the floor.
  const floor = T.positionWorld.xz;
  const patches = T.mx_noise_float(T.vec3(floor.mul(0.021), 5)).mul(0.95);
  const torn = T.mx_noise_float(T.vec3(floor.mul(0.075), 9)).mul(0.3);
  const grain = T.mx_noise_float(T.vec3(floor.mul(0.5), 2)).mul(0.07);
  // In the corner by the wall the floor of room.bin is burnt in fine white specks: there the soot lies thick.
  const corner = T.smoothstep(TUNING.char.corner[0], TUNING.char.corner[1], floor.x);
  m.colorNode = T.vec3(0.004, 0.0036, 0.0034);
  m.opacityNode = T.smoothstep(
    0.25,
    1.05,
    s.mul(1.05).add(patches).add(torn).add(grain).add(corner.mul(1.3)),
  )
    .mul(s.smoothstep(0, 0.45).max(corner.mul(s.smoothstep(0, 0.12))))
    .mul(much);
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 1;
  return mesh;
}
