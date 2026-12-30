import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  FloatType,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  PMREMGenerator,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';
import type { HullMaker } from '../../voyage';
import { METRES } from '../../voyage/scale';
import { type Craft, shipyard } from './craft';
import aroundGlsl from './glsl/around.glsl?raw';

/** Taren's ship, the Ray, over a planet: lit by the star, by the sky and by the ground, and it mirrors all three. */
const TUNING = {
  /** It is drawn after the sky, the planet and its clouds. */
  order: 20,
  glassOrder: 25,
  /** Of the star's light, of the sky's and of the ground's on the paint. */
  star: 3.1,
  around: 1,
  /** The share of light that the ground below gives back on average. */
  ground: 0.3,
  /** What shines into the hull in space, so that its dark side is not a hole in the picture. */
  least: new Color(0.012, 0.014, 0.02),
  /** The two jets, m: length at full power, width at the mouth and at the end. */
  jet: { long: 9, mouth: 0.42, end: 0.14, light: new Color(0.9, 2.1, 4.6) },
  /** Seconds that the fire takes to come and go. */
  burn: 0.25,
  /** It leans into its turns: rad for each rad/s, and at most, and how soon, 1/s. */
  lean: { by: 0.9, most: 0.9, rate: 2.2 },
};

const jetVert = `
varying float vAlong; varying vec3 vSide; varying vec3 vWay;
void main() {
  vAlong = 0.5 - position.y; vSide = normalize(normalMatrix * normal);
  vec4 p = modelViewMatrix * vec4(position, 1.0); vWay = normalize(-p.xyz);
  gl_Position = projectionMatrix * p;
}`;
const jetFrag = `
uniform vec3 uLight; uniform float uPower, uClock;
varying float vAlong; varying vec3 vSide; varying vec3 vWay;
void main() {
  float face = abs(dot(normalize(vSide), vWay));
  float a = pow(1.0 - vAlong, 2.2) * pow(face, 1.6);
  a *= 0.88 + 0.12 * sin(vAlong * 26.0 - uClock * 60.0);
  gl_FragColor = vec4(uLight * a * uPower + vec3(1.0) * pow(1.0 - vAlong, 9.0) * face * uPower, 0.0);
}`;

export const makeRay: HullMaker = (ctx) => {
  const object = new Group();
  object.name = 'ray';
  const around = {
    uUpHere: { value: new Vector3(0, 1, 0) },
    uHigh: { value: new Color() },
    uEdge: { value: new Color() },
    uBelow: { value: new Color() },
    uStarHere: { value: new Color() },
    uDip: { value: new Vector2(0, 0.02) },
    uSun: { value: new Vector3(0, 1, 0) },
  };
  const yard = shipyard('ray', { glsl: aroundGlsl, uniforms: around });
  const craft: Craft = yard.build();
  // A sky of its own is needed for the coat to be worked out at all. All that it mirrors comes from `around`.
  const black = new DataTexture(new Float32Array(4 * 32).fill(0), 8, 4, RGBAFormat, FloatType);
  black.needsUpdate = true;
  const maker = new PMREMGenerator(ctx.renderer);
  const target = maker.fromEquirectangular(black);
  craft.mirror(target.texture);
  maker.dispose();
  black.dispose();
  craft.scale.setScalar(1 / METRES);
  const dress = (o: Mesh) => {
    const material = o.material as Material;
    const isGlass = o.name === 'glass';
    material.transparent = true;
    if (!isGlass) material.depthWrite = true;
    o.renderOrder = isGlass ? TUNING.glassOrder : TUNING.order;
  };
  craft.traverse((o) => {
    if ((o as Mesh).isMesh) dress(o as Mesh);
  });
  const { jet } = TUNING;
  const fire = new ShaderMaterial({
    ...{ vertexShader: jetVert, fragmentShader: jetFrag, transparent: true, depthWrite: false },
    blending: AdditiveBlending,
    uniforms: { uLight: { value: jet.light }, uPower: { value: 0 }, uClock: { value: 0 } },
  });
  const cone: BufferGeometry = new CylinderGeometry(jet.mouth, jet.end, 1, 24, 12, true);
  const jets = yard.nozzles.map(([x, y, z]) => {
    const m = new Mesh(cone, fire);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = TUNING.glassOrder + 1;
    m.userData.z = z;
    craft.add(m);
    return m;
  });
  const star = new DirectionalLight(0xffffff, 1);
  const sky = new HemisphereLight(0xffffff, 0xffffff, 1);
  object.add(craft, star, star.target, sky);

  let burn = 0;
  let lean = 0;
  const [last, side] = [new Vector3(), new Vector3()];
  const lit = new Color();
  return {
    object,
    update({ pose, camera, time, dt, up, toStar, star: light, air, power, wide, height }) {
      craft.position.copy(pose.position);
      // It lies into a turn like a bird: by how fast the nose swings to one side.
      side.crossVectors(pose.nose, pose.up);
      const swing = dt > 0 ? last.sub(pose.nose).dot(side) / -Math.max(dt, 1 / 240) : 0;
      const { lean: l } = TUNING;
      const wanted = Math.max(-l.most, Math.min(l.most, swing * l.by));
      lean += (wanted - lean) * (1 - Math.exp(-l.rate * dt));
      last.copy(pose.nose);
      craft.quaternion.copy(pose.attitude);
      craft.rotateZ(-lean);
      const dots =
        ctx.shared.uResolution.value.y /
        (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(craft.position));
      craft.detail(dots / METRES);

      const { least, ground, star: strong } = TUNING;
      around.uUpHere.value.copy(up);
      around.uSun.value.copy(toStar);
      const rise = up.dot(toStar);
      // The light of the sky by how much air is still over the ship.
      const sun = air?.uAirLight.value;
      const gas = air?.uAirGas.value;
      const size = air?.uAirSize.value;
      const { uHigh, uEdge, uBelow, uStarHere, uDip } = around;
      const day = Math.min(1, Math.max(0, (rise + 0.12) / 0.6)) ** 0.8;
      if (sun && gas && size) {
        const over = Math.exp(-Math.max(0, height) / 1000 / size.y);
        for (const k of ['r', 'g', 'b'] as const) {
          const depth = gas[({ r: 'x', g: 'y', b: 'z' } as const)[k]] * size.y;
          uHigh.value[k] = sun[k] * (1 - Math.exp(-depth * 1.1 * over)) * day * 0.55 + least[k];
          uEdge.value[k] = sun[k] * (1 - Math.exp(-depth * 9 * over)) * day * 0.42 + least[k];
          uBelow.value[k] =
            sun[k] * ground * Math.max(0, rise) * 0.75 + uHigh.value[k] * ground + least[k];
        }
        uStarHere.value.copy(light).multiply(sun).multiplyScalar(strong);
      } else {
        for (const c of [uHigh, uEdge, uBelow]) c.value.copy(least);
        uStarHere.value.copy(light).multiplyScalar(strong * 2.7);
      }
      uDip.value.set(Math.sqrt(Math.max(0, 1 - wide * wide)), 0.015 + 0.03 * wide * wide);
      star.position.copy(toStar).multiplyScalar(100).add(pose.position);
      star.target.position.copy(pose.position);
      lit.copy(uStarHere.value);
      star.color.copy(lit);
      sky.position.copy(up);
      sky.color.copy(uHigh.value).lerp(uEdge.value, 0.4).multiplyScalar(Math.PI);
      sky.groundColor.copy(uBelow.value).multiplyScalar(Math.PI * wide * wide);

      burn += (Math.max(0.12, power) - burn) * (1 - Math.exp(-dt / TUNING.burn));
      fire.uniforms.uPower!.value = 0.25 + 0.75 * burn;
      fire.uniforms.uClock!.value = time;
      for (const m of jets) {
        const long = jet.long * (0.15 + 0.85 * burn);
        m.scale.y = long;
        m.position.z = m.userData.z + long / 2;
      }
    },
    dispose() {
      object.removeFromParent();
      target.dispose();
      cone.dispose();
      fire.dispose();
    },
  };
};
