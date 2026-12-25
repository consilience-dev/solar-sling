import { Group, Vector3 } from 'three';
import holeFrag from '../hole-live.frag.glsl?raw';
import { color, setDefines, sheet, v3, value } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Pictures 14 and 15 in motion: a black hole with a turning disc. */
const TUNING = {
  ...{ away: 24, side: 2.5, fov: 46, round: 0.05, sway: 0.07 },
  ship: [-7.4, -4.6, -24],
  levels: { drawn: { STEPS: 130, SCALE: '1.0' }, light: { STEPS: 80, SCALE: '1.7' } },
} as const;

const HOLES = {
  hole: {
    ...{ inner: color(1.3, 1.3, 1.25), mid: color(1.45, 0.52, 0.2) },
    ...{ outer: color(0.75, 0.08, 0.42), jets: 1, high: 0.2 },
  },
  gold: {
    ...{ inner: color(1.5, 1.2, 0.82), mid: color(1.35, 0.68, 0.26) },
    ...{ outer: color(0.75, 0.2, 0.06), jets: 0, high: 0.085 },
  },
} as const;

function makeHole(kind: keyof typeof HOLES, { volume, clock }: Kit): Shown {
  const { away, side, fov, round, sway } = TUNING;
  const way = HOLES[kind];
  const uEye = value(new Vector3());
  const { mesh, material } = sheet(
    holeFrag,
    {
      ...{ uEye, uUp: value(new Vector3(0, 1, 0)), uClock: clock, uNoise: value(volume) },
      ...{ uIn: value(way.inner), uMid: value(way.mid), uOut: value(way.outer) },
      uJets: value(way.jets),
    },
    true,
    TUNING.levels.drawn,
  );
  const object = new Group();
  object.add(mesh);
  const [ahead, right, up] = [new Vector3(), new Vector3(), new Vector3()];
  return {
    system: { name: 'yellow-star', isSeen: false },
    ...{ object, parts: [mesh], fov, ship: v3(TUNING.ship), hasSky: false },
    move(time, turn, camera) {
      const a = round * time + turn.x;
      const h = way.high + sway * Math.sin(time * 0.13) + turn.y * 0.6;
      ahead.set(Math.sin(a) * Math.cos(h), -Math.sin(h), -Math.cos(a) * Math.cos(h));
      right.set(Math.cos(a), 0, Math.sin(a));
      // Leaning a little, as in the picture.
      up.crossVectors(right, ahead).addScaledVector(right, -0.13).normalize();
      camera.position.set(0, 0, 0);
      camera.up.copy(up);
      camera.lookAt(ahead);
      uEye.value.copy(ahead).multiplyScalar(-away).addScaledVector(right, -side);
    },
    setLevel: (level) => setDefines(material, TUNING.levels[level]),
  };
}

export default [
  { id: 'hole', name: 'Black hole', order: 3, make: (kit) => makeHole('hole', kit) },
  { id: 'gold', name: 'Gold black hole', order: 4, make: (kit) => makeHole('gold', kit) },
] satisfies PlaceDef[];
