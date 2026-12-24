import {
  AdditiveBlending,
  type BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  GLSL3,
  Group,
  Mesh,
  ShaderMaterial,
  TorusGeometry,
  Vector3,
} from 'three';
import { GAME_COLORS } from '../core/palettes';
import { pointOn, type ShipPoint } from '../momentum/points';
import type { FlightPose } from '../momentum/pose';
import holdFrag from './glsl/hold.frag.glsl?raw';
import holdVert from './glsl/hold.vert.glsl?raw';

/**
 * Why a ship that comes through the gate askew flies straight a second later: the gate's light has hold of it. A ring
 * in the gate's colour closes round the ship, square to the way ahead, and four arms of light hold the hull. Inside
 * it the ship is turned until it points through the ring. Then the ring lets go and stays behind.
 */
const TUNING = {
  /** Half its width round the ship, cu, and at the start, when it comes in from the gate. */
  radius: 5.2,
  wide: 15,
  tube: 0.1,
  /** Thickness of an arm where it grips the hull and at the ring. */
  arm: { hull: 0.2, ring: 0.06 },
  /** It has closed after so long, s. */
  close: 0.16,
  /** After it has let go: how long it is seen, s, how far it falls behind, cu, and how much wider it gets. */
  open: 0.35,
  back: 70,
  grow: 0.5,
  light: 3.4,
  /** Lights on the ring, and how fast they run round, 1/s. */
  lights: 4,
  runs: 3.2,
};
const ARMS: readonly ShipPoint[] = ['left', 'right', 'roof', 'belly'];

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const FORTH = new Vector3(0, 0, 1);
const UP = new Vector3(0, 1, 0);

export interface Hold {
  /** Of the ring, in shares of its width round the ship. */
  radius: number;
  power: number;
  /** cu behind the ship. */
  back: number;
  /** The arms are on the hull. */
  isHolding: boolean;
}

/** The ring so long after the gate, when the ship has come round after `turn` seconds. */
export function holdAt(seconds: number, turn: number): Hold {
  const { close, open, wide, radius, back, grow } = TUNING;
  if (seconds < turn) {
    const x = clamp(seconds / close);
    const left = (1 - x) ** 2;
    return { radius: 1 + (wide / radius - 1) * left, power: x, back: 0, isHolding: x >= 1 };
  }
  const x = clamp((seconds - turn) / open);
  return { radius: 1 + grow * x, power: (1 - x) ** 2, back: back * x * x, isHolding: false };
}

const mark = (geometry: BufferGeometry, round: (i: number) => number): BufferGeometry => {
  const { count } = geometry.getAttribute('position');
  const values = Array.from({ length: count }, (_, i) => round(i));
  geometry.setAttribute('aRound', new Float32BufferAttribute(values, 1));
  return geometry;
};

export class GateHold {
  readonly object = new Group();
  private readonly power = { value: 0 };
  private readonly clock = { value: 0 };
  private readonly material: ShaderMaterial;
  private readonly ring: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly arms: Mesh<BufferGeometry, ShaderMaterial>[];
  private readonly grip = new Vector3();
  private readonly rim = new Vector3();

  constructor() {
    const { radius, tube, arm, lights } = TUNING;
    this.material = new ShaderMaterial({
      ...{ name: 'gate-hold', glslVersion: GLSL3 },
      ...{ vertexShader: holdVert, fragmentShader: holdFrag },
      uniforms: { uPower: this.power, uClock: this.clock, uColor: { value: GAME_COLORS.gain } },
      defines: { LIGHTS: lights.toFixed(1) },
      ...{ transparent: true, blending: AdditiveBlending, depthWrite: false },
      premultipliedAlpha: true,
    });
    const torus = new TorusGeometry(radius, tube, 8, 128);
    const uv = torus.getAttribute('uv');
    this.ring = new Mesh(
      mark(torus, (i) => uv.getX(i)),
      this.material,
    );
    // From 0 to 1 along y.
    const rod = mark(
      new CylinderGeometry(arm.ring, arm.hull, 1, 8, 1, true).translate(0, 0.5, 0),
      () => -1,
    );
    this.arms = ARMS.map(() => new Mesh(rod, this.material));
    for (const mesh of [this.ring, ...this.arms]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 55;
      this.object.add(mesh);
    }
    this.object.name = 'gate-hold';
    this.object.visible = false;
  }

  /** `seconds` since the gate, or null for a crossing that did not begin with a flight. */
  update(seconds: number | null, turn: number, pose: FlightPose, course: Vector3): void {
    const { ring, arms, grip, rim } = this;
    const hold = holdAt(seconds ?? Number.POSITIVE_INFINITY, turn);
    this.object.visible = seconds !== null && hold.power > 0;
    if (!this.object.visible) return;
    this.power.value = TUNING.light * hold.power;
    this.clock.value = seconds! * TUNING.runs;
    ring.position.copy(pose.position).addScaledVector(course, -hold.back);
    ring.quaternion.setFromUnitVectors(FORTH, course);
    ring.scale.setScalar(hold.radius);
    arms.forEach((mesh, i) => {
      mesh.visible = hold.isHolding;
      // From the hull straight out to the ring, wherever that side of the ship now is.
      pointOn(pose, ARMS[i]!, grip);
      rim.copy(grip).sub(pose.position);
      rim.addScaledVector(course, -rim.dot(course)).setLength(TUNING.radius).add(pose.position);
      mesh.position.copy(grip);
      rim.sub(grip);
      mesh.scale.set(1, rim.length(), 1);
      mesh.quaternion.setFromUnitVectors(UP, rim.normalize());
    });
  }

  dispose(): void {
    this.ring.geometry.dispose();
    this.arms[0]!.geometry.dispose();
    this.material.dispose();
  }
}
