import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Quaternion,
  SphereGeometry,
  TorusGeometry,
  type Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { type Bone, pose, skinOf } from './people';

/**
 * People of the crew who float beside the torn ship, far enough away that no face is seen: dark suits, clear helmets
 * and the lit ring at the neck. For anyone nearer than about 15 metres, the film has real figures.
 */
const TUNING = {
  /** One metre, in units of the scene. */
  metre: 0.1,
  suit: { color: [0.06, 0.062, 0.07], rough: 0.6 },
  kinds: 5,
  ring: [2.6, 0.95, 0.22],
  glass: { opacity: 0.16, rough: 0.05 },
  helmet: 0.17,
} as const;
export interface Floating {
  at: Vector3;
  turned: Quaternion;
  /** Which of the bodies. */
  body: number;
}
/** Draws so many of them as it is told. */
export function floating(): { group: Group; show(all: readonly Floating[] | undefined): void } {
  const { metre, suit, ring, glass, helmet, kinds } = TUNING;
  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: suit.rough });
  const lit = new MeshBasicMaterial();
  lit.color.setRGB(...ring);
  const clear = new MeshPhysicalMaterial({
    ...{ transparent: true, opacity: glass.opacity, roughness: glass.rough, depthWrite: false },
  });
  const build = (which: number): Group => {
    const bones = pose(makeRng(derive(which, 'attack-floating')), false);
    // The head is the first limb of it that is wider at its upper end.
    const neck = bones.findIndex((b) => b.a.x === 0 && b.a.y > 0.4);
    const [throat, head] = [bones[neck]!, bones[neck + 1]!];
    const dressed = bones.map((b, i): Bone => (i < neck ? { ...b, tone: suit.color } : b));
    const one = new Group();
    const body = new Mesh(skinOf(dressed), cloth);
    body.castShadow = body.receiveShadow = true;
    const collar = new Mesh(new TorusGeometry(0.085, 0.011, 6, 24).rotateX(Math.PI / 2), lit);
    collar.position.copy(throat.a).lerp(throat.b, 0.35);
    const bubble = new Mesh(new SphereGeometry(helmet, 20, 14), clear);
    bubble.position.copy(head.a).lerp(head.b, 0.5);
    bubble.renderOrder = 6;
    one.add(body, collar, bubble);
    one.scale.setScalar(metre);
    return one;
  };
  const group = new Group();
  const made: Group[] = [];
  return {
    group,
    show(all) {
      for (const one of made) one.visible = false;
      for (const [i, { at, turned, body }] of (all ?? []).entries()) {
        const one = made[i] ?? build(body % kinds);
        if (!made[i]) group.add(one);
        made[i] = one;
        one.visible = true;
        one.position.copy(at);
        one.quaternion.copy(turned);
      }
    },
  };
}
