import { Color, type PerspectiveCamera, type Texture, Vector3 } from 'three';
import type { momentum } from '@/sim';
import type { Gate } from '../celestial/gate';
import type { RenderContext } from '../core/types';
import type { ApproachRim } from './approach';
import type { CourseBody } from './leaving';
import { DESTINATION, placeOf } from './rings';

const FORTH = new Vector3(0, 0, 1);

/** Whether the last gate of a course is one out of a system, which has blades. */
export const hasGate = (leg: momentum.FlightLeg): boolean =>
  (leg.destination as { isShut?: boolean }).isShut === true;

/** A gate of the new look at the end of a course. It stays when the ship leaves, and falls behind. */
export class NewGate implements CourseBody {
  readonly object: Gate['object'];
  private readonly place = new Vector3();
  private open = 0;
  private charge = 0;
  private mirror: Texture | null = null;
  private readonly said = { color: new Color(1, 1, 1), level: 0 };

  constructor(
    private readonly ctx: RenderContext,
    private readonly gate: Gate,
  ) {
    this.object = gate.object;
    this.object.visible = false;
  }

  load(leg: momentum.FlightLeg): void {
    const normal = new Vector3();
    placeOf(leg.destination, this.place, normal);
    this.object.position.copy(this.place);
    this.object.quaternion.setFromUnitVectors(FORTH, normal);
    this.object.scale.setScalar(leg.destination.radius);
    this.object.visible = hasGate(leg);
  }

  /** What the flight knows of it. `lock` is the ring that the flight speaks of. */
  tell(
    { open, charge }: { open: number; charge: number },
    lock: number,
    { color, level, beat }: ApproachRim,
    mirror: Texture | null,
  ): void {
    Object.assign(this, { open, charge, mirror });
    this.said.color.copy(color);
    this.said.level = lock === DESTINATION ? level * beat : 0;
  }

  update(camera: PerspectiveCamera, time: number): void {
    if (!this.object.visible) return;
    const { open, charge, said } = this;
    const pixel =
      (2 * Math.tan((camera.fov * Math.PI) / 360)) / this.ctx.shared.uResolution.value.y;
    this.gate.update({ open, charge, time, said }, camera, pixel, this.mirror);
  }

  leave(back: Vector3 | null, beta = 0, beam = 1): void {
    this.object.position.copy(this.place);
    if (back) this.object.position.add(back);
    this.gate.move(beta, beam);
  }

  dispose(): void {
    this.gate.dispose();
  }
}
