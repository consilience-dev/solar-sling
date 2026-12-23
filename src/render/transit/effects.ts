import { Color } from 'three';
import type { GameEvent, ResourceKind, SlingQuality } from '@/contracts';
import { GAME_COLORS } from '../core/palettes';
import { ICON, type TransitMarks } from './marks';
import { Glyph } from './overlay/glyphs';
import { RingKind } from './overlay/rings';
import type { StageFrame } from './stage';

const TUNING = {
  pool: 40,
  /** Share of the brightness kept when flashing is reduced. */
  calm: 0.45,
  shake: { damage: 0.75, collision: 0.55, boost: 0.18, perfect: 0.12 },
  boostSeconds: 0.4,
  sling: {
    perfect: { life: 0.75, reach: 120, streaks: 22, power: 1.8 },
    good: { life: 0.6, reach: 85, streaks: 14, power: 1.3 },
    ok: { life: 0.45, reach: 55, streaks: 8, power: 0.9 },
    bad: { life: 0.4, reach: 45, streaks: 5, power: 0.8 },
  } satisfies Record<SlingQuality, { life: number; reach: number; streaks: number; power: number }>,
};

const EffectKind = { Sling: 0, Pop: 1, Sparks: 2, Boost: 3, Flash: 4, Latch: 5, Halo: 6 } as const;
type EffectKind = (typeof EffectKind)[keyof typeof EffectKind];

interface Effect {
  kind: EffectKind;
  x: number;
  y: number;
  /** Direction for streaks. */
  angle: number;
  age: number;
  life: number;
  color: Color;
  /** Overall size in pixels at 1080 lines. */
  reach: number;
  count: number;
  power: number;
  icon: Glyph;
  seed: number;
  /** Stays with the ship while it plays. */
  follow: boolean;
}

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
const easeOut = (u: number) => 1 - (1 - u) ** 3;

/** Short-lived answers to game events. A fixed pool, so a busy moment drops the oldest effect. */
export class TransitEffects {
  private readonly pool: Effect[] = Array.from({ length: TUNING.pool }, () => ({
    kind: EffectKind.Pop,
    x: 0,
    y: 0,
    angle: 0,
    age: 1,
    life: 0,
    color: new Color(),
    reach: 0,
    count: 0,
    power: 1,
    icon: Glyph.Dot,
    seed: 0,
    follow: false,
  }));
  private next = 0;
  private serial = 0;
  private boost = 0;
  /** Camera shake requested by the events of this frame. */
  shake = 0;

  get boosting(): boolean {
    return this.boost > 0;
  }

  private spawn(
    kind: EffectKind,
    x: number,
    y: number,
    color: Color,
    life: number,
    reach: number,
    more: Partial<Pick<Effect, 'angle' | 'count' | 'power' | 'icon' | 'follow'>> = {},
  ): void {
    const e = this.pool[this.next]!;
    this.next = (this.next + 1) % this.pool.length;
    e.kind = kind;
    e.x = x;
    e.y = y;
    e.color.copy(color);
    e.age = 0;
    e.life = life;
    e.reach = reach;
    e.angle = more.angle ?? 0;
    e.count = more.count ?? 0;
    e.power = more.power ?? 1;
    e.icon = more.icon ?? Glyph.Dot;
    e.follow = more.follow ?? false;
    e.seed = this.serial++ % 997;
  }

  private pop(kind: ResourceKind, x: number, y: number): void {
    this.spawn(EffectKind.Pop, x, y, GAME_COLORS[kind], 0.5, 46, { icon: ICON[kind], count: 7 });
  }

  /** Ages running effects, then starts new ones, so an event is seen from its first instant. */
  handle(events: readonly GameEvent[], f: StageFrame, dt: number): void {
    this.shake = 0;
    this.boost = Math.max(0, this.boost - dt);
    for (const e of this.pool) e.age += dt;
    const { x, y } = f.ship;
    const heading = Math.atan2(f.heading.y, f.heading.x);
    const S = TUNING.shake;
    for (const e of events) {
      switch (e.type) {
        case 'tetherEngage':
          this.spawn(EffectKind.Latch, x, y, GAME_COLORS.anchor, 0.3, 40, { follow: true });
          break;
        case 'tetherRelease': {
          const s = TUNING.sling[e.quality];
          const color = e.quality === 'bad' ? GAME_COLORS.loss : GAME_COLORS.gain;
          const angle = Math.PI / 2 - e.bearing;
          const { streaks: count, power } = s;
          this.spawn(EffectKind.Sling, x, y, color, s.life, s.reach, { angle, count, power });
          if (e.quality === 'perfect') this.shake += S.perfect;
          break;
        }
        case 'pickup':
          this.pop(e.kind, e.x, e.y);
          break;
        case 'boost':
          this.boost = TUNING.boostSeconds;
          this.shake += S.boost;
          this.spawn(EffectKind.Boost, x, y, GAME_COLORS.boost, 0.55, 70 * e.oberth, {
            angle: heading,
            count: 12,
            power: e.oberth,
          });
          break;
        case 'collision':
          this.shake += S.collision;
          this.spawn(EffectKind.Sparks, e.x, e.y, GAME_COLORS.hazard, 0.6, 95, { count: 18 });
          break;
        case 'damage':
          this.shake += S.damage;
          this.spawn(EffectKind.Flash, x, y, GAME_COLORS.loss, 0.45, 210, { follow: true });
          break;
        case 'bumper':
          this.shake += S.boost;
          this.spawn(EffectKind.Halo, x, y, GAME_COLORS.tetherCore, 0.5, 60, { follow: true });
          break;
        case 'stun':
          this.spawn(EffectKind.Sparks, x, y, GAME_COLORS.anchor, 0.5, 60, { count: 10 });
          break;
        case 'tetherOverheat':
          this.spawn(EffectKind.Halo, x, y, GAME_COLORS.hazard, 0.5, 70, { follow: true });
          break;
        case 'docked':
          this.spawn(EffectKind.Halo, x, y, GAME_COLORS.gain, 1, 160, {});
          break;
        default:
      }
    }
  }

  draw(marks: TransitMarks, f: StageFrame, reducedFlashing: boolean): void {
    const calm = reducedFlashing ? TUNING.calm : 1;
    for (const e of this.pool) {
      if (e.age >= e.life) continue;
      if (e.follow) {
        e.x = f.ship.x;
        e.y = f.ship.y;
      }
      this.drawOne(e, marks, f, calm);
    }
  }

  private drawOne(e: Effect, { rings, glyphs }: TransitMarks, f: StageFrame, calm: number): void {
    const u = e.age / e.life;
    const out = easeOut(u);
    const fade = (1 - u) ** 1.5 * calm;
    const { x, y, color } = e;
    const reach = f.px(e.reach);
    const ring = (radius: number, alpha: number, width: number) =>
      rings.ring(RingKind.Glow, x, y, radius, radius, {
        color,
        alpha,
        gain: 1 + e.power * calm,
        width: Math.max(1.2, 0.5 * width * f.uiScale),
      });
    const streak = (angle: number, from: number, length: number, half: number, alpha: number) => {
      const mid = from + length / 2;
      const px = x + Math.cos(angle) * mid;
      const py = y + Math.sin(angle) * mid;
      glyphs.glyph(
        Glyph.Streak,
        px,
        py,
        length / 2,
        f.px(half),
        angle,
        color,
        alpha,
        0,
        0,
        1 + e.power * calm,
      );
    };
    switch (e.kind) {
      case EffectKind.Sling:
        ring(reach * (0.15 + 0.85 * out), fade, 7);
        // Speed lines fan out behind the ship and stretch along its new course.
        for (let i = 0; i < e.count; i++) {
          const a = hash(e.seed + i);
          const b = hash(e.seed + i + 50);
          const spread = (a - 0.5) * 1.1;
          const from = reach * (0.15 + 1.3 * out * (0.4 + b));
          streak(e.angle + spread, from, reach * (0.25 + 0.5 * b), 1.6 + 1.6 * a, fade);
        }
        break;
      case EffectKind.Pop: {
        ring(reach * (0.35 + 0.65 * out), 0.8 * fade, 4);
        const size = Math.max(1.5, f.px(15)) * (1 + 0.8 * out);
        glyphs.glyph(e.icon, x, y + reach * 0.5 * out, size, size, 0, color, fade, 0, 0.5, 1.3);
        for (let i = 0; i < e.count; i++) {
          const angle = ((i + hash(e.seed + i) * 0.6) / e.count) * 2 * Math.PI;
          streak(angle, reach * 0.9 * out, reach * 0.3 * (1 - u), 2, fade);
        }
        break;
      }
      case EffectKind.Sparks:
        for (let i = 0; i < e.count; i++) {
          const angle = hash(e.seed + i) * 2 * Math.PI;
          const speed = 0.35 + 0.65 * hash(e.seed + i + 31);
          streak(angle, reach * out * speed, reach * 0.35 * (1 - u) * speed, 2.4, fade);
        }
        ring(reach * 0.5 * out, 0.5 * fade, 6);
        break;
      case EffectKind.Boost:
        ring(reach * (0.2 + 0.8 * out), fade, 6);
        for (let i = 0; i < e.count; i++) {
          const spread = (hash(e.seed + i) - 0.5) * 0.7;
          streak(
            e.angle + Math.PI + spread,
            reach * out * hash(e.seed + i + 9),
            reach * 0.6,
            2.2,
            fade,
          );
        }
        break;
      case EffectKind.Flash:
        glyphs.glyph(Glyph.Glow, x, y, reach, reach, 0, color, 0.75 * fade);
        ring(reach * 0.35 * (0.3 + 0.7 * out), fade, 7);
        break;
      case EffectKind.Latch:
        ring(reach * (1 - 0.75 * out), fade, 4);
        break;
      default:
        ring(reach * (0.3 + 0.7 * out), fade, 6);
    }
  }
}
