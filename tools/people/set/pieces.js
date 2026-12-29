/** Reads what bake.py packs: a line of JSON, then arrays. Returns { geometries, head }. */
export async function pieces(url, THREE) {
  let data = await (await fetch(url)).arrayBuffer();
  // They are packed with gzip, unless the server has already unpacked them.
  const [a, b] = new Uint8Array(data, 0, 2);
  if (a === 0x1f && b === 0x8b)
    data = await new Response(
      new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
  const bytes = new Uint8Array(data);
  const end = bytes.indexOf(10) + 1;
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end)));
  const geometries = {};
  for (const [name, h] of Object.entries(head)) {
    if (!h.points) continue;
    const g = new THREE.BufferGeometry();
    if (h.plain !== undefined) {
      const at = new Float32Array(data, end + h.plain, h.points * 3);
      g.setAttribute('position', new THREE.BufferAttribute(at, 3));
      g.computeVertexNormals();
    } else {
      const n = h.points;
      // Each number is stored as its step from the one before.
      const added = (a, size) => {
        for (let i = size; i < a.length; i++) a[i] += a[i - size];
        return a;
      };
      const packed = added(new Uint16Array(data, end + h.pos, n * 4), 4);
      const at = new Float32Array(n * 3);
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 3; k++)
          at[i * 3 + k] = h.lo[k] + (packed[i * 4 + k] / 65535) * h.span[k];
      const put = (as, Kind, from) =>
        g.setAttribute(
          as,
          new THREE.BufferAttribute(added(new Kind(data, end + from, n * 4), 4), 4, true),
        );
      g.setAttribute('position', new THREE.BufferAttribute(at, 3));
      put('facing', Int8Array, h.nor);
      put('paint', Uint8Array, h.paint);
      put('glow', Uint16Array, h.light);
      const Index = h.wide ? Uint32Array : Uint16Array;
      g.setIndex(new THREE.BufferAttribute(added(new Index(data, end + h.index, h.corners), 1), 1));
      g.userData.most = h.most;
    }
    geometries[name] = g;
  }
  return { geometries, head };
}

/**
 * Cuts a long piece into `n` along x that share their points, so that only what is in view is drawn. Triangles whose
 * middle `drop(x, y, z)` says yes to are left out.
 */
export function slices(g, n, THREE, drop = null) {
  const at = g.attributes.position.array;
  const from = g.index.array;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const lists = Array.from({ length: n }, () => []);
  for (let i = 0; i < from.length; i += 3) {
    const mid = (c) =>
      (at[from[i] * 3 + c] + at[from[i + 1] * 3 + c] + at[from[i + 2] * 3 + c]) / 3;
    const x = mid(0);
    if (drop?.(x, mid(1), mid(2))) continue;
    const k = Math.min(n - 1, Math.floor(((x - min.x) / (max.x - min.x)) * n));
    lists[k].push(from[i], from[i + 1], from[i + 2]);
  }
  return lists.map((list) => {
    const s = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) s.setAttribute(name, a);
    s.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1));
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    for (const i of list) box.expandByPoint(p.fromArray(at, i * 3));
    s.boundingBox = box;
    s.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return s;
  });
}

/**
 * Marks the points of `g` that lie on a melted rim, so that the plate behind it can fade from hot to cold: attribute `rim`,
 * 1 on the rim and 0 elsewhere. Melted paint has -1 as its last number in `facing`. `reach` is the thickness of a plate (cm).
 */
export function rims(g, THREE, reach = 1.5) {
  const at = g.attributes.position.array;
  const { array: facing } = g.attributes.facing;
  const n = at.length / 3;
  const table = 1 << 21;
  const hash = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & (table - 1);
  const cell = (i) => [0, 1, 2].map((c) => Math.floor(at[i * 3 + c] / reach));
  // Every box near a melted point keeps a list of such points. Two boxes may share a list: the distance decides.
  const lists = new Map();
  const some = new Uint8Array(table);
  for (let i = 0; i < n; i++) {
    if (facing[i * 4 + 3] > -90) continue;
    const [x, y, z] = cell(i);
    for (let q = 0; q < 27; q++) {
      const k = hash(x + (q % 3) - 1, y + (Math.floor(q / 3) % 3) - 1, z + Math.floor(q / 9) - 1);
      some[k] = 1;
      if (lists.has(k)) lists.get(k).push(i);
      else lists.set(k, [i]);
    }
  }
  const rim = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
    const k = hash(Math.floor(x / reach), Math.floor(y / reach), Math.floor(z / reach));
    if (!some[k]) continue;
    for (const j of lists.get(k)) {
      const [a, b, c] = [at[j * 3] - x, at[j * 3 + 1] - y, at[j * 3 + 2] - z];
      if (a * a + b * b + c * c > reach * reach) continue;
      rim[i * 4] = 255;
      break;
    }
  }
  g.setAttribute('rim', new THREE.BufferAttribute(rim, 4, true));
  return g;
}
