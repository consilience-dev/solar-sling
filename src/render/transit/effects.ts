import { Color } from 'three';
import type { GameEvent, ResourceKind, SlingQuality } from '@/contracts';
import { clamp, smoothstep } from '@/core/dmath';
import { GAME_COLORS } from '../core/palettes';
import { braking, formatGain, ICON, type TransitMarks } from './marks';
import { Glyph } from './overlay/glyphs';
import { RingKind } from './overlay/rings';
import type { SpinPower } from './power';
import type { StageFrame } from './stage';

const TUNING = {
  pool: 40,
  /** Share of the brightness kept when flashing is reduced. */
  calm: 0.45,
  shake: { damage: 0.75, collision: 0.55, boost: 0.18, perfect: 0.12 },
  boostSeconds: 0.4,
  /** A release of this much rapidity plays at full strength. Bigger ones grow on up to `most`. */
  fullGain: 0.3,
  /** The best release a slow body offers plays like this gain or more, once it gives at least `worth`. */
  bestGain: 0.27,
  worth: 0.08,
  least: 0.55,
  most: 2,
  flash: { from: 0.75, life: 0.35, reach: 150 },
  /** Camera shake per unit of strength beyond the least, and a chain's counter. */
  kick: 0.32,
  /** A lost wind-up of at least `least` breaks into its digits and `shards` splinters. */
  shatter: { least: 0.02, life: 1.1, reach: 150, shards: 22, fall: 0.6, spin: 5 },
  /** `clear`: how far above the pickup it starts, in ship radii, so it never covers the ship. */
  count: { life: 0.9, clear: 3, rise: 44, size: 30, grow: 5, most: 8 },
  sling: {
    perfect: { life: 0.75, reach: 120, streaks: 22, power: 1.8 },
    good: { life: 0.6, reach: 85, streaks: 14, power: 1.3 },
    ok: { life: 0.45, reach: 55, streaks: 8, power: 0.9 },
    bad: { life: 0.4, reach: 45, streaks: 5, power: 0.8 },
  } satisfies Record<SlingQuality, { life: number; reach: number; streaks: number; power: number }>,
};

const EffectKind = {
  Sling: 0,
  Pop: 1,
  Sparks: 2,
  Boost: 3,
  Flash: 4,
  Latch: 5,
  Halo: 6,
  Count: 7,
  Shatter: 8,
} as const;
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

const COUNT = new Color('#ffd447');
const shade = new Color();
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

  /** `wound` is the wind-up number as last drawn: the place and size it breaks apart at. */
  constructor(private readonly wound: TransitMarks['wound']) {}

  private serial = 0;
  private boost = 0;
  /** Camera shake requested by the events of this frame. */
  shake = 0;
  /** How hard this frame's release throws the camera back, 0..1. */
  punch = 0;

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
  handle(events: readonly GameEvent[], f: StageFrame, power: SpinPower, dt: number): void {
    this.shake = 0;
    this.punch = 0;
    this.boost = Math.max(0, this.boost - dt);
    for (const e of this.pool) e.age += dt;
    const { x, y } = f.ship;
    const heading = Math.atan2(f.heading.y, f.heading.x);
    const S = TUNING.shake;
    let overheated = false;
    for (const e of events) {
      switch (e.type) {
        case 'tetherEngage':
          this.spawn(EffectKind.Latch, x, y, GAME_COLORS.anchor, 0.3, 40, { follow: true });
          break;
        case 'tetherRelease': {
          // `gain` is what the player wants here: speed, or the loss of it when braking.
          const slowing = braking(f);
          const gain = slowing ? -e.dw : e.dw;
          const quality = slowing ? (gain > 0 ? 'good' : 'bad') : e.quality;
          const s = TUNING.sling[quality];
          const color = quality === 'bad' ? GAME_COLORS.loss : GAME_COLORS.gain;
          const lost = this.wound;
          // A stun or a bump also forces a release, but only a bad one or an overheated line loses the wind-up.
          if (
            (e.quality === 'bad' || overheated) &&
            lost.value >= TUNING.shatter.least &&
            !slowing
          ) {
            const { life, reach } = TUNING.shatter;
            this.spawn(EffectKind.Shatter, lost.x, lost.y, COUNT, life, reach, {
              power: lost.value,
              angle: lost.height / f.px(1),
            });
          }
          const angle = Math.PI / 2 - e.bearing;
          const share = power.best > 0 ? clamp(gain / power.best, 0, 1) : 0;
          const felt = Math.max(gain, share * TUNING.bestGain * smoothstep(0, TUNING.worth, gain));
          const strength = clamp(felt / TUNING.fullGain, TUNING.least, TUNING.most);
          this.spawn(EffectKind.Sling, x, y, color, s.life, s.reach * strength, {
            angle,
            count: Math.round(s.streaks * strength),
            power: s.power * strength,
          });
          const F = TUNING.flash;
          if (strength > F.from) {
            this.spawn(EffectKind.Flash, x, y, color, F.life, F.reach * strength, {
              power: strength,
            });
          }
          this.shake += TUNING.kick * (strength - TUNING.least);
          this.punch = gain > 0 ? strength / TUNING.most : 0;
          if (quality === 'perfect') this.shake += S.perfect;
          break;
        }
        case 'pickup':
          this.pop(e.kind, e.x, e.y);
          {
            const combo = e.combo ?? power.combo;
            const { life, rise } = TUNING.count;
            // Only the newest count stays, or a fast sweep buries the ship in them.
            for (const old of this.pool) if (old.kind === EffectKind.Count) old.age = old.life;
            if (combo > 1)
              this.spawn(EffectKind.Count, e.x, e.y, COUNT, life, rise, { count: combo });
          }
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
          overheated = true;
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
      case EffectKind.Count: {
        const { size, grow, most } = TUNING.count;
        const height = f.px(size + grow * Math.min(e.count, most)) * (1 + 0.5 * (1 - out));
        glyphs.text(
          `×${e.count}`,
          x,
          y + f.shipRadius * TUNING.count.clear + reach * out,
          height,
          color,
          1 - u ** 3,
        );
        break;
      }
      case EffectKind.Shatter: {
        const T = TUNING.shatter;
        const text = formatGain(e.power);
        const height = f.px(e.angle);
        const drop = reach * T.fall * u * u;
        // Every digit flies its own way, turning, while red takes over from the gold.
        const hue = shade.copy(color).lerp(GAME_COLORS.loss, Math.min(1, 2.5 * u));
        [...text].forEach((ch, i) => {
          const side = (i - (text.length - 1) / 2) * 0.62 * height;
          const a = hash(e.seed + i) - 0.5;
          glyphs.digit(
            ch,
            x + side * (1 + 1.6 * out) + a * reach * 0.5 * out,
            y + (0.35 + a) * reach * 0.5 * out - drop,
            height * (1.25 - 0.4 * u),
            a * T.spin * u,
            hue,
            Math.max(calm, 0.8) * (1 - u ** 2),
          );
        });
        glyphs.glyph(Glyph.Glow, x, y, reach, reach, 0, GAME_COLORS.loss, 0.6 * fade);
        for (let i = 0; i < T.shards; i++) {
          const angle = hash(e.seed + i + 70) * 2 * Math.PI;
          const speed = 0.4 + 0.6 * hash(e.seed + i + 90);
          const at = reach * out * speed;
          glyphs.glyph(
            Glyph.Diamond,
            x + Math.cos(angle) * at,
            y + Math.sin(angle) * at - drop,
            f.px(9),
            f.px(8) * (1 - u),
            angle,
            i % 3 ? GAME_COLORS.loss : color,
            calm * (1 - u * u),
            0,
            0.6,
            1.5,
          );
        }
        break;
      }
      case EffectKind.Latch:
        ring(reach * (1 - 0.75 * out), fade, 4);
        break;
      default:
        ring(reach * (0.3 + 0.7 * out), fade, 6);
    }
  }
}
