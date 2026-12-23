import type {
  BodySpec,
  BodyState,
  FrameInfo,
  GameEvent,
  HazardSpec,
  ReleasePreview,
  SystemSpec,
  TransitSimApi,
  TransitState,
  TransitView,
} from '@/contracts';
import { ShipMode } from '@/contracts';
import { makeRng } from '@/core';
import { COLORS, type DebugCanvas, disc } from './canvas';

const TUNING = {
  /** Camera (03-transit-spec §15). */
  viewSlow: 110,
  viewFast: 190,
  lookAhead: 0.3,
  cameraSeconds: 0.25,
  ringMargin: 1.15,
  stars: 260,
  starParallax: 0.25,
  trailPoints: 90,
  mapSize: 0.2,
  mapMinPx: 110,
  mapMaxPx: 190,
  shipPx: 9,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Shortest-way interpolation between two angles. */
export function lerpAngle(a: number, b: number, t: number): number {
  const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + turn * t;
}

const PLANET_FALLBACK: [string, string, string] = ['#30304a', '#7a7aa0', '#d0d0f0'];

function starColor(tempK: number): string {
  if (tempK < 3700) return '#ff7a4d';
  if (tempK < 5200) return '#ffb066';
  if (tempK < 6500) return '#ffe08a';
  if (tempK < 9000) return '#fff6e0';
  return '#a9c8ff';
}

/** Everything the slingshot needs to be playable, in plain Canvas 2D. */
export function createDebugTransitView(
  canvas: DebugCanvas,
  sim: Pick<TransitSimApi, 'bodyState' | 'pickupPos'>,
): TransitView {
  const { ctx } = canvas;
  let spec: SystemSpec | null = null;
  let stars: { x: number; y: number; r: number; a: number }[] = [];
  let trail: { x: number; y: number }[] = [];
  let camera: { x: number; y: number; view: number } | null = null;
  let scale = 1;
  const body: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
  const point = new Float64Array(2);

  const sx = (x: number) => canvas.width / 2 + (x - camera!.x) * scale;
  const sy = (y: number) => canvas.height / 2 - (y - camera!.y) * scale;

  function moveCamera(s: TransitState, x: number, y: number, dt: number, stage: SystemSpec) {
    const beta = Math.tanh(s.w);
    let view = lerp(TUNING.viewSlow, TUNING.viewFast, beta);
    let tx = x;
    let ty = y;
    const tethered = s.mode === ShipMode.Tethered;
    if (tethered) {
      const b = sim.bodyState(stage, s.tBody, s.t, body);
      // The whole swing stays in the picture.
      view = Math.max(view, 2 * s.tRadius * TUNING.ringMargin);
      tx = b.x;
      ty = b.y;
    } else {
      tx += Math.sin(s.bearing) * view * TUNING.lookAhead;
      ty += Math.cos(s.bearing) * view * TUNING.lookAhead;
    }
    if (!camera) camera = { x: tx, y: ty, view };
    const k = 1 - Math.exp(-dt / TUNING.cameraSeconds);
    camera.x = lerp(camera.x, tx, k);
    camera.y = lerp(camera.y, ty, k);
    camera.view = lerp(camera.view, view, k);
    scale = canvas.height / camera.view;
  }

  function drawStars() {
    ctx.fillStyle = '#cfd8ff';
    const { width, height } = canvas;
    for (const star of stars) {
      const x = star.x * width - camera!.x * scale * TUNING.starParallax;
      const y = star.y * height + camera!.y * scale * TUNING.starParallax;
      ctx.globalAlpha = star.a;
      disc(ctx, ((x % width) + width) % width, ((y % height) + height) % height, star.r);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawOrbit(b: BodySpec, t: number, stage: SystemSpec) {
    if (!b.orbit) return;
    const { a, e, argPeri } = b.orbit;
    let cx = 0;
    let cy = 0;
    if (b.parent >= 0) {
      const p = sim.bodyState(stage, b.parent, t, body);
      cx = p.x;
      cy = p.y;
    }
    cx -= a * e * Math.cos(argPeri);
    cy -= a * e * Math.sin(argPeri);
    ctx.beginPath();
    ctx.ellipse(
      sx(cx),
      sy(cy),
      a * scale,
      a * Math.sqrt(1 - e * e) * scale,
      -argPeri,
      0,
      2 * Math.PI,
    );
    ctx.strokeStyle = COLORS.faint;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawBody(b: BodySpec, s: TransitState, t: number, stage: SystemSpec) {
    const { x: bx, y: by, vx, vy, radius } = sim.bodyState(stage, b.id, t, body);
    const x = sx(bx);
    const y = sy(by);
    const r = radius * scale;
    if (b.heat) {
      const heat = ctx.createRadialGradient(x, y, r, x, y, Math.max(r + 1, b.heat.radius * scale));
      heat.addColorStop(0, 'rgba(255, 120, 50, 0.4)');
      heat.addColorStop(1, 'rgba(255, 120, 50, 0)');
      ctx.fillStyle = heat;
      disc(ctx, x, y, b.heat.radius * scale);
      ctx.fill();
    }
    if (b.scoop) {
      ctx.strokeStyle = COLORS.resource[b.scoop.resource];
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = (b.scoop.outer - b.scoop.inner) * scale;
      disc(ctx, x, y, ((b.scoop.outer + b.scoop.inner) / 2) * scale);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (b.anchor) {
      const ring = b.anchor.ringRadius * s.stats.anchorRingMul;
      const inRange = Math.hypot(s.x - bx, s.y - by) <= ring;
      const isHeld = s.mode === ShipMode.Tethered && s.tBody === b.id;
      ctx.strokeStyle = COLORS.anchor;
      ctx.globalAlpha = isHeld ? 0.25 : inRange ? 0.95 : 0.4;
      ctx.lineWidth = inRange ? 2.5 : 1.5;
      ctx.setLineDash(inRange ? [] : [8, 7]);
      disc(ctx, x, y, ring * scale);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
    const { visual } = b;
    if (visual.type === 'star') {
      const color = starColor(visual.tempK);
      const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 2.4);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(255, 180, 90, 0)');
      ctx.fillStyle = glow;
      disc(ctx, x, y, r * 2.4);
      ctx.fill();
      ctx.fillStyle = color;
      disc(ctx, x, y, r);
      ctx.fill();
    } else if (visual.type === 'blackHole') {
      if (visual.disk) {
        ctx.strokeStyle = 'rgba(255, 170, 90, 0.35)';
        ctx.lineWidth = Math.max(1, (visual.disk.outer - visual.disk.inner) * scale);
        disc(ctx, x, y, ((visual.disk.outer + visual.disk.inner) / 2) * scale);
        ctx.stroke();
      }
      ctx.fillStyle = '#000';
      disc(ctx, x, y, r);
      ctx.fill();
      ctx.strokeStyle = '#ffd9a0';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (visual.type === 'neutronStar') {
      ctx.fillStyle = '#dff1ff';
      disc(ctx, x, y, r);
      ctx.fill();
    } else if (visual.type === 'station') {
      ctx.fillStyle = '#ff8fd0';
      ctx.fillRect(x - r, y - r / 2, 2 * r, r);
      ctx.strokeStyle = COLORS.text;
      ctx.strokeRect(x - r, y - r / 2, 2 * r, r);
    } else {
      const colors = visual.type === 'planet' ? visual.palette : PLANET_FALLBACK;
      const shade = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      shade.addColorStop(0, colors[2]);
      shade.addColorStop(0.55, colors[1]);
      shade.addColorStop(1, colors[0]);
      ctx.fillStyle = shade;
      disc(ctx, x, y, r);
      ctx.fill();
    }
    drawMotion(x, y, vx, vy, r);
  }

  /** Arrow along the body's motion: leaving that way gains speed. Green when it points coreward. */
  function drawMotion(x: number, y: number, vx: number, vy: number, r: number) {
    const speed = Math.hypot(vx, vy);
    if (speed < 0.01) return;
    const from = r + 5;
    const to = from + 14 + speed * 70;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(-vy, vx));
    ctx.strokeStyle = vy > speed / 2 ? COLORS.gain : COLORS.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(from, 0);
    ctx.lineTo(to, 0);
    ctx.moveTo(to - 5, -4);
    ctx.lineTo(to, 0);
    ctx.lineTo(to - 5, 4);
    ctx.stroke();
    ctx.restore();
  }

  function wedge(x: number, y: number, from: number, to: number, angle: number, half: number) {
    ctx.beginPath();
    ctx.arc(x, y, to * scale, -angle - half, -angle + half);
    ctx.arc(x, y, from * scale, -angle + half, -angle - half, true);
    ctx.closePath();
  }

  function drawHazard(h: HazardSpec, s: TransitState, t: number, rock: number, stage: SystemSpec) {
    const { x: bx, y: by, radius } = sim.bodyState(stage, h.body, t, body);
    const x = sx(bx);
    const y = sy(by);
    ctx.strokeStyle = COLORS.hazard;
    ctx.fillStyle = 'rgba(255, 122, 60, 0.22)';
    ctx.lineWidth = 1.5;
    switch (h.kind) {
      case 'beam':
        for (let i = 0; i < h.count; i++) {
          const angle = h.phase0 + h.angVel * t + (i * 2 * Math.PI) / h.count;
          wedge(x, y, h.innerRadius, h.length, angle, h.halfWidth);
          ctx.fill();
          ctx.stroke();
        }
        break;
      case 'flare':
        for (const e of h.events) {
          if (t < e.t0 - e.warn) continue;
          const front = radius + e.speed * (t - e.t0);
          if (t < e.t0) {
            ctx.setLineDash([6, 6]);
            wedge(x, y, radius, e.range, e.angle, e.halfWidth);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (front <= e.range) {
            wedge(x, y, front - e.thickness / 2, front + e.thickness / 2, e.angle, e.halfWidth);
            ctx.fill();
            ctx.stroke();
          }
        }
        break;
      case 'belt':
        h.rocks.forEach((r, i) => {
          if (s.rockGone[rock + i]) return;
          const angle = r.angle0 + h.dir * h.angVelRef * (h.rRef / r.r) ** 1.5 * t;
          disc(
            ctx,
            sx(bx + r.r * Math.cos(angle)),
            sy(by + r.r * Math.sin(angle)),
            r.radius * scale,
          );
          ctx.fill();
          ctx.stroke();
        });
        break;
      case 'shell': {
        const front = h.speed * (t - h.t0);
        if (front <= 0 || front >= h.maxRadius) break;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = Math.max(2, h.thickness * scale);
        disc(ctx, x, y, front * scale);
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
      case 'jet':
        wedge(x, y, h.innerRadius, h.length, h.angle, h.halfWidth);
        ctx.fillStyle = 'rgba(150, 120, 255, 0.25)';
        ctx.fill();
        ctx.stroke();
        break;
    }
  }

  function drawRim(stage: SystemSpec) {
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 2;
    disc(ctx, sx(0), sy(0), stage.radius * scale);
    ctx.stroke();
    ctx.strokeStyle = COLORS.gain;
    ctx.lineWidth = 7;
    for (const bearing of stage.exitBearings) {
      const angle = bearing - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(sx(0), sy(0), stage.radius * scale, angle - 0.06, angle + 0.06);
      ctx.stroke();
    }
  }

  function drawTether(
    s: TransitState,
    x: number,
    y: number,
    t: number,
    p: ReleasePreview,
    stage: SystemSpec,
  ) {
    const b = sim.bodyState(stage, s.tBody, t, body);
    const color = p.dw >= 0 ? COLORS.gain : COLORS.loss;
    ctx.strokeStyle = COLORS.anchor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx(b.x), sy(b.y));
    ctx.lineTo(sx(x), sy(y));
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    disc(ctx, sx(b.x), sy(b.y), s.tRadius * scale);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Where on the circle the best release is.
    const best = {
      x: b.x + s.tDir * Math.cos(p.bearingBest) * s.tRadius,
      y: b.y - s.tDir * Math.sin(p.bearingBest) * s.tRadius,
    };
    ctx.fillStyle = COLORS.gain;
    disc(ctx, sx(best.x), sy(best.y), 5);
    ctx.fill();
    arrow(sx(x), sy(y), p.bearing, 34 + Math.min(60, Math.abs(p.dw) * 250), color);
    ctx.fillStyle = color;
    ctx.font = '600 15px "Exo 2 Variable", sans-serif';
    ctx.fillText(`${p.dw >= 0 ? '+' : ''}${p.dw.toFixed(3)}`, sx(x) + 16, sy(y) - 14);
  }

  function arrow(x: number, y: number, bearing: number, length: number, color: string) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(bearing);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(0, -length);
    ctx.moveTo(-6, -length + 8);
    ctx.lineTo(0, -length);
    ctx.lineTo(6, -length + 8);
    ctx.stroke();
    ctx.restore();
  }

  function drawShip(s: TransitState, x: number, y: number) {
    trail.push({ x, y });
    if (trail.length > TUNING.trailPoints) trail = trail.slice(-TUNING.trailPoints);
    ctx.strokeStyle = COLORS.anchor;
    ctx.lineWidth = 2;
    for (let i = 1; i < trail.length; i++) {
      ctx.globalAlpha = (i / trail.length) * 0.6;
      ctx.beginPath();
      ctx.moveTo(sx(trail[i - 1]!.x), sy(trail[i - 1]!.y));
      ctx.lineTo(sx(trail[i]!.x), sy(trail[i]!.y));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (s.mode === ShipMode.Dead) return;
    const r = TUNING.shipPx;
    ctx.globalAlpha = s.invuln > 0 ? 0.5 : 1;
    ctx.fillStyle = '#e8ecff';
    ctx.beginPath();
    ctx.ellipse(sx(x), sy(y), r * 1.3, r * 0.6, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = COLORS.gain;
    ctx.beginPath();
    ctx.arc(sx(x), sy(y) - r * 0.2, r * 0.6, Math.PI, 0);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** Whole stage in the corner, so the player can plan ahead. */
  function drawMap(x: number, y: number, t: number, stage: SystemSpec) {
    const size = Math.min(
      TUNING.mapMaxPx,
      Math.max(TUNING.mapMinPx, canvas.height * TUNING.mapSize),
    );
    const cx = canvas.width - size / 2 - canvas.width * 0.04;
    const cy = canvas.height / 2;
    const k = size / 2 / stage.radius;
    ctx.fillStyle = 'rgba(8, 8, 28, 0.6)';
    disc(ctx, cx, cy, size / 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = COLORS.gain;
    ctx.lineWidth = 3;
    for (const bearing of stage.exitBearings) {
      ctx.beginPath();
      ctx.arc(cx, cy, size / 2, bearing - Math.PI / 2 - 0.1, bearing - Math.PI / 2 + 0.1);
      ctx.stroke();
    }
    for (const b of stage.bodies) {
      const p = sim.bodyState(stage, b.id, t, body);
      ctx.fillStyle = b.visual.type === 'star' ? '#ffd98a' : '#9fb4ff';
      disc(ctx, cx + p.x * k, cy - p.y * k, Math.max(1.5, p.radius * k));
      ctx.fill();
    }
    ctx.fillStyle = COLORS.anchor;
    disc(ctx, cx + x * k, cy - y * k, 3);
    ctx.fill();
  }

  return {
    async load(next) {
      spec = next;
      camera = null;
      trail = [];
      const rng = makeRng(next.seed).fork('debug-stars');
      stars = Array.from({ length: TUNING.stars }, () => ({
        x: rng.float(),
        y: rng.float(),
        r: rng.range(0.4, 1.5),
        a: rng.range(0.2, 0.9),
      }));
    },
    update(prev, curr, frame: FrameInfo, _events: readonly GameEvent[], preview, path, count) {
      if (!spec) return;
      const t = lerp(prev.t, curr.t, frame.alpha);
      let x = lerp(prev.x, curr.x, frame.alpha);
      let y = lerp(prev.y, curr.y, frame.alpha);
      if (curr.mode === ShipMode.Tethered && prev.mode === ShipMode.Tethered) {
        const b = sim.bodyState(spec, curr.tBody, t, body);
        const angle = lerpAngle(prev.tAngle, curr.tAngle, frame.alpha);
        x = b.x + curr.tRadius * Math.cos(angle);
        y = b.y + curr.tRadius * Math.sin(angle);
      }
      canvas.begin(COLORS.space);
      moveCamera(curr, x, y, frame.dt, spec);
      drawStars();
      for (const b of spec.bodies) drawOrbit(b, t, spec);
      drawRim(spec);
      for (const b of spec.bodies) drawBody(b, curr, t, spec);
      let rock = 0;
      for (const h of spec.hazards) {
        drawHazard(h, curr, t, rock, spec);
        if (h.kind === 'belt') rock += h.rocks.length;
      }
      for (const p of spec.pickups) {
        if (curr.pickupTaken[p.id]) continue;
        sim.pickupPos(spec, p.id, t, point);
        ctx.fillStyle = COLORS.resource[p.kind];
        disc(ctx, sx(point[0]!), sy(point[1]!), 4.5);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (spec.dock) {
        const b = sim.bodyState(spec, spec.dock.body, t, body);
        ctx.strokeStyle = COLORS.resource.snacks;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 6]);
        disc(ctx, sx(b.x), sy(b.y), spec.dock.radius * scale);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 5;
        ctx.beginPath();
        const share = curr.dockTimer / spec.dock.holdSeconds;
        ctx.arc(
          sx(b.x),
          sy(b.y),
          spec.dock.radius * scale,
          -Math.PI / 2,
          -Math.PI / 2 + share * 2 * Math.PI,
        );
        ctx.stroke();
      }
      ctx.fillStyle = preview ? (preview.dw >= 0 ? COLORS.gain : COLORS.loss) : COLORS.text;
      for (let i = 0; i < count; i += 4) {
        ctx.globalAlpha = 0.75 * (1 - i / count);
        disc(ctx, sx(path[2 * i]!), sy(path[2 * i + 1]!), 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (preview) drawTether(curr, x, y, t, preview, spec);
      drawShip(curr, x, y);
      drawMap(x, y, t, spec);
    },
    dispose() {
      spec = null;
    },
  };
}
