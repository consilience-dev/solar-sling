import { STAGE_HEX } from '../view/colors';
import { barAt, formatPercent, placeOn, RUNG_NAMES, rungsCrossed } from '../view/ladder';
import type { Stage } from '../view/picture';

const TUNING = {
  /** Seconds the solid bar takes to fly after the readout, and a lost promise to fall off. */
  catchUp: 0.45,
  fall: 0.7,
  /** Seconds the number takes to run up after a release or down after a hit. */
  roll: 0.28,
  /** The number jumps up in size with a gain and settles again, 1/s. */
  settle: 5,
  popMs: 1500,
  /** How far beside or above the ship its own news stands, in shares of the screen. */
  beside: { fuel: [-0.09, -0.05], boost: [0.09, -0.05], loss: [0, -0.12] } as Record<
    string,
    [number, number]
  >,
  /** Half the width that such news needs, as a share of the screen. */
  room: { fuel: 0.08, boost: 0.1, loss: 0.17 },
  bannerMs: 2600,
  wreckMs: 1100,
  /** A charge lights up when this much of it has flown in. */
  charged: 0.5,
};

export interface HudState {
  /** The speed the ship has. */
  w: number;
  /** What a release in the window pays now, or null in free flight. */
  promise: number | null;
  stage: Stage | null;
  hull: number;
  maxHull: number;
  /** Rapidities at which this system's three stars are earned. */
  starMarks: readonly number[];
  stars: number;
  showStars: boolean;
  showHull: boolean;
  /** Charges on show, growing while one flies in, and the most there can be. Null before boost arrives. */
  boost: { charges: number; most: number } | null;
  /** Where the ship is, in shares of the screen. */
  ship: { x: number; y: number };
  nextStop: string;
  /** Seconds of the run so far, from the second run on. */
  time: string | null;
}

type Pop = 'gain' | 'max' | 'loss' | 'fuel' | 'boost' | 'small';
/** News of the ship itself, which stays beside it while it flies on. */
type Beside = 'fuel' | 'boost' | 'loss';

const make = <K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  className: string,
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  parent.append(node);
  return node;
};

/** Red is for losses, and for the ring that runs out. What a hold has won stays gold to the end. */
const promiseHex = (stage: Stage): string => STAGE_HEX[stage === 'white' ? 'white' : 'gold'];

const STAR = '★';

/** Everything on the screen that is text. The arcs beside the ship are drawn by the view. */
export class Hud {
  readonly root: HTMLElement;
  readonly speed: HTMLElement;
  readonly ladder: HTMLElement;
  readonly hullBox: HTMLElement;
  readonly boostBox: HTMLElement;
  readonly stop: HTMLElement;
  readonly starBox: HTMLElement;
  readonly number: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly fresh: HTMLElement;
  private readonly ghost: HTMLElement;
  private readonly marks: HTMLElement[];
  private readonly low: HTMLElement;
  private readonly high: HTMLElement;
  private readonly pips: HTMLElement[] = [];
  private readonly charges: HTMLElement[] = [];
  private readonly starIcons: HTMLElement[];
  private readonly stopName: HTMLElement;
  private readonly pops: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly time: HTMLElement;
  private readonly gainText: HTMLElement;
  private readonly promptBox: HTMLElement;
  private readonly promptText: HTMLElement;
  private readonly promptKey: HTMLElement;
  private readonly texts = new Map<HTMLElement, string>();

  /** The number on show, running after the real one. */
  private shown = 0;
  /** Where the solid bar has got to. */
  private filled = 0;
  private rung = -1;
  private bump = 0;
  private ghostAt = 0;
  private falling = 0;
  private live: Array<{
    node: HTMLElement;
    kind: Pop;
    amount: number;
    until: number;
    beside?: Beside;
  }> = [];
  private clock = 0;
  private bannerUntil = 0;

  constructor(mount: HTMLElement) {
    this.root = make(mount, 'div', 'hud');
    this.speed = make(this.root, 'div', 'speed');
    this.number = make(this.speed, 'div', 'number');
    make(this.speed, 'div', 'unit', 'of light speed');
    this.ladder = make(this.root, 'div', 'ladder');
    this.low = make(this.ladder, 'span', 'rung low');
    const bar = make(this.ladder, 'div', 'bar');
    this.fill = make(bar, 'i', 'fill');
    this.fresh = make(bar, 'i', 'fresh');
    this.ghost = make(bar, 'i', 'ghost');
    this.marks = [0, 1, 2].map(() => make(bar, 'b', 'mark', STAR));
    this.high = make(this.ladder, 'span', 'rung high');
    this.hullBox = make(this.root, 'div', 'hull');
    make(this.hullBox, 'span', 'name', 'Hull');
    this.boostBox = make(this.root, 'div', 'hull boosts');
    make(this.boostBox, 'span', 'name', 'Boost');
    this.stop = make(this.root, 'div', 'goal');
    make(this.stop, 'span', 'name', 'Next stop');
    this.stopName = make(this.stop, 'strong', '');
    this.starBox = make(this.stop, 'div', 'stars');
    this.starIcons = [0, 1, 2].map(() => make(this.starBox, 'b', '', STAR));
    this.pops = make(this.root, 'div', 'pops');
    this.banner = make(this.root, 'div', 'banner');
    this.time = make(this.root, 'div', 'time');
    this.gainText = make(this.root, 'div', 'climb');
    this.promptBox = make(this.root, 'div', 'prompt');
    this.promptText = make(this.promptBox, 'span', '');
    this.promptKey = make(this.promptBox, 'kbd', '');
    this.promptBox.hidden = true;
  }

  private text(node: HTMLElement, value: string): void {
    if (this.texts.get(node) === value) return;
    this.texts.set(node, value);
    node.textContent = value;
  }

  /** Jumps to these values without running up to them. */
  reset(w: number): void {
    this.shown = w;
    this.filled = w;
    this.rung = -1;
    this.bump = 0;
    this.falling = 0;
    this.bannerUntil = 0;
    this.banner.className = 'banner';
    for (const p of this.live) p.node.remove();
    this.live = [];
  }

  update(s: HudState, dt: number): void {
    this.clock += dt;
    // The readout is the promise while holding: it climbs with the hold and is paid at the release.
    const goal = s.promise ?? s.w;
    if (s.promise !== null) this.shown = goal;
    else this.shown += (goal - this.shown) * Math.min(1, (dt * 3) / TUNING.roll);
    if (Math.abs(goal - this.shown) < 5e-4) this.shown = goal;
    this.bump = Math.max(0, this.bump - dt * TUNING.settle * Math.max(0.15, this.bump));
    this.text(this.number, formatPercent(this.shown));
    this.number.style.transform = `scale(${(1 + 0.45 * this.bump).toFixed(3)})`;
    this.drawBar(s, dt);
    this.drawHull(s);
    this.hullBox.hidden = !s.showHull;
    this.drawBoost(s);
    this.text(this.stopName, s.nextStop);
    this.time.hidden = s.time === null;
    this.text(this.time, s.time ?? '');
    this.starBox.hidden = !s.showStars;
    this.starIcons.forEach((node, i) => {
      node.className = i < s.stars ? 'on' : '';
    });
    this.live = this.live.filter((p) => {
      if (this.clock < p.until) return true;
      p.node.remove();
      return false;
    });
    for (const p of this.live) if (p.beside) this.place(p.node, p.beside, s.ship);
    if (this.bannerUntil > 0 && this.clock >= this.bannerUntil) {
      this.bannerUntil = 0;
      this.banner.className = 'banner';
    }
  }

  private drawBar(s: HudState, dt: number): void {
    // The bar is on the stretch of the number above it, which runs ahead in a hold and after a hit.
    const bar = barAt(this.shown);
    const rung = rungsCrossed(this.shown);
    if (rung !== this.rung) {
      this.rung = rung;
      // A new stretch of the ladder starts empty. The piece just won flies in.
      this.filled = Math.max(this.filled, bar.from);
      this.text(this.low, bar.fromName);
      this.text(this.high, `Next: ${bar.toName}`);
      this.root.dataset.rung = String(rung);
    }
    const k = Math.min(1, (dt * 3) / TUNING.catchUp);
    this.filled = s.w < this.filled ? s.w : this.filled + (s.w - this.filled) * k;
    if (s.w - this.filled < 1e-3) this.filled = s.w;
    const at = (w: number) => 100 * placeOn(bar, w);
    this.fill.style.width = `${at(this.filled)}%`;
    this.fresh.style.left = `${at(this.filled)}%`;
    this.fresh.style.width = `${at(s.w) - at(this.filled)}%`;
    this.drawGhost(s, dt, at);
    s.starMarks.forEach((w, i) => {
      const mark = this.marks[i];
      if (!mark) return;
      const beyond = w > bar.to;
      mark.hidden = !s.showStars || w < bar.from || beyond;
      mark.style.left = `${at(w)}%`;
      mark.className = `mark${s.w >= w ? ' on' : (s.promise ?? 0) >= w ? ' soon' : ''}`;
    });
  }

  private drawGhost(s: HudState, dt: number, at: (w: number) => number): void {
    const { style } = this.ghost;
    if (s.promise !== null && s.stage) {
      this.falling = 0;
      this.ghostAt = s.promise;
      style.background = promiseHex(s.stage);
      style.transform = '';
      style.opacity = '1';
    } else if (this.falling > 0) {
      this.falling = Math.max(0, this.falling - dt / TUNING.fall);
      const u = 1 - this.falling;
      style.transform = `translateY(${(9 * u * u).toFixed(2)}em) rotate(${(14 * u).toFixed(1)}deg)`;
      style.opacity = String(this.falling);
    } else style.opacity = '0';
    style.left = `${at(s.w)}%`;
    style.width = `${Math.max(0, at(this.ghostAt) - at(s.w))}%`;
  }

  private drawHull({ hull, maxHull }: HudState): void {
    while (this.pips.length < maxHull) this.pips.push(make(this.hullBox, 'i', 'pip'));
    this.pips.forEach((pip, i) => {
      const lost = i >= hull;
      if (lost && !pip.classList.contains('lost')) pip.className = 'pip lost';
      else if (!lost && pip.classList.contains('lost')) pip.className = 'pip';
    });
  }

  private drawBoost({ boost }: HudState): void {
    this.boostBox.hidden = boost === null;
    if (!boost) return;
    while (this.charges.length < boost.most)
      this.charges.push(make(this.boostBox, 'i', 'pip charge'));
    this.charges.forEach((pip, i) => {
      pip.classList.toggle('on', boost.charges >= i + TUNING.charged);
    });
  }

  /** The promise was lost: its piece breaks off the bar. */
  dropGhost(): void {
    this.falling = 1;
  }
  /** `strength` 0..1 and more. */
  jump(strength: number): void {
    this.bump = Math.min(1, strength);
    this.fresh.style.animation = 'none';
    void this.fresh.offsetWidth;
    this.fresh.style.animation = '';
  }
  hit(): void {
    this.speed.classList.remove('hit');
    void this.speed.offsetWidth;
    this.speed.classList.add('hit');
  }

  /** A number or word that rises from a place on the screen, in shares of its size. */
  pop(kind: Pop, text: string, x: number, y: number): void {
    const node = make(this.pops, 'span', `pop ${kind}`, text);
    node.style.left = `${Math.min(0.88, Math.max(0.12, x)) * 100}%`;
    node.style.top = `${Math.min(0.9, Math.max(0.3, y)) * 100}%`;
    this.live.push({ node, kind, amount: 0, until: this.clock + TUNING.popMs / 1000 });
  }

  /** The same beside the ship, and it stays there. */
  popBeside(kind: Beside, text: string, ship: { x: number; y: number }): void {
    // The newest news of a kind takes the place of the last.
    this.live = this.live.filter((p) => {
      if (p.beside === kind) p.node.remove();
      return p.beside !== kind;
    });
    this.pop(kind, text, ship.x, ship.y);
    const last = this.live.at(-1)!;
    last.beside = kind;
    this.place(last.node, kind, ship);
  }

  private place({ style }: HTMLElement, kind: Beside, ship: { x: number; y: number }): void {
    const [dx, dy] = TUNING.beside[kind]!;
    const side = TUNING.room[kind];
    style.left = `${(Math.min(1 - side, Math.max(side, ship.x + dx)) * 100).toFixed(2)}%`;
    style.top = `${(Math.min(0.94, Math.max(0.24, ship.y + dy)) * 100).toFixed(2)}%`;
  }

  /** At most two words under the ship, with the key to press, or null. */
  prompt(p: { text: string; key: string; x: number; y: number } | null): void {
    this.promptBox.hidden = p === null;
    if (!p) return;
    this.text(this.promptText, p.text);
    this.text(this.promptKey, p.key);
    this.promptBox.className = `prompt${p.text === 'LET GO' ? ' now' : ''}`;
    this.promptBox.style.left = `${(p.x * 100).toFixed(2)}%`;
    this.promptBox.style.top = `${(p.y * 100).toFixed(2)}%`;
  }

  /** One word for a wreck, while the same system starts again. */
  wrecked(): void {
    this.banner.replaceChildren();
    make(this.banner, 'strong', '', 'WRECKED');
    void this.banner.offsetWidth;
    this.banner.className = 'banner on short';
    this.bannerUntil = this.clock + TUNING.wreckMs / 1000;
  }

  /** The gain of the hold so far, or null off the line. */
  gain(g: { text: string; stage: Stage; isMax: boolean; x: number; y: number } | null): void {
    const { style } = this.gainText;
    this.gainText.hidden = g === null;
    if (!g) return;
    this.text(this.gainText, g.text);
    this.gainText.className = `climb${g.isMax ? ' full' : ''}`;
    style.color = promiseHex(g.stage);
    style.left = `${(g.x * 100).toFixed(2)}%`;
    style.top = `${(g.y * 100).toFixed(2)}%`;
  }

  /** Pickups in a row add up in one number instead of covering each other. */
  popPickup(kind: 'fuel' | 'boost', amount: number, ship: { x: number; y: number }): void {
    const last = this.live.find((p) => p.kind === kind);
    const sum = amount + (last?.amount ?? 0);
    last?.node.remove();
    this.live = this.live.filter((p) => p !== last);
    this.popBeside(kind, `+${sum} ${kind.toUpperCase()}`, ship);
    this.live.at(-1)!.amount = sum;
  }

  showRung(index: number): void {
    this.banner.replaceChildren();
    make(this.banner, 'strong', '', `${RUNG_NAMES[index] ?? ''} of light speed`);
    const next = RUNG_NAMES[index + 1];
    make(this.banner, 'span', '', next ? `Next: ${next}` : 'Nothing out here is faster.');
    void this.banner.offsetWidth;
    this.banner.className = 'banner on';
    this.bannerUntil = this.clock + TUNING.bannerMs / 1000;
  }
}
