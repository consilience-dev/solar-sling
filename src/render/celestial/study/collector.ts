import {
  AdditiveBlending,
  BufferAttribute,
  type BufferGeometry,
  type Color,
  CylinderGeometry,
  type Data3DTexture,
  GLSL3,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type IUniform,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  type Texture,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { derive, makeRng } from '@/core/prng';
import coreFrag from './core.frag.glsl?raw';
import { withNoise } from './places/sheet';

/**
 * The Dyson sphere that the ship carries folded up: a shell of mirrors round a caught piece of star. It opens like a
 * flower, takes the stream in through its mouth, and folds up again. Radius 1, the mouth toward +y.
 */
const TUNING = {
  /** Steps of an edge of the ball that the plates are laid on: ten times its square and two plates. */
  steps: 6,
  /** How wide the mouth is: the angle from its middle, as a cosine. */
  mouth: 0.83,
  /** Share of a plate's place that it fills. */
  fill: 0.9,
  /** Folded, the shell is so large, and its plates so small. */
  folded: 0.2,
  small: 0.24,
  /** The plates open one after the other, from the mouth down: share of the time that is between first and last. */
  wave: 0.55,
  /** They turn on the way, rad, and stand ajar while it drinks, rad. */
  spin: 2.6,
  ajar: 0.95,
  /** Bands without plates, which let its light out: how often round it, how wide, and single gaps besides. */
  bands: { turns: 3, lean: 5, wide: 0.3, single: 0.1 },
  strut: 0.0085,
  core: { least: 0.1, most: 0.5, glow: 2.6 },
  light: { power: 18, reach: 14 },
  mirror: 3.6,
};

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

interface Seat {
  way: Vector3;
  turn: Quaternion;
  size: number;
  isFive: boolean;
  /** When it opens, 0 to 1, and a chance of its own. */
  when: number;
  luck: number;
}

/** The plates' places: a ball of six-sided cells, twelve of them five-sided, and the edges between them. */
export function cells(steps: number): { seats: Omit<Seat, 'when' | 'luck'>[]; edges: Vector3[][] } {
  const ball = new IcosahedronGeometry(1, steps - 1).getAttribute('position');
  const seats = new Map<string, { way: Vector3; round: Vector3[] }>();
  const edges = new Map<string, Vector3[]>();
  const nameOf = (p: Vector3) =>
    p
      .toArray()
      .map((v) => Math.round(v * 1e4) + 0)
      .join();
  for (let i = 0; i < ball.count; i += 3) {
    const corners = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(ball, i + k));
    const middle = corners[0]!.clone().add(corners[1]!).add(corners[2]!).normalize();
    for (const [k, corner] of corners.entries()) {
      const seat = seats.get(nameOf(corner)) ?? { way: corner.clone(), round: [] };
      seat.round.push(middle);
      seats.set(nameOf(corner), seat);
      const other = corners[(k + 1) % 3]!;
      const key = [nameOf(corner), nameOf(other)].sort().join('/');
      edges.set(key, [...(edges.get(key) ?? []), middle]);
    }
  }
  return {
    seats: [...seats.values()].map(({ way, round }) => {
      const x = round[0]!.clone().addScaledVector(way, -round[0]!.dot(way)).normalize();
      const z = new Vector3().crossVectors(x, way);
      return {
        way,
        turn: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, way, z)),
        size: Math.min(...round.map((p) => p.distanceTo(way))),
        isFive: round.length === 5,
      };
    }),
    edges: [...edges.values()],
  };
}

/** A prism with so many sides from its outline, with hard edges between them. */
function prism(outline: readonly (readonly [number, number])[], sides: number): BufferGeometry {
  // The first corner of a lathe is at +z; the seats have theirs at +x.
  const g = new LatheGeometry(
    outline.map(([x, y]) => new Vector2(x, y)),
    sides,
  )
    .rotateY(Math.PI / 2)
    .toNonIndexed();
  g.computeVertexNormals();
  return g;
}

export class Collector {
  readonly object = new Group();
  private readonly seats: Seat[];
  private readonly plates: InstancedMesh[] = [];
  private readonly frame = new Group();
  private readonly core: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly glow: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly light: PointLight;
  private readonly metals: MeshPhysicalMaterial[];
  private readonly uCharge: IUniform<number> = { value: 0 };

  constructor(tint: readonly [Color, Color], clock: IUniform<number>, noise: Data3DTexture) {
    const rng = makeRng(derive(0, 'collector'));
    const { seats, edges } = cells(TUNING.steps);
    this.seats = seats
      .filter(({ way }) => way.y < TUNING.mouth)
      .map((s) => ({ ...s, when: (1 - s.way.y) / 2, luck: rng.float() }))
      .filter(({ way }) => {
        // They wind up round it like the peel of an orange.
        const { turns, lean, wide, single } = TUNING.bands;
        const a = turns * Math.atan2(way.z, way.x) + lean * way.y;
        return Math.sin(a) < 1 - 2 * wide && rng.float() > single;
      });
    const metal = (color: string, roughness: number, more = {}) =>
      new MeshPhysicalMaterial({
        ...{ color, roughness, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.04 },
        ...{ envMapIntensity: TUNING.mirror, ...more },
      });
    const gold = metal('#d9a05a', 0.22);
    const dark = metal('#20263d', 0.16, {
      ...{ iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [260, 420] },
    });
    const inner = metal('#ffd9a0', 0.3);
    this.metals = [gold, dark, inner];
    // A frame, the dark mirror sunk into it, and the bright side toward the caught star.
    const rim = prism(
      [
        ...([
          [0.8, 0.012],
          [0.84, 0.05],
          [0.96, 0.05],
          [1, 0.02],
        ] as const),
        ...([
          [1, -0.05],
          [0.8, -0.06],
        ] as const),
      ],
      6,
    );
    const mirror = prism(
      [
        [0.0001, 0.035],
        [0.34, 0.035],
        [0.37, 0.018],
        [0.4, 0.035],
        [0.8, 0.014],
      ],
      6,
    );
    const back = prism(
      [
        [0.8, -0.055],
        [0.3, -0.03],
        [0.0001, -0.03],
      ],
      6,
    );
    for (const [g, m] of [
      [rim, gold],
      [mirror, dark],
      [back, inner],
    ] as const) {
      const mesh = new InstancedMesh(g, m, this.seats.length);
      mesh.frustumCulled = false;
      this.plates.push(mesh);
      this.object.add(mesh);
    }
    const struts = edges
      .filter((ends) => ends.length === 2 && ends.every((p) => p.y < TUNING.mouth))
      .map(([a, b]) => {
        const way = b!.clone().sub(a!);
        const g = new CylinderGeometry(TUNING.strut, TUNING.strut, way.length(), 5, 1, true);
        g.applyQuaternion(
          new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.normalize()),
        );
        return g.translate(...a!.clone().add(b!).multiplyScalar(0.485).toArray());
      });
    const lip = Math.sqrt(1 - TUNING.mouth ** 2);
    const ring = new TorusGeometry(lip * 0.97, 0.026, 12, 72).rotateX(Math.PI / 2);
    const second = new TorusGeometry(lip * 0.8, 0.012, 10, 72).rotateX(Math.PI / 2);
    this.frame.add(
      new Mesh(mergeGeometries(struts), gold),
      new Mesh(ring.translate(0, TUNING.mouth * 0.99, 0), gold),
      new Mesh(second.translate(0, TUNING.mouth * 1.12, 0), gold),
    );
    const uniforms = {
      ...{ uClock: clock, uNoise: { value: noise }, uCharge: this.uCharge },
      ...{ uA: { value: tint[0] }, uB: { value: tint[1] } },
    };
    this.core = new Mesh(
      new SphereGeometry(1, 48, 32),
      new ShaderMaterial({
        ...{ glslVersion: GLSL3, uniforms },
        vertexShader:
          'out vec3 vP; out vec3 vN; out vec3 vE; void main() { vP = position; vN = normalMatrix * normal; vec4 e = modelViewMatrix * vec4(position, 1.0); vE = e.xyz; gl_Position = projectionMatrix * e; }',
        fragmentShader: withNoise(coreFrag),
      }),
    );
    // The light round it, in a square that always faces the eye.
    const square = new PlaneGeometry(2, 2);
    square.setAttribute('normal', new BufferAttribute(new Float32Array(12), 3));
    this.glow = new Mesh(
      square,
      new ShaderMaterial({
        ...{ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms },
        vertexShader:
          'varying vec2 vAt; void main() { vAt = position.xy; vec4 e = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); e.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * e; }',
        fragmentShader:
          'uniform vec3 uA, uB; uniform float uCharge; varying vec2 vAt; void main() { float r = length(vAt); float k = max(1.0 - r, 0.0); gl_FragColor = vec4((uB * 0.55 * exp(-r * 7.0) + uA * 0.32 * exp(-r * 3.2)) * k * k * uCharge, 1.0); }',
      }),
    );
    this.glow.renderOrder = 5;
    this.light = new PointLight(tint[1].clone().multiplyScalar(0.4), 0, TUNING.light.reach, 1.6);
    this.object.add(this.frame, this.core, this.glow, this.light);
  }

  /**
   * `open` from 0, folded, to 1. `charge` is how much of the star it holds, 0 to 1. `drink` is how far the plates stand
   * ajar. `mirror` is what is round it, for its metal.
   */
  update(open: number, charge: number, drink: number, time: number, mirror: Texture | null): void {
    const { folded, small, wave, spin, ajar, fill } = TUNING;
    const [at, turn, size, m] = [new Vector3(), new Quaternion(), new Vector3(), new Matrix4()];
    const [own, tilt] = [new Quaternion(), new Quaternion()];
    const [up, side] = [new Vector3(0, 1, 0), new Vector3(1, 0, 0)];
    for (const [i, s] of this.seats.entries()) {
      const mine = smooth((open - wave * s.when) / (1 - wave));
      // A little too far, and back.
      const out = folded + (1 - folded) * (mine + 0.18 * Math.sin(mine * Math.PI) * mine);
      at.copy(s.way).multiplyScalar(out * (1 + 0.05 * s.luck * (1 - mine)));
      const breath = 0.7 + 0.3 * Math.sin(time * 1.6 - s.way.y * 4 + s.luck);
      own.setFromAxisAngle(up, (1 - mine) * spin);
      tilt.setFromAxisAngle(side, drink * ajar * breath * mine);
      turn.copy(s.turn).multiply(own).multiply(tilt);
      size.setScalar(s.size * fill * (small + (1 - small) * mine));
      m.compose(at, turn, size);
      for (const mesh of this.plates) mesh.setMatrixAt(i, m);
    }
    for (const mesh of this.plates) mesh.instanceMatrix.needsUpdate = true;
    const lattice = smooth((open - 0.35) / 0.65);
    this.frame.scale.setScalar(folded + (1 - folded) * lattice);
    this.frame.visible = lattice > 0.02;
    const { least, most, glow } = TUNING.core;
    const wide = (least + (most - least) * Math.cbrt(charge)) * smooth(charge * 12);
    this.core.scale.setScalar(Math.max(wide, 1e-3));
    this.glow.scale.setScalar(Math.max(wide * glow, 1e-3));
    this.core.visible = this.glow.visible = wide > 0.01;
    this.uCharge.value = 0.35 + 0.65 * charge;
    this.light.intensity = TUNING.light.power * charge * (0.92 + 0.08 * Math.sin(time * 11));
    for (const metal of this.metals)
      if (metal.envMap !== mirror) {
        metal.needsUpdate = !metal.envMap;
        metal.envMap = mirror;
      }
  }
}
