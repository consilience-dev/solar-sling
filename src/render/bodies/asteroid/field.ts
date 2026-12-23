import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import type { BodyViewFrame, RenderContext } from '../../core/types';
import { LightRig } from './lights';
import { rockMaterial } from './material';
import { buildRockGeometry, DETAIL, SHAPES } from './shapes';

const TUNING = {
  darkest: 0.72,
  brightest: 1.25,
  patternRange: 20,
};

export interface RockField {
  readonly object: InstancedMesh;
  /** `spin` is the rock's rotation in radians about its own fixed axis. Rocks start hidden. */
  setRock(i: number, x: number, y: number, z: number, radius: number, spin: number): void;
  hide(i: number): void;
  /** Uploads the changes since the last commit. */
  commit(): void;
  /** Lights the rocks from the scene's stars. Call once per frame; without it a soft key light is used. */
  light(frame: Pick<BodyViewFrame, 'lights' | 'camera'>): void;
  dispose(): void;
}

/** Up to hundreds of rocks in one draw call. */
export function createRockField(
  ctx: RenderContext,
  opts: { count: number; seed: number; tint: string },
): RockField {
  const { count, seed, tint } = opts;
  const rng = makeRng(derive(seed, 'rock-field'));
  const rig = new LightRig();
  const geometry = buildRockGeometry(seed, DETAIL.field);
  const look = new Float32Array(count * 4);
  const axes: Vector3[] = [];
  for (let i = 0; i < count; i++) {
    look.set(
      [
        rng.int(0, SHAPES - 1),
        rng.range(TUNING.darkest, TUNING.brightest),
        rng.float(),
        rng.range(0, TUNING.patternRange),
      ],
      i * 4,
    );
    axes.push(new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize());
  }
  geometry.setAttribute('aRock', new InstancedBufferAttribute(look, 4));
  const material = rockMaterial(ctx, rig, new Color(tint));
  const object = new InstancedMesh(geometry, material, count);
  object.name = 'rock-field';
  object.frustumCulled = false;
  object.instanceMatrix.setUsage(DynamicDrawUsage);
  (object.instanceMatrix.array as Float32Array).fill(0);

  const matrix = new Matrix4();
  const position = new Vector3();
  const turn = new Quaternion();
  const scale = new Vector3();
  return {
    object,
    setRock(i, x, y, z, radius, spin) {
      turn.setFromAxisAngle(axes[i]!, spin);
      matrix.compose(position.set(x, y, z), turn, scale.setScalar(radius));
      object.setMatrixAt(i, matrix);
    },
    hide(i) {
      object.setMatrixAt(i, matrix.makeScale(0, 0, 0));
    },
    commit() {
      object.instanceMatrix.needsUpdate = true;
    },
    light(frame) {
      rig.update(frame.lights, frame.camera);
    },
    dispose() {
      object.removeFromParent();
      object.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
