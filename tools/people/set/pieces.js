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
