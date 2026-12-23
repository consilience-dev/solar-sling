/** Pickups, scoop bands and docking. Spec sections 10 and 11. */
import type { ResourceKind } from '@/contracts';
import { DT, SHIP_RADIUS_SU, ShipMode, TICK_HZ } from '@/contracts';
import { cos, hypot, sin, tanh } from '@/core/dmath';
import { betaOfP, subVel } from '@/core/lorentz';
import { BODY_STRIDE, VX, VY, X, Y } from './bodies';
import { tetherSpin } from './motion';
import type { SimState } from './state';

const TUNING = {
  /** One scoop event covers this many ticks (0.25 s). */
  scoopWindowTicks: TICK_HZ / 4,
  dockProgressSeconds: 0.1,
  /** Absorbs rounding in the summed dock timer, so that a 1 s hold takes 120 ticks and not 121. */
  timerSlack: 1e-9,
};

const bodyVel = { x: 0, y: 0 };
const vel = { x: 0, y: 0 };
const relVel = { x: 0, y: 0 };
const proper = { x: 0, y: 0 };

function capacity(s: SimState, kind: ResourceKind): number {
  switch (kind) {
    case 'fuel':
      return s.stats.maxFuel;
    case 'snacks':
      return s.stats.maxSnacks;
    case 'boost':
      return s.stats.maxBoost;
    case 'hull':
      return s.stats.maxHull;
    default:
      return Infinity;
  }
}

/** Adds up to the capacity and returns what fitted. A level already above capacity stays as it is. */
export function gain(s: SimState, kind: ResourceKind, amount: number): number {
  const before = s.res[kind];
  const cap = capacity(s, kind);
  if (before >= cap) return 0;
  s.res[kind] = Math.min(cap, before + amount);
  const added = s.res[kind] - before;
  s.collected[kind] += added;
  return added;
}

/** Extends the pickup chain by one and returns what fuel or scrap is multiplied by. */
function extendCombo(s: SimState): number {
  const tune = s.balance.transit;
  s.combo += 1;
  s.comboTimer = tune.comboWindow;
  s._bestCombo = Math.max(s._bestCombo, s.combo);
  return Math.min(tune.comboMax, 1 + tune.comboStep * (s.combo - 1));
}

export function collectPickups(s: SimState): void {
  const pickups = s.spec.pickups;
  const reach = s.stats.pickupRadius + SHIP_RADIUS_SU;
  for (let i = 0; i < pickups.length; i++) {
    if (s.pickupTaken[i] === 1) continue;
    const p = pickups[i]!;
    let bx = 0;
    let by = 0;
    if (p.body >= 0) {
      bx = s._bodies[p.body * BODY_STRIDE + X]!;
      by = s._bodies[p.body * BODY_STRIDE + Y]!;
    }
    const dx = s.x - bx;
    const dy = s.y - by;
    // Cheap test first: the pickup is on a circle, so the ship must be near that circle.
    if (Math.abs(Math.sqrt(dx * dx + dy * dy) - p.r) > reach) continue;
    const angle = p.angle0 + p.angVel * s.t;
    const px = p.r * cos(angle);
    const py = p.r * sin(angle);
    if ((dx - px) * (dx - px) + (dy - py) * (dy - py) > reach * reach) continue;
    s.pickupTaken[i] = 1;
    s.pickupCount += 1;
    const bonus = extendCombo(s);
    const pays = p.kind === 'fuel' || p.kind === 'scrap';
    // Whole units, so that the number on the display is what the player can spend.
    const worth = Math.max(1, Math.round(pays ? p.amount * bonus : p.amount));
    const amount = gain(s, p.kind, worth);
    s.events.push({
      type: 'pickup',
      kind: p.kind,
      amount,
      id: p.id,
      x: bx + px,
      y: by + py,
      z: 0,
      combo: s.combo,
    });
  }
}

export function scoop(s: SimState): void {
  const specs = s.spec.bodies;
  const tethered = s.mode === ShipMode.Tethered;
  const spinMul = tethered ? 1 + tetherSpin(s) / s.balance.transit.scoopSpinRef : 1;
  for (let i = 0; i < specs.length; i++) {
    const band = specs[i]!.scoop;
    if (band === null) continue;
    const o = i * BODY_STRIDE;
    const dx = s.x - s._bodies[o + X]!;
    const dy = s.y - s._bodies[o + Y]!;
    const sq = dx * dx + dy * dy;
    const inside = sq >= band.inner * band.inner && sq <= band.outer * band.outer;
    if (inside) {
      const amount = band.rate * s.stats.scoopRateMul * spinMul * DT;
      s._scoopGain[i] = s._scoopGain[i]! + gain(s, band.resource, amount);
      s._scoopTicks[i] = s._scoopTicks[i]! + 1;
      if (s._scoopTicks[i]! < TUNING.scoopWindowTicks) continue;
    } else if (s._scoopTicks[i] === 0) {
      continue;
    }
    // The window is full, or the ship left the band and what is in it so far is reported.
    const total = s._scoopGain[i]!;
    s._scoopTicks[i] = 0;
    s._scoopGain[i] = 0;
    if (total > 0) s.events.push({ type: 'scoop', kind: band.resource, amount: total });
  }
}

export function dock(s: SimState): void {
  const goal = s.spec.dock;
  if (goal === null) return;
  const o = goal.body * BODY_STRIDE;
  const b = s._bodies;
  const held = s.mode === ShipMode.Tethered && s.tBody === goal.body;
  let holding = false;
  if (held) {
    holding = tanh(s.tWRel) <= goal.maxRelBeta;
  } else if (hypot(s.x - b[o + X]!, s.y - b[o + Y]!) <= goal.radius) {
    bodyVel.x = b[o + VX]!;
    bodyVel.y = b[o + VY]!;
    proper.x = s.px;
    proper.y = s.py;
    subVel(bodyVel, betaOfP(proper, vel), relVel);
    holding = hypot(relVel.x, relVel.y) <= goal.maxRelBeta;
  }
  if (!holding) {
    s.dockTimer = 0;
    return;
  }
  const step = TUNING.dockProgressSeconds;
  const before = Math.floor((s.dockTimer + TUNING.timerSlack) / step);
  s.dockTimer += DT;
  const now = s.dockTimer + TUNING.timerSlack;
  if (Math.floor(now / step) > before) {
    const fraction = Math.min(1, s.dockTimer / goal.holdSeconds);
    s.events.push({ type: 'dockProgress', fraction });
  }
  if (now >= goal.holdSeconds) {
    s.mode = ShipMode.Docked;
    s.outcome = 'docked';
    s.events.push({ type: 'docked', body: goal.body });
  }
}
