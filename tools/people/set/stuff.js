/**
 * Things that people drop: tablets, torches, bottles, bags and sheets of paper. One drawing for each kind.
 *   const s = stuff(gfx); scene.add(s.group);
 *   s.play([{ kind, x, y, z, turn }], { x, z });     // the list of crew/move/things.js
 */
const MOST = 16;

export function stuff({ THREE }) {
  const group = new THREE.Group();
  const at = new THREE.Object3D();
  at.rotation.order = 'YXZ';
  const cloth = { color: '#24262a', roughness: 0.9 };
  const kinds = {
    tablet: many(new THREE.BoxGeometry(17, 1.4, 25), {
      color: '#101215',
      roughness: 0.28,
      metalness: 0.2,
    }),
    torch: many(new THREE.CylinderGeometry(2.2, 1.7, 19, 14).rotateX(Math.PI / 2), {
      color: '#2c2f33',
      roughness: 0.45,
      metalness: 0.6,
    }),
    bottle: many(new THREE.CylinderGeometry(3.6, 3.6, 22, 18).rotateX(Math.PI / 2), {
      color: '#5a6066',
      roughness: 0.35,
      metalness: 0.7,
    }),
    bag: many(slack(), cloth),
    sheet: many(curled(), { color: '#b9b5aa', roughness: 0.95, side: THREE.DoubleSide }),
  };
  function many(shape, look) {
    const o = new THREE.InstancedMesh(shape, new THREE.MeshStandardNodeMaterial(look), MOST);
    Object.assign(o, { castShadow: true, receiveShadow: true, frustumCulled: false, count: 0 });
    group.add(o);
    return o;
  }
  /** A sheet of paper that never lies quite flat: 21 by 30 cm. */
  function curled() {
    const g = new THREE.PlaneGeometry(21, 29.7, 6, 8).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++)
      p.setY(i, 0.012 * p.getX(i) ** 2 + 0.0045 * (p.getZ(i) + 4) ** 2);
    g.computeVertexNormals();
    return g;
  }
  /** A soft bag that has been dropped: sunk in the middle. */
  function slack() {
    const g = new THREE.BoxGeometry(46, 18, 27, 12, 6, 8);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i) / 23, p.getY(i) / 9, p.getZ(i) / 13.5];
      const round = 1 - 0.08 * (x * x * y * y + z * z * y * y + x * x * z * z);
      const sunk =
        y > 0 ? 1 - 0.32 * (1 - x * x) * (1 - 0.5 * z * z) + 0.06 * Math.sin(x * 9 + z * 5) : 1;
      p.setXYZ(i, x * 23 * round, y * 9 * sunk, z * 13.5 * round);
    }
    g.computeVertexNormals();
    return g;
  }
  function play(list, { x = 0, z = 0 }) {
    for (const o of Object.values(kinds)) o.count = 0;
    for (const one of list) {
      const o = kinds[one.kind];
      if (o.count >= MOST) continue;
      at.position.set(one.x + x, one.y, one.z + z);
      at.rotation.set(...one.turn);
      at.updateMatrix();
      o.setMatrixAt(o.count++, at.matrix);
      o.instanceMatrix.needsUpdate = true;
    }
    for (const o of Object.values(kinds)) o.visible = o.count > 0;
  }
  return { group, play };
}
