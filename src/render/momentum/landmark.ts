import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  GLSL3,
  Group,
  type IUniform,
  MathUtils,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import { type BodySpec, DT, type StarVisual } from '@/contracts';
import { type bodies, momentum } from '@/sim';
import { createStarView } from '../bodies/star';
import { FedFace } from '../celestial/fed-star';
import starLook from '../celestial/looks/star';
import type { Part } from '../celestial/types';
import { pushOut } from '../core/push-out';
import type { BodyView, LightInfo, RenderContext } from '../core/types';
import glareFrag from './glsl/glare.frag.glsl?raw';
import glareVert from './glsl/glare.vert.glsl?raw';
import hoopsFrag from './glsl/hoops.frag.glsl?raw';
import hoopsVert from './glsl/hoops.vert.glsl?raw';
import { bodyContext, type CourseBody } from './leaving';

/** A small orange star, hot enough to light the gas round it and dim enough to be flown past closely. */
const TUNING = {
  star: {
    ...{
      id: 'star',
      kind: 'star',
      mass: 0.6,
      radius: 4.5e5,
      kelvin: 4300,
      activity: 0.9,
      seed: 11,
    },
  } satisfies bodies.Body,
  /** It turns once in so long, s. */
  day: 900,
  /** A white dwarf: small, dense and very bright. */
  dwarf: {
    ...{ type: 'star', tempK: 24000, lumClass: 'whiteDwarf', activity: 0.35, coronaScale: 1.35 },
    seed: 7,
  } satisfies StarVisual,
  /** Its glare reaches this many radii, so that it fills a part of the sky from far away. */
  glare: { wide: 5, color: new Color(0.62, 0.8, 1.15) },
  /**
   * The visor darkens as the ship comes close, between these distances in radii: how much is left of the light of the
   * skin and of the glow, and how much stronger its cells show. From far away it stays blinding.
   */
  visor: { from: 5, to: 1.9, skin: 0.24, glow: 0.35, cells: 6 },
  /** Its light on the ship, and the color of the gas that it shines on. */
  white: { color: new Color(0.72, 0.86, 1.15), most: 9, gas: new Color(0.62, 0.8, 1) },
  /** The light of the orange one on the ship: a colour, and how strong it is beside the ship's own lamp at the star's skin. */
  light: { color: new Color(1, 0.4, 0.12), most: 6 },
  /**
   * Hoops round it, in the plane of its gas. Inside the first the engine cannot hold a ship against the pull,
   * inside the second only with more than half of it, and from the third on there is no pull at all.
   */
  hoops: {
    tube: 0.8,
    segments: 180,
    dashes: [48, 48, 90],
    colors: [new Color(1, 0.13, 0.05), new Color(1, 0.5, 0.08), new Color(0.2, 0.55, 1)],
    light: [2.2, 1.4, 0.5],
    /** They fade between these distances from the camera, cu. */
    close: [50, 150],
  },
};

/** The one big thing of a map to find the way by. It is also the rock at `rock`, which is what a ship hits. */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: string;
  /** Which one of its kind. A star without one is the orange one. */
  look?: string;
  /** Without the hoops that mark how strong its pull is. */
  isBare?: boolean;
  rock: number;
}

const KINDS = ['star', 'moon', 'station', 'wreck', 'planet', 'hole'];

/** The landmark of a course, if it has one that has a picture of its own. Any other is drawn as the rock it is. */
export function landmarkOf(leg: momentum.FlightLeg): Landmark | null {
  const { landmark } = leg as { landmark?: Landmark };
  return landmark && KINDS.includes(landmark.kind) ? landmark : null;
}

/** A second big thing, beside a star: a station to fly round. */
export const stationOf = (leg: momentum.FlightLeg): Landmark | null =>
  (leg as { station?: Landmark }).station ?? null;

/** Distances from a star at which its pull is a whole engine, half an engine, and nothing. */
export function hoopsOf(
  { pull, near, reach }: momentum.FlightPull,
  engine = momentum.FLIGHT_TUNING.thrust,
): [number, number, number] {
  const at = (force: number) => near * Math.sqrt(Math.max(1, pull / force));
  return [at(engine), at(engine / 2), reach];
}

/** Which way the plane faces that the gas round a place lies in. Without such gas it is level. */
const planeOf = (leg: momentum.FlightLeg, { x, y, z }: Landmark): momentum.Dir =>
  leg.mist?.find(({ disc: d }) => d && Math.hypot(d.x - x, d.y - y, d.z - z) < 1)?.disc?.normal ?? [
    0, 1, 0,
  ];

type HoopMesh = Mesh<BufferGeometry, ShaderMaterial>;

function hoopMesh(radii: readonly number[], normal: momentum.Dir): HoopMesh {
  const { tube, segments, colors, light, dashes, close } = TUNING.hoops;
  const parts = radii.map((radius) => new TorusGeometry(radius, tube, 6, segments));
  const all = new BufferGeometry();
  const position: number[] = [];
  const shade: number[] = [];
  parts.forEach((part, i) => {
    const flat = part.toNonIndexed();
    const color = colors[i]!;
    const [p, uv] = [flat.getAttribute('position'), flat.getAttribute('uv')];
    for (let k = 0; k < p.count; k++) {
      position.push(p.getX(k), p.getY(k), p.getZ(k));
      shade.push(...color.clone().multiplyScalar(light[i]!).toArray(), uv.getX(k) * dashes[i]!);
    }
    part.dispose();
    flat.dispose();
  });
  all.setAttribute('position', new Float32BufferAttribute(position, 3));
  all.setAttribute('aShade', new Float32BufferAttribute(shade, 4));
  const material = new ShaderMaterial({
    name: 'star-hoops',
    glslVersion: GLSL3,
    vertexShader: hoopsVert,
    fragmentShader: hoopsFrag,
    defines: { CLOSE: `vec2(${close.map((x) => x.toFixed(1)).join(', ')})` },
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new Mesh(all, material);
  mesh.name = 'star-hoops';
  mesh.renderOrder = 48;
  mesh.quaternion.setFromUnitVectors(
    new Vector3(0, 0, 1),
    new Vector3(normal[0], normal[1], -normal[2]),
  );
  return mesh;
}

export class LandmarkStar implements CourseBody {
  /** The white dwarf. */
  private readonly view: Pick<BodyView, 'object' | 'update' | 'dispose'> | null = null;
  /** The orange star, as those of a system are drawn. */
  private readonly part: Part | null = null;
  private readonly middle = new Vector3();
  readonly object: BodyView['object'];
  private readonly hoops: HoopMesh | null = null;
  private readonly glare: Mesh<PlaneGeometry, ShaderMaterial> | null = null;
  private readonly isDwarf: boolean;
  private readonly place: Vector3;
  private readonly move: ReturnType<typeof bodyContext>['move'];
  /** What the visor darkens: a number of a shader, as it is far away, and its share close by. */
  private readonly dimmed: { uniform: IUniform<number>; far: number; near: number }[] = [];
  private readonly eye = new Vector3();

  constructor(
    ctx: RenderContext,
    private readonly at: Landmark,
    leg: momentum.FlightLeg,
  ) {
    this.isDwarf = at.look === 'dwarf';
    // It belongs to the course: it stands where it is hit, in its own colour, however fast the stream is.
    const own = bodyContext(ctx);
    this.move = own.move;
    this.place = new Vector3(at.x, at.y, -at.z);
    this.object = new Group();
    const fed = this.isDwarf && leg.whirlpool;
    if (this.isDwarf) {
      const body = { id: at.rock, radius: at.radius } as BodySpec;
      // A star that is fed has a face of its own, with a visor of its own.
      this.view = fed ? new FedFace(own.ctx, fed) : createStarView(body, TUNING.dwarf, own.ctx);
      this.object.add(this.view.object);
    } else {
      const axis = new Vector3(0, 1, 0);
      const turn = (2 * Math.PI) / TUNING.day;
      const star = { body: TUNING.star, radius: at.radius, position: this.middle, axis, turn };
      this.part = starLook.make(own.ctx, [star], null);
      this.object.add(this.part.object);
    }
    this.object.position.copy(this.place);
    if (this.isDwarf && !fed) {
      this.wearVisor();
      const { wide, color } = TUNING.glare;
      const material = new ShaderMaterial({
        ...{ name: 'star-glare', glslVersion: GLSL3 },
        ...{ vertexShader: glareVert, fragmentShader: ctx.glsl(glareFrag) },
        uniforms: { uTime: ctx.shared.uTime, uColor: { value: color } },
        defines: { RADIUS: at.radius.toFixed(3), WIDE: wide.toFixed(3) },
        ...{ transparent: true, blending: AdditiveBlending, depthWrite: false },
      });
      this.glare = new Mesh(new PlaneGeometry(1, 1), material);
      this.glare.frustumCulled = false;
      this.glare.renderOrder = 47;
      this.object.add(this.glare);
    }
    const pull = leg.pulls?.find((p) => Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) < 1);
    // Round a fed star its whirlpool stands where the hoops would.
    if (pull && !leg.whirlpool && !at.isBare) {
      this.hoops = hoopMesh(hoopsOf(pull), planeOf(leg, at));
      this.object.add(this.hoops);
    }
  }

  /** Moves a place that is inside it out to so many cu over its skin. */
  keepOut(place: Vector3, clear: number): void {
    pushOut(place, this.object.position, this.at.radius + clear);
  }

  private wearVisor(): void {
    const { skin, glow, cells } = TUNING.visor;
    const shares: Record<string, Record<string, number>> = {
      'star-surface': { uIntensity: skin, uGranContrast: cells, uGlint: glow },
      'star-glow': { uCoronaGain: glow, uHaloGain: glow },
    };
    this.object.traverse((o) => {
      const { name, uniforms } = (o as Mesh<PlaneGeometry, ShaderMaterial>).material ?? {};
      for (const [key, near] of Object.entries(shares[name ?? ''] ?? {})) {
        const uniform = uniforms![key] as IUniform<number>;
        this.dimmed.push({ uniform, far: uniform.value, near });
      }
    });
  }

  update(camera: PerspectiveCamera, time: number, dt = DT): void {
    this.view?.update({ time, dt, lights: [], camera, modeBlend: 1 }, this.at.radius);
    if (this.part) {
      // It works out its own place in the world.
      this.middle.copy(this.object.position);
      this.part.object.position.copy(this.middle).negate();
      this.part.update({ camera, time, dt });
    }
    const { from, to } = TUNING.visor;
    const away = this.eye
      .setFromMatrixPosition(camera.matrixWorld)
      .distanceTo(this.object.position);
    const close = MathUtils.smoothstep(from - away / this.at.radius, 0, from - to);
    for (const { uniform, far, near } of this.dimmed)
      uniform.value = far * MathUtils.lerp(1, near, close);
  }

  leave(back: Vector3 | null, beta = 0, beam = 1): void {
    this.object.position.copy(this.place);
    if (back) this.object.position.add(back);
    this.move(beta, beam);
    // The hoops are marks for whoever flies here.
    if (this.hoops) this.hoops.visible = !back;
  }

  /** The star as a light on the ship. */
  lightOn(ship: Vector3): LightInfo {
    const { color, most } = this.isDwarf ? TUNING.white : TUNING.light;
    const { position } = this.object;
    return { position, color, intensity: most * this.lightAt(ship), radius: this.at.radius };
  }

  /** The color of gas that it shines on, if it is not the usual orange. */
  get gas(): Color | null {
    return this.isDwarf ? TUNING.white.gas : null;
  }

  /** How strongly its light falls on a place, 0 to 1. */
  lightAt(place: Vector3): number {
    const away = place.distanceTo(this.object.position) / this.at.radius;
    return Math.min(1, 1 / (away * away));
  }

  dispose(): void {
    this.glare?.geometry.dispose();
    this.glare?.material.dispose();
    this.hoops?.geometry.dispose();
    this.hoops?.material.dispose();
    this.view?.dispose();
    this.part?.dispose();
  }
}
