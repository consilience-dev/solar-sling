import type { Color } from 'three';
import { clamp } from '@/core/dmath';
import { GAME_COLORS } from '@/render/core/palettes';
import { Glyph } from '@/render/transit/overlay/glyphs';
import { RingKind } from '@/render/transit/overlay/rings';
import type { StageFrame } from '@/render/transit/stage';
import { PICKUP_COLOR, STAGE_COLOR } from './colors';
import type { SlingMarks } from './marks';
import type { Cue } from './picture';

const TUNING = {
  pool: 48,
  /** Everything a release does grows with the rapidity it gained, never with the percentage. */
  fullGain: 0.3,
  least: 0.25,
  most: 1.6,
  /** Shake and camera kick at full strength. */
  shake: { release: 0.28, hit: 1 },
  /** A pickup is in its arc after this long, s. The arc's place is in ship radii. */
  absorb: { seconds: 0.2, arc: 2.3, size: 26 },
  streaks: 34,
  reach: 260,
  /** Streaks that rush past the whole picture after a strong release. */
  rush: { from: 0.55, life: 0.75, count: 46 },
  shards: 30,
  calm: 0.45,
};

type Kind =
  'burst' | 'rush' | 'break' | 'sparks' | 'flash' | 'pop' | 'latch' | 'halo' | 'fuel' | 'charge';
interface Effect {
  kind: Kind;
  x: number;
  y: number;
  /** Second point, for the broken line. */
  x2: number;
  y2: number;
  angle: number;
  age: number;
  life: number;
  color: Color;
  /** Size in pixels at 1080 lines. */
  reach: number;
  power: number;
  seed: number;
  follow: boolean;
}

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
const easeOut = (u: number) => 1 - (1 - u) ** 3;

/** How big a release feels, 0..`most`, from the rapidity it gained. */
export function slingStrength(gain: number): number {
  return gain <= 0 ? 0 : clamp(gain / TUNING.fullGain, TUNING.least, TUNING.most);
}

export class SlingEffects {
  private live: Effect[] = [];
  private serial = 0;
  /** Requested by the cues of this frame. */
  shake = 0;
  punch = 0;

  reset(): void {
    this.live = [];
  }

  private spawn(
    kind: Kind,
    x: number,
    y: number,
    color: Color,
    life: number,
    reach: number,
    more: Partial<Effect> = {},
  ): void {
    if (this.live.length >= TUNING.pool) this.live.shift();
    this.serial++;
    this.live.push({
      kind,
      x,
      y,
      x2: x,
      y2: y,
      angle: 0,
      age: 0,
      life,
      color,
      reach,
      power: 1,
      seed: this.serial * 7,
      follow: false,
      ...more,
    });
  }

  handle(cues: readonly Cue[], f: StageFrame, dt: number): void {
    this.shake = 0;
    this.punch = 0;
    for (const e of this.live) e.age += dt;
    this.live = this.live.filter((e) => e.age < e.life);
    const { x, y } = f.ship;
    const S = TUNING.shake;
    for (const c of cues) {
      switch (c.type) {
        case 'grab':
          this.spawn('latch', x, y, STAGE_COLOR.white, 0.35, 90, { follow: true });
          break;
        case 'stage':
          this.spawn('latch', x, y, STAGE_COLOR[c.stage], 0.35, 120, { follow: true });
          break;
        case 'release': {
          const power = slingStrength(c.to - c.from);
          if (power === 0) break;
          const color = c.max && c.inWindow ? STAGE_COLOR.gold : GAME_COLORS.gain;
          const angle = Math.atan2(f.heading.y, f.heading.x);
          const reach = TUNING.reach * (0.4 + 0.6 * power);
          this.spawn('burst', x, y, color, 0.55 + 0.25 * power, reach, { angle, power });
          if (power > TUNING.rush.from) {
            this.spawn('flash', x, y, color, 0.35, 230 * power, { power });
            this.spawn('rush', x, y, color, TUNING.rush.life, 0, { angle, power });
          }
          this.punch = power;
          this.shake += S.release * power;
          break;
        }
        case 'snap': {
          const at = f.bodies[c.body];
          this.spawn('break', x, y, STAGE_COLOR.red, 0.9, 150, {
            x2: at?.x ?? x,
            y2: at?.y ?? y,
          });
          this.spawn('halo', x, y, STAGE_COLOR.red, 0.5, 110, { follow: true });
          break;
        }
        case 'hit':
          this.spawn('sparks', c.x, c.y, GAME_COLORS.hazard, 0.7, 190);
          this.spawn('flash', x, y, GAME_COLORS.loss, 0.5, 330, { follow: true, power: 1.4 });
          this.shake += S.hit;
          break;
        case 'pickup': {
          const small = c.kind === 'fuel';
          this.spawn('pop', c.x, c.y, PICKUP_COLOR[c.kind], 0.45, small ? 50 : 100);
          const { seconds, size } = TUNING.absorb;
          this.spawn(small ? 'fuel' : 'charge', c.x, c.y, PICKUP_COLOR[c.kind], seconds, size);
          break;
        }
        case 'boost':
          this.spawn('halo', x, y, PICKUP_COLOR.boost, 0.45, 150, { follow: true, power: 1.5 });
          break;
        case 'rung':
          this.spawn('halo', x, y, STAGE_COLOR.gold, 1.1, 620, { follow: true, power: 2 });
          break;
        case 'dead':
          this.spawn('sparks', x, y, GAME_COLORS.loss, 1.2, 320, { power: 2 });
          this.spawn('flash', x, y, GAME_COLORS.hazard, 0.9, 420, { power: 2 });
          this.shake += S.hit;
          break;
        default:
      }
    }
  }

  draw(marks: SlingMarks, f: StageFrame, reducedFlashing: boolean): void {
    const calm = reducedFlashing ? TUNING.calm : 1;
    for (const e of this.live) {
      if (e.follow) {
        e.x = f.ship.x;
        e.y = f.ship.y;
      }
      this.drawOne(e, marks, f, calm);
    }
  }

  private drawOne(e: Effect, { rings, glyphs }: SlingMarks, f: StageFrame, calm: number): void {
    const u = clamp(e.age / e.life, 0, 1);
    const out = easeOut(u);
    const fade = (1 - u) ** 1.5 * calm;
    const reach = f.px(e.reach);
    const { color } = e;
    const gain = 1 + e.power * calm;
    const ring = (radius: number, alpha: number, width: number) =>
      rings.ring(RingKind.Glow, e.x, e.y, radius, radius, {
        color,
        alpha,
        gain,
        width: Math.max(1.2, 0.5 * width * f.uiScale),
      });
    const streak = (
      x: number,
      y: number,
      angle: number,
      length: number,
      px: number,
      alpha: number,
    ) => glyphs.glyph(Glyph.Streak, x, y, length / 2, f.px(px), angle, color, alpha, 0, 0, gain);

    switch (e.kind) {
      case 'burst': {
        ring(reach * (0.1 + 0.9 * out), fade, 9);
        const count = Math.round(TUNING.streaks * Math.min(1, 0.3 + 0.7 * e.power));
        for (let i = 0; i < count; i++) {
          const a = hash(e.seed + i);
          const b = hash(e.seed + i + 50);
          const angle = e.angle + (a - 0.5) * 1.2;
          const d = reach * (0.15 + 1.2 * out * (0.3 + b));
          streak(
            e.x + Math.cos(angle) * d,
            e.y + Math.sin(angle) * d,
            angle,
            reach * (0.25 + 0.5 * b),
            2 + 2.5 * a,
            fade,
          );
        }
        break;
      }
      case 'rush': {
        // Speed lines across the whole picture, all running back past the ship.
        const { halfWidth, halfHeight, x, y } = f.view;
        const c = Math.cos(e.angle);
        const s = Math.sin(e.angle);
        const span = Math.hypot(halfWidth, halfHeight);
        const count = Math.round(TUNING.rush.count * Math.min(1, e.power));
        for (let i = 0; i < count; i++) {
          const across = (hash(e.seed + i) * 2 - 1) * span;
          const pace = 1.2 + 1.6 * hash(e.seed + i + 90);
          const along = span * (1 - ((hash(e.seed + i + 40) + u * pace) % 1) * 2);
          const clear = Math.min(1, Math.abs(across) / (0.14 * span));
          streak(
            x + c * along - s * across,
            y + s * along + c * across,
            e.angle,
            span * (0.18 + 0.3 * e.power * (1 - u)),
            2.6,
            0.8 * clear * Math.sin(Math.PI * Math.min(1, u * 1.4 + 0.15)) * calm,
          );
        }
        break;
      }
      case 'break':
        // Pieces of the line along where it was, flung aside and falling apart.
        for (let i = 0; i < TUNING.shards; i++) {
          const t = (i + 0.5) / TUNING.shards;
          const a = hash(e.seed + i) * 2 - 1;
          const b = hash(e.seed + i + 60) * 2 - 1;
          const away = reach * out;
          const x = e.x + (e.x2 - e.x) * t + a * away * 0.7;
          const y = e.y + (e.y2 - e.y) * t + b * away * 0.7 - 0.5 * reach * u * u;
          const along = Math.atan2(e.y2 - e.y, e.x2 - e.x);
          const size = f.px(17) * (1 - 0.6 * u);
          glyphs.glyph(
            Glyph.Diamond,
            x,
            y,
            size,
            size * 0.5,
            along + a * 5 * u,
            color,
            calm * (1 - u * u),
            0,
            0.7,
            1.8,
          );
        }
        break;
      case 'sparks':
        for (let i = 0; i < 26; i++) {
          const angle = hash(e.seed + i) * 2 * Math.PI;
          const speed = 0.3 + 0.7 * hash(e.seed + i + 31);
          const d = reach * out * speed;
          streak(
            e.x + Math.cos(angle) * d,
            e.y + Math.sin(angle) * d,
            angle,
            reach * 0.35 * (1 - u) * speed + f.px(2),
            3,
            fade,
          );
        }
        ring(reach * 0.6 * out, 0.7 * fade, 8);
        break;
      case 'flash':
        glyphs.glyph(Glyph.Glow, e.x, e.y, reach, reach, 0, color, 0.8 * fade);
        ring(reach * 0.4 * (0.3 + 0.7 * out), fade, 8);
        break;
      case 'pop': {
        ring(reach * (0.3 + 0.7 * out), fade, 6);
        for (let i = 0; i < 9; i++) {
          const angle = ((i + hash(e.seed + i) * 0.6) / 9) * 2 * Math.PI;
          const d = reach * out;
          streak(
            e.x + Math.cos(angle) * d,
            e.y + Math.sin(angle) * d,
            angle,
            reach * 0.3 * (1 - u) + f.px(2),
            2.4,
            fade,
          );
        }
        break;
      }
      case 'fuel':
      case 'charge': {
        // Off the board and into its arc beside the ship, wherever the ship has got to.
        const isFuel = e.kind === 'fuel';
        const arc = (isFuel ? -1 : 1) * TUNING.absorb.arc * f.shipRadius;
        const x = e.x + (f.ship.x + arc - e.x) * u * u;
        const y = e.y + (f.ship.y - e.y) * u * u;
        const kind = isFuel ? Glyph.Fuel : Glyph.Boost;
        glyphs.glyph(kind, x, y, reach, reach, 0, color, 1, 0, 0.9, 2);
        break;
      }
      case 'latch':
        ring(reach * (1 - 0.7 * out), fade, 6);
        break;
      default:
        ring(reach * (0.2 + 0.8 * out), fade, 10);
    }
  }
}
