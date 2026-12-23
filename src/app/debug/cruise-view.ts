import type { CruiseState, CruiseView, LegSpec, Vec3 } from '@/contracts';
import { aberrate, doppler, makeRng } from '@/core';
import { COLORS, type DebugCanvas, disc } from './canvas';

const TUNING = {
  /** Chase camera (04-cruise-spec §7). */
  back: 14,
  up: 5,
  shipRadius: 2,
  fovSlow: 70,
  fovFast: 82,
  near: 1,
  stars: 900,
  ringSegments: 28,
  /** Farther things are left out of the picture. */
  far: 6500,
  stripWidth: 0.22,
  stripMinPx: 150,
  stripMaxPx: 260,
  stripHeight: 0.3,
};

interface Star {
  dir: Vec3;
  size: number;
}
interface Projected {
  x: number;
  y: number;
  depth: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const HAZARD_COLOR = { dust: '#c98a5a', darkCloud: '#5a5a8c', rogue: '#b9a6ff', debris: '#ff7a3c' };

/** Chase view of the leg in Canvas 2D: true positions for the leg, aberrated stars behind it. */
export function createDebugCruiseView(canvas: DebugCanvas): CruiseView {
  const { ctx } = canvas;
  let leg: LegSpec | null = null;
  let stars: Star[] = [];
  const eye = { x: 0, y: 0, z: 0 };
  // Camera axes; `n` is the ship's heading.
  const n = { x: 0, y: 0, z: 1 };
  const right = { x: 1, y: 0, z: 0 };
  const up = { x: 0, y: 1, z: 0 };
  let focal = 1;
  const seen: Vec3 = { x: 0, y: 0, z: 0 };
  const out: Projected = { x: 0, y: 0, depth: 0 };

  function aim(prev: CruiseState, curr: CruiseState, alpha: number) {
    n.x = lerp(prev.nx, curr.nx, alpha);
    n.y = lerp(prev.ny, curr.ny, alpha);
    n.z = lerp(prev.nz, curr.nz, alpha);
    const inv = 1 / Math.hypot(n.x, n.z);
    right.x = n.z * inv;
    right.z = -n.x * inv;
    up.x = n.y * right.z;
    up.y = n.z * right.x - n.x * right.z;
    up.z = -n.y * right.x;
    eye.x = lerp(prev.x, curr.x, alpha) - n.x * TUNING.back + up.x * TUNING.up;
    eye.y = lerp(prev.y, curr.y, alpha) - n.y * TUNING.back + up.y * TUNING.up;
    eye.z = lerp(prev.z, curr.z, alpha) - n.z * TUNING.back + up.z * TUNING.up;
    const fov = lerp(TUNING.fovSlow, TUNING.fovFast, Math.tanh(curr.w));
    focal = canvas.height / 2 / Math.tan((fov * Math.PI) / 360);
  }

  /** Direction or offset from the eye to the screen. Null when it is behind the camera. */
  function project(x: number, y: number, z: number, near: number): Projected | null {
    const depth = x * n.x + y * n.y + z * n.z;
    if (depth < near) return null;
    const k = focal / depth;
    out.x = canvas.width / 2 + (x * right.x + z * right.z) * k;
    out.y = canvas.height / 2 - (x * up.x + y * up.y + z * up.z) * k;
    out.depth = depth;
    return out;
  }
  const place = (x: number, y: number, z: number) =>
    project(x - eye.x, y - eye.y, z - eye.z, TUNING.near);

  function drawStars(w: number) {
    const beta = Math.tanh(w);
    const velocity = { x: n.x * beta, y: n.y * beta, z: n.z * beta };
    for (const star of stars) {
      aberrate(star.dir, velocity, seen);
      const p = project(seen.x, seen.y, seen.z, 0.05);
      if (!p || p.x < 0 || p.y < 0 || p.x > canvas.width || p.y > canvas.height) continue;
      const shift = doppler(star.dir, velocity);
      ctx.globalAlpha = Math.min(1, 0.25 + 0.3 * shift);
      ctx.fillStyle = shift > 1.6 ? '#9fc0ff' : shift < 0.7 ? '#ff9a78' : '#f6f2ff';
      disc(ctx, p.x, p.y, star.size * Math.min(1.8, 0.6 + 0.4 * shift));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** A circle facing the ship's line of travel, in the plane z = const. */
  function hoop(x: number, y: number, z: number, radius: number): boolean {
    ctx.beginPath();
    for (let i = 0; i <= TUNING.ringSegments; i++) {
      const a = (i / TUNING.ringSegments) * 2 * Math.PI;
      const p = place(x + radius * Math.cos(a), y + radius * Math.sin(a), z);
      if (!p) return false;
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    return true;
  }

  function drawDestinations(s: CruiseState, stage: LegSpec) {
    let first = 0;
    for (const d of stage.destinations) {
      const isTarget = d.nodeId === s.targetNode;
      const count = d.rings.length / 3;
      const next = nextRing(s, first, count);
      for (let k = count - 1; k >= 0; k--) {
        const state = s.ringState[first + k];
        if (state !== 0) continue;
        ctx.strokeStyle = COLORS.anchor;
        ctx.globalAlpha = isTarget ? (k === next ? 1 : 0.55) : 0.2;
        ctx.lineWidth = isTarget && k === next ? 4 : 2;
        const at = 3 * k;
        if (hoop(d.rings[at]!, d.rings[at + 1]!, d.rings[at + 2]!, stage.ringRadius)) ctx.stroke();
      }
      const p = place(d.x, d.y, stage.length);
      if (p) {
        ctx.globalAlpha = isTarget ? 1 : 0.4;
        ctx.strokeStyle = isTarget ? COLORS.resource.snacks : COLORS.line;
        ctx.lineWidth = 2;
        const r = Math.max(14, (d.captureRadius * focal) / p.depth);
        disc(ctx, p.x, p.y, r);
        ctx.stroke();
        ctx.fillStyle = '#fff4c8';
        disc(ctx, p.x, p.y, 3);
        ctx.fill();
      }
      first += count;
    }
    ctx.globalAlpha = 1;
  }

  function drawObjects(s: CruiseState, stage: LegSpec) {
    // Far to near, so near things cover far ones.
    const items = [
      ...stage.hazards.map((h, i) => ({ z: h.z, h, i, p: null })),
      ...stage.pickups.map((p, i) => ({ z: p.z, h: null, i, p })),
    ]
      .filter((o) => o.z > s.z - TUNING.back && o.z < s.z + TUNING.far)
      .sort((a, b) => b.z - a.z);
    for (const { h, p, i } of items) {
      if (p) {
        if (s.pickupTaken[i]) continue;
        const at = place(p.x, p.y, p.z);
        if (!at) continue;
        ctx.fillStyle = COLORS.resource[p.kind];
        ctx.globalAlpha = 0.9;
        disc(ctx, at.x, at.y, Math.max(3, (9 * focal) / at.depth));
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (h) {
        if (h.kind === 'debris' && s.hazardFlag[i]) continue;
        const at = place(h.x, h.y, h.z);
        if (!at) continue;
        const r = Math.max(2, (h.radius * focal) / at.depth);
        ctx.fillStyle = HAZARD_COLOR[h.kind];
        ctx.globalAlpha = h.kind === 'dust' || h.kind === 'darkCloud' ? 0.35 : 1;
        disc(ctx, at.x, at.y, r);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (h.kind !== 'darkCloud') {
          ctx.strokeStyle = COLORS.hazard;
          ctx.lineWidth = 2;
          disc(ctx, at.x, at.y, r + 2);
          ctx.stroke();
        }
        if (h.kind === 'rogue' && !s.hazardFlag[i]) {
          ctx.strokeStyle = COLORS.gain;
          if (hoop(h.x, h.y, h.z, h.flybyRadius)) ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawShip(s: CruiseState) {
    const x = canvas.width / 2;
    const y = canvas.height / 2 + (TUNING.up / TUNING.back) * focal;
    const size = (TUNING.shipRadius * focal) / TUNING.back;
    ctx.globalAlpha = s.invuln > 0 ? 0.5 : 0.95;
    ctx.fillStyle = COLORS.gain;
    ctx.beginPath();
    ctx.arc(x, y - size * 0.12, size * 0.42, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#dfe5ff';
    ctx.beginPath();
    ctx.ellipse(x, y, size, size * 0.28, 0, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = COLORS.anchor;
    for (const at of [-0.6, 0, 0.6]) {
      disc(ctx, x + at * size, y + size * 0.05, size * 0.07);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** The leg from above or from the side, drawn bottom to top. */
  function drawStrip(
    s: CruiseState,
    stage: LegSpec,
    left: number,
    width: number,
    axis: 'x' | 'y',
    label: string,
  ) {
    const height = canvas.height * TUNING.stripHeight;
    const top = (canvas.height - height) / 2;
    const reach = Math.max(300, ...stage.destinations.map((d) => Math.abs(d[axis]))) * 1.25;
    const px = (v: number) => left + width / 2 + (v / reach) * (width / 2);
    const py = (z: number) => top + height - (z / stage.length) * height;
    ctx.fillStyle = 'rgba(8, 8, 28, 0.6)';
    ctx.fillRect(left, top, width, height);
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(left, top, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, width, height);
    ctx.clip();
    for (const h of stage.hazards) {
      ctx.fillStyle = HAZARD_COLOR[h.kind];
      ctx.globalAlpha = 0.6;
      disc(ctx, px(h[axis]), py(h.z), Math.max(1.5, (h.radius / reach) * (width / 2)));
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const d of stage.destinations) {
      ctx.strokeStyle = d.nodeId === s.targetNode ? COLORS.resource.snacks : COLORS.faint;
      ctx.beginPath();
      ctx.moveTo(px(s[axis]), py(s.z));
      ctx.lineTo(px(d[axis]), py(stage.length) + 4);
      ctx.stroke();
    }
    ctx.fillStyle = COLORS.anchor;
    disc(ctx, px(s[axis]), py(s.z), 3.5);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = COLORS.text;
    ctx.font = '500 11px "Exo 2 Variable", sans-serif';
    ctx.fillText(label, left + 6, top + 14);
  }

  return {
    async load(next) {
      leg = next;
      const rng = makeRng(next.seed).fork('debug-stars');
      stars = Array.from({ length: TUNING.stars }, () => {
        const z = rng.range(-1, 1);
        const a = rng.range(0, 2 * Math.PI);
        const r = Math.sqrt(1 - z * z);
        return {
          dir: { x: r * Math.cos(a), y: r * Math.sin(a), z },
          size: rng.range(0.5, 1.6),
        };
      });
    },
    update(prev, curr, frame) {
      if (!leg) return;
      aim(prev, curr, frame.alpha);
      canvas.begin(COLORS.space);
      drawStars(curr.w);
      drawDestinations(curr, leg);
      drawObjects(curr, leg);
      drawShip(curr);
      const width = Math.min(
        TUNING.stripMaxPx,
        Math.max(TUNING.stripMinPx, canvas.width * TUNING.stripWidth),
      );
      const edge = canvas.width * 0.04;
      drawStrip(curr, leg, canvas.width - edge - width / 2 + 4, width / 2 - 4, 'y', 'side');
      drawStrip(curr, leg, canvas.width - edge - width, width / 2 - 4, 'x', 'top');
    },
    dispose() {
      leg = null;
    },
  };
}

/** Index of the first pending ring of a destination, or -1. */
function nextRing(s: CruiseState, first: number, count: number): number {
  for (let k = 0; k < count; k++) if (s.ringState[first + k] === 0) return k;
  return -1;
}
