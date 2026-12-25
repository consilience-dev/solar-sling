import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import { embers } from '../embers';
import { flares } from '../flares';
import { borrowCubes } from '../star-cubes';
import starFrag from '../star-live.frag.glsl?raw';
import { blockOf, color, defining, hiding, setDefines, sheet, v3, value } from './sheet';
import type { Kit, PlaceDef, Shown } from './types';

/** Pictures 5 and 6 in motion: a star of fire and a blue one, close by. */
const TUNING = {
  radius: 900,
  /** Where the camera is and looks, radii: the same as in the picture. */
  eye: [0.55, 0.5, 1.28],
  to: [-0.35, 0.98, 0.1],
  fov: 52,
  /** The camera goes round, rad/s, and breathes nearer and farther. */
  round: 0.012,
  breath: 0.07,
  /** The light of the star on the hull, and of the sparks. */
  shine: 1.3,
  sparks: 5,
  ship: [-5.2, -3.4, -26],
  levels: { drawn: { NEAR: 1, SHELL: 12 }, light: { SHELL: 6 } },
} as const;

const STARS = {
  star: {
    ...{ deep: color(0.2, 0.012, 0.004), base: color(1.3, 0.17, 0.012) },
    ...{ hot: color(2, 0.85, 0.2), rim: color(1.5, 0.3, 0.05), holo: 0, spots: 1 },
    tint: [color(2.4, 0.4, 0.07), color(3, 1.2, 0.35)],
  },
  blue: {
    ...{ deep: color(0.05, 0.01, 0.42), base: color(0.1, 0.26, 1.7) },
    ...{ hot: color(0.9, 1.5, 2.1), rim: color(0.2, 0.55, 1.7), holo: 0.3, spots: 0.7 },
    tint: [color(0.35, 0.3, 2.6), color(0.7, 1.9, 3)],
  },
} as const;

export function makeStar(kind: keyof typeof STARS, { ctx, volume, clock }: Kit): Shown {
  const { radius, eye, to, fov, round, breath } = TUNING;
  const way = STARS[kind];
  const from = v3(eye);
  const uEye = value(from.clone());
  const cubes = borrowCubes(ctx);
  cubes.update(0, 0);
  const { mesh, material } = sheet(
    starFrag,
    {
      ...{ uEye, uClock: clock, uNoise: value(volume), uLight: value(1.3), uFlames: value(1) },
      ...cubes.uniforms,
      ...{ uDeep: value(way.deep), uBase: value(way.base), uHot: value(way.hot) },
      ...{ uRim: value(way.rim), uHolo: value(way.holo), uSpots: value(way.spots) },
    },
    false,
    TUNING.levels.drawn,
  );
  // What is behind the star stays hidden.
  const block = blockOf(radius * 0.998);
  const double = new Mesh(
    new SphereGeometry(radius, 48, 24),
    new MeshBasicMaterial({ color: way.base, toneMapped: false }),
  );
  double.visible = false;
  const object = new Group();
  const arcs = flares(radius, 1.5, way.tint, clock);
  const sparks = embers(way.tint[1].clone().multiplyScalar(TUNING.sparks), clock);
  object.add(mesh, block, arcs.mesh, sparks.points);
  const axis = new Vector3(0, 1, 0);
  const [at, look, out] = [new Vector3(), new Vector3(), new Vector3()];
  return {
    system: { name: 'yellow-star', isSeen: false },
    ...{
      object,
      parts: [mesh, block, arcs.mesh, sparks.points],
      fov,
      ship: v3(TUNING.ship),
      hasSky: true,
      double,
    },
    light: { position: new Vector3(), color: way.hot.clone().multiplyScalar(TUNING.shine) },
    move(time, turn, camera) {
      const a = round * time + turn.x;
      const near = 1 + breath * Math.sin(time * 0.17) - 0.12 * turn.y;
      at.copy(from).applyAxisAngle(axis, a).multiplyScalar(near);
      look.set(...to).applyAxisAngle(axis, a);
      uEye.value.copy(at);
      camera.position.copy(at).multiplyScalar(radius);
      camera.up.copy(axis);
      camera.lookAt(look.multiplyScalar(radius));
    },
    update({ camera, time, dt, pixel }) {
      sparks.update(camera.position, out.copy(uEye.value).normalize(), pixel);
      cubes.update(time, dt);
      arcs.update(uEye.value, camera.getWorldDirection(look));
    },
    setLevel: (level) => setDefines(material, TUNING.levels[level]),
    without: {
      flares: hiding(arcs.mesh),
      surface: defining(material, 'NO_SURFACE'),
      threads: defining(material, 'NO_THREADS'),
      edge: defining(material, 'NO_EDGE'),
    },
  };
}

export default [
  { id: 'star', name: 'Star', order: 1, make: (kit) => makeStar('star', kit) },
  { id: 'blue', name: 'Blue star', order: 2, make: (kit) => makeStar('blue', kit) },
] satisfies PlaceDef[];
