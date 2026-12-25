import { Vector3 } from 'three';
import { createGate, type DesignId } from '../../gate';
import { color, hiding, v3 } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** The gate out of a star system: shut, filling with starlight, opening, and flown through. */
const TUNING = {
  /** As large as in the game. */
  radius: 140,
  /** Seconds, and where the eye is then in the gate's axes, radii: to the side, up, and before it (less than 0). */
  way: [
    [0, 3.4, 1.1, -13],
    [6, 1.7, 0.55, -4.2],
    [10, 0.9, 0.25, -2.7],
    [15, 0.35, 0.12, -2.2],
    [18, 0.04, 0.06, -1.1],
    [20, 0, 0.02, 0.5],
    [23, -0.9, 0.3, 3.0],
    [28, -2.6, 0.9, 6.5],
  ],
  /** The gauge fills between these, s, and the gate opens over as long as in the game. */
  fills: [1, 10.5],
  opens: 11,
  takes: 1.1,
  /** From here it looks ahead and not at the gate, and then back at it, s. */
  ahead: [17.5, 19.3],
  back: [20.6, 23],
  fov: 62,
  ship: [0, -3.1, -21],
  sun: [-0.62, 0.55, -0.56],
} as const;

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Where the eye is at a time of the round: a soft curve through the points of the way. */
export function wayAt(t: number, out: Vector3): Vector3 {
  const { way } = TUNING;
  const i = Math.min(way.length - 2, Math.max(0, way.findIndex(([at]) => at > t) - 1));
  const [a, b] = [way[i]!, way[i + 1]!];
  const [p, n] = [way[Math.max(0, i - 1)]!, way[Math.min(way.length - 1, i + 2)]!];
  const long = b[0] - a[0];
  const s = (t - a[0]) / long;
  const [s2, s3] = [s * s, s * s * s];
  const at = (k: 1 | 2 | 3) => {
    const m0 = ((b[k] - p[k]) / (b[0] - p[0])) * long;
    const m1 = ((n[k] - a[k]) / (n[0] - a[0])) * long;
    return (
      (2 * s3 - 3 * s2 + 1) * a[k] +
      (s3 - 2 * s2 + s) * m0 +
      (3 * s2 - 2 * s3) * b[k] +
      (s3 - s2) * m1
    );
  };
  return out.set(at(1), at(2), at(3));
}

function makePlace(design: DesignId, { ctx }: Kit): Shown {
  const { radius, fills, opens, takes, ahead, back, way } = TUNING;
  const gate = createGate(design, ctx);
  gate.object.scale.setScalar(radius);
  const round = way.at(-1)![0];
  const [to, forth, up, side] = [
    new Vector3(),
    new Vector3(0, 0, 1),
    new Vector3(0, 1, 0),
    new Vector3(),
  ];
  let began: number | null = null;
  let t = 0;
  return {
    ...{ object: gate.object, parts: [gate.object], fov: TUNING.fov, ship: v3(TUNING.ship) },
    ...{ isStraight: true, hasSky: true, system: { name: 'white-star', isSeen: false } },
    light: { position: v3(TUNING.sun).multiplyScalar(1e5), color: color(1, 0.95, 0.88) },
    move(time, turn, camera) {
      began ??= time;
      t = (time - began) % round;
      wayAt(t, camera.position).multiplyScalar(radius);
      to.copy(camera.position).negate().normalize();
      const straight = smooth(...ahead, t) * (1 - smooth(...back, t));
      to.lerp(forth, straight).normalize();
      // Turning right round, it goes by the side and not over the top.
      if (Math.abs(to.y) > 0.9) to.set(1, 0, 0);
      side.crossVectors(to, up).normalize();
      to.applyAxisAngle(side, turn.y).applyAxisAngle(up, turn.x);
      camera.up.copy(up);
      camera.lookAt(side.copy(camera.position).add(to));
    },
    update({ camera, time, mirror, pixel }) {
      const charge = smooth(...fills, t) * 0.999 + 0.001;
      const open = Math.min(1, Math.max(0, (t - opens) / takes));
      gate.update({ open, charge, time }, camera, pixel, mirror);
    },
    setLevel() {
      began = null;
    },
    without: { light: hiding(gate.film) },
    dispose: () => gate.dispose(),
  };
}

export default [
  { id: 'gateiris', name: 'Gate: blades', order: 4.1, make: (kit) => makePlace('iris', kit) },
  { id: 'gaterings', name: 'Gate: rings', order: 4.2, make: (kit) => makePlace('rings', kit) },
] satisfies PlaceDef[];
