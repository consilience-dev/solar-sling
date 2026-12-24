import {
  Color,
  type CubeTexture,
  CustomBlending,
  GLSL3,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import type { QualityTier } from '@/contracts';
import { makeRng } from '@/core/prng';
import { makeGasTexture } from '../../../bodies/blackhole/gasTexture';
import discChunk from '../../../bodies/blackhole/glsl/disc.glsl?raw';
import { installRelativityLUTs } from '../../../relativity/uniforms';
import { SkyBehind } from '../../../worlds';
import { borrowCap, CapView, returnCap } from '../../shared/cap';
import capVert from '../../shared/cap.vert.glsl?raw';
import { drawnHole } from '../../shared/drawn-hole';
import type { Look, Member } from '../../types';
import holesFrag from './holes.frag.glsl?raw';

const TUNING = {
  steps: { low: 70, medium: 96, high: 130, ultra: 170 } satisfies Record<QualityTier, number>,
  /** Light is bent up to so many distances between the two from their middle. */
  end: 5.2,
  gain: 8,
  saturation: 2.7,
  dust: 1.1,
  wideGain: 2.6,
  leastInner: 1.6,
  /** A turn of the pair is so many turns of the gas at one horizon, which keeps the gas from streaming past too fast. */
  gasTurns: 9,
  turnover: 12,
  glow: { color: new Color(1, 0.66, 0.38), most: 5, width: 0.7 },
  order: -600,
};

/** The first two rows of a matrix that turns the world to axes with z along `axis`, and x as near `toward` as can be. */
function axesOf(axis: Vector3, toward: Vector3, out: Matrix3): Matrix3 {
  const x = toward.clone().addScaledVector(axis, -toward.dot(axis));
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0).addScaledVector(axis, -axis.x);
  x.normalize();
  const y = new Vector3().crossVectors(axis, x);
  return out.set(x.x, x.y, x.z, y.x, y.y, y.z, axis.x, axis.y, axis.z);
}

/** Two black holes close enough that each is seen bent round the other. */
const look: Look = {
  make(ctx, members, partners) {
    if (members.length !== 2 || !partners) throw new Error('a pair of holes is two');
    if (!ctx.shared.uBlackbodyLUT.value) installRelativityLUTs(ctx.shared);
    const pair = members as [Member, Member];
    const drawn = pair.map(drawnHole);
    const unit = drawn[0]!.horizon;
    const gas = drawn.find((d) => d.gas)?.gas;
    const { apart, seconds, normal, middle } = partners;
    const view = new CapView();
    const behind = new SkyBehind();
    const texture = makeGasTexture();
    const rng = makeRng(pair[0].body.seed ?? 1).fork('holes');
    const orbitSeconds = seconds / TUNING.gasTurns;
    const total = pair[0].body.mass + pair[1].body.mass;
    const uniforms = {
      ...ctx.shared,
      ...view.uniforms,
      uAcross: { value: 1 },
      uHoles: { value: drawn.map((d) => new Vector4(0, 0, 0, d.horizon / unit)) },
      uToDisc: { value: pair.map((m) => axesOf(m.axis, new Vector3(1, 0, 0), new Matrix3())) },
      uSpeed: { value: pair.map(() => new Vector3()) },
      uHeat: { value: pair.map((m) => m.body.disc?.kelvin ?? 0) },
      uToOrbit: { value: new Matrix3() },
      uApart: { value: apart / unit },
      uBalance: { value: pair[1].body.mass / total },
      uEnd: { value: (TUNING.end * apart) / unit },
      uFlowRate: { value: (2 * Math.PI) / seconds },
      uWideGain: { value: gas ? TUNING.wideGain : 0 },
      uToScreen: { value: new Matrix4() },
      uScreen: { value: behind.texture },
      uCube: { value: null as CubeTexture | null },
      // Of the gas of each hole, in its own horizons.
      uSense: { value: 1 },
      uInner: { value: Math.max(TUNING.leastInner, gas?.inner ?? 3) },
      uOuter: { value: gas?.outer ?? 4 },
      uDiscGain: { value: gas ? TUNING.gain : 0 },
      uSaturation: { value: TUNING.saturation },
      uDust: { value: TUNING.dust },
      uSwirl: { value: 0 },
      uSwirlColor: { value: new Color() },
      uClock: { value: 0 },
      uTurnover: { value: TUNING.turnover * orbitSeconds },
      uOrbitRate: { value: (2 * Math.PI) / orbitSeconds },
      uSeedShift: { value: new Vector2(rng.float(), rng.float()) },
      uFootprint: { value: 0.01 },
      uGas: { value: texture },
    };
    ctx.registerChunk('celestial_hole_gas', discChunk.replace('uniform float uDiscK;', ''));
    const { tier } = ctx.quality;
    const material = new ShaderMaterial({
      ...{ name: 'celestial-black-hole-pair', glslVersion: GLSL3, uniforms },
      ...{ vertexShader: ctx.glsl(capVert), fragmentShader: ctx.glsl(holesFrag) },
      defines: { STEPS: TUNING.steps[tier], NEAR: 1 },
      ...{ transparent: true, depthWrite: true, side: 2, blending: CustomBlending },
      ...{ blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
    });
    const object = new Mesh(borrowCap(), material);
    object.name = 'black-hole-pair';
    object.frustumCulled = false;
    object.renderOrder = TUNING.order;
    const way = new Vector3();
    const flow = new Vector3();
    // By Kepler, for a circle: their speed against light, from the distance in horizons.
    const horizons = drawn[0]!.horizon + drawn[1]!.horizon;
    const beta = Math.sqrt(horizons / (2 * apart));
    return {
      object,
      update({ camera, time }) {
        view.look(camera, middle, unit, ctx.shared.uResolution.value.y);
        const { value: end } = uniforms.uEnd;
        uniforms.uAcross.value = view.away < end * 1.1 ? Math.PI : view.across(end);
        way.copy(pair[1].position).sub(pair[0].position).normalize();
        flow.crossVectors(normal, way);
        axesOf(normal, way, uniforms.uToOrbit.value);
        pair.forEach(({ position, body }, i) => {
          const at = uniforms.uHoles.value[i]!;
          at.set(
            (position.x - middle.x) / unit,
            (position.y - middle.y) / unit,
            (position.z - middle.z) / unit,
            at.w,
          );
          const share = (i === 0 ? -1 : 1) * beta * (1 - body.mass / total);
          uniforms.uSpeed.value[i]!.copy(flow).multiplyScalar(share);
        });
        uniforms.uToScreen.value.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        );
        uniforms.uClock.value = time;
      },
      prepare(layers, camera) {
        behind.take(ctx, layers, camera);
        uniforms.uCube.value = behind.rest;
      },
      lightOn(ship) {
        const { color, most, width } = TUNING.glow;
        return pair.flatMap(({ position, body }, i) => {
          if (!body.disc) return [];
          const radius = drawn[i]!.horizon;
          const share = Math.min(1, (5.2 * radius) / ship.distanceTo(position) / width);
          return [{ position, color, radius, intensity: most * share * share }];
        });
      },
      dispose() {
        object.removeFromParent();
        material.dispose();
        texture.dispose();
        behind.dispose();
        returnCap();
      },
    };
  },
};
export default look;
