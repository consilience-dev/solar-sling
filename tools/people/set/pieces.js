/** Reads what bake.py packs: a line of JSON, then arrays. Returns { geometries, head }. */
export async function pieces(url, THREE) {
  const data = await (await fetch(url)).arrayBuffer();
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
      const packed = new Uint16Array(data, end + h.pos, n * 4);
      const at = new Float32Array(n * 3);
      for (let i = 0; i < n; i++)
        for (let k = 0; k < 3; k++)
          at[i * 3 + k] = h.lo[k] + (packed[i * 4 + k] / 65535) * h.span[k];
      const put = (as, Kind, from) =>
        g.setAttribute(as, new THREE.BufferAttribute(new Kind(data, end + from, n * 4), 4, true));
      g.setAttribute('position', new THREE.BufferAttribute(at, 3));
      put('facing', Int8Array, h.nor);
      put('paint', Uint8Array, h.paint);
      put('glow', Uint16Array, h.light);
      const Index = h.wide ? Uint32Array : Uint16Array;
      g.setIndex(new THREE.BufferAttribute(new Index(data, end + h.index, h.corners), 1));
      g.userData.most = h.most;
    }
    geometries[name] = g;
  }
  return { geometries, head };
}
