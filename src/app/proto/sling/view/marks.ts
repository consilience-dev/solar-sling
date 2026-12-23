import { type Color, Group, type IUniform, Vector3 } from 'three';
import type { TransitState } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/dmath';
import { GAME_COLORS } from '@/render/core/palettes';
import { eccentricAnomaly } from '@/render/transit/kepler';
import type { OverlayUniforms } from '@/render/transit/overlay/batch';
import { createDigitTexture } from '@/render/transit/overlay/digits';
import { Glyph, GlyphBatch } from '@/render/transit/overlay/glyphs';
import { OrbitBatch } from '@/render/transit/overlay/orbits';
import { RingBatch, RingKind } from '@/render/transit/overlay/rings';
import type { SpinPower } from '@/render/transit/power';
import type { StageFrame } from '@/render/transit/stage';
import { GATE_COLOR, INK, PICKUP_COLOR, RIM_COLOR, STAGE_COLOR, USED_COLOR } from './colors';
import {
  type CoursePicture,
  type Gate,
  type HoldPicture,
  type Meter,
  type Picture,
  type Point,
  type Rock,
  STAGES,
} from './picture';

const TAU = 2 * Math.PI;
/** Golden angle: spreads any number of streaks evenly without a pattern. */
const SPREAD = 2.399963;

const TUNING = {
  maxBodies: 16,
  line: 2.4,
  orbit: { alpha: 0.2, clear: 1.25 },
  ring: {
    idle: 0.62,
    used: 0.26,
    others: 0.5,
    dashSpacing: 9,
    crawl: 0.22,
    gap: 5,
    pulseRate: 6,
    next: { alpha: 1, gain: 1.2, pulse: 0.8, glow: 0.6, width: 1.7 },
  },
  hot: { alpha: 0.85, dashSpacing: 7 },
  rock: { size: 1.15, leastPx: 7, alpha: 0.95, ghost: 0.4 },
  rim: { depth: 26, alpha: 0.35, chevrons: 44, chevron: 11, inset: 9, drift: 0.8 },
  gate: { width: 9, posts: 17, rows: 4, columns: 5, spacing: 9, size: 17, beckon: 0.7 },
  beam: { white: 20, gold: 28, red: 38 },
  /** How far the red line shakes, in pixels, and how fast. */
  tremble: { px: 5, rates: [83, 131] as const },
  /** The time the line still holds: a thick ring around the held world that fills from the top. */
  timer: { gap: 17, width: 13, back: 21, cut: 0.05, beat: 40, ahead: 0.3 },
  aim: { length: 150, half: 17, from: 1.6, small: 0.6 },
  window: { ring: 5, gap: 9, idle: 0.55 },
  trail: { width: 26, gain: 2, alpha: 1 },
  swirl: { count: 26, from: 0.6, to: 3.4, length: [0.35, 1.4] as const, width: 5, alpha: 0.9 },
  route: { spacing: 15, dot: 3.4, alpha: 0.9, pieces: 40 },
  course: { spacing: 21, dot: 3.6, good: 5.5, from: 1.9, alpha: 0.85, fade: 0.7 },
  /** Half the angle of each arc beside the ship, and the gap between two charges. */
  meter: { radius: 2.3, width: 8, half: 0.85, gap: 0.09, track: 0.45 },
  /** `far`: size on the picture of the whole system. */
  pickup: {
    far: 0.6,
    fuel: 15,
    boost: 25,
    leastSu: 1.4,
    bob: 0.2,
    bobRate: 2.4,
    clear: [0.9, 1.7] as const,
  },
  /** An arrow at the edge of the picture for a next ring that is out of sight. */
  pointer: { edge: 70, top: 200, size: 26 },
  turn: { from: 2.9, length: 150, count: 4, size: 19, rate: 2.2 },
  shield: { radius: 1.75, width: 3, rate: 14 },
};

/** Catmull-Rom: the curve from b to c that also heeds a and d. */
function between(a: number, b: number, c: number, d: number, u: number): number {
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

/** The five things and the gameplay marks: three draw calls, rebuilt every frame. */
export class SlingMarks {
  readonly object = new Group();
  readonly rings: RingBatch;
  readonly glyphs: GlyphBatch;
  private readonly orbits: OrbitBatch;
  private readonly uniforms: OverlayUniforms;
  private readonly digits = createDigitTexture();

  constructor(time: IUniform<number>) {
    this.uniforms = {
      uTime: time,
      uSuPerPx: { value: 0.1 },
      uDigits: { value: this.digits },
      uShip: { value: new Vector3(0, 0, 1) },
      uBodies: { value: Array.from({ length: TUNING.maxBodies }, () => new Vector3()) },
    };
    this.orbits = new OrbitBatch(this.uniforms, 10);
    this.rings = new RingBatch(this.uniforms, 11);
    this.glyphs = new GlyphBatch(this.uniforms, 12);
    this.object.add(this.orbits.mesh, this.rings.mesh, this.glyphs.mesh);
  }

  begin(f: StageFrame): void {
    this.uniforms.uSuPerPx.value = f.suPerPx;
    this.uniforms.uShip.value.set(f.ship.x, f.ship.y, f.shipRadius);
    this.uniforms.uBodies.value.forEach((v, i) => {
      const b = f.bodies[i];
      if (b) v.set(b.x, b.y, b.radius);
      else v.set(0, 0, 0);
    });
    for (const b of [this.orbits, this.rings, this.glyphs]) b.begin();
  }
  end(): void {
    for (const b of [this.orbits, this.rings, this.glyphs]) b.end();
  }
  dispose(): void {
    for (const b of [this.orbits, this.rings, this.glyphs]) b.dispose();
    this.digits.dispose();
  }

  draw(f: StageFrame, s: TransitState, p: Picture, power: SpinPower, time: number): void {
    this.drawRim(f, p.gate, time);
    this.drawOrbits(f);
    this.drawHot(f, time);
    this.drawRocks(f, p.rocks, TUNING.rock.alpha);
    if (p.ghosts) this.drawRocks(f, p.ghosts, TUNING.rock.ghost);
    this.drawRings(f, s, p, time);
    this.drawPickups(f, s, time, p.isOverview ? TUNING.pickup.far : 1);
    this.drawSpin(f, p.hold, power);
    if (p.isOverview && p.route) this.drawRoute(f, p.route);
    if (!p.isOverview) this.drawCourse(f, p.hold, p.course);
    if (p.hold) this.drawHold(f, s, p.hold, time);
    this.drawPointer(f, s, p, time);
    if (!p.isOverview && !p.hold && !p.course.isGood && p.stun <= 0) this.drawTurn(f, p, time);
    if (!s.outcome) {
      if (p.fuel) this.drawMeter(f, p.fuel, PICKUP_COLOR.fuel, true, false);
      if (p.boost) this.drawMeter(f, p.boost, PICKUP_COLOR.boost, false, p.boosting);
    }
    if (p.invuln > 0) this.drawShield(f, time);
  }

  private width(px: number, f: StageFrame): number {
    return Math.max(1.2, px * f.uiScale);
  }

  /** The way out is the bright arc. Along the rest of the rim a faint current runs back toward it. */
  private drawRim(f: StageFrame, gate: Gate, time: number): void {
    const { rim: R, gate: G } = TUNING;
    const { radius } = f.spec;
    const middle = Math.PI / 2 - gate.bearing;
    this.rings.ring(RingKind.Rim, 0, 0, radius - R.depth, radius, {
      color: RIM_COLOR,
      alpha: R.alpha,
      width: this.width(TUNING.line, f),
    });
    const small = f.px(R.chevron);
    const inset = radius - f.px(R.inset * 2);
    for (let i = 0; i < R.chevrons; i++) {
      // Both sides run toward the gate, so the rim itself says where the exit is.
      const side = i % 2 ? 1 : -1;
      const u = ((i >> 1) + ((time * R.drift) % 1)) / (R.chevrons / 2);
      const angle = middle + side * lerp(Math.PI, gate.half, u);
      this.glyphs.glyph(
        Glyph.Chevron,
        inset * Math.cos(angle),
        inset * Math.sin(angle),
        small,
        small,
        angle - (side * Math.PI) / 2,
        RIM_COLOR,
        0.55 * Math.sin(Math.PI * u),
      );
    }
    this.rings.ring(RingKind.Line, 0, 0, radius, radius, {
      color: GATE_COLOR,
      alpha: 1,
      gain: 1.6 + 0.3 * Math.sin(time * 3),
      width: this.width(G.width, f),
      glow: 0.9,
      start: middle - gate.half,
      sweep: 2 * gate.half,
    });
    const post = f.px(G.posts);
    for (const end of [-gate.half, gate.half]) {
      const x = radius * Math.cos(middle + end);
      const y = radius * Math.sin(middle + end);
      this.glyphs.glyph(Glyph.Diamond, x, y, post, post, 0, GATE_COLOR, 1, 0, 0.6, 1.3);
    }
    const size = f.px(G.size);
    for (let row = 0; row < G.rows; row++) {
      const flow = (row + ((time * G.beckon) % 1)) / G.rows;
      const r = radius - G.spacing * G.rows * (1 - flow);
      for (let i = 0; i < G.columns; i++) {
        const angle = middle + gate.half * (((i + 0.5) / G.columns) * 2 - 1);
        this.glyphs.glyph(
          Glyph.Chevron,
          r * Math.cos(angle),
          r * Math.sin(angle),
          size,
          size,
          angle,
          GATE_COLOR,
          0.9 * Math.sin(Math.PI * flow),
          0,
          0.3,
        );
      }
    }
  }

  private drawOrbits(f: StageFrame): void {
    const T = TUNING.orbit;
    for (const body of f.spec.bodies) {
      if (!body.orbit) continue;
      const at = f.bodies[body.id]!;
      const focus = body.parent >= 0 ? f.bodies[body.parent] : undefined;
      const E = eccentricAnomaly(body, f.t);
      const clear = at.radius * T.clear;
      this.orbits.orbit(focus?.x ?? 0, focus?.y ?? 0, body.orbit, E, clear, RIM_COLOR, T.alpha);
    }
  }

  private drawHot(f: StageFrame, time: number): void {
    const T = TUNING.hot;
    for (const { id, heat } of f.spec.bodies) {
      if (!heat) continue;
      const at = f.bodies[id]!;
      this.rings.ring(RingKind.Line, at.x, at.y, heat.radius, heat.radius, {
        color: GAME_COLORS.hazard,
        alpha: T.alpha,
        gain: 1.2,
        width: this.width(TUNING.line * 1.3, f),
        dashes: Math.max(12, Math.round((TAU * heat.radius) / T.dashSpacing)),
        phase: -time * 0.15,
        glow: 0.8,
      });
    }
  }

  /** Rocks are as dark as the sky behind them, so each carries the colour of danger. */
  private drawRocks(f: StageFrame, rocks: readonly Rock[], alpha: number): void {
    const T = TUNING.rock;
    for (const { x, y, radius } of rocks) {
      const r = Math.max(radius * T.size, f.px(T.leastPx));
      this.rings.ring(RingKind.Line, x, y, r, r, {
        color: GAME_COLORS.hazard,
        alpha,
        gain: 1.2,
        width: this.width(TUNING.line * 1.2, f),
        glow: 0.7,
      });
    }
  }

  private drawRings(f: StageFrame, s: TransitState, p: Picture, time: number): void {
    const T = TUNING.ring;
    const pulse = 0.5 + 0.5 * Math.sin(time * T.pulseRate);
    for (const body of f.spec.bodies) {
      if (!body.anchor) continue;
      const at = f.bodies[body.id]!;
      const ring = f.ringRadius(body, s);
      const held = f.tethered && s.tBody === body.id;
      const next = p.next === body.id;
      const used = p.used[body.id] === true;
      const ready = f.eligible === body.id && !used;
      const color = held && p.hold ? STAGE_COLOR[p.hold.stage] : this.ringColor(next, used);
      const alpha = held || next ? T.next.alpha : used ? T.used : T.idle;
      const swell = ready ? f.px(4) * pulse : 0;
      this.rings.ring(RingKind.Double, at.x, at.y, ring + swell, ring + swell, {
        color,
        alpha: alpha * (f.tethered && !held && !next ? T.others : 1),
        gain: ready ? 1.4 + pulse : next ? T.next.gain + T.next.pulse * pulse : 1,
        width: this.width(TUNING.line * (next || held || ready ? T.next.width : 1), f),
        gap: this.width(T.gap, f),
        dashes: held ? 0 : Math.max(12, Math.round((TAU * ring) / T.dashSpacing)),
        phase: time * T.crawl * (body.orbit?.dir ?? 1),
        glow: next || ready ? T.next.glow : used ? 0 : 0.2,
      });
    }
  }
  private ringColor(next: boolean, used: boolean): Color {
    return next ? STAGE_COLOR.gold : used ? USED_COLOR : GAME_COLORS.anchor;
  }

  private drawPickups(f: StageFrame, s: TransitState, time: number, size: number): void {
    const T = TUNING.pickup;
    for (const orb of f.spec.pickups) {
      if (s.pickupTaken[orb.id]) continue;
      const fuel = orb.kind === 'fuel';
      const half = Math.max(size * f.px(fuel ? T.fuel : T.boost), T.leastSu);
      const at = f.pickupAt(orb.id);
      const off = Math.hypot(at[0]! - f.ship.x, at[1]! - f.ship.y) / f.shipRadius;
      const alpha = lerp(0.2, 1, smoothstep(T.clear[0], T.clear[1], off));
      const x = at[0]!;
      const y = at[1]! + Math.sin(time * T.bobRate + orb.id * 1.7) * T.bob * half;
      const color = fuel ? PICKUP_COLOR.fuel : PICKUP_COLOR.boost;
      if (!fuel) {
        const halo = half * (2 + 0.2 * Math.sin(time * 4 + orb.id));
        this.glyphs.glyph(Glyph.Glow, x, y, halo, halo, 0, color, 0.55 * alpha);
      }
      const kind = fuel ? Glyph.Fuel : Glyph.Boost;
      this.glyphs.glyph(kind, x, y, half, half, 0, color, alpha, 0, 0.6, 1.2);
    }
  }

  /** The spiral the ship leaves around the body, and streaks that whirl with it. Both grow with the spin. */
  private drawSpin(f: StageFrame, hold: HoldPicture | null, p: SpinPower): void {
    const at = f.bodies[p.body];
    if (p.glow <= 0 || p.sweep <= 0 || !at) return;
    const { trail: T, swirl: W } = TUNING;
    const color = STAGE_COLOR[hold?.stage ?? 'white'];
    const tail = p.radius * Math.exp(p.shrink * p.sweep);
    this.rings.trail(at.x, at.y, p.radius, tail, p.angle, -p.dir * p.sweep, {
      color,
      alpha: T.alpha * p.glow * (0.45 + 0.55 * p.level),
      gain: 1 + T.gain * p.level,
      width: this.width(T.width * (0.45 + 0.55 * p.level), f),
    });
    const heat = p.level * p.glow;
    if (heat < 0.02) return;
    for (let i = 0; i < W.count; i++) {
      const u = (i + 0.5) / W.count;
      const angle = i * SPREAD + p.turned * (0.7 + 0.65 * ((i * 0.7549) % 1));
      const r = Math.max(p.radius * lerp(W.from, W.to, u), at.radius * 1.15);
      const length = lerp(W.length[0], W.length[1], ((i * 0.618) % 1) * p.level);
      this.rings.trail(at.x, at.y, r, r, angle, -p.dir * length, {
        color,
        alpha: W.alpha * heat * (1 - 0.6 * u),
        width: this.width(W.width, f),
      });
    }
  }

  /** A smooth dotted line through the corners of the route. */
  private drawRoute(f: StageFrame, route: readonly Point[]): void {
    const T = TUNING.route;
    const half = f.px(T.dot);
    const gap = f.px(T.spacing);
    let left = gap;
    for (let i = 0; i + 1 < route.length; i++) {
      const b = route[i]!;
      const c = route[i + 1]!;
      const a = route[i - 1] ?? b;
      const d = route[i + 2] ?? c;
      let from = b;
      for (let k = 1; k <= T.pieces; k++) {
        const u = k / T.pieces;
        const at = { x: between(a.x, b.x, c.x, d.x, u), y: between(a.y, b.y, c.y, d.y, u) };
        left -= Math.hypot(at.x - from.x, at.y - from.y);
        from = at;
        if (left > 0) continue;
        left += gap;
        this.glyphs.glyph(Glyph.Dot, at.x, at.y, half, half, 0, GATE_COLOR, T.alpha, 0, 0.4);
      }
    }
  }

  /**
   * Where the ship goes, or would go if the line were let go now. On the line it is an arrow that turns green
   * while it reaches the next ring or the gate.
   */
  private drawCourse(f: StageFrame, hold: HoldPicture | null, c: CoursePicture): void {
    const T = TUNING.course;
    const clear = T.from * f.shipRadius;
    const strong = hold !== null && c.isGood;
    const color = strong ? GAME_COLORS.gain : GAME_COLORS.tetherCore;
    const half = f.px(strong ? T.good : T.dot);
    const gap = f.px(T.spacing);
    let x = f.ship.x;
    let y = f.ship.y;
    let since = 0;
    let along = 0;
    for (let i = 0; i < c.count; i++) {
      const nx = c.points[2 * i]!;
      const ny = c.points[2 * i + 1]!;
      const step = Math.hypot(nx - x, ny - y);
      since += step;
      along += step;
      x = nx;
      y = ny;
      if (since < gap || along < clear) continue;
      since = 0;
      const alpha = strong ? 1 : T.alpha * (1 - T.fade * (i / c.count));
      this.glyphs.glyph(Glyph.Dot, x, y, half, half, 0, color, alpha, 0, strong ? 0.8 : 0.2);
    }
    if (hold) this.drawAim(f, color, strong);
  }

  private drawHold(f: StageFrame, s: TransitState, h: HoldPicture, time: number): void {
    const at = f.bodies[s.tBody];
    if (!at) return;
    const color = STAGE_COLOR[h.stage];
    const dx = at.x - f.ship.x;
    const dy = at.y - f.ship.y;
    const d = Math.max(Math.hypot(dx, dy), 1e-6);
    const from = 0.95 * f.shipRadius;
    const to = Math.max(d - at.radius * 0.96, from + 0.1);
    const mid = (from + to) / 2 / d;
    const red = h.stage === 'red';
    const [a, b] = TUNING.tremble.rates;
    const strain = red ? f.px(TUNING.tremble.px) * (0.5 + h.tension) : 0;
    const off = strain * 0.5 * (Math.sin(time * a) + Math.sin(time * b));
    this.glyphs.glyph(
      Glyph.Beam,
      f.ship.x + dx * mid - (dy / d) * off,
      f.ship.y + dy * mid + (dx / d) * off,
      (to - from) / 2,
      f.px(TUNING.beam[h.stage]),
      Math.atan2(dy, dx) + (red ? (0.5 * off) / d : 0),
      color,
      1,
      red ? 1.7 : h.stage === 'gold' ? 1.2 : 0.7,
      0,
      red ? 2.2 : h.stage === 'gold' ? 1.6 : 1.1,
    );
    this.rings.ring(RingKind.Line, at.x, at.y, d, d, {
      color,
      alpha: 0.4,
      width: this.width(TUNING.line * 0.8, f),
    });
    // Where a release pays in full, quietly: the arrow is what the player goes by.
    const W = TUNING.window;
    const ring = f.ringRadius(f.spec.bodies[s.tBody]!, s);
    const radius = ring + f.px(W.gap);
    this.rings.ring(RingKind.Line, at.x, at.y, radius, radius, {
      color: GATE_COLOR,
      alpha: h.inWindow ? 0.9 : W.idle,
      width: this.width(W.ring, f),
      start: h.windowAt - h.windowHalf,
      sweep: 2 * h.windowHalf,
      glow: h.inWindow ? 0.5 : 0.1,
    });
    this.drawTimer(f, at, h, time);
  }

  /** This way. Large when it is a good way. */
  private drawAim(f: StageFrame, color: Color, strong: boolean): void {
    const T = TUNING.aim;
    const size = strong ? 1 : T.small;
    const half = (size * f.px(T.length)) / 2;
    const d = f.shipRadius * T.from + half;
    this.glyphs.glyph(
      Glyph.Arrow,
      f.ship.x + f.heading.x * d,
      f.ship.y + f.heading.y * d,
      half,
      size * f.px(T.half),
      Math.atan2(f.heading.y, f.heading.x),
      color,
      1,
      0,
      strong ? 0.9 : 0.2,
      strong ? 1.7 : 1,
    );
  }

  private drawTimer(
    f: StageFrame,
    at: { x: number; y: number; radius: number },
    h: HoldPicture,
    time: number,
  ): void {
    const T = TUNING.timer;
    const r = at.radius + f.px(T.gap);
    this.rings.ring(RingKind.Line, at.x, at.y, r, r, {
      color: INK,
      alpha: 0.85,
      width: this.width(T.back, f),
    });
    const ends = [0, ...h.ends, 1];
    const beat = h.isLast ? 0.5 + 0.5 * Math.sin(time * T.beat) : 0;
    const arc = (color: Color, from: number, to: number, isFilled: boolean) => {
      const sweep = TAU * (to - from) - T.cut;
      if (sweep <= 0) return;
      this.rings.ring(RingKind.Line, at.x, at.y, r, r, {
        color,
        alpha: isFilled ? 1 : T.ahead,
        gain: isFilled ? 1.4 + 2 * beat : 0.8,
        width: this.width(T.width * (1 + 0.35 * beat), f),
        start: Math.PI / 2 - TAU * to + T.cut,
        sweep,
        glow: isFilled ? 0.6 : 0,
      });
    };
    STAGES.forEach((stage, i) => {
      const from = ends[i]!;
      const to = ends[i + 1]!;
      const now = clamp(h.tension, from, to);
      arc(STAGE_COLOR[stage], from, now, true);
      arc(STAGE_COLOR[stage], now, to, false);
    });
    // The burning end.
    const angle = Math.PI / 2 - TAU * h.tension;
    const x = at.x + r * Math.cos(angle);
    const y = at.y + r * Math.sin(angle);
    const spark = f.px(34);
    this.glyphs.glyph(Glyph.Glow, x, y, spark, spark, 0, STAGE_COLOR[h.stage], 1, 0, 0, 1.6);
  }

  /** The way leads nowhere: chevrons run from the ship toward the thing to steer for. */
  private drawTurn(f: StageFrame, p: Picture, time: number): void {
    const T = TUNING.turn;
    const { radius } = f.spec;
    const { bearing } = p.gate;
    const goal = f.bodies[p.next] ?? {
      x: radius * Math.sin(bearing),
      y: radius * Math.cos(bearing),
    };
    const angle = Math.atan2(goal.y - f.ship.y, goal.x - f.ship.x);
    const size = f.px(T.size);
    for (let i = 0; i < T.count; i++) {
      const u = (i + ((time * T.rate) % 1)) / T.count;
      const d = T.from * f.shipRadius + u * f.px(T.length);
      const x = f.ship.x + Math.cos(angle) * d;
      const y = f.ship.y + Math.sin(angle) * d;
      const alpha = Math.sin(Math.PI * u);
      this.glyphs.glyph(
        Glyph.Chevron,
        x,
        y,
        size,
        size,
        angle,
        STAGE_COLOR.gold,
        alpha,
        0,
        0.6,
        1.5,
      );
    }
  }

  private drawPointer(f: StageFrame, s: TransitState, p: Picture, time: number): void {
    const body = f.spec.bodies[p.next];
    if (!body || s.outcome) return;
    const T = TUNING.pointer;
    const at = f.bodies[body.id]!;
    const ring = f.ringRadius(body, s);
    const dx = at.x - f.view.x;
    const dy = at.y - f.view.y;
    const seen = 0.6 * ring;
    if (
      Math.abs(dx) < f.view.halfWidth + seen &&
      dy < f.view.halfHeight + seen &&
      dy > -f.view.halfHeight - seen
    )
      return;
    const roomX = Math.max(1, f.view.halfWidth - f.px(T.edge));
    const roomY = Math.max(1, f.view.halfHeight - f.px(dy > 0 ? T.top : T.edge));
    const k = 1 / Math.max(Math.abs(dx) / roomX, Math.abs(dy) / roomY);
    const angle = Math.atan2(dy, dx);
    const size = f.px(T.size) * (1 + 0.12 * Math.sin(time * 6));
    for (let i = 0; i < 2; i++) {
      const back = i * size * 0.9;
      this.glyphs.glyph(
        Glyph.Chevron,
        f.view.x + dx * k - Math.cos(angle) * back,
        f.view.y + dy * k - Math.sin(angle) * back,
        size,
        size,
        angle,
        STAGE_COLOR.gold,
        1 - 0.45 * i,
        0,
        0.6,
        1.4,
      );
    }
  }

  /** Beside the ship and never turned, so it reads as a meter: empty at the bottom, full at the top. */
  private drawMeter(f: StageFrame, m: Meter, color: Color, left: boolean, busy: boolean): void {
    const T = TUNING.meter;
    const r = f.shipRadius * (T.radius + 0.25 * m.pulse);
    const width = this.width(T.width * (1 + 0.7 * m.pulse), f);
    const part = (2 * T.half - T.gap * (m.parts - 1)) / m.parts;
    for (let i = 0; i < m.parts; i++) {
      const filled = clamp(m.level * m.parts - i, 0, 1);
      const low = -T.half + i * (part + T.gap);
      const arc = (sweep: number, tint: Color, alpha: number, gain: number) =>
        this.rings.ring(RingKind.Line, f.ship.x, f.ship.y, r, r, {
          color: tint,
          alpha,
          gain,
          width,
          start: left ? Math.PI - low - sweep : low,
          sweep,
          glow: gain > 1 ? 0.7 : 0,
        });
      arc(part, RIM_COLOR, T.track, 0.5);
      if (filled > 0.02) arc(part * filled, color, 1, busy ? 2.2 : 1.2 + m.pulse);
    }
  }

  private drawShield(f: StageFrame, time: number): void {
    const T = TUNING.shield;
    const r = f.shipRadius * T.radius;
    this.rings.ring(RingKind.Line, f.ship.x, f.ship.y, r, r, {
      color: GAME_COLORS.anchor,
      alpha: 0.35 + 0.35 * Math.sin(time * T.rate),
      width: this.width(T.width, f),
      glow: 0.6,
    });
  }
}
