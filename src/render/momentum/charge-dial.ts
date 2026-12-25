import { Color, type PerspectiveCamera, Vector3 } from 'three';
import { map, type momentum } from '@/sim';
import { GAME_COLORS } from '../core/palettes';
import type { Marks } from '../cruise/marks';
import type { Labels } from './labels';
import { isLight } from './rings';

const TUNING = {
  /** The ring round the ship that fills with the charge, cu and px. */
  radius: 5.6,
  widthPx: 11,
  track: 0.3,
  /** It comes up as the light grows from the first to the second, in charge a second. */
  light: [0.03, 0.08],
  /** From this share of what the gate asks for on it stays, also in the dark: who leaves with the gate shut has to see it. */
  stays: 0.5,
  /**
   * While a star holds the ship, what comes in and what goes out: as much of the ring as so many seconds bring. The words
   * for it are rounded to so many hundredths a second, and stand so far down from the charge.
   */
  flow: { seconds: 0.6, round: 5, gain: 2.6, widthPx: 13, down: 0.52, apart: 0.4, scale: 1.7 },
  /**
   * The speed that a ship truly loses in a hold that costs speed: a bite back from the end of the charge, a turn for so
   * many cu/s². Less than `least` is no news: the engine makes up for what the hold takes.
   */
  speed: { turn: 480, least: 20, round: 5, aside: 0.3 },
  /** The words stand to the right of the ring, so far out and up in shares of its radius, and so large. */
  words: { out: 1.4, up: 0.62, scale: 2.4 },
  /** As the gate opens a second ring runs outward to so many times the size, and the words stand, s. */
  open: { seconds: 0.9, grows: 7, widthPx: 14, rings: 3, apart: 0.16, words: 1.8, scale: 2.4 },
} as const;

const COLORS = {
  caps: '#dfa8ff',
  shut: '#ff8a5c',
  open: '#a6ffca',
  gives: '#fff0a0',
  takes: '#ff5d7a',
};
const FILLS = new Color('#ff7a1f');
const GIVES = new Color('#fff0a0');
const TAKES = new Color('#ff1f4b');

/** `asks` is what the gate asks for, 1 if it is not said. */
type Charging = Pick<momentum.FlightState, 'charge' | 'light'> & { asks?: number };
type Flying = Charging & { asks?: number } & Pick<momentum.FlightState, 'outcome' | 'hold'>;
type Placed = Pick<momentum.FlightState, 'x' | 'y' | 'z'>;

/** The full part of the ring begins at the top and grows as a clock's hand goes. A dash is drawn round its middle. */
const turnOf = (fill: number, from = 0): number => -Math.PI * (0.5 + 2 * from + fill);

/** How full the ring is. Once the gate is open it fills anew, once for each time what the gate asks for. */
const headOf = (charge: number, asks: number): number =>
  charge >= asks ? (charge / asks) % 1 : charge / asks;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** A piece of the ring, in turns from the top. */
export interface Piece {
  from: number;
  fill: number;
}

/**
 * What a hold gives or takes in all, on the ring, in one colour at a time: where it pays, that runs on ahead of the charge,
 * and where it costs, it bites into the end of it. In balance there is nothing.
 */
export function flowOf({
  charge,
  light,
  hold,
  asks = 1,
}: Readonly<Omit<Flying, 'outcome'>>): { pays: boolean; piece: Piece } | null {
  if (!hold) return null;
  const { seconds } = TUNING.flow;
  const head = headOf(charge, asks);
  const net = ((light - hold.cost) * seconds) / asks;
  // The ring ends at a full charge, and begins at none.
  const end = clamp01(head + net);
  return { pays: net >= 0, piece: { from: Math.min(head, end), fill: Math.abs(end - head) } };
}

/** The same in words, rounded, so that they can be read: in hundredths a second where a gate asks for 1, or else in tenths. */
export function flowWords(
  { light, hold, asks = 1 }: Readonly<Pick<Flying, 'light' | 'hold' | 'asks'>>,
  losing = 0,
): {
  gives: string;
  takes: string | null;
  slows: string | null;
  net: string;
  color: string;
} | null {
  if (!hold) return null;
  const round = asks === 1 ? TUNING.flow.round : 10;
  const near = (rate: number) => round * Math.round((100 * rate) / round);
  const said = (much: number) => (asks === 1 ? `${much}` : (much / 100).toFixed(1));
  const { round: step } = TUNING.speed;
  const slows = step * Math.round(lossOf(hold, losing) / step);
  const net = near(light - hold.cost);
  const sign = net > 0 ? '+' : net < 0 ? '-' : '';
  return {
    gives: `+${said(near(light))}`,
    takes: near(hold.cost) > 0 ? `-${said(near(hold.cost))}` : null,
    slows: slows > 0 ? `-${slows} SPEED` : null,
    net: `${sign}${said(Math.abs(net))} A SECOND`,
    color: net < 0 ? COLORS.takes : COLORS.gives,
  };
}

/** The same with what gives it, beside a star that is fed: its glowing rings, or behind its limb the star alone. */
export function givenBy(
  gives: string,
  star: map.Whirlpool | undefined,
  ship: Readonly<Placed>,
): { gives: string; color: string } {
  if (!star) return { gives, color: COLORS.gives };
  const isLit = map.capLightAt(star, ship) > 0;
  return {
    gives: `${gives} ${isLit ? 'RINGS' : 'STAR'}`,
    color: isLit ? COLORS.caps : COLORS.gives,
  };
}

/** What a ship loses of its speed in a hold that costs speed, cu/s², when the engine does not make up for that. */
const lossOf = (hold: Flying['hold'], losing: number): number =>
  hold?.slows !== undefined && losing >= TUNING.speed.least ? losing : 0;

/** The same as a bite back from the end of the charge, which is as long as there is charge. */
export function slowed(
  { charge, hold, asks = 1 }: Readonly<Pick<Flying, 'charge' | 'hold' | 'asks'>>,
  losing: number,
): Piece {
  const head = headOf(charge, asks);
  const fill = Math.min(head, lossOf(hold, losing) / TUNING.speed.turn);
  return { from: head - fill, fill };
}

/** How plainly the ring stands round the ship, 0 to 1. */
export function dialShown({ charge, light, asks = 1 }: Readonly<Charging>): number {
  if (charge >= asks) return 0;
  const [from, to] = TUNING.light;
  return charge / asks >= TUNING.stays ? 1 : clamp01((light - from) / (to - from));
}

/** The words beside it: how full the charge is, and for a moment that the gate is open. */
export function dialWords(
  s: Readonly<Charging>,
  openFor: number,
): { text: string; color: string } | null {
  // Never more than there is: 99.9% is not yet a gate.
  const { asks = 1 } = s;
  if (s.charge < asks) {
    const text =
      asks === 1
        ? `${Math.floor(100 * s.charge + 1e-9)}%`
        : `${(Math.floor(10 * s.charge + 1e-9) / 10).toFixed(1)} OF ${asks.toFixed(1)}`;
    return dialShown(s) > 0 ? { text, color: COLORS.shut } : null;
  }
  return openFor < TUNING.open.words ? { text: 'GATE OPEN', color: COLORS.open } : null;
}

/** The charge of the ship where the pilot looks: round the ship itself. */
export class ChargeDial {
  /** How fast the ship loses speed, cu/s². */
  losing = 0;
  private openFor = Number.POSITIVE_INFINITY;
  private was = Number.POSITIVE_INFINITY;
  private readonly at = new Vector3();
  private readonly aside = new Vector3();
  private readonly up = new Vector3();

  reset(): void {
    this.openFor = this.was = Number.POSITIVE_INFINITY;
  }

  draw(
    leg: Pick<momentum.FlightLeg, 'gates' | 'whirlpool' | 'destination'>,
    flying: Readonly<Flying & Placed>,
    ship: Vector3,
    camera: PerspectiveCamera,
    dt: number,
    marks: Marks,
    labels: Labels,
  ): void {
    // Once the flight has ended the result says it all.
    if (flying.outcome !== null || !leg.gates.some(isLight)) return;
    const asks = map.asksOf(leg);
    const s = { ...flying, asks };
    this.openFor = this.was < asks && s.charge >= asks ? 0 : this.openFor + dt;
    this.was = s.charge;
    const { radius, widthPx, track, words, open } = TUNING;
    const { x, y, z } = ship;
    const flow = flowOf(s);
    // While it is held it stands there also for a second charge and more.
    const shown = flow ? 1 : dialShown(s);
    if (shown > 0) {
      marks.hoop(x, y, z, radius, FILLS, 1, track * shown, {
        widthPx: widthPx / 3,
        billboard: true,
      });
      const isOpen = s.charge >= asks;
      const fill = headOf(s.charge, asks);
      marks.hoop(x, y, z, radius, isOpen ? GAME_COLORS.gain : FILLS, 2.2, shown, {
        widthPx,
        dashes: 1,
        fill,
        turn: turnOf(fill),
        billboard: true,
      });
    }
    if (flow) {
      const { gain, widthPx: wide } = TUNING.flow;
      const piece = ({ from, fill }: Piece, color: Color): void => {
        if (fill < 0.002) return;
        const style = { widthPx: wide, dashes: 1, fill, turn: turnOf(fill, from), billboard: true };
        marks.hoop(x, y, z, radius, color, gain, 1, style);
      };
      piece(flow.piece, flow.pays ? GIVES : TAKES);
      piece(slowed(s, this.losing), TAKES);
    }
    for (let i = 0; i < open.rings; i++) {
      const k = (this.openFor - i * open.apart) / open.seconds;
      if (k < 0 || k >= 1) continue;
      const size = radius * (1 + (open.grows - 1) * (1 - (1 - k) ** 2));
      const style = { widthPx: open.widthPx * (1 - 0.7 * k), billboard: true };
      marks.hoop(x, y, z, size, GAME_COLORS.gain, 5 * (1 - k) + 1, 1 - k, style);
    }
    const says = dialWords(s, this.openFor);
    const rates = flowWords(s, this.losing);
    if (!says && !rates) return;
    const { at, aside, up } = this;
    aside.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    at.copy(ship)
      .addScaledVector(aside, radius * words.out)
      .addScaledVector(up, radius * words.up);
    const spread = Math.tan((camera.fov * Math.PI) / 360);
    const scale = s.charge >= asks && this.openFor < open.words ? open.scale : words.scale;
    if (says)
      labels.add(
        says.text,
        says.color,
        at.x,
        at.y,
        at.z,
        spread,
        s.charge < asks ? shown : 1,
        scale,
      );
    if (!rates) return;
    const { down, apart, scale: small } = TUNING.flow;
    at.addScaledVector(up, -radius * down);
    const { gives, color } = givenBy(rates.gives, leg.whirlpool, s);
    // Words are drawn round their middle, and the longer ones would lie on the ring.
    const isLong = leg.whirlpool !== undefined;
    if (isLong) at.addScaledVector(aside, radius * TUNING.speed.aside);
    labels.add(gives, color, at.x, at.y, at.z, spread, 1, small);
    if (isLong) at.addScaledVector(aside, -radius * TUNING.speed.aside);
    for (const words of [rates.takes, rates.slows]) {
      if (!words) continue;
      at.addScaledVector(up, -radius * apart);
      if (words === rates.slows) at.addScaledVector(aside, radius * TUNING.speed.aside);
      labels.add(words, COLORS.takes, at.x, at.y, at.z, spread, 1, small);
    }
  }
}
