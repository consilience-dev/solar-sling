import { Color, type PerspectiveCamera, Vector3 } from 'three';
import { type CruiseState, type GameEvent, type LegSpec, SHIP_RADIUS_CU } from '@/contracts';
import { GAME_COLORS } from '../core/palettes';
import { nextLandmarks, ringRadiusOf } from './landmarks';
import { Glyph, type Marks, RESOURCE_GLYPH } from './marks';
import type { Mastery } from './mastery';
import { type CruisePose, hazardAt, simSpeedOf } from './pose';

const TUNING = {
  ring: {
    widthPx: 6,
    innerWidthPx: 2,
    /** Share of the full width for rings that are not the next one. */
    laterWidth: 0.6,
    /** Radius of the thin inner line, relative to the ring. */
    inner: 0.93,
    dashes: 48,
    crawl: 0.12,
    /** Brightness and opacity: next ring to fly, later rings, rings of other destinations. */
    next: [2.6, 1],
    later: [1.5, 0.85],
    other: [0.8, 0.25],
    missedAlpha: 0.12,
    /** Rings further away than this fade out, cu. */
    far: 3400,
    pulse: 0.25,
    pulseRate: 5,
    /** Later rings whose line passes this close to the reticle on screen fade to `crowdAlpha`. */
    crowdPx: 90,
    crowdAlpha: 0.4,
  },
  magnetAhead: 48,
  flash: { seconds: 0.55, grow: 0.5, gain: 5, widthPx: 7 },
  guide: { from: 26, to: 420, step: 30, size: 0.8, minPx: 2.2, maxPx: 7, alpha: 0.9, speed: 60 },
  reticle: { px: 44, otherPx: 13, otherAlpha: 0.6, labelPx: 13, labelDrop: 78, edge: 0.88 },
  /** Screen area of the ship. The distance moves above a marker that is close to it, and the marker fades. */
  ship: { x: 125, y: 75, dim: 0.35 },
  hazard: {
    /** Seconds of flight in which a hazard gets its outline, and the last ones in which it blinks. */
    look: 5,
    urgent: 1.6,
    /** Dots from a drifting rock to where it will be when the ship gets there. */
    drift: { dots: 6, minMove: 12, size: 2.4, minPx: 5, maxPx: 9, alpha: 1 },
    /** Extra distance from the path within which a hazard is worth marking, cu. */
    corridor: 130,
    dashes: 36,
    widthPx: 3.4,
    blinkRate: 9,
    /** A warning sign this close to the distance label moves below it. */
    labelClear: { x: 100, y: 50, drop: 54 },
    warningPx: 26,
  },
  /** Clear lane of a landmark: a gate at each end and dots between them. */
  lane: {
    /** Only the nearest places show their lane, so that gates do not pile up around the target. */
    shown: 2,
    far: 2200,
    full: 900,
    alpha: 0.8,
    widthPx: 3,
    corners: 4,
    fill: 0.42,
    dots: 9,
    dotsFrom: 1200,
    crawl: 0.35,
  },
  flyby: {
    look: 7,
    dashes: 24,
    widthPx: 2.2,
    /** Arrows on the ring that point inward: pass through here. */
    arrows: { count: 4, at: 0.88, size: 7, minPx: 13, maxPx: 24 },
  },
  pickup: { look: 5.5, hideNear: 70, size: 3.2, minPx: 9, maxPx: 26 },
  arc: { px: 74, drop: 6, showBelow: 0.999, snapSeconds: 0.45 },
  inset: { right: 58, y: -60, width: 170, height: 230, lateral: 1500, margin: 14 },
  /** Upright phones: a small map in the free band below the HUD's top rows, clear of the target. */
  insetNarrow: { below: 0.8, right: 10, y: 185, width: 100, height: 130, margin: 10 },
};

const WHITE = new Color(1, 1, 1);
const GOLD = new Color(1, 0.72, 0.28);
const PANEL = new Color(0.35, 0.8, 0.95);
/** Safe lanes. Pale mint keeps them apart from cyan rings and orange hazards. */
const LANE = new Color(0.62, 1, 0.8);
const DIM = new Color(0.45, 0.6, 0.85);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Index of the first pending ring of a destination in `ringState`, or -1. Also its ring number. */
export function nextRing(leg: LegSpec, ringState: Uint8Array, destination: number): number {
  let base = 0;
  for (let d = 0; d < destination; d++) base += leg.destinations[d]!.rings.length / 3;
  const count = leg.destinations[destination]!.rings.length / 3;
  for (let i = 0; i < count; i++) if (ringState[base + i] === 0) return i;
  return -1;
}

/**
 * Everything the ship's computer draws: rings, reticles, guide line, hazard outlines, pickup icons,
 * dodge arc and the top-down inset. True positions, reserved colours, no relativity.
 */
export class Navigation {
  private leg: LegSpec | null = null;
  private flash = new Float32Array(0);
  private flashClean = new Uint8Array(0);
  private snap = 0;
  private labelShown = false;
  private labelX = 0;
  private labelY = 0;
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly c = new Vector3();
  private readonly d = new Vector3();

  constructor(private readonly marks: Marks) {}

  load(leg: LegSpec): void {
    this.leg = leg;
    const rings = leg.destinations.reduce((n, d) => n + d.rings.length / 3, 0);
    this.flash = new Float32Array(rings);
    this.flashClean = new Uint8Array(rings);
    this.snap = 0;
  }

  handle(events: readonly GameEvent[]): void {
    const { leg } = this;
    if (!leg) return;
    for (const e of events) {
      if (e.type === 'ringPass') {
        let i = e.index;
        for (let d = 0; d < e.destination; d++) i += leg.destinations[d]!.rings.length / 3;
        this.flash[i] = TUNING.flash.seconds;
        this.flashClean[i] = e.clean ? 1 : 0;
      } else if (e.type === 'dodgeReset') this.snap = TUNING.arc.snapSeconds;
    }
  }

  /** World position that target cam looks at. */
  targetPosition(s: CruiseState, out: Vector3): Vector3 {
    const d = s.leg.destinations.find((x) => x.nodeId === s.targetNode) ?? s.leg.destinations[0];
    return d ? out.set(d.x, d.y, -s.leg.length) : out.set(0, 0, -s.leg.length);
  }

  draw(
    s: CruiseState,
    pose: CruisePose,
    mastery: Mastery,
    camera: PerspectiveCamera,
    speed: number,
    time: number,
    dt: number,
  ): void {
    if (!this.leg) return;
    this.marks.begin(camera);
    this.rings(s, pose, camera, time, dt);
    this.guide(s, pose, time);
    this.reticles(s, pose, camera, time);
    this.lanes(s, pose, time);
    this.hazards(s, pose, camera, speed, time);
    this.pickups(s, pose, speed, time);
    if (mastery.flow) this.magnet(s, pose, time);
    this.dodgeArc(pose, mastery, camera, dt);
    this.inset(s, pose, time, camera.aspect);
    this.marks.end();
  }

  private rings(
    s: CruiseState,
    pose: CruisePose,
    camera: PerspectiveCamera,
    time: number,
    dt: number,
  ): void {
    const { ring, flash } = TUNING;
    const { marks } = this;
    const { cleanRingFraction } = s.balance.cruise;
    const eye = camera.position;
    const focal = 540 / Math.tan((camera.fov * Math.PI) / 360);
    let k = 0;
    s.leg.destinations.forEach((d, di) => {
      const chosen = d.nodeId === s.targetNode;
      const next = nextRing(s.leg, s.ringState, di);
      for (let i = 0; i * 3 < d.rings.length; i++, k++) {
        const x = d.rings[i * 3]!;
        const y = d.rings[i * 3 + 1]!;
        const z = -d.rings[i * 3 + 2]!;
        const left = this.flash[k]!;
        if (left > 0) {
          this.flash[k] = Math.max(0, left - dt);
          const t = 1 - left / flash.seconds;
          const color = this.flashClean[k] ? GOLD : GAME_COLORS.anchor;
          // The ring is behind the camera by now, so the flash travels with the ship.
          const at = pose.position;
          const r = s.leg.ringRadius * (0.35 + flash.grow * t);
          const gain = flash.gain * (this.flashClean[k] ? 1.5 : 1);
          const fade = (1 - t) ** 1.5;
          marks.hoop(at.x, at.y, at.z - 30, r, color, gain, fade, {
            widthPx: flash.widthPx * (1 - t) + 1,
          });
          if (this.flashClean[k])
            marks.hoop(at.x, at.y, at.z - 30, r * 0.7, WHITE, gain, fade * 0.7, { widthPx: 2 });
        }
        const ahead = pose.position.z - z;
        if (ahead < 0) continue;
        const R = ringRadiusOf(s.leg, i, d.rings.length / 3);
        const state = s.ringState[k];
        const [gain, alpha] = !chosen ? ring.other : i === next ? ring.next : ring.later;
        let a = alpha! * (1 - clamp01((ahead / ring.far) * 1.6 - 0.6));
        if (state === 2) a = Math.min(a, ring.missedAlpha);
        if (chosen && i !== next) {
          const near = eye.z - z;
          const far = eye.z + s.leg.length;
          if (near > 0 && far > 0) {
            const offset = Math.hypot(
              (x - eye.x) / near - (d.x - eye.x) / far,
              (y - eye.y) / near - (d.y - eye.y) / far,
            );
            const gap = Math.abs(offset - R / near) * focal;
            a *= ring.crowdAlpha + (1 - ring.crowdAlpha) * clamp01(gap / ring.crowdPx);
          }
        }
        const beat = chosen && i === next ? 1 + ring.pulse * Math.sin(time * ring.pulseRate) : 1;
        const color = GAME_COLORS.anchor;
        marks.hoop(x, y, z, R, color, gain! * beat, a, {
          widthPx: ring.widthPx * (chosen && i === next ? 1 : ring.laterWidth),
        });
        marks.hoop(x, y, z, R * ring.inner, color, gain!, a * 0.7, {
          widthPx: ring.innerWidthPx,
          dashes: ring.dashes,
          fill: 0.6,
          turn: time * ring.crawl,
        });
        if (chosen && i === next) {
          marks.hoop(x, y, z, R * cleanRingFraction, GOLD, 1.3, a * 0.75, {
            widthPx: 1.6,
            dashes: 16,
            fill: 0.45,
            turn: -time * ring.crawl * 2,
          });
        }
      }
    });
  }

  /** Dots from the ship through the pending rings to the chosen destination. */
  private guide(s: CruiseState, pose: CruisePose, time: number): void {
    const { guide } = TUNING;
    const di = s.leg.destinations.findIndex((d) => d.nodeId === s.targetNode);
    const d = s.leg.destinations[di];
    if (!d) return;
    const from = this.a.copy(pose.position);
    const to = this.b;
    const count = d.rings.length / 3;
    let i = nextRing(s.leg, s.ringState, di);
    let travelled = 0;
    let at = guide.from + guide.step - ((time * guide.speed) % guide.step);
    while (at < guide.to) {
      const last = i < 0 || i >= count;
      if (last) to.set(d.x, d.y, -s.leg.length);
      else to.set(d.rings[i * 3]!, d.rings[i * 3 + 1]!, -d.rings[i * 3 + 2]!);
      const length = from.distanceTo(to);
      while (at < travelled + length && at < guide.to) {
        const p = this.c.lerpVectors(from, to, (at - travelled) / Math.max(length, 1e-3));
        const fade = clamp01((at - guide.from) / 40) * (1 - at / guide.to);
        this.marks.glyph(
          Glyph.Dot,
          p.x,
          p.y,
          p.z,
          guide.size,
          guide.minPx,
          guide.maxPx,
          GAME_COLORS.anchor,
          1.5,
          guide.alpha * fade,
        );
        at += guide.step;
      }
      travelled += length;
      from.copy(to);
      if (last) break;
      i++;
    }
  }

  private reticles(
    s: CruiseState,
    pose: CruisePose,
    camera: PerspectiveCamera,
    time: number,
  ): void {
    const { reticle } = TUNING;
    const { marks } = this;
    const halfWidth = 540 * camera.aspect;
    this.labelShown = false;
    for (const d of s.leg.destinations) {
      const chosen = d.nodeId === s.targetNode;
      const p = this.a.set(d.x, d.y, -s.leg.length);
      const distance = p.distanceTo(pose.position);
      const behind = this.b.copy(p).applyMatrix4(camera.matrixWorldInverse).z > 0;
      p.project(camera);
      let [x, y] = behind ? [-p.x, -p.y] : [p.x, p.y];
      const reach = Math.max(Math.abs(x), Math.abs(y));
      if (behind || reach > reticle.edge) {
        if (!chosen) continue;
        const k = reticle.edge / Math.max(reach, 1e-3);
        x *= k;
        y *= k;
        const turn = Math.atan2(-x * halfWidth, y * 540);
        marks.screenGlyph(
          Glyph.Arrow,
          x * halfWidth,
          y * 540,
          22,
          GAME_COLORS.anchor,
          2.4,
          1,
          0,
          turn,
        );
        continue;
      }
      const sx = x * halfWidth;
      const sy = y * 540;
      if (!chosen) {
        marks.screenGlyph(Glyph.Diamond, sx, sy, reticle.otherPx, DIM, 1.2, reticle.otherAlpha);
        continue;
      }
      const breathe = 0.5 + 0.5 * Math.sin(time * 3);
      const { ship } = TUNING;
      const at = this.b.copy(pose.position).project(camera);
      const beside = Math.abs(at.x * halfWidth - sx) < ship.x;
      const above = sy - at.y * 540;
      const covers = beside && Math.abs(above) < ship.y;
      const labelCovers = beside && Math.abs(above - reticle.labelDrop) < ship.y;
      const labelY = sy + (covers || labelCovers ? reticle.labelDrop : -reticle.labelDrop);
      const alpha = covers ? ship.dim : 1;
      marks.screenGlyph(Glyph.Reticle, sx, sy, reticle.px, GAME_COLORS.anchor, 2.4, alpha, breathe);
      const ly = (distance / s.leg.length) * s.leg.legLy;
      const label = `${Math.round(ly)} LY`;
      this.labelShown = true;
      this.labelX = sx;
      this.labelY = labelY;
      marks.screenText(label, sx, labelY, reticle.labelPx, GAME_COLORS.anchor, 1.3, 0.95);
    }
  }

  /** The safe way through each landmark. */
  private lanes(s: CruiseState, pose: CruisePose, time: number): void {
    const { lane } = TUNING;
    const { marks } = this;
    for (const { gap } of nextLandmarks(s.leg, -pose.position.z, lane.shown)) {
      const a = this.a.set(gap.ax, gap.ay, -gap.az);
      const b = this.b.set(gap.bx, gap.by, -gap.bz);
      const style = { widthPx: lane.widthPx, dashes: lane.corners, fill: lane.fill, turn: 0.45 };
      const show = (p: Vector3) => {
        const ahead = pose.position.z - p.z;
        // A gate fades as the ship flies through it instead of cutting across the view.
        return ahead <= 0
          ? 0
          : clamp01((lane.far - ahead) / (lane.far - lane.full)) * clamp01(ahead / gap.radius);
      };
      for (const p of [a, b])
        marks.hoop(p.x, p.y, p.z, gap.radius, LANE, 1.3, lane.alpha * show(p), style);
      for (let i = 0; i < lane.dots; i++) {
        const p = this.c.lerpVectors(a, b, (i + ((time * lane.crawl) % 1)) / lane.dots);
        const ahead = pose.position.z - p.z;
        if (ahead < 20) continue;
        const alpha = lane.alpha * clamp01(2 - (2 * ahead) / lane.dotsFrom);
        marks.glyph(Glyph.Dot, p.x, p.y, p.z, 1.2, 1.6, 5, LANE, 1.5, alpha);
      }
    }
  }

  private hazards(
    s: CruiseState,
    pose: CruisePose,
    camera: PerspectiveCamera,
    speed: number,
    time: number,
  ): void {
    const { hazard, flyby } = TUNING;
    const { marks } = this;
    const { position: p, heading: n } = pose;
    const simSpeed = simSpeedOf(s, pose.beta);
    s.leg.hazards.forEach((h, i) => {
      const used = s.hazardFlag[i] !== 0;
      if (used && h.kind === 'debris') return;
      const at = hazardAt(h, pose.t, this.d);
      const dz = p.z + at.z;
      if (dz < -h.radius || dz > speed * flyby.look) return;
      const along = Math.max(0, dz / Math.max(0.2, -n.z));
      const miss = Math.hypot(p.x + n.x * along - at.x, p.y + n.y * along - at.y);
      const seconds = along / speed;
      const later = hazardAt(h, pose.t + along / simSpeed, this.c);
      const meets = Math.hypot(p.x + n.x * along - later.x, p.y + n.y * along - later.y);
      if (h.kind === 'rogue' && !used) {
        const near = 1 - clamp01(seconds / flyby.look);
        marks.hoop(at.x, at.y, -at.z, h.flybyRadius, GAME_COLORS.gain, 1.7, 0.25 + 0.75 * near, {
          widthPx: flyby.widthPx,
          dashes: flyby.dashes,
          fill: 0.55,
          turn: -time * 0.25,
        });
        const { arrows } = flyby;
        for (let j = 0; j < arrows.count; j++) {
          const angle = ((j + 0.5) / arrows.count) * 2 * Math.PI;
          const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
          const r = h.flybyRadius * arrows.at;
          marks.glyph(
            Glyph.Arrow,
            at.x + r * cos,
            at.y + r * sin,
            -at.z,
            arrows.size,
            arrows.minPx,
            arrows.maxPx,
            GAME_COLORS.gain,
            1.8,
            0.25 + 0.75 * near,
            0,
            Math.atan2(cos, -sin),
          );
        }
      }
      if (seconds > hazard.look || Math.min(miss, meets) > h.radius + hazard.corridor) return;
      const onPath = meets < h.radius + 6;
      const near = 1 - clamp01(seconds / hazard.look);
      const urgent = onPath && seconds < hazard.urgent;
      const blink = urgent ? 0.6 + 0.4 * Math.sin(time * hazard.blinkRate) : 1;
      const alpha = (0.2 + 0.8 * near) * (onPath ? 1 : 0.55) * blink;
      const { drift } = hazard;
      if (Math.hypot(later.x - at.x, later.y - at.y) > drift.minMove) {
        for (let j = 1; j <= drift.dots; j++) {
          const q = this.b.lerpVectors(at, later, j / drift.dots);
          marks.glyph(
            Glyph.Dot,
            q.x,
            q.y,
            -q.z,
            drift.size,
            drift.minPx,
            drift.maxPx,
            GAME_COLORS.hazard,
            1.8,
            alpha * drift.alpha,
          );
        }
      }
      const drag = h.kind === 'darkCloud';
      marks.hoop(
        at.x,
        at.y,
        -at.z,
        h.radius,
        GAME_COLORS.hazard,
        onPath ? 2 : 1.2,
        alpha * (drag ? 0.7 : 1),
        {
          widthPx: hazard.widthPx,
          dashes: h.kind === 'debris' ? 0 : hazard.dashes,
          fill: drag ? 0.3 : 0.62,
          turn: time * 0.2,
          billboard: h.kind !== 'rogue',
        },
      );
      if (h.kind !== 'debris') {
        const { labelClear, warningPx } = hazard;
        const q = this.c.set(at.x, at.y, -at.z).project(camera);
        const covers =
          this.labelShown &&
          Math.abs(q.x * 540 * camera.aspect - this.labelX) < labelClear.x &&
          Math.abs(q.y * 540 - this.labelY) < labelClear.y;
        if (covers) {
          const y = this.labelY - labelClear.drop;
          marks.screenGlyph(Glyph.Warning, this.labelX, y, warningPx, GAME_COLORS.hazard, 2, alpha);
        } else
          marks.glyph(Glyph.Warning, at.x, at.y, -at.z, 8, 16, 34, GAME_COLORS.hazard, 2, alpha);
      }
    });
  }

  private pickups(s: CruiseState, pose: CruisePose, speed: number, time: number): void {
    const { pickup } = TUNING;
    s.leg.pickups.forEach((k, i) => {
      if (s.pickupTaken[i]) return;
      const dz = pose.position.z + k.z;
      if (dz < -4 || dz > speed * pickup.look) return;
      const near = 1 - clamp01(dz / (speed * pickup.look));
      const bob = 1 + 0.08 * Math.sin(time * 3 + i);
      const big = k.kind === 'fuel' && k.amount >= 15 ? 1.7 : 1;
      this.marks.glyph(
        RESOURCE_GLYPH[k.kind],
        k.x,
        k.y,
        -k.z,
        pickup.size * big * bob,
        pickup.minPx * big,
        pickup.maxPx * big,
        GAME_COLORS[k.kind],
        1.4,
        // Close up, the object itself is easy to see, so its icon steps aside.
        (0.25 + 0.75 * Math.sqrt(near)) * clamp01((dz - pickup.hideNear) / pickup.hideNear),
      );
    });
  }

  /** Reach of the pickup magnet, shown while flow widens it. */
  private magnet(s: CruiseState, pose: CruisePose, time: number): void {
    const { pickupRadiusScale, flowPickupMul } = s.balance.cruise;
    const reach = s.stats.pickupRadius * pickupRadiusScale * flowPickupMul + SHIP_RADIUS_CU;
    // At the ship itself the circle would be wider than the screen, so it flies a little ahead.
    const { x, y, z } = this.a
      .copy(pose.position)
      .addScaledVector(pose.heading, TUNING.magnetAhead);
    this.marks.hoop(x, y, z, reach, GOLD, 1.2, 0.45, {
      widthPx: 1.8,
      dashes: 40,
      fill: 0.3,
      turn: time * 0.5,
    });
  }

  /** Dodge readiness as an arc under the ship. It snaps full with a flash on a reset. */
  private dodgeArc(pose: CruisePose, m: Mastery, camera: PerspectiveCamera, dt: number): void {
    const { arc } = TUNING;
    this.snap = Math.max(0, this.snap - dt);
    const snap = this.snap / arc.snapSeconds;
    if (m.dodgeReady >= arc.showBelow && snap <= 0) return;
    const p = this.a.copy(pose.position).project(camera);
    const x = p.x * 540 * camera.aspect;
    const y = p.y * 540 - arc.drop;
    const px = arc.px * (1 + 0.25 * snap);
    const ready = snap > 0 ? 1 : m.dodgeReady;
    const color = snap > 0 ? WHITE : GAME_COLORS.anchor;
    this.marks.screenGlyph(
      Glyph.Arc,
      x,
      y,
      px,
      color,
      1.4 + 3 * snap,
      snap > 0 ? snap : 0.9,
      ready,
    );
  }

  /** Top-down map of the leg at rest: x across, destinations at the top. */
  private inset(s: CruiseState, pose: CruisePose, time: number, aspect: number): void {
    const narrow = aspect < TUNING.insetNarrow.below;
    const t = { ...TUNING.inset, ...(narrow ? TUNING.insetNarrow : {}) };
    const { marks } = this;
    const cx = 540 * aspect - t.right - t.width / 2;
    const half = t.height / 2;
    const lateral =
      1.15 * s.leg.destinations.reduce((m, d) => Math.max(m, Math.abs(d.x)), t.lateral);
    marks.screenGlyph(Glyph.Panel, cx, t.y, half / 0.94, PANEL, 0.9, 1, t.width / t.height);
    const X = (x: number) => cx + Math.min(1, Math.max(-1, x / lateral)) * (t.width / 2 - t.margin);
    const Y = (z: number) =>
      t.y - half + t.margin + clamp01(z / s.leg.length) * (t.height - 2 * t.margin);
    const scale = (t.height - 2 * t.margin) / s.leg.length;
    for (const l of s.leg.landmarks ?? [])
      marks.screenGlyph(
        Glyph.Circle,
        X(l.x),
        Y(l.z),
        Math.max(6, l.radius * scale),
        LANE,
        0.8,
        l.z < -pose.position.z ? 0.15 : 0.45,
      );
    s.leg.hazards.forEach((h, i) => {
      if (s.hazardFlag[i] !== 0 && h.kind === 'debris') return;
      const px = Math.max(2, h.radius * scale * 1.3);
      const at = hazardAt(h, pose.t, this.d);
      const alpha = at.z < -pose.position.z ? 0.25 : 0.8;
      marks.screenGlyph(Glyph.Dot, X(at.x), Y(at.z), px, GAME_COLORS.hazard, 0.9, alpha);
      if (h.kind === 'rogue')
        marks.screenGlyph(Glyph.Circle, X(at.x), Y(at.z), px + 4, GAME_COLORS.gain, 0.9, alpha);
    });
    let k = 0;
    for (const d of s.leg.destinations) {
      const chosen = d.nodeId === s.targetNode;
      for (let i = 0; i * 3 < d.rings.length; i++, k++) {
        const passed = s.ringState[k] === 1;
        const color = passed ? GAME_COLORS.gain : GAME_COLORS.anchor;
        const alpha = s.ringState[k] === 2 ? 0.2 : chosen ? 0.95 : 0.35;
        marks.screenGlyph(
          Glyph.Circle,
          X(d.rings[i * 3]!),
          Y(d.rings[i * 3 + 2]!),
          chosen ? 4 : 3,
          color,
          1,
          alpha,
        );
      }
      const pulse = chosen ? 7 + Math.sin(time * 3) : 5;
      marks.screenGlyph(
        chosen ? Glyph.Reticle : Glyph.Diamond,
        X(d.x),
        Y(s.leg.length),
        pulse,
        chosen ? GAME_COLORS.anchor : DIM,
        1.4,
        chosen ? 1 : 0.7,
      );
    }
    const turn = -Math.atan2(pose.heading.x, -pose.heading.z);
    marks.screenGlyph(
      Glyph.Arrow,
      X(pose.position.x),
      Y(-pose.position.z),
      8,
      WHITE,
      1.6,
      1,
      0,
      turn,
    );
  }
}
