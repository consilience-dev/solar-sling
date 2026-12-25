import {
  Color,
  CustomBlending,
  DirectionalLight,
  GLSL3,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { arches } from '../../ship/study/lens';
import { SHAPES } from '../../ship/study/shapes';
import type { ShotDef } from '../../shots/types';
import noise from './noise.glsl?raw';
import starFrag from './star.frag.glsl?raw';
import { openView } from './view';

/** Round 3 of the look: the same star close by, in a few ways to draw it. */
interface Way {
  deep: Color;
  base: Color;
  hot: Color;
  rim: Color;
  holo: number;
  spots: number;
  flames: number;
  light: number;
  /** Arches of gas on its edge, and their two colours. */
  arch: number;
  tint: [Color, Color];
}
const WAYS: Record<string, Way> = {
  fire: {
    ...{ deep: new Color(0.2, 0.012, 0.004), base: new Color(1.3, 0.17, 0.012) },
    ...{ hot: new Color(2, 0.85, 0.2), rim: new Color(1.5, 0.3, 0.05) },
    ...{ holo: 0, spots: 1, flames: 1, light: 1.3, arch: 1.5 },
    tint: [new Color(2.4, 0.4, 0.07), new Color(3, 1.2, 0.35)],
  },
  blue: {
    ...{ deep: new Color(0.05, 0.01, 0.42), base: new Color(0.1, 0.26, 1.7) },
    ...{ hot: new Color(0.9, 1.5, 2.1), rim: new Color(0.2, 0.55, 1.7) },
    ...{ holo: 0.3, spots: 0.7, flames: 1, light: 1.3, arch: 1.5 },
    tint: [new Color(0.35, 0.3, 2.6), new Color(0.7, 1.9, 3)],
  },
  holo: {
    ...{ deep: new Color(0.03, 0.01, 0.16), base: new Color(0.35, 0.3, 1.2) },
    ...{ hot: new Color(1.3, 1.2, 1.6), rim: new Color(0.7, 0.4, 1.5) },
    ...{ holo: 0.95, spots: 0.5, flames: 1.1, light: 1.3, arch: 1.5 },
    tint: [new Color(1.9, 0.3, 1.8), new Color(0.6, 2.4, 2.4)],
  },
};

/** Where the camera is, radii, what it looks at, and its angle. */
const AT = {
  eye: new Vector3(0.55, 0.5, 1.28),
  to: new Vector3(-0.35, 0.98, 0.1),
  fov: 52,
  radius: 900,
};

const TUNING = { shipAway: 13, mirrors: 4 };

const shot = (name: string, way: Way): ShotDef => ({
  id: `star-study-${name}`,
  width: 2560,
  height: 1440,
  expect: { minLuma: 0.01, maxLuma: 0.85 },
  async setup(s) {
    const position = AT.eye.clone().multiplyScalar(AT.radius);
    const to = AT.to.clone().multiplyScalar(AT.radius);
    const view = await openView(s, 'yellow-star', position, to, AT.fov);
    const { scene, camera } = view;
    scene.traverse((o) => {
      if (o.name.startsWith('celestial-star-')) o.visible = false;
    });
    const turned = camera.matrixWorld.clone().setPosition(0, 0, 0);
    const value = <T>(v: T) => ({ value: v });
    const face = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, transparent: true, depthWrite: false, depthTest: true },
        ...{ blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor },
        vertexShader:
          'out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0.99999, 1.0); }',
        fragmentShader: starFrag.replace('#include <study_noise>', noise),
        uniforms: {
          uEye: value(AT.eye),
          uUnproject: value(turned.multiply(camera.projectionMatrixInverse)),
          uPixel: value((2 * Math.tan((AT.fov * Math.PI) / 360)) / s.height),
          uClock: value(7),
          ...{ uDeep: value(way.deep), uBase: value(way.base), uHot: value(way.hot) },
          ...{ uRim: value(way.rim), uHolo: value(way.holo), uSpots: value(way.spots) },
          ...{ uFlames: value(way.flames), uLight: value(way.light) },
        },
      }),
    );
    face.frustumCulled = false;
    face.renderOrder = -690;
    // What is behind the star stays hidden.
    const block = new Mesh(
      new SphereGeometry(AT.radius * 0.998, 256, 128),
      new MeshBasicMaterial({ colorWrite: false, transparent: true }),
    );
    block.renderOrder = -680;
    scene.add(face, block);

    // Arches stand where the eye sees the edge.
    const sight = AT.eye.clone().normalize();
    const rx = new Vector3().crossVectors(new Vector3(0, 1, 0), sight).normalize();
    const uy = new Vector3().crossVectors(sight, rx);
    const lean = 1 / AT.eye.length();
    const edge = (turn: number, size: number, skew: number) => {
      const round = rx.clone().multiplyScalar(Math.cos(turn)).addScaledVector(uy, Math.sin(turn));
      const place = round.multiplyScalar(Math.sqrt(1 - lean * lean)).addScaledVector(sight, lean);
      const along = uy.clone().multiplyScalar(Math.cos(turn)).addScaledVector(rx, -Math.sin(turn));
      return { way: place, along: along.addScaledVector(sight, skew), size };
    };
    scene.add(
      arches(
        AT.radius,
        [edge(2.0, 0.11, 0.9), edge(1.62, 0.035, 0.5), edge(1.05, 0.06, 1.2)],
        way.arch,
        way.tint,
      ),
    );
    // The ship, to say how large it all is. Its metal mirrors the sky above and the star below.
    const ship = SHAPES.saucer!();
    const ahead = new Vector3(-0.2, -0.13, -1).normalize().multiplyScalar(TUNING.shipAway);
    view.putShip(ship, ahead, -0.5, -0.25);
    ship.visible = face.visible = false;
    const plain = block.material;
    block.material = new MeshBasicMaterial({ color: way.base, toneMapped: false });
    view.dress(ship, view.mirror(), TUNING.mirrors);
    ship.visible = face.visible = true;
    block.material = plain;
    scene.add(new DirectionalLight('#ffffff', 2));
    view.render();
  },
});

export default Object.entries(WAYS).map(([name, way]) => shot(name, way));
