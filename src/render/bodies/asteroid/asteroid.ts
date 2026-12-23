import { Color, Mesh, Object3D, Quaternion, Vector3, Vector4 } from 'three';
import type { AsteroidVisual } from '@/contracts';
import { derive, makeRng } from '@/core/prng';
import type { BodyViewFactory } from '../../core/types';
import { LightRig } from './lights';
import { rockMaterial } from './material';
import { buildRockGeometry, DETAIL, SHAPES } from './shapes';

const TUNING = {
  spinMin: 0.12,
  spinMax: 0.4,
  brightness: 1.05,
  warmthMax: 0.5,
  patternRange: 20,
  smooth: 0.62,
};

/** One big rock with its own shape, tumbling slowly. */
export const createAsteroid: BodyViewFactory<AsteroidVisual> = (_body, visual, ctx) => {
  const rng = makeRng(derive(visual.seed, 'asteroid'));
  const rig = new LightRig();
  const rock = new Vector4(
    rng.int(0, SHAPES - 1),
    TUNING.brightness,
    rng.range(0, TUNING.warmthMax),
    rng.range(0, TUNING.patternRange),
  );
  const geometry = buildRockGeometry(visual.seed, DETAIL.body);
  const material = rockMaterial(ctx, rig, new Color(visual.tint), { rock, smooth: TUNING.smooth });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const object = new Object3D();
  object.name = 'asteroid';
  object.add(mesh);
  const axis = new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
  const start = new Quaternion();
  start.setFromAxisAngle(
    new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize(),
    rng.range(0, 6.28),
  );
  const rate = rng.range(TUNING.spinMin, TUNING.spinMax) * (rng.chance(0.5) ? 1 : -1);
  return {
    object,
    update(frame, radius) {
      rig.update(frame.lights, frame.camera);
      mesh.quaternion.setFromAxisAngle(axis, frame.time * rate).multiply(start);
      mesh.scale.setScalar(radius);
    },
    dispose() {
      object.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
};
