import { Color } from 'three';
import { GAME_COLORS } from '../core/palettes';
import { NOSE } from './hud';

/**
 * What the flight says of the way to the next ring: hands off it goes through, a turn at once still makes it, or not
 * even that. Null while it says nothing.
 */
export type Approach = 'line' | 'steer' | 'fast' | null;

const TUNING = {
  /** How fast the rim comes, goes and changes its colour, 1/s. */
  come: 11,
  go: 6,
  change: 14,
  /** "Steer" beats slowly, so that it is told from the others without colour: beats a second, and how dark it gets. */
  beat: { every: 1, dark: 0.35 },
  /** The ring's own light while the ship is aimed through it, and while it is aimed beside it. */
  glow: { through: 1.7, beside: 0.5 },
};

const COLORS = { line: GAME_COLORS.gain, steer: NOSE, fast: GAME_COLORS.loss };

/** The rim of the ring that the course asks for next. */
export class ApproachRim {
  /** Its present colour. */
  readonly color = new Color(1, 1, 1);
  /** How bright it is, and how far it is broken into dashes, both 0 to 1. */
  level = 0;
  dashes = 0;
  /** How far it is a warning or says that the aim is good, 0 to 1: then the lights of the ring and its marker have the colour of the rim as well. */
  private warns = 0;
  /** How bright the ring's own light is at this moment of the beat, 1 when it is steady. */
  beat = 1;
  private beats = 0;
  private phase = 0;
  private wanted: Approach = null;
  /** The ship is aimed through the ring, or beside it, or nothing is known of that. */
  aimed: 'through' | 'beside' | null = null;
  /** How bright the ring's own light is by that. */
  glow = 1;
  private ring: number | null = null;

  set(state: Approach): void {
    this.wanted = state;
  }

  /** `ring` is the lock. The light does not travel from one ring to the next: it begins anew. */
  update(ring: number, dt: number): void {
    const { come, go, change } = TUNING;
    if (ring !== this.ring) {
      this.level = this.beats = 0;
      this.glow = 1;
    }
    this.ring = ring;
    const lit = this.aimed ? TUNING.glow[this.aimed] : 1;
    this.glow += (lit - this.glow) * (1 - Math.exp(-come * dt));
    const { wanted } = this;
    this.phase = (this.phase + dt * TUNING.beat.every) % 1;
    this.beat =
      1 - this.beats * (1 - TUNING.beat.dark) * (0.5 - 0.5 * Math.cos(2 * Math.PI * this.phase));
    if (!wanted) {
      this.level *= Math.exp(-go * dt);
      this.beats *= Math.exp(-go * dt);
      if (this.level < 0.01) this.level = 0;
      return;
    }
    // A rim that was dark has no colour to change from.
    const share = this.level === 0 ? 1 : 1 - Math.exp(-change * dt);
    this.color.lerp(COLORS[wanted], share);
    this.dashes += ((wanted === 'fast' ? 1 : 0) - this.dashes) * share;
    this.warns += ((wanted === 'line' && !this.aimed ? 0 : 1) - this.warns) * share;
    this.beats += ((wanted === 'steer' ? 1 : 0) - this.beats) * share;
    this.level += (1 - this.level) * (1 - Math.exp(-come * dt));
  }

  /** The colour of the ring's lights, which are of colour `own` while nothing is wrong. */
  tint(own: Color, out: Color): Color {
    return out.copy(own).lerp(this.color, this.warns * this.level);
  }

  clear(): void {
    this.wanted = this.ring = null;
    this.level = this.dashes = this.warns = this.beats = 0;
    this.beat = this.glow = 1;
    this.aimed = null;
  }
}
