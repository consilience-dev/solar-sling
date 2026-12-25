import {
  Color,
  DirectionalLight,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { quickRockMaterial, type RockLook, rockGeometry } from '../rock';
import { v3 } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Picture 8 in motion: stone asteroids that tumble in hard sunlight, and throw shadows on each other. */
const TUNING = {
  eye: [2600, 420, 3300],
  to: [900, 350, 0],
  fov: 44,
  small: 700,
  /** The nearest pieces of rubble have a fine net, and the rest a coarse one. */
  near: { share: 0.1, fine: 64 },
  far: 22,
  sway: 0.2,
  shadow: 2048,
  ship: [-7.6, -2.6, -34],
  /** The camera's sway begins here, s, so that the first picture is the one that was liked. */
  start: 8,
} as const;

const STONE: RockLook = {
  ...{ low: new Color('#2e2722'), high: new Color('#a08c78'), dust: new Color('#8a6f58') },
  ...{ metal: 0.05, rough: 0.92, broken: 0.85, craters: 230 },
};

/** Lets the page draw itself, between two long sums. */
const rest = () => new Promise((go) => setTimeout(go));

async function makeRocks({ volume }: Kit): Promise<Shown> {
  const { eye, to, fov, small, near, far, sway, shadow } = TUNING;
  const from = v3(eye);
  const frame = new Matrix4().lookAt(from, v3(to), new Vector3(0, 1, 0));
  const facing = new Quaternion().setFromRotationMatrix(frame);
  const at = (x: number, y: number, z: number) =>
    new Vector3(x, y, z).applyQuaternion(facing).add(from);
  const object = new Group();
  const material = quickRockMaterial(STONE, volume);
  const solid = (mesh: Mesh) => {
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    object.add(mesh);
    return mesh;
  };
  const large: { one: Mesh; speed: number }[] = [];
  for (const [seed, size, place, fine] of [
    ['a', 21, at(15, -3.5, -52), 640],
    ['b', 15, at(-52, 13, -125), 220],
    ['c', 9, at(-24, -19, -84), 200],
    ['d', 13, at(44, 40, -170), 180],
  ] as const) {
    const one = solid(new Mesh(rockGeometry(`stone-${seed}`, fine, STONE), material));
    one.scale.setScalar(size);
    one.position.copy(place);
    one.rotation.set(0.25, size * 2, 0.2);
    large.push({ one, speed: 0.55 / size });
    await rest();
  }
  const rng = makeRng(derive(0, 'rubble-stone'));
  const pieces: { many: InstancedMesh; bits: Bit[] }[] = [];
  interface Bit {
    place: Vector3;
    size: number;
    turn: Quaternion;
    axis: Vector3;
    speed: number;
  }
  for (let kind = 0; kind < 5; kind++) {
    const bits = Array.from({ length: small / 5 }, (): Bit => {
      const turn = new Quaternion(rng.normal(), rng.normal(), rng.normal(), rng.normal());
      const z = -rng.range(18, 190);
      const size = 0.09 / rng.range(0.035, 1) ** 0.95;
      const place = at(rng.range(-0.85, 0.85) * -z, rng.normal() * 0.13 * -z - 3, z);
      const axis = new Vector3(rng.normal(), rng.normal(), rng.normal()).normalize();
      const speed = (rng.range(0.1, 0.5) / (0.4 + size)) * 0.6;
      return { place, size, turn: turn.normalize(), axis, speed };
    });
    // How large each is in the picture decides how fine it is drawn.
    bits.sort((a, b) => b.size / b.place.distanceTo(from) - a.size / a.place.distanceTo(from));
    const first = Math.round(bits.length * near.share);
    for (const [part, fine] of [
      [bits.slice(0, first), near.fine],
      [bits.slice(first), far],
    ] as const) {
      const g = rockGeometry(`stone-small-${kind}`, fine, { ...STONE, craters: 24 });
      const many = new InstancedMesh(g, material, part.length);
      solid(many);
      pieces.push({ many, bits: part });
    }
    await rest();
  }
  const middle = at(6, -2, -56);
  const sun = new DirectionalLight('#fff0dc', 5.5);
  sun.position.copy(at(-70, 62, -14));
  sun.target.position.copy(middle);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadow, shadow);
  const [wide, deep] = [55, 260];
  Object.assign(sun.shadow.camera, {
    ...{ left: -wide, right: wide, top: wide, bottom: -wide, near: 1, far: deep },
  });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.08;
  const back = new DirectionalLight('#5b8dff', 1.3);
  back.position.copy(at(80, -10, -140));
  back.target = sun.target;
  object.add(sun, sun.target, back);
  const [m, q, scale] = [new Matrix4(), new Quaternion(), new Vector3()];
  const up = new Vector3(0, 1, 0).applyQuaternion(facing);
  const right = new Vector3(1, 0, 0).applyQuaternion(facing);
  const spin = new Vector3(0.2, 1, 0.1).normalize();
  let was = 0;
  return {
    system: { name: 'white-star', isSeen: true },
    hasSun: true,
    ...{ object, parts: [object], fov, ship: v3(TUNING.ship), hasSky: true },
    light: { position: sun.position, color: new Color('#fff0dc') },
    move(time, turn, camera) {
      for (const { one, speed } of large) one.rotateOnAxis(spin, speed * (time - was));
      was = time;
      for (const { many, bits } of pieces) {
        bits.forEach(({ place, size, turn, axis, speed }, i) => {
          q.setFromAxisAngle(axis, speed * time).multiply(turn);
          many.setMatrixAt(i, m.compose(place, q, scale.setScalar(size)));
        });
        many.instanceMatrix.needsUpdate = true;
      }
      const a = -sway * Math.sin((time - TUNING.start) * 0.11) + turn.x;
      camera.position
        .copy(from)
        .sub(middle)
        .applyAxisAngle(up, a)
        .applyAxisAngle(right, -turn.y * 0.6)
        .multiplyScalar(1 - 0.12 * Math.sin(time * 0.09))
        .add(middle);
      camera.up.copy(up);
      camera.quaternion
        .setFromAxisAngle(right, -turn.y * 0.6)
        .multiply(q.setFromAxisAngle(up, a))
        .multiply(facing);
    },
    setLevel() {},
  };
}

export default [{ id: 'rocks', name: 'Asteroids', order: 0, make: makeRocks }] satisfies PlaceDef[];
