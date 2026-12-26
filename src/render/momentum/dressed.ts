import {
  AdditiveBlending,
  Box3,
  type BufferGeometry,
  Color,
  CubeCamera,
  DirectionalLight,
  Group,
  HalfFloatType,
  LinearMipmapLinearFilter,
  type Material,
  Mesh,
  MeshPhysicalMaterial,
  type Object3D,
  PMREMGenerator,
  PointLight,
  type Quaternion,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STAR_LAYER, toFront, toSharp } from '../core/sharp';
import type { LightInfo } from '../core/types';
import type { Engines, StyleId } from '../ship/engines';
import { Wake } from '../ship/engines/wake';
import { type HeatUniforms, heated } from './heat';

const TUNING = {
  /** As large as the saucer of today, whose rim is a little wider than 1. */
  scale: 2.6,
  mirror: {
    size: 256,
    /** One side of the surroundings is drawn anew in every so many frames, so that no frame has much to do. */
    every: 8,
    near: 1,
    far: 60_000,
    /** How much of the surroundings metal and paint send back. Glass brings its own number. */
    paint: 2.4,
    metal: 3.1,
  },
  /** Broad soft lights that only the reflections see: the way to them, half width, colour, brightness. */
  lamps: [
    [[-1.2, 1.5, 0.5], 62, '#ffe9d0', 0.62],
    [[0.9, 1.1, -1.4], 50, '#8fb8ff', 0.7],
  ] as [[number, number, number], number, string, number][],
  key: { color: '#fff4e6', power: 3.2, least: 0.35, way: [-0.5, 0.75, 0.45] },
  rim: { color: '#7fb4ff', power: 1.6, way: [0.8, 0.25, -0.6] },
  /** It is drawn over the sky and the gas, as the saucer is. */
  order: 60,
};

/** One draw for each material, instead of one for every plate and every rivet. */
export function joined(model: Group): Group {
  model.updateMatrixWorld(true);
  const out = new Group();
  const kinds = new Map<
    string,
    { material: Material; parts: BufferGeometry[]; order: number; isSolid: boolean }
  >();
  model.traverse((o) => {
    if (o instanceof PointLight) {
      const light = o.clone();
      // A light's reach does not grow with the things round it.
      light.position.setFromMatrixPosition(o.matrixWorld);
      light.distance *= TUNING.scale;
      light.intensity *= TUNING.scale ** 2;
      out.add(light);
    }
    if (!(o instanceof Mesh)) return;
    const material = o.material as Material;
    if (material instanceof MeshPhysicalMaterial)
      material.envMapIntensity =
        (o.userData.mirrors as number | undefined) ??
        TUNING.mirror.paint + TUNING.mirror.metal * material.metalness;
    const plain = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld);
    const part = plain.index ? plain.toNonIndexed() : plain;
    for (const name of Object.keys(part.attributes))
      if (!['position', 'normal', 'uv'].includes(name)) part.deleteAttribute(name);
    const key = `${material.uuid}/${o.renderOrder}`;
    const kind = kinds.get(key) ?? {
      ...{ material, order: o.renderOrder, isSolid: o.castShadow },
      parts: [],
    };
    kind.parts.push(part);
    kinds.set(key, kind);
  });
  for (const { material, parts, order, isSolid } of kinds.values()) {
    const mesh = new Mesh(mergeGeometries(parts), material);
    mesh.castShadow = mesh.receiveShadow = isSolid;
    mesh.renderOrder = material.transparent ? TUNING.order + order : 0;
    out.add(mesh);
  }
  for (const mesh of out.children) mesh.frustumCulled = false;
  return out;
}

/** How far from its middle anything solid of a hull is. */
function reachOf(hull: Group): number {
  const box = new Box3();
  const corner = new Vector3();
  let most = 0;
  for (const o of hull.children) {
    if (!(o instanceof Mesh) || o.material instanceof ShaderMaterial) continue;
    box.setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(o.matrix);
    corner.copy(box.min).negate().max(box.max);
    most = Math.max(most, corner.length());
  }
  return most * TUNING.scale;
}

/** A hull of the look studies in flight: lit by the star, with the sky round it in its metal and its glass. */
export class DressedHull {
  readonly object = new Group();
  private readonly hull: Group;
  readonly engines: Engines;
  /** The light along the way that was flown. */
  readonly wake: Wake;
  private readonly key: DirectionalLight;
  private readonly back: DirectionalLight;
  private readonly target: WebGLCubeRenderTarget;
  private readonly cube: CubeCamera;
  private readonly pmrem: PMREMGenerator;
  private readonly lamps: Mesh[];
  private seen: WebGLRenderTarget | null = null;
  private frames = 0;
  private readonly way = new Vector3();

  constructor(
    build: () => Group,
    private readonly renderer: WebGLRenderer,
    /** With it a star near by makes its metal glow. */
    heat?: HeatUniforms,
  ) {
    const model = build();
    this.engines = model.userData.engines as Engines;
    this.engines.uniforms.uPush.value = 0;
    // They are few draws already, and need the axes they were made in.
    this.engines.object.removeFromParent();
    this.hull = joined(model);
    if (heat) for (const o of this.hull.children) if (o instanceof Mesh) heated(o.material, heat);
    this.engines.object.traverse((o) => {
      if (o instanceof Mesh && o.material.transparent) o.renderOrder += TUNING.order;
    });
    this.engines.setScale(TUNING.scale);
    this.hull.add(this.engines.object);
    this.wake = new Wake(this.engines, TUNING.scale);
    this.hull.scale.setScalar(TUNING.scale);
    this.object.name = 'dressed-hull';
    const { key, rim, mirror, lamps } = TUNING;
    this.key = new DirectionalLight(key.color, key.power);
    this.key.position.fromArray(key.way);
    this.back = new DirectionalLight(rim.color, rim.power);
    this.back.position.fromArray(rim.way);
    // They shine toward the middle of the group, wherever the ship is.
    this.object.add(
      this.hull,
      toFront(this.wake.object),
      this.key,
      this.key.target,
      this.back,
      this.back.target,
    );
    this.target = new WebGLCubeRenderTarget(mirror.size, {
      ...{ type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter },
    });
    this.cube = new CubeCamera(mirror.near, mirror.far, this.target);
    this.pmrem = new PMREMGenerator(renderer);
    this.lamps = lamps.map(([way, wide, color, k]) => {
      const lamp = new Mesh(
        new SphereGeometry(wide, 32, 24),
        new ShaderMaterial({
          ...{ transparent: true, depthWrite: false, depthTest: false },
          blending: AdditiveBlending,
          uniforms: { uC: { value: new Color(color).multiplyScalar(k) } },
          vertexShader:
            'varying float vF; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vF = max(0.0, dot(normalize(normalMatrix * normal), -normalize(p.xyz))); gl_Position = projectionMatrix * p; }',
          fragmentShader:
            'uniform vec3 uC; varying float vF; void main() { gl_FragColor = vec4(uC * vF * vF * vF * vF, 1.0); }',
        }),
      );
      lamp.position
        .set(...way)
        .normalize()
        .multiplyScalar(100);
      lamp.renderOrder = 1000;
      return lamp;
    });
    this.cube.add(...this.lamps);
    toSharp(this.hull, { middle: this.object, reach: reachOf(this.hull) });
    // The stars are among what it mirrors. Its own hull is out of sight then.
    this.cube.layers.enable(STAR_LAYER);
  }

  update(
    at: Vector3,
    attitude: Quaternion,
    push: boolean | number,
    time: number,
    dt: number,
    star: LightInfo | undefined,
  ): void {
    const { engines, key, object, way } = this;
    object.position.copy(at);
    this.hull.quaternion.copy(attitude);
    engines.update(time, Number(push), dt);
    this.wake.update(at, attitude, dt);
    const { power, least } = TUNING.key;
    if (star) {
      way.copy(star.position).sub(at).normalize();
      key.position.copy(way);
      key.color.copy(star.color);
      key.intensity = power * Math.max(least, Math.min(1, star.intensity));
    }
  }

  /** Whether it brings lights of its own. Where a scene has a sun, they would shine into the shadows of everything there. */
  setLights(on: boolean): void {
    this.key.visible = this.back.visible = on;
  }

  /** The engines flare up: the ship was kicked forward. */
  boost(): void {
    this.engines.boost();
  }

  setStyle(style: StyleId): void {
    this.engines.setStyle(style);
  }

  /** What its metal mirrors, for other metal near by. */
  get mirror(): Texture | null {
    return this.seen?.texture ?? null;
  }

  /** Draws what is round the ship for its metal to mirror. `sky` is what of the scene is far away. */
  reflect(scene: Scene, sky: ReadonlySet<Object3D>): void {
    const { cube, renderer, target, seen } = this;
    const { every } = TUNING.mirror;
    const turn = this.frames++;
    if (seen && turn % every !== 0) return;
    const face = (turn / every) % 6;
    const hidden = scene.children.filter((o) => o.visible && !sky.has(o));
    for (const o of hidden) o.visible = false;
    cube.position.copy(this.object.position);
    scene.add(cube);
    const before = renderer.getRenderTarget();
    if (!seen) cube.update(renderer, scene);
    else {
      cube.updateMatrixWorld();
      target.texture.generateMipmaps = face === 5;
      renderer.setRenderTarget(target, face);
      renderer.render(scene, cube.children[face] as never);
      target.texture.generateMipmaps = true;
    }
    scene.remove(cube);
    for (const o of hidden) o.visible = true;
    if (!seen || face === 5) {
      this.seen = this.pmrem.fromCubemap(target.texture, seen as never);
      if (!seen)
        this.hull.traverse((o) => {
          const m = (o as Mesh).material;
          if (m instanceof MeshPhysicalMaterial) m.envMap = this.seen!.texture;
        });
    }
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.object.removeFromParent();
    this.engines.dispose();
    this.wake.dispose();
    for (const o of [...this.hull.children, ...this.lamps]) {
      if (!(o instanceof Mesh)) continue;
      o.geometry.dispose();
      (o.material as Material).dispose();
    }
    this.seen?.dispose();
    this.pmrem.dispose();
    this.target.dispose();
    this.key.dispose();
  }
}
