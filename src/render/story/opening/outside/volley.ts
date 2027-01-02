import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { derive, makeRng } from '@/core/prng';
import { clawPose } from '../../attack/script';
import { gunStands } from '../../study/ring';

/**
 * The enemy's small guns as they fire at the Titan and at what floats beside it. Units are ten metres. All of it is worked
 * out from the time alone, so a picture can be drawn at any time.
 */
const TUNING = {
  /** The guns that have the Titan before them: those on the sides of its long body. */
  guns: { first: 28, last: 41 },
  /** Shots in a burst, seconds between two of them, and seconds of rest. */
  burst: { many: [5, 7], each: [0.05, 0.12], rest: [0.3, 0.5] },
  /** How fast a shot flies, how thick it is, and how far past the ship it is seen. */
  ...{ fast: 150, thick: 0.02, past: 1.25 },
  /** The flash at the mouth: how large and how long. */
  flash: [0.16, 0.05],
  /** Where the mouth is, ahead of the foot and out from it. */
  mouth: [1.15, 0.75],
  /** How far from the Titan's middle they aim: across, up and along. Some end on the hull, this far from its middle. */
  spread: [26, 12, 30],
  hits: 0.45,
  hull: [3.2, 1.2, 15],
  spark: [0.45, 0.09],
  /** The light of the flash on the metal round it, and how fast it goes out. */
  lamp: { bright: 420, fade: 16, out: 1.2 },
} as const;
/** As in bolt.frag.glsl. */
const KIND = { theirs: 1, flash: 3 } as const;

export interface Small {
  /** When it is fired, from where, its speed each way, and for how long it flies. */
  from: number;
  at: Vector3;
  go: Vector3;
  life: number;
  size: number;
  kind: number;
}
/** Every shot from one time to another, with the enemy where it stands at `pose`. */
export function volley(from: number, until: number, pose: number) {
  const { guns, burst, fast, thick, past, flash, mouth, spread, hits, hull, spark, lamp } = TUNING;
  const rng = makeRng(derive(0, 'opening-volley'));
  const [claw, way] = [new Vector3(), new Quaternion()];
  clawPose(pose, claw, way);
  const back = way.clone().invert();
  const ship = claw.clone().negate().applyQuaternion(back);
  const [sparkSize, sparkLasts] = spark;
  const small: Small[] = [];
  const angles = new Map<number, number>();
  const fired: { t: number; at: Vector3 }[] = [];
  gunStands().forEach(({ at, out, ahead }, i) => {
    if (i < guns.first || i > guns.last) return;
    const side = ahead.clone().cross(out).normalize();
    const look = ship.clone().sub(at);
    const a = Math.atan2(-look.dot(side), look.dot(ahead));
    angles.set(i, a);
    const barrel = ahead.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, -Math.sin(a));
    const lips = at
      .clone()
      .addScaledVector(barrel, mouth[0])
      .addScaledVector(out, mouth[1])
      .applyQuaternion(way)
      .add(claw);
    const outward = out.clone().applyQuaternion(way).multiplyScalar(lamp.out).add(lips);
    let t = from + rng.range(0, 0.6);
    while (t < until) {
      const many = Math.round(rng.range(...burst.many));
      for (let k = 0; k < many && t < until; k++) {
        const isHit = rng.float() < hits;
        const to = new Vector3(...(isHit ? hull : spread).map((s) => rng.range(-s, s))).sub(lips);
        const long = to.length();
        const go = to.multiplyScalar(fast / long);
        const life = (long * (isHit ? 1 : past)) / fast;
        small.push({ from: t, at: lips, go, life, size: thick, kind: KIND.theirs });
        const [size, lasts] = flash;
        small.push({ from: t, at: lips, go: new Vector3(), life: lasts, size, kind: KIND.flash });
        if (isHit)
          small.push({
            ...{ from: t + life, at: lips.clone().addScaledVector(go, life), go: new Vector3() },
            ...{ life: sparkLasts, size: sparkSize, kind: KIND.flash },
          });
        fired.push({ t, at: outward });
        t += rng.range(...burst.each);
      }
      t += rng.range(...burst.rest);
    }
  });
  /** The light of the flash nearest to a place. */
  const light = (t: number, near: Vector3) => {
    let [best, far]: [(typeof fired)[number] | undefined, number] = [undefined, 1e9];
    for (const f of fired) {
      const age = t - f.t;
      if (age < 0 || age > 0.3) continue;
      const d = f.at.distanceTo(near) + age * 60;
      if (d < far) [best, far] = [f, d];
    }
    return best && { at: best.at, bright: lamp.bright * Math.exp(-(t - best.t) * lamp.fade) };
  };
  return { small, light, aim: (gun: number) => angles.get(gun) };
}

/** The same, for the stage to draw. */
export function drawn({ small, aim, light }: ReturnType<typeof volley>) {
  const flat = new PlaneGeometry(2, 2);
  const bolts = new InstancedBufferGeometry();
  bolts.index = flat.index;
  bolts.setAttribute('position', flat.getAttribute('position'));
  const put = (name: string, n: number, of: (s: Small) => number[]) =>
    bolts.setAttribute(name, new InstancedBufferAttribute(new Float32Array(small.flatMap(of)), n));
  put('iFrom', 3, (s) => s.at.toArray());
  put('iGo', 3, (s) => s.go.toArray());
  put('iLife', 4, (s) => [s.from, s.life, s.size, s.kind]);
  bolts.instanceCount = small.length;
  return { bolts, aim, light };
}
