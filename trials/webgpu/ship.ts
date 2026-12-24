import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  AdditiveBlending,
  type BufferGeometry,
  CustomBlending,
  DataTexture,
  EquirectangularReflectionMapping,
  FloatType,
  Group,
  LinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  MeshPhysicalNodeMaterial,
  NodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  type Scene,
  SrcAlphaFactor,
  ZeroFactor,
} from 'three/webgpu';
import type { Flight } from './flight';
import { SUN } from './place';
import { buildStudyShip, wear } from './ship-model';
import { type Any, output, positionView, vec4 } from './tsl';

/** Half the ship's width, m. */
export const SHIP_RADIUS = 5;
const TUNING = {
  mirror: { width: 256, height: 128 },
  /** The mirrored world is made anew when the height over the ground has grown or shrunk by this share. */
  renew: 0.3,
};

const mat = (p: MeshPhysicalMaterialParameters) => new MeshPhysicalMaterial(p);
/** Finish B of the look study: polished metal that mirrors the sky. */
const polished = () => ({
  hull: mat({
    color: '#e6ebf5',
    metalness: 1,
    roughness: 0.9,
    roughnessMap: wear('m1', 0.14, 0.07, 160),
  }),
  hull2: mat({
    color: '#aeb8cc',
    metalness: 1,
    roughness: 0.9,
    roughnessMap: wear('m2', 0.26, 0.08, 120),
  }),
  accent: mat({
    color: '#ff7a1f',
    metalness: 1,
    roughness: 0.16,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  }),
  belly: mat({ color: '#8fa0c8', metalness: 1, roughness: 0.2 }),
  trim: mat({ color: '#f6f8ff', metalness: 1, roughness: 0.04 }),
  dark: mat({ color: '#0a0b12', roughness: 0.5, metalness: 0.5 }),
  engine: mat({ color: '#c08a5c', metalness: 1, roughness: 0.2 }),
  ink: '#141828',
});

/** The same material, that also writes how far it is away where the picture keeps that. */
function withDistance(from: Material): Material {
  if (from instanceof NodeMaterial) return from;
  const to: Any =
    from instanceof MeshBasicMaterial
      ? new MeshBasicNodeMaterial()
      : new MeshPhysicalNodeMaterial();
  for (const key of Object.keys(from))
    if (key !== 'uuid' && key !== 'type' && key !== 'version') to[key] = (from as Any)[key];
  if (from.transparent) {
    // What lies behind glass keeps its distance.
    Object.assign(to, {
      ...{ blending: CustomBlending, blendSrc: SrcAlphaFactor },
      blendDst: from.blending === AdditiveBlending ? OneFactor : OneMinusSrcAlphaFactor,
      ...{ blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor },
    });
  } else to.outputNode = vec4(output.rgb, positionView.length());
  return to;
}

export class Ship {
  readonly object = new Group();
  private readonly mirror: DataTexture;
  private mirrored = -1;

  constructor(private readonly scene: Scene) {
    const model = buildStudyShip(polished());
    model.updateMatrixWorld(true);
    // One draw for each material, instead of one for every rivet.
    const byKind = new Map<
      string,
      { material: Material; parts: BufferGeometry[]; order: number }
    >();
    const kinds = new Map<Material, Material>();
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const material = o.material as Material;
      const plain = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld);
      const part = plain.index ? plain.toNonIndexed() : plain;
      for (const name of Object.keys(part.attributes))
        if (!['position', 'normal', 'uv'].includes(name)) part.deleteAttribute(name);
      if (!kinds.has(material)) kinds.set(material, withDistance(material));
      const key = `${material.uuid}/${o.renderOrder}`;
      const own = byKind.get(key) ?? {
        material: kinds.get(material)!,
        parts: [],
        order: o.renderOrder,
      };
      own.parts.push(part);
      byKind.set(key, own);
    });
    for (const { material, parts, order } of byKind.values()) {
      const mesh = new Mesh(mergeGeometries(parts), material);
      mesh.castShadow = mesh.receiveShadow = !material.transparent;
      mesh.renderOrder = material.transparent ? 2000 + order : -1;
      mesh.frustumCulled = false;
      this.object.add(mesh);
    }
    this.object.matrixAutoUpdate = false;
    scene.add(this.object);

    const { width, height } = TUNING.mirror;
    const data = new Float32Array(width * height * 4);
    this.mirror = new DataTexture(data, width, height, RGBAFormat, FloatType);
    this.mirror.mapping = EquirectangularReflectionMapping;
    this.mirror.minFilter = this.mirror.magFilter = LinearFilter;
    scene.environment = this.mirror;
  }

  update(flight: Flight, light: number): void {
    const { at, eye, right, up, back, high } = flight;
    const m = new Matrix4().set(
      ...[right[0], up[0], back[0], 0],
      ...[right[1], up[1], back[1], 0],
      ...[right[2], up[2], back[2], 0],
      ...[0, 0, 0, 1],
    );
    m.scale({ x: SHIP_RADIUS, y: SHIP_RADIUS, z: SHIP_RADIUS } as Any);
    m.setPosition(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]);
    this.object.matrix.copy(m);
    this.object.updateMatrixWorld(true);
    const now = Math.log(Math.max(20, high));
    if (Math.abs(now - this.mirrored) < TUNING.renew) return;
    this.mirrored = now;
    this.reflect(Math.max(20, high), light);
  }

  /** What the metal mirrors: sky, a ragged skyline and lit ground, and from high up a ball below in the dark. */
  private reflect(high: number, light: number): void {
    const { width, height } = TUNING.mirror;
    const data = this.mirror.image.data as Float32Array;
    const air = Math.exp(-high / 11_100);
    // How far the edge of the planet lies below level.
    const dip = -Math.sin(Math.acos(Math.min(1, 3389.5 / (3389.5 + high / 1000))));
    for (let j = 0, n = 0; j < height; j++) {
      const y = Math.sin(((j + 0.5) / height - 0.5) * Math.PI);
      const flat = Math.sqrt(1 - y * y);
      for (let i = 0; i < width; i++, n += 4) {
        const a = ((i + 0.5) / width - 0.5) * 2 * Math.PI;
        const [x, z] = [flat * Math.cos(a), flat * Math.sin(a)];
        const c = x * SUN[0] + y * SUN[1] + z * SUN[2];
        const walls =
          (0.16 +
            0.07 * Math.sin(3 * a + 1) +
            0.035 * Math.sin(11 * a) +
            0.015 * Math.sin(37 * a)) *
          Math.max(0, 1 - high / 5000);
        const edge = dip + walls;
        let [r, g, b] = [0, 0, 0];
        if (y > edge) {
          const low = Math.exp(-Math.max(0, y - dip) * (2 + 14 * (1 - air)));
          const glow = 0.1 + 0.16 * low + 0.6 * Math.max(0, c) ** 6 + 5 * Math.max(0, c) ** 90;
          const k = light * glow * Math.max(air, low * 0.6 * Math.min(1, 40_000 / high));
          [r, g, b] = [k * 0.95, k * 0.66, k * 0.42];
        } else {
          const lit =
            y > dip ? 0.12 + 0.2 * Math.max(0, -Math.cos(a - Math.atan2(SUN[2], SUN[0]))) : 0.13;
          const stripes = 1 + 0.25 * Math.sin(y * 90 + 2 * Math.sin(5 * a)) * (y > dip ? 1 : 0.3);
          const k = light * lit * stripes;
          [r, g, b] = [k, k * 0.55, k * 0.32];
        }
        data[n] = r;
        data[n + 1] = g;
        data[n + 2] = b;
        data[n + 3] = 1;
      }
    }
    this.mirror.needsUpdate = true;
    (this.mirror as Any).needsPMREMUpdate = true;
    this.scene.environmentIntensity = 1.6;
  }
}
