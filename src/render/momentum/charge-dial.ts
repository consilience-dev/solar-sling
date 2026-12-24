import { Color, type PerspectiveCamera, Vector3 } from 'three';
import type { momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import type { Marks } from '../cruise/marks';
import type { Labels } from './labels';
import { isLight } from './rings';

const TUNING = {
  /** The ring round the ship that fills with the charge, cu and px. */
  radius: 5.6,
  widthPx: 11,
  track: 0.3,
  /** It comes up as the light grows from the first to the second, in shares of a full charge a second. */
  light: [0.03, 0.08],
  /** From this charge on it stays, also in the dark: who leaves with the gate shut has to see it. */
  stays: 0.5,
  /** The words stand to the right of the ring, so far out and up in shares of its radius, and so large. */
  words: { out: 1.4, up: 0.62, scale: 2.4 },
  /** As the gate opens a second ring runs outward to so many times the size, and the words stand, s. */
  open: { seconds: 0.9, grows: 7, widthPx: 14, rings: 3, apart: 0.16, words: 1.8, scale: 2.4 },
  /** A second of light that saves less than this on the crossing is not worth a word, s. */
  worth: 0.1,
  /** One that saves more than itself is the thing to say from the moment the gate opens, s. */
  stay: 1,
} as const;

const COLORS = { shut: '#ff8a5c', open: '#a6ffca', saves: '#ffe96b' };
const FILLS = new Color('#ff7a1f');

type Charging = Pick<momentum.FlightState, 'charge' | 'light'>;
type Flying = Charging & Pick<momentum.FlightState, 'outcome'>;

/** The full part of the ring begins at the top and grows as a clock's hand goes. A dash is drawn round its middle. */
const turnOf = (fill: number): number => -Math.PI * (0.5 + fill);

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** How plainly the ring stands round the ship, 0 to 1. */
export function dialShown({ charge, light }: Readonly<Charging>): number {
  if (charge >= 1) return 0;
  const [from, to] = TUNING.light;
  return charge >= TUNING.stays ? 1 : clamp01((light - from) / (to - from));
}

/**
 * The words beside it: how full the charge is, then what one more second here saves. Where that is less than a second,
 * the pilot had better go, and first reads that the gate is open.
 */
export function dialWords(
  s: Readonly<Charging>,
  openFor: number,
  saves: number | null,
): { text: string; color: string } | null {
  // Never more than there is: 99.9% is not yet a gate.
  if (s.charge < 1)
    return dialShown(s) > 0
      ? { text: `${Math.floor(100 * s.charge + 1e-9)}%`, color: COLORS.shut }
      : null;
  const isGain = saves !== null && saves > TUNING.stay;
  if (openFor < TUNING.open.words && !isGain) return { text: 'GATE OPEN', color: COLORS.open };
  if (saves === null || saves < TUNING.worth) return null;
  return { text: `+1 S HERE: −${saves.toFixed(1)} S`, color: COLORS.saves };
}

/** The charge of the ship where the pilot looks: round the ship itself. */
export class ChargeDial {
  /** Seconds of the crossing that one more second in this light saves, or null in the dark or while the gate is shut. */
  saves: number | null = null;
  private openFor = Number.POSITIVE_INFINITY;
  private was = Number.POSITIVE_INFINITY;
  private readonly at = new Vector3();
  private readonly aside = new Vector3();

  reset(): void {
    this.openFor = this.was = Number.POSITIVE_INFINITY;
  }

  draw(
    leg: Pick<momentum.FlightLeg, 'gates'>,
    s: Readonly<Flying>,
    ship: Vector3,
    camera: PerspectiveCamera,
    dt: number,
    marks: Marks,
    labels: Labels,
  ): void {
    // Once the flight has ended the result says it all.
    if (s.outcome !== null || !leg.gates.some(isLight)) return;
    this.openFor = this.was < 1 && s.charge >= 1 ? 0 : this.openFor + dt;
    this.was = s.charge;
    const { radius, widthPx, track, words, open } = TUNING;
    const { x, y, z } = ship;
    const shown = dialShown(s);
    if (shown > 0) {
      marks.hoop(x, y, z, radius, FILLS, 1, track * shown, {
        widthPx: widthPx / 3,
        billboard: true,
      });
      const { charge: fill } = s;
      marks.hoop(x, y, z, radius, FILLS, 2.2, shown, {
        widthPx,
        dashes: 1,
        fill,
        turn: turnOf(fill),
        billboard: true,
      });
    }
    for (let i = 0; i < open.rings; i++) {
      const k = (this.openFor - i * open.apart) / open.seconds;
      if (k < 0 || k >= 1) continue;
      const size = radius * (1 + (open.grows - 1) * (1 - (1 - k) ** 2));
      const style = { widthPx: open.widthPx * (1 - 0.7 * k), billboard: true };
      marks.hoop(x, y, z, size, GAME_COLORS.gain, 5 * (1 - k) + 1, 1 - k, style);
    }
    const says = dialWords(s, this.openFor, this.saves);
    if (!says) return;
    const { at, aside } = this;
    at.copy(ship).addScaledVector(
      aside.setFromMatrixColumn(camera.matrixWorld, 0),
      radius * words.out,
    );
    at.addScaledVector(aside.setFromMatrixColumn(camera.matrixWorld, 1), radius * words.up);
    const spread = Math.tan((camera.fov * Math.PI) / 360);
    const scale = s.charge >= 1 && this.openFor < open.words ? open.scale : words.scale;
    labels.add(says.text, says.color, at.x, at.y, at.z, spread, s.charge < 1 ? shown : 1, scale);
  }
}
