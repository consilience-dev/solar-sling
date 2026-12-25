import {
  type BufferGeometry,
  HalfFloatType,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  NoBlending,
  type PerspectiveCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { QualityTier } from '@/contracts';

/**
 * Marching through every cloud in every frame costs more than the rest of the sky together, and a cloud far away hardly
 * changes. So a far one is painted once, as a still, and laid where it belongs until the ship has moved so far that the
 * difference would show. The still holds the amounts of light and not their colours, so speed and shift stay exact.
 */
const TUNING = {
  /** From this many radii away a cloud is a still. Nearer, the ship moves through its depth too quickly. */
  from: 2,
  /** Pixels on a side, and steps through the cloud: more than a live one gets, because they are paid once. */
  size: { low: 256, medium: 384, high: 512, ultra: 768 } satisfies Record<QualityTier, number>,
  /** Nearer than so many radii it fills more of the view, and its still is larger by this factor. */
  close: { within: 3, factor: 1.5 },
  steps: 160,
  /** A still is painted in strips, one in a frame: so many for the usual size, and more for a larger one. */
  strips: 10,
  /** Largest error of an angle that a still may show, rad: about a pixel of the small picture that clouds are drawn into. */
  error: 0.002,
  /** The light from outside may turn so far, as the cosine of the angle. */
  turn: 0.999,
  /** Room round the edge. */
  margin: 1.02,
} as const;

/** Steps of a still. The march is compiled once for stills and live clouds, so its loop has room for both. */
export const STILL_STEPS = TUNING.steps;

/** A cloud as the stills see it. */
export interface Subject {
  /** Marches the cloud. The painting of the still shares its shader. */
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Lays the still, in the same place among the clouds as `mesh`. */
  readonly laid: Mesh<BufferGeometry, ShaderMaterial>;
  readonly painter: ShaderMaterial;
  still: Still | null;
}

/** One painting and what it was painted from. */
interface Still {
  target: WebGLRenderTarget;
  from: Vector3;
  axes: Matrix3;
  wide: number;
  strips: number;
  lights: Vector3[];
  lit: boolean[];
}

const uniformsOf = (m: ShaderMaterial) => m.uniforms as Record<string, IUniform>;
const isLit = (color: { r: number; g: number; b: number }) => color.r + color.g + color.b > 0;

/**
 * How wrong an angle in a still can be after the camera moved from `from` to `eye`, both in radii of the cloud: what stands
 * a radius before or behind the middle slides less or more than the still does.
 */
export function stillError(from: Vector3, eye: Vector3): number {
  const away = from.length();
  const dx = eye.x - from.x;
  const dy = eye.y - from.y;
  const dz = eye.z - from.z;
  const along = (dx * from.x + dy * from.y + dz * from.z) / away;
  const across = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
  return (across + Math.abs(along) / away) / (away * away);
}

/** Right, up and forward for a picture of the middle of a cloud from `from`, in the cloud's frame. */
function lookAtMiddle(from: Vector3, out: Matrix3): Matrix3 {
  const forward = from.clone().negate().normalize();
  const pole = Math.abs(forward.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(forward, pole).normalize();
  const up = new Vector3().crossVectors(right, forward);
  return out.set(right.x, up.x, forward.x, right.y, up.y, forward.y, right.z, up.z, forward.z);
}

/** Keeps the stills of all clouds of a leg fresh, one strip in a frame, those first that are the most wrong. */
export class Stills {
  private readonly scene = new Scene();
  private readonly spare: Still[] = [];
  private work: { subject: Subject; still: Still; strip: number } | null = null;
  private readonly brush: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(
    triangle: BufferGeometry,
    private readonly tier: () => QualityTier,
  ) {
    this.brush = new Mesh(triangle);
    this.brush.frustumCulled = false;
    this.scene.add(this.brush);
  }

  /** Whether a cloud can be a still from here, with the camera at `eye` in its frame. */
  static isFar(eye: Vector3): boolean {
    return eye.lengthSq() > TUNING.from ** 2;
  }

  /** The uniforms that a painter has beside those that it shares with the march. */
  static painterUniforms(): Record<string, IUniform> {
    return {
      uIsStill: { value: true },
      uOrigin: { value: new Vector3() },
      uAxes: { value: new Matrix3() },
      uWide: { value: 1 },
      uRect: { value: new Vector4() },
      uSteps: { value: TUNING.steps },
      uSoften: { value: 0 },
      uFootprint: { value: 0 },
      uOccluders: { value: 0 },
    };
  }

  /** Paints a strip of the still that needs it most. `subjects` are the clouds on screen that may be stills. */
  paint(renderer: WebGLRenderer, camera: PerspectiveCamera, subjects: readonly Subject[]): void {
    if (this.work && !subjects.includes(this.work.subject)) this.drop();
    this.work ??= this.next(subjects);
    const { work } = this;
    if (!work) return;
    const { subject, still } = work;
    const { strips } = still;
    const rect = uniformsOf(subject.painter).uRect!.value as Vector4;
    rect.set(-1, (2 * work.strip) / strips - 1, 1, (2 * (work.strip + 1)) / strips - 1);
    this.brush.material = subject.painter;
    const isLast = ++work.strip === strips;
    // From afar it is seen smaller than it was painted.
    for (const texture of still.target.textures) texture.generateMipmaps = isLast;
    renderer.setRenderTarget(still.target);
    renderer.render(this.scene, camera);
    // Any other target makes the renderer finish this one, with its smaller copies.
    if (!isLast) return;
    if (subject.still) this.spare.push(subject.still);
    subject.still = still;
    this.work = null;
    const u = uniformsOf(subject.laid.material);
    (u.uFrom!.value as Vector3).copy(still.from);
    (u.uAxes!.value as Matrix3).copy(still.axes);
    u.uWide!.value = still.wide;
    [u.uGlow!.value, u.uRim!.value] = still.target.textures;
  }

  /** All of them are painted again, because the GPU lost them. */
  forget(subjects: readonly Subject[]): void {
    this.drop();
    for (const s of subjects) {
      if (s.still) this.spare.push(s.still);
      s.still = null;
    }
  }

  dispose(subjects: readonly Subject[]): void {
    this.forget(subjects);
    for (const { target } of this.spare) target.dispose();
    this.spare.length = 0;
    for (const { laid, painter } of subjects) {
      laid.material.dispose();
      painter.dispose();
    }
  }

  private drop(): void {
    if (this.work) this.spare.push(this.work.still);
    this.work = null;
  }

  private next(
    subjects: readonly Subject[],
  ): { subject: Subject; still: Still; strip: number } | null {
    let worst: Subject | null = null;
    let most: number = TUNING.error;
    for (const subject of subjects) {
      const error = this.errorOf(subject);
      if (error <= most) continue;
      most = error;
      worst = subject;
    }
    return worst && { subject: worst, still: this.begin(worst), strip: 0 };
  }

  private errorOf({ still, mesh }: Subject): number {
    if (!still) return Number.POSITIVE_INFINITY;
    const u = uniformsOf(mesh.material);
    const lights = u.uLight!.value as Vector3[];
    const colors = u.uLightColor!.value as { r: number; g: number; b: number }[];
    const isStale = still.lights.some(
      (light, i) =>
        isLit(colors[i]!) !== still.lit[i] || (still.lit[i] && light.dot(lights[i]!) < TUNING.turn),
    );
    return isStale ? 1 : stillError(still.from, u.uOrigin!.value);
  }

  private begin(subject: Subject): Still {
    const live = uniformsOf(subject.mesh.material);
    const from: Vector3 = live.uOrigin!.value;
    const { close, strips } = TUNING;
    const factor = from.length() < close.within ? close.factor : 1;
    const size = Math.round(TUNING.size[this.tier()] * factor);
    const still = this.spare.pop() ?? {
      target: new WebGLRenderTarget(size, size, {
        ...{ count: 2, type: HalfFloatType, format: RGBAFormat, depthBuffer: false },
        ...{ minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter },
      }),
      from: new Vector3(),
      axes: new Matrix3(),
      wide: 1,
      strips,
      lights: [new Vector3(), new Vector3()],
      lit: [false, false],
    };
    if (still.target.width !== size) still.target.setSize(size, size);
    still.strips = Math.round(strips * factor * factor);
    still.from.copy(from);
    lookAtMiddle(still.from, still.axes);
    still.wide = TUNING.margin * Math.tan(Math.asin(1 / still.from.length()));
    const u = uniformsOf(subject.painter);
    still.lights.forEach((light, i) => {
      light.copy(live.uLight!.value[i]);
      still.lit[i] = isLit(live.uLightColor!.value[i]);
      (u.uLight!.value as Vector3[])[i]!.copy(light);
    });
    (u.uOrigin!.value as Vector3).copy(still.from);
    (u.uAxes!.value as Matrix3).copy(still.axes);
    u.uWide!.value = still.wide;
    u.uFootprint!.value = (2 * still.wide) / size;
    return still;
  }
}

/** The material of a painter, made from that of the march: the same shader with uniforms of its own. */
export function painterOf(march: ShaderMaterial): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: march.glslVersion,
    vertexShader: march.vertexShader,
    fragmentShader: march.fragmentShader,
    defines: { ...march.defines },
    uniforms: {
      ...march.uniforms,
      ...Stills.painterUniforms(),
      uLight: { value: [new Vector3(), new Vector3()] },
    },
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });
}
