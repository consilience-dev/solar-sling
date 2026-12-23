import { Color, Group, type IUniform, Vector3 } from 'three';
import type { DockGoal, ReleasePreview, ResourceKind, TransitState } from '@/contracts';
import { SHIP_RADIUS_SU } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/dmath';
import { GAME_COLORS } from '../core/palettes';
import type { Point } from './interpolate';
import { eccentricAnomaly } from './kepler';
import type { OverlayUniforms } from './overlay/batch';
import { createDigitTexture } from './overlay/digits';
import { Glyph, GlyphBatch } from './overlay/glyphs';
import { OrbitBatch } from './overlay/orbits';
import { RingBatch, RingKind } from './overlay/rings';
import type { SpinPower } from './power';
import type { StageFrame } from './stage';
import { releaseGrade, type SwingWindow, swingWindow } from './swing';

const TAU = 2 * Math.PI;
/** Golden angle: spreads any number of streaks evenly without a pattern. */
const SPREAD = 2.399963;

const TUNING = {
  /** Orbit lines pass behind this many bodies. */
  maxBodies: 16,
  line: 2.2,
  locator: { radius: 1.75, half: 0.62, width: 3, alpha: 0.95 },
  /** Marks without a gameplay colour of their own. */
  chart: '#a9b8ff',
  gate: '#ffe9b8',
  neutral: '#fff4d2',
  orbit: {
    alpha: 0.34,
    clear: 1.25,
    chevrons: 3,
    chevronGap: 46,
    chevronSize: 7.5,
    chevronAlpha: 0.75,
  },
  /** Bodies moving within this angle of coreward are good to leave from. */
  corewardCos: 0.5,
  corewardMinBeta: 0.01,
  corewardSize: 12,
  ring: {
    idle: 0.58,
    near: 0.78,
    inRange: 0.9,
    /** Distance from the ring, in ring radii, where it starts to brighten. */
    approach: 1.6,
    dashSpacing: 9,
    crawl: 0.22,
    gap: 5,
    pulseRate: 7,
    /** How far a used-up body fades, and the shares of twice its own speed between which it does. */
    spent: 0.4,
    spentFrom: 0.45,
    spentTo: 0.9,
    /** How grey a body is as soon as it has been used, and the look of the one to go for next. */
    used: 0.6,
    next: { alpha: 0.95, gain: 1.15, pulse: 0.5, glow: 0.4, width: 1.35 },
  },
  core: { idle: 0.16, near: 0.5 },
  scoop: { idle: 0.5, active: 1 },
  tether: { width: 22, shipGap: 0.95, spinTension: 1.6, spinGain: 1.1 },
  trail: { ring: 5, width: 26, gain: 2.2, alpha: 1, warm: 0.8 },
  swirl: { count: 30, from: 0.5, to: 4, length: [0.35, 1.5], width: 5, alpha: 0.95 },
  /** At this spin the numbers leave the whirling ship and hold still beside the circle. */
  /** The wind-up number grows from `windUp` to `windUpFull` of the main one as it reaches `windFull`. */
  readout: {
    side: 150,
    /** Half size of the oval around the ship that the numbers stay out of. */
    clearX: 125,
    clearY: 95,
    windUp: 0.85,
    windUpFull: 1.3,
    windFull: 0.2,
    drop: 0.55,
    dial: 7,
    /** Room the dial and digits need on either side, in digit heights. */
    span: 2.55,
    dialAt: 2.1,
    /** Fully wound, the number turns white-gold and beats. */
    beat: 0.1,
    beatRate: 11,
    max: 0.6,
  },
  combo: { max: 8, arc: 2.15, arcHalf: 0.8, arcWidth: 3 },
  medals: {
    fromTop: 168,
    half: 150,
    height: 5,
    room: 1.12,
    tick: 9,
    colors: { bronze: '#e08a4a', silver: '#d3dcf0', gold: '#ffd447' },
    pending: 0.42,
  },
  /** True collision circle, shown within this many drawn ship radii of a surface. */
  hull: { reach: 3, width: 1.4, alpha: 0.9 },
  arrow: { length: 118, half: 13, start: 1.9, number: 34, numberGap: 32 },
  best: { size: 9, width: 6 },
  heat: { gap: 14, width: 4, warnAt: 0.6 },
  /**
   * Reeled in, the saucer covers its own small circle. The same marks then show on the anchor ring, from
   * `from` down to `to` of its radius, and the small ones fade by `fade`.
   */
  outer: {
    from: 0.8,
    to: 0.55,
    gap: 9,
    width: 7,
    dot: 11,
    heatGap: 9,
    heatWidth: 5,
    fade: 0.65,
    flashLeast: 0.35,
  },
  path: { near: 5.2, far: 2.6, fade: 1, clear: 1.9 },
  pickup: {
    halfSu: 1.5,
    minPx: 11,
    bob: 0.22,
    bobRate: 2.4,
    over: 0.15,
    clearFrom: 0.9,
    clearTo: 1.7,
  },
  /** `edge`: how far a label for a dock out of sight stays from the edges of the picture, clear of the panels. */
  dock: { spacing: 7, label: 26, limit: 22, gap: 40, edge: { x: 130, y: 190 }, chevron: 17 },
  rim: { depth: 26, alpha: 0.5 },
  exit: { halfArc: 17, width: 6, chevrons: 3, spacing: 7, size: 13, beckon: 0.6 },
  lanes: { seconds: 1.3, count: 7, spacing: 9, size: 11 },
};

const ICON: Record<ResourceKind, Glyph> = {
  fuel: Glyph.Fuel,
  snacks: Glyph.Snacks,
  scrap: Glyph.Scrap,
  exotic: Glyph.Exotic,
  boost: Glyph.Boost,
  hull: Glyph.Hull,
};

const CHART = new Color(TUNING.chart);
const GATE = new Color(TUNING.gate);
const NEUTRAL = new Color(TUNING.neutral);
const MEDALS = {
  bronze: new Color(TUNING.medals.colors.bronze),
  silver: new Color(TUNING.medals.colors.silver),
  gold: new Color(TUNING.medals.colors.gold),
};
const MEDAL_ORDER = ['bronze', 'silver', 'gold'] as const;

const spot: Point = { x: 0, y: 0 };
const WHITE = new Color(1, 1, 1);

/** Cyan through white to red as the sweep budget of the line runs out, 0..1. */
export function lineColor(heat: number, out: Color): Color {
  const h = clamp(heat, 0, 1);
  return h < 0.5
    ? out.copy(GAME_COLORS.anchor).lerp(WHITE, 2 * h)
    : out.copy(WHITE).lerp(GAME_COLORS.loss, 2 * h - 1);
}

/** Red through pale to green for a grade of -1..1. Quick to leave the middle, so the sign is obvious. */
export function gradeColor(grade: number, out: Color): Color {
  const g = clamp(grade, -1, 1);
  return out
    .copy(NEUTRAL)
    .lerp(g < 0 ? GAME_COLORS.loss : GAME_COLORS.gain, Math.sqrt(Math.abs(g)));
}

/** Two decimals, and no sign on a gain too small to show. */
export function formatGain(dw: number): string {
  const size = Math.abs(dw).toFixed(2);
  if (Number(size) === 0) return size;
  return `${dw < 0 ? '-' : '+'}${size}`;
}

/** Where the dock has a speed limit the goal is to slow down, so losing speed is the good news. Outposts have none. */
export const braking = (f: StageFrame) => f.spec.dock !== null && f.spec.dock.maxRelBeta < 1;

/** The gameplay language of the slingshot stage: three draw calls, rebuilt every frame. */
export class TransitMarks {
  readonly object = new Group();
  readonly rings: RingBatch;
  readonly glyphs: GlyphBatch;
  private readonly orbits: OrbitBatch;
  private readonly uniforms: OverlayUniforms;
  private readonly digits = createDigitTexture();
  private readonly color = new Color();
  /** The wind-up number as last drawn, for effects to break apart. */
  readonly wound = { x: 0, y: 0, height: 0, value: 0 };
  private readonly window: SwingWindow = { best: 0, half: 0 };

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
    this.object.name = 'transit-marks';
    this.object.add(this.orbits.mesh, this.rings.mesh, this.glyphs.mesh);
  }

  /** Effects may push more marks between `begin` and `end`. */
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

  draw(
    f: StageFrame,
    s: TransitState,
    power: SpinPower,
    time: number,
    preview: ReleasePreview | null,
    path: Float32Array,
    pathCount: number,
  ): void {
    this.drawRim(f, time);
    this.drawOrbits(f, time);
    this.drawAnchors(f, s, time);
    this.drawDock(f, s, time);
    this.drawPickups(f, s, time);
    this.drawLanes(f);
    const grade = f.tethered && preview ? releaseGrade(preview, s.tWIn, braking(f)) : 0;
    this.drawPath(f, path, pathCount, f.tethered ? grade : null);
    this.drawSpin(f, power);
    if (f.tethered) this.drawTether(f, s, power, preview, grade);
    this.drawLocator(f);
    this.drawHull(f, s);
    if (f.spec.dock) this.drawDockLabel(f, f.spec.dock);
    this.drawCombo(f, power);
    this.drawMedals(f, power);
  }

  /** Two white brackets beside the ship, so the eye finds it on any sky and in any crowd of marks. */
  private drawLocator(f: StageFrame): void {
    const T = TUNING.locator;
    const r = f.shipRadius * T.radius;
    const ahead = Math.atan2(f.heading.y, f.heading.x);
    for (const side of [-Math.PI / 2, Math.PI / 2]) {
      this.rings.ring(RingKind.Line, f.ship.x, f.ship.y, r, r, {
        color: GAME_COLORS.tetherCore,
        alpha: T.alpha,
        width: this.width(T.width, f),
        start: ahead + side - T.half,
        sweep: 2 * T.half,
        glow: 0.4,
      });
    }
  }

  /** The spiral the ship leaves around the body, and streaks that whirl with it. Both grow with the spin. */
  private drawSpin(f: StageFrame, p: SpinPower): void {
    const at = f.bodies[p.body];
    if (p.glow <= 0 || !at || p.sweep <= 0) return;
    const { trail: T, swirl: W } = TUNING;
    const heat = p.level * p.glow;
    const color = this.color.copy(GAME_COLORS.anchor).lerp(MEDALS.gold, T.warm * p.level);
    this.rings.trail(
      at.x,
      at.y,
      p.radius,
      p.radius * Math.exp(p.shrink * p.sweep),
      p.angle,
      -p.dir * p.sweep,
      {
        color,
        alpha: T.alpha * p.glow * (0.35 + 0.65 * p.level),
        gain: 1 + T.gain * p.level,
        width: this.width(T.width * (0.4 + 0.6 * p.level), f),
      },
    );
    if (p.full > 0.01) {
      // Fully wound: the trail closes into a ring.
      this.rings.ring(RingKind.Line, at.x, at.y, p.radius, p.radius, {
        color: this.color.lerp(WHITE, 0.4),
        alpha: p.full * p.glow,
        gain: 1.8,
        width: this.width(T.ring, f),
        glow: 1,
      });
    }
    if (heat < 0.02) return;
    for (let i = 0; i < W.count; i++) {
      const u = (i + 0.5) / W.count;
      // Every streak has its own pace. A pace that followed the radius would line them up into bands.
      const share = lerp(W.from, W.to, u);
      const angle = i * SPREAD + p.turned * (0.7 + 0.65 * ((i * 0.7549) % 1));
      const r = Math.max(p.radius * share, at.radius * 1.15);
      const length = lerp(W.length[0]!, W.length[1]!, ((i * 0.618) % 1) * p.level);
      this.rings.trail(at.x, at.y, r, r, angle, -p.dir * length, {
        color,
        alpha: W.alpha * heat * (1 - 0.6 * u),
        width: this.width(W.width, f),
      });
    }
  }

  /** The saucer is drawn larger than it is, so close to a surface its true edge appears. */
  private drawHull(f: StageFrame, s: TransitState): void {
    const T = TUNING.hull;
    if (f.shipRadius <= SHIP_RADIUS_SU) return;
    let gap = Number.POSITIVE_INFINITY;
    for (const body of f.spec.bodies) {
      gap = Math.min(gap, f.distanceTo(body.id) - f.bodies[body.id]!.radius);
    }
    const shown = 1 - smoothstep(0.7, 1, gap / (T.reach * f.shipRadius));
    if (shown <= 0 || s.outcome) return;
    this.glyphs.glyph(
      Glyph.Hoop,
      f.ship.x,
      f.ship.y,
      SHIP_RADIUS_SU,
      SHIP_RADIUS_SU,
      0,
      GAME_COLORS.hazard,
      T.alpha * shown,
      this.width(T.width, f),
    );
  }

  /** A running pickup chain: an arc behind the ship that shrinks with the time left. Effects show the count. */
  private drawCombo(f: StageFrame, p: SpinPower): void {
    if (p.combo < 1 || p.comboLeft <= 0) return;
    const T = TUNING.combo;
    const { ship } = f;
    const color = this.color.copy(NEUTRAL).lerp(MEDALS.gold, Math.min(1, p.combo / T.max));
    const back = Math.atan2(-f.heading.y, -f.heading.x);
    const r = f.shipRadius * T.arc;
    const half = T.arcHalf * p.comboLeft;
    this.rings.ring(RingKind.Line, ship.x, ship.y, r, r, {
      color,
      alpha: 1,
      gain: 1.3,
      width: this.width(T.arcWidth, f),
      start: back - half,
      sweep: 2 * half,
      glow: 0.5,
    });
  }

  /** Speed earned here against the three medals, with what a release right now would add. */
  private drawMedals(f: StageFrame, p: SpinPower): void {
    const { goals } = p;
    if (!goals) return;
    const T = TUNING.medals;
    const { view } = f;
    const half = Math.min(f.px(T.half), view.halfWidth * 0.6);
    const x = view.x;
    const y = view.y + view.halfHeight - f.px(T.fromTop);
    const full = goals.gold * T.room;
    const share = (dw: number) => clamp(dw / full, 0, 1);
    const next = MEDAL_ORDER.findLast((m) => p.dwEarned >= goals[m]);
    const height = f.px(T.height);
    const ahead = share(p.dwEarned + p.pending);
    const color = next ? MEDALS[next] : NEUTRAL;
    this.glyphs.glyph(Glyph.Gauge, x, y, half, height, 0, GAME_COLORS.gain, 1, ahead, 0, T.pending);
    this.glyphs.glyph(Glyph.Gauge, x, y, half, height, 0, color, 1, share(p.dwEarned));
    for (const m of MEDAL_ORDER) {
      const won = p.dwEarned >= goals[m];
      const soon = !won && p.dwEarned + p.pending >= goals[m];
      const size = f.px(T.tick * (won ? 1.25 : soon ? 1.1 : 0.9));
      this.glyphs.glyph(
        Glyph.Diamond,
        x + half * (2 * share(goals[m]) - 1),
        y,
        size,
        size,
        0,
        MEDALS[m],
        won || soon ? 1 : 0.6,
        0,
        won ? 0.8 : 0,
        won ? 1.5 : 1,
      );
    }
  }

  /**
   * Where a number belongs: at (x, y) by the ship on a gentle swing, and still beside the circle on a
   * fast one, where nobody could read it on the move.
   */
  private readout(f: StageFrame, p: SpinPower, x: number, y: number, out: Point) {
    const T = TUNING.readout;
    const at = f.tethered ? f.bodies[p.body] : undefined;
    const still = at ? smoothstep(0, 1, p.aside) : 0;
    out.x = at ? lerp(x, at.x + (p.radius + f.px(T.side)), still) : x;
    out.y = at ? lerp(y, at.y, still) : y;
    const wide = f.px(T.clearX);
    const high = f.px(T.clearY);
    const dx = (out.x - f.ship.x) / wide;
    const dy = (out.y - f.ship.y) / high;
    const d = Math.hypot(dx, dy);
    if (d > 0 && d < 1) {
      // Not while they change places: a push that flips sides midway would make them jump.
      const push = (1 / d - 1) * Math.abs(2 * still - 1);
      out.x += dx * push * wide;
      out.y += dy * push * high;
    }
    // Kept inside the picture: on a phone the arrow can point off the edge.
    const roomX = f.view.halfWidth - f.px(TUNING.arrow.number * 1.85);
    const roomY = f.view.halfHeight - f.px(TUNING.arrow.number * 2);
    out.x = clamp(out.x, f.view.x - roomX, f.view.x + roomX);
    out.y = clamp(out.y, f.view.y - roomY, f.view.y + roomY);
  }

  private width(px: number, f: StageFrame): number {
    return Math.max(1.2, px * f.uiScale);
  }

  private drawRim(f: StageFrame, time: number): void {
    const { spec } = f;
    const { rings, glyphs } = this;
    const T = TUNING.exit;
    rings.ring(RingKind.Rim, 0, 0, spec.radius - TUNING.rim.depth, spec.radius, {
      color: CHART,
      alpha: TUNING.rim.alpha,
      width: this.width(TUNING.line, f),
    });
    for (const bearing of spec.exitBearings) {
      const dx = Math.sin(bearing);
      const dy = Math.cos(bearing);
      const angle = Math.atan2(dy, dx);
      const half = T.halfArc / spec.radius;
      rings.ring(RingKind.Line, 0, 0, spec.radius, spec.radius, {
        color: GATE,
        alpha: 1,
        gain: 1.5,
        width: this.width(T.width, f),
        glow: 0.6,
        start: angle - half,
        sweep: 2 * half,
      });
      for (const end of [-half, half]) {
        const c = Math.cos(angle + end);
        const sn = Math.sin(angle + end);
        const size = f.px(T.size);
        glyphs.glyph(Glyph.Diamond, spec.radius * c, spec.radius * sn, size, size, 0, GATE, 1);
      }
      for (let i = 0; i < T.chevrons; i++) {
        const flow = (i + ((time * T.beckon) % 1)) / T.chevrons;
        const r = spec.radius - T.spacing * T.chevrons * (1 - flow) - 2;
        const size = f.px(T.size);
        const alpha = Math.sin(Math.PI * flow);
        glyphs.glyph(Glyph.Chevron, r * dx, r * dy, size, size, angle, GATE, alpha, 0, 0.3);
      }
    }
  }

  private drawOrbits(f: StageFrame, time: number): void {
    const T = TUNING.orbit;
    for (const body of f.spec.bodies) {
      const o = body.orbit;
      const at = f.bodies[body.id]!;
      const speed = Math.hypot(at.vx, at.vy);
      if (!o) continue;
      const focus = body.parent >= 0 ? f.bodies[body.parent]! : null;
      const coreward = speed > TUNING.corewardMinBeta && at.vy / speed > TUNING.corewardCos;
      const E = eccentricAnomaly(body, f.t);
      const clear = at.radius * T.clear;
      this.orbits.orbit(focus?.x ?? 0, focus?.y ?? 0, o, E, clear, CHART, T.alpha);

      // Chevrons run ahead of the body along its path.
      const size = f.px(T.chevronSize);
      const b = Math.sqrt(1 - o.e * o.e);
      const c = Math.cos(o.argPeri);
      const sn = Math.sin(o.argPeri);
      const lead = at.radius + f.px(T.chevronGap * 0.6);
      for (let i = 0; i < T.chevrons; i++) {
        const flow = i + ((time * 0.35) % 1);
        const ahead = (lead + f.px(T.chevronGap) * flow) / o.a;
        if (ahead > 1.2) break;
        const e = E + ahead / Math.sqrt(1 - (o.e * Math.cos(E)) ** 2);
        const px = o.a * (Math.cos(e) - o.e);
        const py = o.dir * o.a * b * Math.sin(e);
        const tx = -Math.sin(e);
        const ty = o.dir * b * Math.cos(e);
        this.glyphs.glyph(
          Glyph.Chevron,
          (focus?.x ?? 0) + px * c - py * sn,
          (focus?.y ?? 0) + px * sn + py * c,
          size,
          size,
          Math.atan2(tx * sn + ty * c, tx * c - ty * sn),
          coreward ? GAME_COLORS.gain : CHART,
          T.chevronAlpha * Math.sin((Math.PI * (flow + 0.3)) / (T.chevrons + 0.3)),
        );
      }
    }
  }

  private drawAnchors(f: StageFrame, s: TransitState, time: number): void {
    const T = TUNING.ring;
    for (const body of f.spec.bodies) {
      const at = f.bodies[body.id]!;
      const d = f.distanceTo(body.id);
      const { scoop } = body;
      if (scoop) {
        const active = d >= scoop.inner && d <= scoop.outer;
        this.rings.ring(RingKind.Band, at.x, at.y, scoop.inner, scoop.outer, {
          color: GAME_COLORS[scoop.resource],
          alpha: active ? TUNING.scoop.active : TUNING.scoop.idle,
          width: this.width(TUNING.line * 0.7, f),
          phase: -time * (active ? 0.5 : 0.12),
        });
      }
      if (!body.anchor) continue;
      const ring = f.ringRadius(body, s);
      const held = f.tethered && s.tBody === body.id;
      // The ring the ship was just thrown out of is no place to go.
      const target = f.eligible === body.id && s.sweepBody !== body.id;
      const next = f.next === body.id;
      const inRange = d <= ring;
      const near = 1 - smoothstep(1, T.approach, d / ring);
      const pulse = 0.5 + 0.5 * Math.sin(time * T.pulseRate);
      // A body pays only its best swing, so one that has given about all it can fades back.
      const most = 2 * Math.atanh(Math.min(Math.hypot(at.vx, at.vy), 0.99));
      const paid = s.bodyBest?.[body.id] ?? 0;
      const spent = most > 0 ? smoothstep(T.spentFrom, T.spentTo, paid / most) : 0;
      const others = (f.tethered && !held ? 0.5 : 1) * lerp(1, T.spent, spent);
      const alpha = next
        ? T.next.alpha
        : (inRange ? T.inRange : lerp(T.idle, T.near, near)) * others;
      this.color.copy(next ? MEDALS.gold : GAME_COLORS.anchor);
      if (paid > 0 && !held) this.color.lerp(CHART, lerp(T.used, 1, spent));
      const dashes = Math.max(12, Math.round((TAU * ring) / T.dashSpacing));
      const swell = target ? f.px(3) * pulse : 0;
      this.rings.ring(RingKind.Double, at.x, at.y, ring + swell, ring + swell, {
        color: this.color,
        alpha,
        gain: target ? 1.3 + 0.9 * pulse : next ? T.next.gain + T.next.pulse * pulse : 1,
        width: this.width(target || next ? TUNING.line * T.next.width : TUNING.line, f),
        gap: this.width(T.gap, f),
        dashes: held ? 0 : dashes,
        phase: time * T.crawl * (body.orbit?.dir ?? 1),
        glow: target ? 0.55 + 0.35 * pulse : next ? T.next.glow : inRange ? 0.35 : 0.12,
      });
      const core = f.coreRadius(body);
      if (!held && core > at.radius) {
        this.rings.ring(RingKind.Disc, at.x, at.y, core, core, {
          color: GAME_COLORS.anchor,
          alpha: lerp(TUNING.core.idle, TUNING.core.near, near) * others,
          width: this.width(1.3, f),
        });
      }
      const speed = Math.hypot(at.vx, at.vy);
      if (speed > TUNING.corewardMinBeta && at.vy / speed > TUNING.corewardCos) {
        const size = f.px(TUNING.corewardSize);
        const r = ring + f.px(TUNING.corewardSize * 1.9);
        const ux = at.vx / speed;
        const uy = at.vy / speed;
        const x = at.x + ux * r;
        const y = at.y + uy * r;
        this.glyphs.glyph(
          Glyph.Chevron,
          x,
          y,
          size,
          size,
          Math.atan2(uy, ux),
          GAME_COLORS.gain,
          0.95 * others,
          0,
          0.25,
        );
      }
    }
  }

  private drawDock(f: StageFrame, s: TransitState, time: number): void {
    const { dock } = f.spec;
    if (!dock) return;
    const at = f.bodies[dock.body]!;
    this.rings.ring(RingKind.Line, at.x, at.y, dock.radius, dock.radius, {
      color: GATE,
      alpha: 0.9,
      width: this.width(TUNING.line * 1.2, f),
      dashes: Math.max(12, Math.round((TAU * dock.radius) / TUNING.dock.spacing)),
      phase: -time * 0.2,
      glow: 0.3,
    });
    const done = clamp(s.dockTimer / Math.max(dock.holdSeconds, 1e-6), 0, 1);
    if (done > 0) {
      this.rings.ring(RingKind.Line, at.x, at.y, dock.radius, dock.radius, {
        color: GAME_COLORS.gain,
        alpha: 1,
        gain: 1.8,
        width: this.width(TUNING.line * 3, f),
        start: Math.PI / 2 - TAU * done,
        sweep: TAU * done,
        glow: 0.6,
      });
    }
  }

  /** Says where to dock and how slow to be. A dock out of sight gets a pointer at the edge of the picture. */
  private drawDockLabel(f: StageFrame, dock: DockGoal): void {
    const T = TUNING.dock;
    const at = f.bodies[dock.body]!;
    const ring = Math.max(dock.radius, f.spec.bodies[dock.body]?.anchor?.ringRadius ?? 0);
    const name = braking(f) ? 'DINER' : 'DOCK';
    const label = f.px(T.label);
    const roomX = Math.max(0, f.view.halfWidth - f.px(T.edge.x));
    const roomY = Math.max(0, f.view.halfHeight - f.px(T.edge.y));
    const dx = at.x - f.view.x;
    const dy = at.y - f.view.y;
    const out = Math.max(Math.abs(dx) / roomX, Math.abs(dy) / roomY);
    const hidden = Math.abs(dx) > f.view.halfWidth || Math.abs(dy) > f.view.halfHeight;
    const x = f.view.x + (hidden ? dx / out : clamp(dx, -roomX, roomX));
    const above = dy + ring + f.px(T.gap) + label;
    let y =
      f.view.y + (hidden ? dy / out : above > f.view.halfHeight ? dy - ring - 2 * label : above);
    if (hidden) {
      const angle = Math.atan2(dy, dx);
      const size = f.px(T.chevron);
      const far = 3 * label;
      this.glyphs.glyph(
        Glyph.Chevron,
        x + far * Math.cos(angle),
        y + far * Math.sin(angle),
        size,
        size,
        angle,
        GATE,
        1,
        0,
        0.5,
        1.4,
      );
    }
    this.glyphs.text(name, x, y, label, GATE, 1);
    if (!braking(f)) return;
    y -= 0.5 * label + f.px(T.limit);
    const vx = f.heading.x * f.beta - at.vx;
    const vy = f.heading.y * f.beta - at.vy;
    const slow = Math.hypot(vx, vy) <= dock.maxRelBeta;
    const color = slow ? GAME_COLORS.gain : GAME_COLORS.loss;
    this.glyphs.text(`<${dock.maxRelBeta.toFixed(2)}`, x, y, f.px(T.limit), color, 1);
  }

  private drawPickups(f: StageFrame, s: TransitState, time: number): void {
    const T = TUNING.pickup;
    const half = Math.max(T.halfSu, f.px(T.minPx));
    for (const p of f.spec.pickups) {
      if (s.pickupTaken[p.id]) continue;
      const at = f.pickupAt(p.id);
      // They are drawn over the saucer, so they make way for it.
      const off = Math.hypot(at[0]! - f.ship.x, at[1]! - f.ship.y) / f.shipRadius;
      const alpha = lerp(T.over, 1, smoothstep(T.clearFrom, T.clearTo, off));
      const bob = Math.sin(time * T.bobRate + p.id * 1.7) * T.bob * half;
      this.glyphs.glyph(
        ICON[p.kind],
        at[0]!,
        at[1]! + bob,
        half,
        half,
        0,
        GAME_COLORS[p.kind],
        alpha,
        0,
        0.45,
      );
    }
  }

  private drawLanes(f: StageFrame): void {
    const T = TUNING.lanes;
    const fade = 1 - smoothstep(T.seconds * 0.6, T.seconds, f.t);
    if (fade <= 0) return;
    const { radius, entryLanes } = f.spec;
    let nearest = 0;
    entryLanes.forEach((lane, i) => {
      if (Math.abs(lane.offset - f.ship.x) < Math.abs(entryLanes[nearest]!.offset - f.ship.x))
        nearest = i;
    });
    const size = f.px(T.size);
    entryLanes.forEach(({ offset }, lane) => {
      const y0 = -Math.sqrt(Math.max(0, radius * radius - offset * offset));
      const mine = lane === nearest;
      for (let i = 0; i < T.count; i++) {
        const wave = 0.45 + 0.55 * Math.sin(f.t * 9 - i * 0.9);
        const alpha = fade * (1 - i / T.count) * wave * (mine ? 1 : 0.35);
        this.glyphs.glyph(
          Glyph.Chevron,
          offset,
          y0 + 4 + i * T.spacing,
          size,
          size,
          Math.PI / 2,
          CHART,
          alpha,
        );
      }
    });
  }

  private drawPath(f: StageFrame, path: Float32Array, count: number, grade: number | null): void {
    const T = TUNING.path;
    const color =
      grade === null
        ? this.color.copy(GAME_COLORS.tetherCore).lerp(GAME_COLORS.anchor, 0.3)
        : gradeColor(grade, this.color);
    for (let i = 0; i < count; i++) {
      const u = i / Math.max(count, 1);
      const half = f.px(lerp(T.near, T.far, u));
      const alpha = T.fade * (1 - u) ** 1.3;
      const x = path[i * 2]!;
      const y = path[i * 2 + 1]!;
      if (Math.hypot(x - f.ship.x, y - f.ship.y) < T.clear * f.shipRadius) continue;
      this.glyphs.glyph(Glyph.Dot, x, y, half, half, 0, color, alpha, 0, 0.25);
    }
  }

  private drawTether(
    f: StageFrame,
    s: TransitState,
    power: SpinPower,
    preview: ReleasePreview | null,
    grade: number,
  ): void {
    const { ship, heading } = f;
    const at = f.bodies[s.tBody];
    if (!at) return;
    const dx = at.x - ship.x;
    const dy = at.y - ship.y;
    const d = Math.max(Math.hypot(dx, dy), 1e-6);
    const from = TUNING.tether.shipGap * f.shipRadius;
    const to = Math.max(d - at.radius * 0.96, from + 0.1);
    const mid = (from + to) / 2 / d;
    const { level } = power;
    const tension = Math.max(
      clamp(0.35 + 0.65 * Math.abs(grade), 0, 1),
      TUNING.tether.spinTension * level,
    );
    const heat = clamp(s.tSweep / s.stats.maxTetherAngle, 0, 1);
    const tint = lineColor(heat, this.color);
    this.glyphs.glyph(
      Glyph.Beam,
      ship.x + dx * mid,
      ship.y + dy * mid,
      (to - from) / 2,
      f.px(TUNING.tether.width * (1 + 0.6 * level)),
      Math.atan2(dy, dx),
      tint,
      1,
      tension,
      0,
      1 + TUNING.tether.spinGain * level,
    );

    // The circle being flown, with the part that would grade as perfect in green.
    this.rings.ring(RingKind.Line, at.x, at.y, d, d, {
      color: GAME_COLORS.anchor,
      alpha: 0.4,
      width: this.width(TUNING.line * 0.8, f),
    });
    const O = TUNING.outer;
    const ring = f.ringRadius(f.spec.bodies[s.tBody]!, s);
    const outer = 1 - smoothstep(O.to, O.from, d / ring);
    const inner = 1 - O.fade * outer;
    const { qualityGood, qualityPerfect } = s.balance.transit;
    if (preview && !braking(f)) {
      for (const [quality, alpha, width] of [
        [qualityGood, 0.4, 0.7],
        [qualityPerfect, 1, 1],
      ] as const) {
        const w = swingWindow(s, at, preview, quality, this.window);
        if (w.half <= 0) continue;
        this.rings.ring(RingKind.Line, at.x, at.y, d, d, {
          color: GAME_COLORS.gain,
          alpha: alpha * inner,
          gain: quality === qualityPerfect ? 1.4 : 1,
          width: this.width(TUNING.best.width * width, f),
          start: w.best - w.half,
          sweep: 2 * w.half,
          glow: 0.3,
        });
        const far = ring + f.px(O.gap);
        if (outer > 0)
          this.rings.ring(RingKind.Line, at.x, at.y, far, far, {
            color: GAME_COLORS.gain,
            alpha: alpha * outer,
            gain: quality === qualityPerfect ? 1.4 : 1,
            width: this.width(O.width * width, f),
            start: w.best - w.half,
            sweep: 2 * w.half,
            glow: 0.3,
          });
      }
      if (this.window.half > 0) {
        const size = f.px(TUNING.best.size);
        const x = at.x + d * Math.cos(this.window.best);
        const y = at.y + d * Math.sin(this.window.best);
        this.glyphs.glyph(Glyph.Diamond, x, y, size, size, 0, GAME_COLORS.gain, 1, 0, 0.6, 1.4);
      }
    }

    const r = Math.max(d - f.px(TUNING.heat.gap), at.radius);
    const hot = smoothstep(TUNING.heat.warnAt, 1, heat);
    this.rings.ring(RingKind.Line, at.x, at.y, r, r, {
      color: this.color.copy(GAME_COLORS.tetherCore).lerp(GAME_COLORS.hazard, 0.25 + 0.75 * hot),
      alpha: 0.55 + 0.45 * hot,
      gain: 1 + hot,
      width: this.width(TUNING.heat.width, f),
      start: Math.PI / 2 - TAU * heat,
      sweep: TAU * heat,
    });
    if (power.full > 0) {
      // Fully wound: the whole ring flashes. There is nothing more to win by holding on.
      const flash = 0.5 + 0.5 * Math.sin(this.uniforms.uTime.value * TUNING.readout.beatRate);
      this.rings.ring(RingKind.Line, at.x, at.y, ring, ring, {
        color: MEDALS.gold,
        alpha: power.full * lerp(O.flashLeast, 1, flash),
        gain: 1.4,
        width: this.width(O.width, f),
        glow: 0.6,
      });
    }
    if (outer > 0) {
      const near = ring - f.px(O.heatGap);
      this.rings.ring(RingKind.Line, at.x, at.y, near, near, {
        color: lineColor(heat, this.color),
        alpha: outer,
        gain: 1 + hot,
        width: this.width(O.heatWidth, f),
        start: Math.PI / 2 - TAU * heat,
        sweep: TAU * heat,
        glow: 0.3 * hot,
      });
      // The ship's place on its circle, to meet the green arc with.
      const dot = f.px(O.dot);
      const far = (ring + f.px(O.gap)) / d;
      this.glyphs.glyph(
        Glyph.Dot,
        at.x - dx * far,
        at.y - dy * far,
        dot,
        dot,
        0,
        WHITE,
        outer,
        0,
        0.6,
        1.5,
      );
    }

    if (!preview) return;
    const T = TUNING.arrow;
    const start = f.shipRadius * T.start;
    const half = f.px(T.length) / 2;
    const color = gradeColor(grade, this.color);
    const cx = ship.x + heading.x * (start + half);
    const cy = ship.y + heading.y * (start + half);
    const turn = Math.atan2(heading.y, heading.x);
    const kind = grade < 0 ? Glyph.BrokenArrow : Glyph.Arrow;
    this.glyphs.glyph(kind, cx, cy, half, f.px(T.half), turn, color, 1, 0, 0.35, 1.25);
    const reach = start + 2 * half + f.px(T.numberGap);
    const text = formatGain(preview.dw);
    const x = ship.x + heading.x * (reach + f.px(24) * Math.abs(heading.x));
    this.readout(f, power, x, ship.y + heading.y * reach, spot);
    this.glyphs.text(text, spot.x, spot.y, f.px(T.number), color, 1);
    this.drawWindUp(f, power, spot.x, spot.y);
  }

  /** The speed wound up by reeling in, under the release gain. A turning dial tells the two apart. */
  private drawWindUp(f: StageFrame, p: SpinPower, near: number, yTop: number): void {
    const text = formatGain(p.windUp);
    this.wound.value = Number(text);
    if (this.wound.value === 0) return;
    const { number } = TUNING.arrow;
    const T = TUNING.readout;
    const beat = 1 + p.full * T.beat * Math.sin(this.uniforms.uTime.value * T.beatRate);
    const grown = beat * lerp(T.windUp, T.windUpFull, clamp(p.windUp / T.windFull, 0, 1));
    const height = f.px(number * grown);
    const y = yTop - f.px(number * T.drop) - 0.5 * height;
    const dial = f.px(T.dial) * (grown / T.windUp);
    const color = this.color.copy(MEDALS.gold).lerp(WHITE, 0.6 * p.full);
    // The dial and the digits stay inside the picture together.
    const room = f.view.halfWidth - T.span * height;
    const x = clamp(near + f.px(T.dial), f.view.x - room, f.view.x + room);
    this.rings.ring(RingKind.Line, x - T.dialAt * height, y, dial, dial, {
      color,
      alpha: 1,
      width: this.width(2.4, f),
      start: p.angle,
      sweep: 0.75 * TAU,
      glow: 0.3,
    });
    Object.assign(this.wound, { x, y, height });
    this.glyphs.text(text, x, y, height, color, 1);
    if (p.full > 0.5) {
      const size = f.px(number * T.max);
      this.glyphs.text('MAX', x, y - 0.5 * height - size, size, color, 1);
    }
  }

  dispose(): void {
    for (const b of [this.orbits, this.rings, this.glyphs]) b.dispose();
    this.digits.dispose();
    this.object.removeFromParent();
  }
}
export { ICON };
