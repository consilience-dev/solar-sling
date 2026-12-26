import type { momentum } from '@/sim';

const TUNING = {
  /** Past the plane of the gate and outside it, within so many of its radii, a ship has missed it. */
  near: 3.5,
  /** First what happened, for so long, s. Then what to do, for as long at least and until so many radii away. */
  reads: 3,
  away: 4,
  /** A second in the light that saves less than this on the crossing is not worth its time, s. */
  worth: 0.1,
};

const MISSED = 'Missed the gate. The gas beyond it pushes you back.';
const SHUT = 'The gate is shut: it wants more light. Round the star once more.';
const AGAIN = 'Come round and fly through the middle.';
const ENOUGH = 'You have all the charge that helps. Follow the arrows to the gate.';

type Ship = Pick<momentum.Flight, 'x' | 'y' | 'z' | 'leg'>;

/** What a pilot is told who flies past the open gate or comes to a shut one, or goes on charging when it no longer helps. */
export class Hints {
  /** How far the ship was past the plane of the gate, cu. */
  private was: number | null = null;
  /** The ship came to the gate while that was shut, so long ago, s. */
  private shutFor: number | null = null;
  /** Since the gate was missed, s. */
  private missedFor: number | null = null;

  reset(): void {
    this.was = this.missedFor = this.shutFor = null;
  }

  /** `saves` is what a second in this light takes off the crossing, s, or null in the dark or while the gate is shut. */
  see(ship: Ship, isOpen: boolean, saves: number | null, dt: number): string | null {
    this.watchGate(ship, isOpen, dt);
    if (this.shutFor !== null) return SHUT;
    if (this.missedFor !== null) return this.missedFor < TUNING.reads ? MISSED : AGAIN;
    return isOpen && saves !== null && saves < TUNING.worth ? ENOUGH : null;
  }

  private watchGate({ x, y, z, leg }: Ship, isOpen: boolean, dt: number): void {
    const { normal, radius, ...gate } = leg.destination;
    if (!normal) {
      this.reset();
      return;
    }
    const [ax, ay, az] = [x - gate.x, y - gate.y, z - gate.z];
    const past = ax * normal[0] + ay * normal[1] + az * normal[2];
    const away = Math.hypot(ax, ay, az);
    if (this.shutFor !== null) this.shutFor += dt;
    if (isOpen || (this.shutFor ?? 0) > TUNING.reads) this.shutFor = null;
    if (this.missedFor !== null) {
      this.missedFor += dt;
      if (this.missedFor > 2 * TUNING.reads && away > TUNING.away * radius) this.missedFor = null;
    }
    const hasPassed = this.was !== null && this.was < 0 && past >= 0;
    const isBeside = away > radius && away < TUNING.near * radius;
    // Rocking to and fro beside the ring is one miss.
    if (isOpen && this.missedFor === null && hasPassed && isBeside) this.missedFor = 0;
    if (!isOpen && this.shutFor === null && hasPassed && away < TUNING.near * radius)
      this.shutFor = 0;
    this.was = past;
  }
}
