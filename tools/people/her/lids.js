/**
 * The inside of her lids. Human Lab's lids end at their edge: where one stands off the eyeball, as in her long inner corners,
 * the room behind her head shows through. A dark strip runs from the edge back past the eyeball. Nothing in Human Lab's own
 * files changes.
 */
const TUNING = {
  /** How far the strip runs back, and how it widens on the way (cm). */
  back: 0.9,
  wide: 0.12,
  color: [0.055, 0.02, 0.016],
  rough: 0.45,
};

/** The points of a rim in the order in which they lie around its middle. `at(i)` gives [x, y]. */
export function around(rim, at) {
  const p = rim.map((i) => [i, ...at(i)]);
  const mid = [1, 2].map((k) => p.reduce((s, q) => s + q[k], 0) / p.length);
  return p
    .sort(
      (a, b) => Math.atan2(a[2] - mid[1], a[1] - mid[0]) - Math.atan2(b[2] - mid[1], b[1] - mid[0]),
    )
    .map((q) => q[0]);
}

export function linings(human, { THREE, T }) {
  const { head } = human;
  const { rimR, rimL, pos } = head.d;
  [rimR, rimL].forEach((rim, k) => {
    const loop = around(Array.from(rim), (i) => [pos[i * 3], pos[i * 3 + 1]]);
    const n = loop.length;
    const points = new THREE.BufferAttribute(new Float32Array(n * 6), 3);
    const normals = new THREE.BufferAttribute(new Float32Array(n * 6), 3);
    const index = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      index.push(i, j, n + i, j, n + j, n + i);
    }
    const strip = new THREE.BufferGeometry();
    strip.setAttribute('position', points);
    strip.setAttribute('normal', normals);
    strip.setIndex(index);
    const skin = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
    skin.colorNode = T.vec4(...TUNING.color, 1);
    skin.roughness = TUNING.rough;
    const mesh = new THREE.Mesh(strip, skin);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    const wet = human.wet[k];
    wet.mesh.parent.add(mesh);
    const update = wet.update.bind(wet);
    wet.update = (headM) => {
      update(headM);
      const { cur } = head;
      const { c } = human.eyes[k];
      loop.forEach((v, i) => {
        const [x, y, z] = [cur[v * 3], cur[v * 3 + 1], cur[v * 3 + 2]];
        const [dx, dy] = [x - c.x, y - c.y];
        const far = Math.hypot(dx, dy) || 1;
        points.setXYZ(i, x, y, z);
        points.setXYZ(
          n + i,
          x + (dx / far) * TUNING.wide,
          y + (dy / far) * TUNING.wide,
          z - TUNING.back,
        );
        // Towards the middle of the eye, and to the front.
        for (const q of [i, n + i]) normals.setXYZ(q, (-dx / far) * 0.8, (-dy / far) * 0.8, 0.6);
      });
      points.needsUpdate = true;
      normals.needsUpdate = true;
      mesh.matrix.copy(headM);
      mesh.matrixWorldNeedsUpdate = true;
    };
  });
}
