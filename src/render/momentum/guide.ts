import {
  BoxGeometry,
  type BufferGeometry,
  CatmullRomCurve3,
  Color,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { momentum } from '@/sim';
import type { RenderContext } from '../core/types';
import guideFrag from './glsl/guide.frag.glsl?raw';
import guideVert from './glsl/guide.vert.glsl?raw';

/**
 * The line of the ship's computer: a safe way through a system and never the quickest, as a row of faint buoys. Each
 * is an arrow head that rises toward its point, so that it points the way from behind, from above and from the side.
 */
const TUNING = {
  /** From buoy to buoy, cu. */
  every: 80,
  /** They lie so far under the way that the ship is to take, so that a pilot on it sees them one behind the other, cu. */
  under: 26,
  /** The first and the last are so far inside the ends of the line, cu. */
  inset: 60,
  /** Half as wide as a buoy is, cu, and the rest of it in shares of that: it rises and leans on toward its point. */
  size: 15,
  high: 0.5,
  ahead: 0.75,
  bar: 0.12,
  /** The smallest that they are drawn, in shares of the distance. */
  least: 0.011,
  /** They shrink to nothing between these distances from the ship or the eye, cu. */
  room: [12, 60],
  /** They are full up to the first distance from the ship and gone at the second, cu. */
  look: [900, 2200],
  /** Buoys from one running light to the next, and lights a second. */
  run: 7,
  runs: 0.9,
  color: new Color(0.8, 0.6, 1),
  light: { rest: 1.3, beat: 4 },
};

const FORWARD = new Vector3(0, 0, 1);
const float = (x: number): string => x.toFixed(5);
const vec2 = (pair: readonly number[]): string => `vec2(${pair.map(float).join(', ')})`;

/** The places that a course gives for the line, if it has one. */
export const guideOf = (leg: momentum.FlightLeg): readonly momentum.FlightPickup[] =>
  (leg as { guide?: readonly momentum.FlightPickup[] }).guide ?? [];

/** The buoys in world axes: the place of each, and where the way leads from there. */
export function buoysAlong(
  places: readonly momentum.FlightPickup[],
): { at: Vector3; way: Vector3 }[] {
  if (places.length < 2) return [];
  const curve = new CatmullRomCurve3(
    places.map(({ x, y, z }) => new Vector3(x, y, -z)),
    false,
    'centripetal',
  );
  const { every, inset, under } = TUNING;
  const length = curve.getLength() - 2 * inset;
  const steps = Math.max(1, Math.round(length / every));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const share = (inset + (length * i) / steps) / (length + 2 * inset);
    const way = curve.getTangentAt(share);
    const down = new Vector3(0, -1, 0).addScaledVector(way, way.y).normalize();
    return { at: curve.getPointAt(share).addScaledVector(down, under), way };
  });
}

/** Two bars that meet in a point, forward along z and up. */
function arrowHead(): BufferGeometry {
  const { high, ahead, bar } = TUNING;
  const tip = new Vector3(0, high / 2, ahead / 2);
  const bars = [-1, 1].map((side) => {
    const end = new Vector3(side, -high / 2, -ahead / 2);
    const along = tip.clone().sub(end);
    const long = along.length();
    const solid = new BoxGeometry(bar, bar, long + bar).toNonIndexed();
    solid.applyQuaternion(new Quaternion().setFromUnitVectors(FORWARD, along.divideScalar(long)));
    return solid.translate(...tip.clone().add(end).divideScalar(2).toArray());
  });
  return mergeGeometries(bars);
}

export class GuideLine {
  readonly object: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  /** Whether the pilot wants it. */
  isOn = true;
  private readonly ship = { value: new Vector3() };

  constructor(ctx: RenderContext, leg: momentum.FlightLeg) {
    const { size, least, room, look, run, runs, color, light } = TUNING;
    const place: number[] = [];
    const leads: number[] = [];
    buoysAlong(guideOf(leg)).forEach(({ at, way }, i) => {
      place.push(at.x, at.y, at.z, i / run);
      leads.push(way.x, way.y, way.z);
    });
    const head = arrowHead();
    const geometry = new InstancedBufferGeometry();
    for (const key of ['position', 'normal']) geometry.setAttribute(key, head.getAttribute(key));
    geometry.setAttribute('iPlace', new InstancedBufferAttribute(new Float32Array(place), 4));
    geometry.setAttribute('iWay', new InstancedBufferAttribute(new Float32Array(leads), 3));
    geometry.instanceCount = leads.length / 3;
    const material = new ShaderMaterial({
      ...{ name: 'guide-line', glslVersion: GLSL3 },
      ...{ vertexShader: guideVert, fragmentShader: ctx.glsl(guideFrag) },
      uniforms: { uTime: ctx.shared.uTime, uShip: this.ship, uColor: { value: color } },
      defines: {
        ...{ SIZE: float(size), LEAST: float(least) },
        ...{ ROOM: vec2(room), LOOK: vec2(look), RUNS: float(runs) },
        ...{ REST: float(light.rest), BEAT: float(light.beat) },
      },
    });
    this.object = new Mesh(geometry, material);
    this.object.name = 'guide-line';
    this.object.frustumCulled = false;
    this.object.visible = geometry.instanceCount > 0;
  }

  update(ship: Vector3): void {
    this.ship.value.copy(ship);
    this.object.visible = this.isOn && this.object.geometry.instanceCount > 0;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
