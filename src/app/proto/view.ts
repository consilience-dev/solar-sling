import type { momentum } from '@/sim';
import type { CameraMode } from './tune';

/** What is drawn by the ship: how much is left of what it burns. */
export interface Gauges {
  /** Fuel, 0 to 1. */
  fuel: number;
  /** Boost charges left. */
  boosts: number;
}

/** What the page asks of a picture of the flight. The real view and the sketch both answer to it. */
export interface FlightView {
  load(leg: momentum.FlightLeg): void;
  /** Draws one frame between two ticks of the model; `frame` is the share of the way from `prev` to `curr`. */
  update(
    prev: Readonly<momentum.FlightState>,
    curr: Readonly<momentum.FlightState>,
    frame: number,
    events: readonly momentum.FlightEvent[],
    gauges: Readonly<Gauges>,
  ): void;
  setCamera(mode: CameraMode): void;
  /** The camera's right and up in leg axes, so that the held direction can follow what is seen. */
  cameraRight(): Readonly<momentum.Dir>;
  cameraUp(): Readonly<momentum.Dir>;
  resize(): void;
}
