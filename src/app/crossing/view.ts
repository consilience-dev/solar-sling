/** What a picture of a crossing is told on every frame: plain values, so that it needs nothing of the sums. */
export interface CrossingMoment {
  /** s on the ship's clock since the drive lit, and in the whole crossing, each burn and the coast. */
  seconds: number;
  total: number;
  burn: number;
  coast: number;
  level: number;
  /** Light-years left, exact down to the last kilometre. */
  leftLy: number;
}

export interface CrossingPicture {
  /** The next frame starts a crossing. */
  restart(): void;
  /** Draws one frame. `look` is the camera stick, right and pulled back positive, -1 to 1. */
  update(moment: Readonly<CrossingMoment>, look: readonly [number, number], dt: number): void;
  resize(): void;
}
