import { Color, Group, type IUniform, Vector3 } from 'three';
import type { ReleasePreview, ResourceKind, TransitState } from '@/contracts';
import { clamp, lerp, smoothstep } from '@/core/dmath';
import { GAME_COLORS } from '../core/palettes';
import { eccentricAnomaly } from './kepler';
import type { OverlayUniforms } from './overlay/batch';
import { createDigitTexture } from './overlay/digits';
import { Glyph, GlyphBatch } from './overlay/glyphs';
import { OrbitBatch } from './overlay/orbits';
import { RingBatch, RingKind } from './overlay/rings';
import type { StageFrame } from './stage';
import { releaseGrade, type SwingWindow, swingWindow } from './swing';

const TAU = 2 * Math.PI;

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
  },
  core: { idle: 0.16, near: 0.5 },
  scoop: { idle: 0.5, active: 1 },
  tether: { width: 22, shipGap: 0.95 },
  arrow: { length: 118, half: 13, start: 1.9, number: 34, numberGap: 32 },
  best: { size: 9, width: 6 },
  heat: { gap: 14, width: 4, warnAt: 0.6 },
  path: { near: 5.2, far: 2.6, fade: 1, clear: 1.9 },
  pickup: { halfSu: 1.5, minPx: 15, bob: 0.22, bobRate: 2.4 },
  dock: { spacing: 7 },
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

/** The gameplay language of the slingshot stage: three draw calls, rebuilt every frame. */
export class TransitMarks {
  readonly object = new Group();
  readonly rings: RingBatch;
  readonly glyphs: GlyphBatch;
  private readonly orbits: OrbitBatch;
  private readonly uniforms: OverlayUniforms;
  private readonly digits = createDigitTexture();
  private readonly color = new Color();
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
    const grade = f.tethered && preview ? releaseGrade(preview, s.tWIn) : 0;
    this.drawPath(f, path, pathCount, f.tethered ? grade : null);
    if (f.tethered) this.drawTether(f, s, preview, grade);
    this.drawLocator(f);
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
      const target = f.eligible === body.id;
      const inRange = d <= ring;
      const near = 1 - smoothstep(1, T.approach, d / ring);
      const pulse = 0.5 + 0.5 * Math.sin(time * T.pulseRate);
      const others = f.tethered && !held ? 0.5 : 1;
      const alpha = (inRange ? T.inRange : lerp(T.idle, T.near, near)) * others;
      const dashes = Math.max(12, Math.round((TAU * ring) / T.dashSpacing));
      const swell = target ? f.px(3) * pulse : 0;
      this.rings.ring(RingKind.Double, at.x, at.y, ring + swell, ring + swell, {
        color: GAME_COLORS.anchor,
        alpha,
        gain: target ? 1.3 + 0.9 * pulse : 1,
        width: this.width(target ? TUNING.line * 1.35 : TUNING.line, f),
        gap: this.width(T.gap, f),
        dashes: held ? 0 : dashes,
        phase: time * T.crawl * (body.orbit?.dir ?? 1),
        glow: target ? 0.55 + 0.35 * pulse : inRange ? 0.35 : 0.12,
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

  private drawPickups(f: StageFrame, s: TransitState, time: number): void {
    const T = TUNING.pickup;
    const half = Math.max(T.halfSu, f.px(T.minPx));
    for (const p of f.spec.pickups) {
      if (s.pickupTaken[p.id]) continue;
      const at = f.pickupAt(p.id);
      const bob = Math.sin(time * T.bobRate + p.id * 1.7) * T.bob * half;
      this.glyphs.glyph(
        ICON[p.kind],
        at[0]!,
        at[1]! + bob,
        half,
        half,
        0,
        GAME_COLORS[p.kind],
        1,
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
    const tension = clamp(0.35 + 0.65 * Math.abs(grade), 0, 1);
    const tint = gradeColor(grade, this.color).lerp(GAME_COLORS.anchor, 1 - Math.abs(grade));
    this.glyphs.glyph(
      Glyph.Beam,
      ship.x + dx * mid,
      ship.y + dy * mid,
      (to - from) / 2,
      f.px(TUNING.tether.width),
      Math.atan2(dy, dx),
      tint,
      1,
      tension,
    );

    // The circle being flown, with the part that would grade as perfect in green.
    this.rings.ring(RingKind.Line, at.x, at.y, d, d, {
      color: GAME_COLORS.anchor,
      alpha: 0.4,
      width: this.width(TUNING.line * 0.8, f),
    });
    const { qualityGood, qualityPerfect } = s.balance.transit;
    if (preview) {
      for (const [quality, alpha, width] of [
        [qualityGood, 0.4, 0.7],
        [qualityPerfect, 1, 1],
      ] as const) {
        const w = swingWindow(s, at, preview, quality, this.window);
        if (w.half <= 0) continue;
        this.rings.ring(RingKind.Line, at.x, at.y, d, d, {
          color: GAME_COLORS.gain,
          alpha,
          gain: quality === qualityPerfect ? 1.4 : 1,
          width: this.width(TUNING.best.width * width, f),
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

    const heat = clamp(s.tSweep / s.stats.maxTetherAngle, 0, 1);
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
    // Kept inside the picture: on a phone the arrow can point off the edge.
    const { view } = f;
    const roomX = view.halfWidth - f.px(T.number * 1.6);
    const roomY = view.halfHeight - f.px(T.number);
    const x = ship.x + heading.x * (reach + f.px(24) * Math.abs(heading.x));
    const y = ship.y + heading.y * reach;
    this.glyphs.text(
      text,
      clamp(x, view.x - roomX, view.x + roomX),
      clamp(y, view.y - roomY, view.y + roomY),
      f.px(T.number),
      color,
      1,
    );
  }

  dispose(): void {
    for (const b of [this.orbits, this.rings, this.glyphs]) b.dispose();
    this.digits.dispose();
    this.object.removeFromParent();
  }
}
export { ICON };
