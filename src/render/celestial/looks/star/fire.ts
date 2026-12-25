import {
  type Color,
  Group,
  type IUniform,
  Matrix4,
  type Mesh,
  type MeshBasicMaterial,
  type PerspectiveCamera,
  Quaternion,
  type ShaderMaterial,
  Vector3,
  type Vector4,
} from 'three';
import { makeRng } from '@/core/prng';
import type { bodies } from '@/sim';
import type { RenderContext } from '../../../core/types';
import { type Flares, flares } from '../../study/flares';
import { blockOf, color, setDefines, sheet, value } from '../../study/places/sheet';
import { borrowCubes, returnCubes, type StarCubes } from '../../study/star-cubes';
import starFrag from '../../study/star-live.frag.glsl?raw';
import { borrowVolume, returnVolume } from '../../study/volume';
import type { Member } from '../../types';

/** A star by itself: threads of fire that flow along its field, tongues at its edge, and flares that tear off. */

interface Paint {
  kelvin: number;
  deep: Color;
  base: Color;
  hot: Color;
  rim: Color;
  /** The threads of its flares, faint and bright. */
  flare: readonly [Color, Color];
  /** The sheen like that of a film of oil. */
  holo: number;
  spots: number;
}

const TUNING = {
  /** The colours of a star by its heat. Those between are mixed. */
  paints: [
    {
      ...{ kelvin: 3000, deep: color(0.11, 0.004, 0.003), base: color(0.95, 0.07, 0.012) },
      ...{ hot: color(1.9, 0.5, 0.09), rim: color(1.2, 0.14, 0.03) },
      ...{ flare: [color(2.1, 0.22, 0.05), color(2.8, 0.8, 0.2)], holo: 0, spots: 1 },
    },
    {
      ...{ kelvin: 5300, deep: color(0.2, 0.012, 0.004), base: color(1.3, 0.17, 0.012) },
      ...{ hot: color(2, 0.85, 0.2), rim: color(1.5, 0.3, 0.05) },
      ...{ flare: [color(2.4, 0.4, 0.07), color(3, 1.2, 0.35)], holo: 0, spots: 1 },
    },
    {
      ...{ kelvin: 6200, deep: color(0.24, 0.035, 0.006), base: color(1.4, 0.36, 0.035) },
      ...{ hot: color(2, 1.2, 0.45), rim: color(1.5, 0.5, 0.12) },
      ...{ flare: [color(2.4, 0.7, 0.14), color(3, 1.7, 0.7)], holo: 0, spots: 0.9 },
    },
    {
      ...{ kelvin: 9000, deep: color(0.12, 0.1, 0.24), base: color(0.55, 0.6, 1.05) },
      ...{ hot: color(1.7, 1.8, 2), rim: color(0.6, 0.8, 1.4) },
      ...{ flare: [color(1.1, 1, 2), color(2, 2.2, 3)], holo: 0.1, spots: 0.5 },
    },
    {
      ...{ kelvin: 11_500, deep: color(0.05, 0.01, 0.42), base: color(0.1, 0.26, 1.7) },
      ...{ hot: color(0.5, 1.15, 2.5), rim: color(0.2, 0.55, 1.7) },
      ...{ flare: [color(0.35, 0.3, 2.6), color(0.7, 1.9, 3)], holo: 0.16, spots: 0.7 },
    },
  ] satisfies Paint[] as Paint[],
  light: 1.3,
  /** Its face from afar, where the threads are finer than a pixel, is lit so much more. */
  far: { from: 2, to: 9, light: 1.9 },
  flares: 1.5,
  /** The gas round it ends here, radii. The shader knows it too. */
  reach: 1.6,
  /** How fast its clock starts over, s: long, since the flames jump then. */
  clock: 3600,
  steps: { high: { NEAR: 1, SHELL: 12 }, low: { SHELL: 6 } },
};

export function paintOf(kelvin: number): Paint {
  const { paints } = TUNING;
  const i = Math.max(
    1,
    paints.findIndex((p) => p.kelvin >= kelvin),
  );
  const last = paints.length - 1;
  const [a, b] =
    kelvin >= paints[last]!.kelvin ? [paints[last]!, paints[last]!] : [paints[i - 1]!, paints[i]!];
  const f = a === b ? 0 : Math.max(0, (kelvin - a.kelvin) / (b.kelvin - a.kelvin));
  const mix = (x: Color, y: Color) => x.clone().lerp(y, f);
  const between = (x: number, y: number) => x + (y - x) * f;
  return {
    ...{ kelvin, deep: mix(a.deep, b.deep), base: mix(a.base, b.base), hot: mix(a.hot, b.hot) },
    ...{ rim: mix(a.rim, b.rim), holo: between(a.holo, b.holo), spots: between(a.spots, b.spots) },
    flare: [mix(a.flare[0], b.flare[0]), mix(a.flare[1], b.flare[1])],
  };
}

/** Whether a body is drawn so: any star that is not drawn out by another, and not a dead one. */
export const isFiery = ({ kind, look }: bodies.Body): boolean =>
  kind === 'star' && look !== 'wolfRayet';

/** The part of the picture that a ball covers, from -1 to 1 both ways: left, bottom, right, top. */
export function boxOf(middle: Vector3, radius: number, projection: Matrix4, out: Vector4): Vector4 {
  const side = (across: number, scale: number): [number, number] => {
    const away = Math.hypot(across, middle.z);
    if (away <= radius) return [-1, 1];
    const [turn, half] = [Math.atan2(across, -middle.z), Math.asin(radius / away)];
    const edge = (a: number, none: number) =>
      Math.abs(a) >= Math.PI / 2 ? none : Math.max(-1, Math.min(1, Math.tan(a) * scale));
    // What lies behind the eye on one side leaves the picture there.
    if (turn - half >= Math.PI / 2 || turn + half <= -Math.PI / 2) return [1, -1];
    return [edge(turn - half, -1), edge(turn + half, 1)];
  };
  const [left, right] = side(middle.x, projection.elements[0]!);
  const [low, high] = side(middle.y, projection.elements[5]!);
  return out.set(left, low, right, high);
}

export class Fire {
  readonly object = new Group();
  private readonly face: { mesh: Mesh; material: ShaderMaterial };
  private readonly clock: IUniform<number> = value(0);
  private readonly uEye = value(new Vector3());
  private readonly uLight = value(TUNING.light);
  private readonly cubes: StarCubes;
  private readonly flares: Flares;
  private readonly look = new Vector3();
  private readonly block: Mesh;
  /** Its own way round, so that no two stars show the same face. */
  private readonly own = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly back = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly middle = new Vector3();
  private readonly toStar = new Matrix4();

  constructor(
    private readonly star: Member,
    ctx: RenderContext,
  ) {
    const { body } = star;
    const paint = paintOf(body.kelvin ?? 5500);
    const rng = makeRng(body.seed ?? 1).fork('fire');
    this.own.set(rng.normal(), rng.normal(), rng.normal(), rng.normal()).normalize();
    const active = body.activity ?? 0.5;
    this.cubes = borrowCubes(ctx);
    this.face = sheet(
      starFrag,
      {
        ...{ uEye: this.uEye, uClock: this.clock, uNoise: value(borrowVolume()) },
        ...{ uLight: this.uLight, uFlames: value(0.6 + 0.6 * active) },
        ...this.cubes.uniforms,
        ...{ uDeep: value(paint.deep), uBase: value(paint.base), uHot: value(paint.hot) },
        ...{ uRim: value(paint.rim), uHolo: value(paint.holo) },
        uSpots: value(paint.spots * (0.4 + 0.6 * active)),
      },
      false,
      TUNING.steps.high,
    );
    if (ctx.quality.tier === 'low') setDefines(this.face.material, TUNING.steps.low);
    this.block = blockOf(1);
    this.flares = flares(1, TUNING.flares, paint.flare, this.clock);
    this.object.add(this.face.mesh, this.block, this.flares.mesh);
  }

  /** `height` of the picture in pixels. */
  update(camera: PerspectiveCamera, time: number, dt: number, height: number): void {
    const { star, turn, back, spin, face, object, middle, uEye, toStar } = this;
    const arcs = this.flares.mesh;
    this.clock.value = time % TUNING.clock;
    this.cubes.update(this.clock.value, dt);
    turn.copy(this.own).premultiply(spin.setFromAxisAngle(star.axis, star.turn * time));
    back.copy(turn).invert();
    for (const ball of [this.block, arcs]) {
      ball.position.copy(star.position);
      ball.quaternion.copy(turn);
      ball.scale.setScalar(star.radius);
    }
    this.block.scale.multiplyScalar(0.998);
    uEye.value.copy(camera.position).sub(star.position).divideScalar(star.radius);
    const away = uEye.value.length();
    uEye.value.applyQuaternion(back);
    this.flares.update(uEye.value, camera.getWorldDirection(this.look).applyQuaternion(back));
    const { from, to, light } = TUNING.far;
    const f = Math.min(1, Math.max(0, (away - from) / (to - from)));
    this.uLight.value = TUNING.light + (light - TUNING.light) * f;
    const { uniforms } = face.material;
    uniforms
      .uUnproject!.value.copy(camera.matrixWorld)
      .setPosition(0, 0, 0)
      .multiply(camera.projectionMatrixInverse)
      .premultiply(toStar.makeRotationFromQuaternion(back));
    const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
    uniforms.uPixel!.value = arcs.material.uniforms.uPixel!.value = pixel;
    middle.copy(star.position).applyMatrix4(camera.matrixWorldInverse);
    const box = boxOf(
      middle,
      star.radius * TUNING.reach,
      camera.projectionMatrix,
      uniforms.uBox!.value,
    );
    face.mesh.visible = box.z > box.x && box.w > box.y;
    object.visible = true;
  }

  dispose(): void {
    for (const mesh of [this.face.mesh, this.block, this.flares.mesh]) {
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial | MeshBasicMaterial).dispose();
    }
    returnCubes(this.cubes);
    returnVolume();
  }
}
