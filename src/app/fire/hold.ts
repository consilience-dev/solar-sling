import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Quaternion,
  Vector3,
} from 'three';

const TUNING = {
  /** Half width, height and depth of the hold, m. */
  room: [13, 13, 17] as const,
  wall: 0x59606b,
  dark: 0x2b2f38,
  crate: [0x6b5a44, 0x4a545c, 0x6e4538] as const,
  shadowSize: 1024,
  lamp: 0xffd2a0,
};

type Box = readonly [x: number, y: number, z: number, w: number, h: number, d: number];

const boxes = (list: readonly Box[], material: MeshStandardMaterial): InstancedMesh => {
  const mesh = new InstancedMesh(new BoxGeometry(), material, list.length);
  const turn = new Quaternion();
  list.forEach(([x, y, z, w, h, d], i) => {
    mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(x, y, z), turn, new Vector3(w, h, d)));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
};
const metal = (color: number, roughness: number, metalness = 0.4) =>
  new MeshStandardMaterial({ color, roughness, metalness });

/** The cargo hold of a ship: a dim room with air in it, for a fire to light up. The floor is at y = 0. */
export function makeHold(): { object: Group; blast: PointLight } {
  const [w, h, d] = TUNING.room;
  const object = new Group();
  const plates: Box[] = [];
  const ribs: Box[] = [];
  // Wall plates with gaps between them, each a little nearer or farther than the next.
  const step = 3.25;
  const deep = (i: number, j: number) => 0.12 + 0.1 * ((i * 7 + j * 13) % 3);
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 4; j++) {
      const x = -w + step * (i + 0.5);
      const y = step * (j + 0.5);
      plates.push([x, y, -d + deep(i, j) / 2, step - 0.14, step - 0.14, deep(i, j)]);
    }
  }
  for (let i = 0; i < 10; i++) {
    const z = -d + step * (i + 0.5);
    for (let j = 0; j < 4; j++) {
      const y = step * (j + 0.5);
      for (const side of [-1, 1]) {
        const t = deep(i, j + side + 1);
        plates.push([side * (w - t / 2), y, z, t, step - 0.14, step - 0.14]);
      }
    }
    for (let j = 0; j < 8; j++) {
      const x = -w + step * (j + 0.5);
      plates.push([x, -0.1, z, step - 0.06, 0.2, step - 0.06]);
      plates.push([x, h + 0.1, z, step - 0.14, 0.2, step - 0.14]);
    }
  }
  for (let i = 0; i < 5; i++) {
    const z = -d + 1.6 + i * 6.5;
    for (const side of [-1, 1]) ribs.push([side * (w - 0.35), h / 2, z, 0.7, h, 0.55]);
    ribs.push([0, h - 0.35, z, w * 2, 0.7, 0.55]);
  }
  for (const side of [-1, 1]) {
    ribs.push([side * (w - 1.1), 6.6, 0, 2.2, 0.18, d * 2]);
    ribs.push([side * (w - 2.2), 7.6, 0, 0.08, 0.08, d * 2]);
    for (let i = 0; i < 11; i++)
      ribs.push([side * (w - 2.2), 7.1, -d + 1.6 + i * 3.25, 0.08, 1, 0.08]);
  }
  // Behind the gaps
  ribs.push([0, h / 2, -d - 0.1, w * 2, h, 0.1], [0, -0.3, 0, w * 2, 0.1, d * 2]);
  ribs.push([-w - 0.1, h / 2, 0, 0.1, h, d * 2], [w + 0.1, h / 2, 0, 0.1, h, d * 2]);
  object.add(boxes(plates, metal(TUNING.wall, 0.62)), boxes(ribs, metal(TUNING.dark, 0.5)));

  const stacks: Box[][] = [
    [
      [-9.2, 1.1, -7, 3, 2.2, 3],
      [-6.6, 0.8, -10.5, 2.2, 1.6, 2.2],
      [9.6, 0.9, 1.5, 2.4, 1.8, 2.4],
    ],
    [
      [-9.4, 2.9, -7.2, 2.2, 1.4, 2.2],
      [8.8, 1.3, -9, 3.4, 2.6, 2.6],
      [-10, 0.75, 2.6, 2.1, 1.5, 2.1],
    ],
    [
      [9.2, 3.3, -9.1, 2.4, 1.4, 2],
      [5.6, 0.6, -11.6, 1.8, 1.2, 1.8],
    ],
  ];
  stacks.forEach((list, i) => {
    const cases = list.flatMap(([x, y, z, bw, bh, bd]): Box[] => {
      const lid = [x, y + bh / 2, z, bw + 0.12, 0.14, bd + 0.12] as const;
      return [[x, y, z, bw, bh, bd], lid, [x, y, z, bw * 0.3, bh * 0.9, bd + 0.08]];
    });
    object.add(boxes(cases, metal(TUNING.crate[i]!, 0.7, 0.15)));
  });
  for (const [x, z] of [
    [10.6, -3.4],
    [10.6, -1.6],
    [-10.8, -2.6],
  ] as const) {
    const tank = new Mesh(
      new CylinderGeometry(0.75, 0.75, 2.8, 32),
      metal(TUNING.crate[2], 0.35, 0.5),
    );
    tank.position.set(x, 1.4, z);
    tank.castShadow = true;
    tank.receiveShadow = true;
    object.add(tank);
  }
  // Two dim strips in the ceiling, so that the hold is there before and after the fire.
  const lamp = new MeshStandardMaterial({ color: 0, emissive: TUNING.lamp, emissiveIntensity: 3 });
  const strips = boxes(
    [-7, 7].map((x): Box => [x, h - 0.75, -4, 0.3, 0.08, 9]),
    lamp,
  );
  strips.castShadow = false;
  object.add(strips, new HemisphereLight(new Color(0.75, 0.85, 1), new Color(0.3, 0.25, 0.2), 0.5));
  for (const x of [-7, 7]) {
    const light = new PointLight(TUNING.lamp, 60, 40);
    light.position.set(x, h - 1.4, -4);
    object.add(light);
  }

  const blast = new PointLight(0xffffff, 0, 0, 1.6);
  blast.castShadow = true;
  blast.shadow.mapSize.setScalar(TUNING.shadowSize);
  blast.shadow.radius = 6;
  blast.shadow.bias = -0.003;
  object.add(blast);
  return { object, blast };
}
