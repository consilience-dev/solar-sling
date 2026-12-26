import { raised } from './real.js';

/**
 * The scanned man whose skin the runner has, to compare them: the same size, place, light and drawing, only his own shape
 * and his own pale colour. His head is one still shape with shut eyes. Like his skin, he is not in this repository.
 */
const TUNING = {
  folder: 'real/',
  /** His size, and where he stands in the runner's head (cm). */
  size: 5.56,
  at: [0.35, 154.6, 0.9],
  /** Leaned back as the runner holds his (radians). */
  lean: -0.07,
  rough: [0.64, 0.52],
  shine: [0.4, 0.6],
  relief: 0.05,
};

/** Returns { show(on) }. Call show again after the runner moved. */
export function scanned(human, stage, { THREE, T, SkinMaterial }) {
  let mesh = null;
  let wanted = false;
  const load = async () => {
    const get = async (name, colour) => {
      const t = await new THREE.TextureLoader().loadAsync(TUNING.folder + name);
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 8;
      return t;
    };
    const [skin, shine, relief, data] = await Promise.all([
      get('scan.jpg', true),
      get('shine.jpg'),
      get('relief.jpg'),
      fetch(`${TUNING.folder}scan.bin`).then((r) => r.arrayBuffer()),
    ]);
    // Points, texture places, triangles.
    const [n, m] = new Uint32Array(data, 0, 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data, 8, n * 3), 3));
    const uv = new Float32Array(data, 8 + n * 12, n * 2);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(data, 8 + n * 20, m), 1));
    geo.computeVertexNormals();
    const S = T.texture(shine).r;
    const mat = new SkinMaterial({
      spec: T.mix(...TUNING.shine, S),
      cavity: T.float(1),
    });
    mat.colorNode = T.vec4(T.texture(skin).rgb, 1);
    mat.roughnessNode = T.mix(...TUNING.rough, S);
    const h = (at) => T.texture(relief, at).r.mul(TUNING.relief);
    mat.normalNode = T.Fn(() => raised(T, T.vec3(T.normalViewGeometry).toVar(), T.uv(), h))();
    mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    stage.scene.add(mesh);
  };
  // Where the runner's head is now: the bones that carry the tip of his nose.
  const { si, sw, rp } = human.headPart.geo.attributes;
  let nose = 0;
  for (let i = 0; i < rp.count; i++) if (rp.getZ(i) > rp.getZ(nose)) nose = i;
  const place = () => {
    const e = new Float32Array(12);
    for (let b = 0; b < 4; b++) {
      const [bone, w] = [si.getComponent(nose, b), sw.getComponent(nose, b)];
      for (let k = 0; k < 12; k++) e[k] += human.bones.data[bone * 12 + k] * w;
    }
    const { size, at, lean } = TUNING;
    mesh.matrix
      .set(...e, 0, 0, 0, 1)
      .multiply(new THREE.Matrix4().makeTranslation(...at))
      .multiply(new THREE.Matrix4().makeRotationX(lean))
      .scale(new THREE.Vector3(size, size, size));
    mesh.matrixWorldNeedsUpdate = true;
  };
  let loading = null;
  return {
    async show(on) {
      wanted = on;
      if (on) {
        loading ??= load();
        await loading;
      }
      if (mesh) mesh.visible = wanted;
      human.group.visible = !wanted;
      if (wanted) place();
    },
    follow() {
      if (wanted && mesh?.visible) place();
    },
  };
}
