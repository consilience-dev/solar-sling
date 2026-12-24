import type { Mark, YardMarks } from '@/render/light';
import type { light } from '@/sim';
import { make } from './dom';
import { etaText } from './words';

const TUNING = {
  /** A sign for something out of the picture stands this far in from the edge, share of the picture. */
  edge: 0.06,
  /** The bracket round the next gate is never smaller than this, px across. */
  least: 34,
  /** Bodies that look larger than this need no name, share of the picture's height. */
  large: 0.12,
  /** Bodies farther than this are not named, cu. */
  far: 9000,
  /** Two names stand at least this far apart, px. */
  apart: 90,
};

/** Signs over the picture: the next gate, the way of the ship, its nose, and the names of what lies ahead. */
export class Signs {
  private readonly gate = make('div', { className: 'sign gate' });
  private readonly eta = make('span');
  private readonly way = make('div', { className: 'sign way', title: 'Where you are going' });
  private readonly nose = make('div', { className: 'sign nose', title: 'Your nose' });
  private readonly names: HTMLElement[];

  constructor(
    private readonly host: HTMLElement,
    yard: light.Yard,
  ) {
    this.gate.append(this.eta);
    this.names = yard.bodies.map((b) => make('div', { className: 'sign name' }, b.name));
    host.append(...this.names, this.way, this.nose, this.gate);
  }

  update(marks: YardMarks, pace: number, isFlying: boolean): void {
    const { clientWidth: width, clientHeight: height } = this.host;
    const put = (sign: HTMLElement, x: number, y: number) => {
      sign.style.transform = `translate(${(x * width).toFixed(1)}px, ${(y * height).toFixed(1)}px)`;
    };
    const show = (sign: HTMLElement, isShown: boolean) => {
      sign.hidden = !isShown;
    };
    const { gate } = marks;
    const at = inside(gate);
    show(this.gate, isFlying);
    put(this.gate, at.x, at.y);
    this.gate.classList.toggle('is-out', at.isOut);
    const across = at.isOut ? TUNING.least : Math.max(TUNING.least, 2.3 * gate.radius * height);
    this.gate.style.setProperty('--size', `${across.toFixed(0)}px`);
    const text = etaText(gate.away, pace);
    if (this.eta.textContent !== text) this.eta.textContent = text;

    show(this.way, isFlying && marks.way.isAhead);
    put(this.way, marks.way.x, marks.way.y);
    const nose = inside(marks.nose);
    show(this.nose, isFlying);
    put(this.nose, nose.x, nose.y);
    this.nose.classList.toggle('is-out', nose.isOut);

    // The nearest first: a name that would lie over a nearer one waits until they part.
    const named: { x: number; y: number }[] = [];
    const nearest = marks.bodies
      .map((mark, i) => ({ mark, i }))
      .sort((a, b) => a.mark.away - b.mark.away);
    for (const { mark, i } of nearest) {
      const sign = this.names[i]!;
      const place = { x: mark.x, y: mark.y + mark.radius };
      const isNamed =
        isFlying &&
        mark.isAhead &&
        !inside(mark).isOut &&
        mark.radius < TUNING.large &&
        mark.away < TUNING.far &&
        named.every(
          (n) => Math.hypot((n.x - place.x) * width, (n.y - place.y) * height) > TUNING.apart,
        );
      show(sign, isNamed);
      if (!isNamed) continue;
      named.push(place);
      put(sign, place.x, place.y);
    }
  }
}

/** The place of a mark, or the place at the edge of the picture on the way to it. */
export function inside({ x, y, isAhead }: Pick<Mark, 'x' | 'y' | 'isAhead'>): {
  x: number;
  y: number;
  isOut: boolean;
} {
  const reach = 0.5 - TUNING.edge;
  const [dx, dy] = [x - 0.5, y - 0.5];
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (isAhead && far <= reach) return { x, y, isOut: false };
  // Dead behind, any side is as near as another.
  if (far < 1e-6) return { x: 0.5, y: 0.5 + reach, isOut: true };
  return { x: 0.5 + (dx * reach) / far, y: 0.5 + (dy * reach) / far, isOut: true };
}
