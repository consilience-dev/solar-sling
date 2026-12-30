import {
  type BufferGeometry,
  Camera,
  DepthTexture,
  DoubleSide,
  GLSL3,
  InstancedBufferGeometry,
  LessEqualCompare,
  LinearFilter,
  type Matrix4,
  Mesh,
  type PerspectiveCamera,
  Scene,
  ShaderMaterial,
  type Sphere,
  UnsignedIntType,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import castVert from './glsl/tree-cast.vert.glsl?raw';
import { METRES } from './scale';

/** The shadows of single trees: one map of their depth along the light, round the place that the eye looks at. */
const TUNING = {
  points: 2048,
  /** Half the width of the map and half its depth, m, and how far ahead of the eye its middle lies. */
  ...{ half: 440, deep: 1400, ahead: 330 },
  /** Higher than this over the ground, m, no single tree is seen. */
  most: 1200,
  /** The map stays as it is until its middle should lie this far from where it was drawn, m. Trees and sun stand still. */
  slack: 12,
};

const NOTHING = 'out vec4 outColor;\nvoid main() { outColor = vec4(1.0); }';

interface Caster {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  up: Vector3;
}

export class TreeShade {
  readonly uniforms: {
    uShade: { value: DepthTexture };
    uShadeSide: { value: Vector3 };
    uShadeRise: { value: Vector3 };
    uShadeAt: { value: Vector3 };
    uShadeSize: { value: Vector3 };
  };
  private readonly target: WebGLRenderTarget;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly material: ShaderMaterial;
  private readonly casters = new Map<string, Caster>();
  private readonly spot = new Vector3();
  private readonly middle = new Vector3();
  private isDrawn = false;
  /** Where the map lies, along its three ways from the planet's middle, and the squares that are in it. */
  private readonly lies = new Vector3(Infinity, 0, 0);
  private readonly drawn = new Set<string>();
  private readonly shown = new Set<string>();

  constructor(
    private readonly shape: BufferGeometry,
    private readonly sun: Vector3,
  ) {
    const { points, half, deep } = TUNING;
    const depth = new DepthTexture(points, points, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(points, points, { depthTexture: depth });
    const side = new Vector3(sun.z, 0, -sun.x).normalize();
    this.uniforms = {
      uShade: { value: depth },
      uShadeSide: { value: side },
      uShadeRise: { value: new Vector3().crossVectors(sun, side) },
      uShadeAt: { value: new Vector3() },
      uShadeSize: { value: new Vector3(half, deep, 0) },
    };
    const { uShade: _, ...rest } = this.uniforms;
    this.material = new ShaderMaterial({
      ...{ name: 'tree-cast', glslVersion: GLSL3, side: DoubleSide },
      ...{ vertexShader: castVert, fragmentShader: NOTHING },
      uniforms: {
        ...rest,
        uAirSun: { value: sun },
        uUp: { value: new Vector3() },
        uMetres: { value: METRES },
      },
    });
  }

  /** The trees of a square, as `trees` has them. */
  add(key: string, trees: InstancedBufferGeometry, up: Vector3): void {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', this.shape.getAttribute('position'));
    for (const name of ['aTree', 'aNature']) geometry.setAttribute(name, trees.getAttribute(name));
    geometry.instanceCount = trees.instanceCount;
    geometry.boundingSphere = trees.boundingSphere;
    const mesh = new Mesh(geometry, this.material);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.onBeforeRender = () => {
      this.material.uniforms.uUp!.value.copy(up);
      this.material.uniformsNeedUpdate = true;
    };
    this.scene.add(mesh);
    this.casters.set(key, { mesh, up });
  }
  drop(key: string): void {
    const caster = this.casters.get(key);
    caster?.mesh.removeFromParent();
    caster?.mesh.geometry.dispose();
    this.casters.delete(key);
    this.drawn.delete(key);
    this.shown.delete(key);
    // A square of the same name may come back with other trees.
    if (caster) this.lies.x = Infinity;
  }

  /** Lays the map for this frame. `eye` is the eye from the planet's middle and `high` how far it is over the ground, m. */
  aim(eye: Readonly<Vector3>, high: number, camera: PerspectiveCamera): void {
    for (const { mesh } of this.casters.values()) mesh.visible = false;
    this.shown.clear();
    const { uShadeSide, uShadeRise, uShadeAt, uShadeSize } = this.uniforms;
    uShadeSize.value.z = high < TUNING.most && this.casters.size > 0 ? 1 : 0;
    if (uShadeSize.value.z === 0) return;
    const up = this.spot.copy(eye).normalize();
    const { middle } = this;
    camera.getWorldDirection(middle);
    middle.addScaledVector(up, -middle.dot(up));
    if (middle.lengthSq() > 1e-6) middle.setLength(TUNING.ahead);
    middle.addScaledVector(up, -high);
    // Whole points of the map at a time, or every edge of a shadow would crawl as the eye moves.
    const texel = (2 * TUNING.half) / TUNING.points;
    const whole = (n: number) => Math.round(n / texel) * texel;
    const across = eye.dot(uShadeSide.value);
    const rise = eye.dot(uShadeRise.value);
    const along = eye.dot(this.sun);
    const { lies } = this;
    const x = across + middle.dot(uShadeSide.value);
    const y = rise + middle.dot(uShadeRise.value);
    const z = along + middle.dot(this.sun);
    const off = Math.max(Math.abs(x - lies.x), Math.abs(y - lies.y), Math.abs(z - lies.z));
    if (!(off < TUNING.slack)) {
      lies.set(whole(x), whole(y), z);
      this.drawn.clear();
      this.isDrawn = false;
    }
    uShadeAt.value.set(lies.x - across, lies.y - rise, lies.z - along);
  }
  /** A square that is near enough, `matrix` as it stands in the picture. */
  show(key: string, matrix: Readonly<Matrix4>, eye: Readonly<Vector3>, square: Readonly<Vector3>) {
    const { uShadeSide, uShadeRise, uShadeAt, uShadeSize } = this.uniforms;
    const caster = this.casters.get(key);
    if (!caster || uShadeSize.value.z === 0) return;
    const round = (caster.mesh.geometry.boundingSphere as Sphere).radius;
    const off = this.spot.subVectors(square, eye);
    const x = Math.abs(off.dot(uShadeSide.value) - uShadeAt.value.x);
    const y = Math.abs(off.dot(uShadeRise.value) - uShadeAt.value.y);
    if (Math.max(x, y) - round > TUNING.half) return;
    caster.mesh.matrix.copy(matrix as Matrix4);
    caster.mesh.matrixWorldNeedsUpdate = true;
    caster.mesh.visible = true;
    this.shown.add(key);
  }

  /** Draws the map. The camera of the picture stands at the eye, and its place is all that counts here. */
  render(renderer: WebGLRenderer, eye: PerspectiveCamera): void {
    // Once even without a tree: ground that is to read a map that was never drawn would not be drawn itself.
    const { shown, drawn } = this;
    const isOn = this.uniforms.uShadeSize.value.z > 0;
    const isSame = shown.size === drawn.size && [...shown].every((key) => drawn.has(key));
    if (this.isDrawn && (!isOn || isSame)) return;
    this.isDrawn = true;
    drawn.clear();
    for (const key of shown) drawn.add(key);
    this.camera.position.copy(eye.position);
    this.camera.updateMatrixWorld();
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }

  /** The graphics card lost everything. */
  lost(): void {
    this.isDrawn = false;
  }

  dispose(): void {
    for (const key of [...this.casters.keys()]) this.drop(key);
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.material.dispose();
    this.shape.dispose();
  }
}
