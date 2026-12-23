/** The rules of the slingshot prototype. One call is 1/120 real second. */
import { C_SU, DT, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import {
  atan2,
  atanh,
  clamp,
  cos,
  cosh,
  hypot,
  lerp,
  pow,
  sin,
  sinh,
  smoothstep,
  TAU,
  tanh,
  wrapPi,
} from '@/core/dmath';
import { BODY_STRIDE, pickupPos, RADIUS, VX, VY, writeBodies, X, Y } from '@/sim/transit/bodies';
import type { SimState } from '@/sim/transit/state';
import { difficultyOf, TUNING } from '../tuning';
import type { HitCause, HoldStage, ProtoInput, ProtoState } from '../types';
import { leadsTo } from './predict';
import { rockAt } from './rocks';
import { aimOf, lastPass, planSpin, spinAt } from './spin';
import { starsNow } from './state';

/** Rounding left over from counting in steps of DT. */
const SLACK = 1e-9;
/** The built painter reads the spin as a speed, which has to stay below 1. */
const MAX_BETA = 0.999;

const at = new Float64Array(2);

const cache = (s: ProtoState): Float64Array => (s as unknown as SimState)._bodies;

function countDown(seconds: number): number {
  const left = seconds - DT;
  return left > SLACK ? left : 0;
}

export function step(s: ProtoState, input: ProtoInput): void {
  s.events.length = 0;
  s.log.length = 0;
  if (s.outcome !== null) return;
  s.tick += 1;
  s.cooldown = countDown(s.cooldown);
  s.invuln = countDown(s.invuln);
  s.stun = countDown(s.stun);

  if (s.mode === ShipMode.Tethered && !input.hold) {
    if (input.payInFull) payInFull(s);
    letGo(s); // before the world moves: exactly what was shown
  }
  runClock(s);
  writeBodies(s.spec, s.t, cache(s));
  if (s.mode === ShipMode.Free) tryGrab(s, input.hold);
  if (input.boost && !s.boostWasDown && s.res.boost >= 1) fireBoost(s);
  if (s.mode === ShipMode.Tethered) swing(s);
  else fly(s, input.steer);
  touch(s);
  if (s.outcome === null) {
    collect(s);
    countRungs(s);
    if (s.mode === ShipMode.Free) meetRim(s);
  }
  s.anchorWasDown = input.hold;
  s.boostWasDown = input.boost;
}

/** The world runs faster as the ship does, and calms down on the line. */
function runClock(s: ProtoState): void {
  const { base, gammaExp, max, hold, easeIn, easeOut } = TUNING.clock;
  const free = Math.min(max, base * pow(cosh(s.w), gammaExp));
  const held = s.mode === ShipMode.Tethered;
  const target = held ? Math.min(free, hold) : free;
  if (s.tick === 1) s.clock = target;
  else s.clock += (target - s.clock) * Math.min(1, DT / (held ? easeIn : easeOut));
  s.t += DT * s.clock;
}

function setSpeed(s: ProtoState, w: number): void {
  const { minW, maxW } = TUNING.speed;
  s.w = clamp(w, minW, maxW);
  s.topW = Math.max(s.topW, s.w);
  point(s, s.bearing);
}

function point(s: ProtoState, bearing: number): void {
  s.bearing = wrapPi(bearing);
  const p = sinh(s.w);
  s.px = p * sin(s.bearing);
  s.py = p * cos(s.bearing);
}

/* ---------- boost ---------- */

/** Off the line a kick along the heading. On it the kick joins the promise and the hold jumps ahead. */
function fireBoost(s: ProtoState): void {
  const { kick, depth, skip } = TUNING.boost;
  s.res.boost -= 1;
  const onLine = s.mode === ShipMode.Tethered;
  let dw = kick;
  if (onLine) {
    const ring = s.spec.bodies[s.tBody]!.anchor!.ringRadius;
    const least = shortest(s, s.tBody);
    dw *= lerp(1, depth, clamp((ring - s.tRadius) / Math.max(ring - least, SLACK), 0, 1));
    s.hold.kick += dw;
    const { snapAt } = s.hold;
    s.hold.time += skip;
    s.hold.spin = planSpin(s, s.turns, s.hold.time, [1, 1]);
    s.hold.snapAt = lastPass(s) + TUNING.hold.snapAfter;
    s.hold.length += s.hold.snapAt - snapAt - skip;
  } else {
    const before = s.w;
    setSpeed(s, before + dw);
    dw = s.w - before;
    s.dwGained += dw;
  }
  s.log.push({ type: 'boost', dw, onLine, left: s.res.boost });
  s.events.push({ type: 'boost', dw, oberth: 1 });
}

/* ---------- the hold ---------- */

/** The shortest line around a body: clear of its surface and of its hot zone. */
function shortest(s: ProtoState, body: number): number {
  const { anchor, heat } = s.spec.bodies[body]!;
  const hot = heat === null ? 0 : heat.radius + SHIP_RADIUS_SU + TUNING.heatGap;
  return Math.max(anchor!.minRadius, hot);
}

/** The body whose ring the ship is deepest in. One that still pays comes before a used one. */
function findBody(s: ProtoState): number {
  const b = cache(s);
  let best = -1;
  let bestShare = Number.POSITIVE_INFINITY;
  s.spec.bodies.forEach(({ anchor }, i) => {
    if (anchor === null || s.system.bodies[i] === null) return;
    const d = hypot(s.x - b[i * BODY_STRIDE + X]!, s.y - b[i * BODY_STRIDE + Y]!);
    if (d > anchor.ringRadius) {
      if (s.sweepBody === i) s.sweepBody = -1;
      return;
    }
    // Just let go of: whoever presses early for the next world must not catch this one again.
    if (s.sweepBody === i) return;
    const share = d / anchor.ringRadius + s.used[i]!;
    if (share < bestShare) {
      bestShare = share;
      best = i;
    }
  });
  return best;
}

function tryGrab(s: ProtoState, hold: boolean): void {
  const body = findBody(s);
  if (!hold || s.stun > 0 || s.cooldown > 0) return;
  // A line that snapped or was knocked off must not grab again by itself: the player has to let go first.
  if (s.anchorWasDown && !s.anchorArmed) return;
  s.anchorArmed = true;
  if (body < 0) return;
  const b = cache(s);
  const o = body * BODY_STRIDE;
  const dx = s.x - b[o + X]!;
  const dy = s.y - b[o + Y]!;
  const beta = tanh(s.w);
  const vx = sin(s.bearing) * beta - b[o + VX]!;
  const vy = cos(s.bearing) * beta - b[o + VY]!;
  const cross = dx * vy - dy * vx;
  const d = Math.max(hypot(dx, dy), SLACK);
  s.mode = ShipMode.Tethered;
  s.tBody = body;
  s.tDir = cross >= 0 ? 1 : -1;
  s.tAngle = atan2(dy, dx);
  s.tRadius = d;
  s.tWIn = s.w;
  s.tSweep = 0;
  s.tethers += 1;
  const { minTurns, maxTurns, startScale } = TUNING.hold;
  const turns = (Math.abs(cross / d) * C_SU * s.clock) / (TAU * d);
  s.turns = clamp(turns, minTurns, maxTurns);
  const used = s.used[body] === 1;
  Object.assign(s.hold, {
    time: 0,
    stage: 'white',
    used,
    full: false,
    kick: 0,
    length: 0,
    sinceGreen: 0,
    hadGreen: false,
    greenFor: 0,
    startRadius: d,
    spin: planSpin(s, s.turns, 0, startScale),
  });
  s.hold.snapAt = lastPass(s) + TUNING.hold.snapAfter;
  s.hold.length = s.hold.snapAt;
  promise(s);
  s.log.push({ type: 'grab', body, used });
  s.events.push({ type: 'tetherEngage', body, radius: d, wRel: s.tWRel });
}

function stageAt(time: number): HoldStage {
  const { white, gold } = TUNING.hold;
  if (time < white - SLACK) return 'white';
  return time < gold - SLACK ? 'gold' : 'red';
}

/** Share of the body's value promised after `time` on the line. */
function shareAt(time: number): number {
  const h = TUNING.hold;
  if (time < h.white) return (h.whiteShare * time) / h.white;
  if (time < h.gold) return lerp(h.whiteShare, h.goldShare, (time - h.white) / (h.gold - h.white));
  return lerp(h.goldShare, 1, Math.min(1, (time - h.gold) / (h.max - h.gold)));
}

function swing(s: ProtoState): void {
  const h = TUNING.hold;
  const hold = s.hold;
  hold.time += DT;
  // The line gives every hold a green at MAX, and time enough to meet it.
  const { least, wait } = TUNING.green;
  const waits = hold.hadGreen
    ? hold.greenFor > 0 && hold.greenFor < least - SLACK
    : hold.time < hold.snapAt + wait;
  if (hold.time >= hold.snapAt - SLACK && !waits) {
    snap(s);
    return;
  }
  const o = s.tBody * BODY_STRIDE;
  const b = cache(s);
  // A line that starts inside the shortest one pays out to it.
  s.tRadius = lerp(hold.startRadius, shortest(s, s.tBody), Math.min(1, hold.time / h.red));
  s.turns = spinAt(hold.spin, hold.time);
  const turn = s.turns * TAU * DT;
  s.tAngle = wrapPi(s.tAngle + s.tDir * turn);
  s.tSweep += turn;
  hold.sinceGreen += turn;
  s.x = b[o + X]! + s.tRadius * cos(s.tAngle);
  s.y = b[o + Y]! + s.tRadius * sin(s.tAngle);
  const stage = stageAt(hold.time);
  if (stage !== hold.stage) {
    hold.stage = stage;
    s.log.push({ type: 'stage', stage });
  }
  if (!hold.full && hold.time >= h.max - SLACK) {
    hold.full = true;
    s.log.push({ type: 'max' });
  }
  promise(s);
}

/** Refreshes what a release would give, here and in the window. */
function promise(s: ProtoState): void {
  const { half, floor } = TUNING.window;
  const hold = s.hold;
  const shown = s.bearing;
  const value = hold.used ? 0 : (s.system.bodies[s.tBody]?.value ?? TUNING.defaultValue);
  const wound = value * shareAt(hold.time) + hold.kick;
  const gain = Math.min(wound, TUNING.speed.maxW - s.tWIn);
  point(s, atan2(-s.tDir * sin(s.tAngle), s.tDir * cos(s.tAngle)));
  const aim = aimOf(s);
  const off = Math.abs(wrapPi(s.bearing - aim));
  hold.inWindow = off <= half;
  hold.windowAngle = atan2(-s.tDir * sin(aim), s.tDir * cos(aim));
  const paid = hold.inWindow ? 1 : lerp(1, floor, smoothstep(half, Math.PI, off));
  hold.promise = s.tWIn + gain;
  hold.pays = s.tWIn + gain * paid;
  // Looking all around is the slow part. Green is checked on every tick, for the start of green every third will do.
  const look = hold.leadsTo !== null || s.tick % TUNING.green.every === 0;
  hold.leadsTo = null;
  const { green } = TUNING;
  if (look) findWay(s);
  // Too short to meet: the way that was there a moment ago stays open a little longer.
  if (hold.leadsTo === null && hold.greenFor > 0 && hold.greenFor < green.least - SLACK)
    findWay(s, shown, green.near, green.fine);
  hold.greenFor = hold.leadsTo === null ? 0 : hold.greenFor + DT;
  hold.hadGreen ||= hold.full && hold.leadsTo !== null;
  const least = hold.hadGreen ? (hold.greenFor > 0 ? green.least - hold.greenFor : 0) : green.room;
  hold.left = Math.max(0, least, hold.snapAt - hold.time);
  s.windUp = gain;
  // What the painter reads the spin from.
  const beta = (s.turns * TAU * s.tRadius) / (C_SU * s.clock);
  s.tWRel = atanh(Math.min(MAX_BETA, beta));
}

/**
 * Looks for a good way out up to `bend` beside a bearing, nearest first, and turns the ship onto it. When a whole
 * turn had none, or the line is about to snap, a way to a used ring will do.
 */
function findWay(
  s: ProtoState,
  middle: number = s.bearing,
  bend: number = difficultyOf(s.run.system).bend,
  apart: number = TUNING.green.apart,
): void {
  const { hold } = s;
  const { seconds } = TUNING.green;
  const isDeadEnd = hold.sinceGreen >= TAU || hold.time >= hold.snapAt;
  for (const any of isDeadEnd ? [false, true] : [false]) {
    for (let i = 0; Math.ceil(i / 2) * apart <= bend + SLACK; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const bearing = middle + side * Math.ceil(i / 2) * apart;
      const way = leadsTo(s, hold.promise, bearing, seconds, any);
      if (way === null) continue;
      if (!any) hold.sinceGreen = 0;
      hold.leadsTo = way;
      hold.pays = hold.promise;
      point(s, bearing);
      return;
    }
  }
}

/** Makes the hold what it is at its best: MAX, inside the window. The direction stays. */
function payInFull(s: ProtoState): void {
  const hold = s.hold;
  hold.time = Math.max(hold.time, TUNING.hold.max);
  hold.stage = 'red';
  hold.full = true;
  promise(s);
  hold.pays = hold.promise;
  hold.inWindow = true;
  findWay(s);
}

function letGo(s: ProtoState): void {
  if (s.hold.leadsTo === null) findWay(s);
  const { time, stage, pays, inWindow, used, full } = s.hold;
  const body = s.tBody;
  const from = s.tWIn;
  s.mode = ShipMode.Free;
  s.sweepBody = body;
  s.cooldown = TUNING.hold.cooldown;
  setSpeed(s, pays);
  if (!used && time >= TUNING.hold.useUpAfter) {
    s.used[body] = 1;
    s.bodyBest![body] = pays - from;
  }
  const dw = s.w - from;
  s.dwGained += dw;
  s.dwEarned += dw;
  s.bestSling = Math.max(s.bestSling, dw);
  const max = !used && full && (inWindow || s.hold.leadsTo !== null);
  if (max) s.perfects += 1;
  s.log.push({ type: 'release', body, from, to: s.w, stage, inWindow, max });
  s.events.push({
    type: 'tetherRelease',
    body,
    dw,
    w: s.w,
    bearing: s.bearing,
    forced: false,
    quality: max ? 'perfect' : inWindow ? 'good' : 'ok',
  });
}

function drop(s: ProtoState): void {
  s.mode = ShipMode.Free;
  s.anchorArmed = false;
  s.sweepBody = s.tBody;
  s.cooldown = TUNING.hold.cooldown;
}

function snap(s: ProtoState): void {
  const { stun } = TUNING.hold;
  s.log.push({ type: 'snap', body: s.tBody, lost: s.hold.promise - s.tWIn });
  s.events.push({ type: 'tetherOverheat', body: s.tBody }, { type: 'stun', seconds: stun });
  drop(s);
  s.stun = stun;
}

/* ---------- free flight ---------- */

/** How far the engine turns the ship in this tick, rad: a sideways push bends a faster path less. */
function engineTurn(s: ProtoState): number {
  const { push } = difficultyOf(s.run.system);
  return TUNING.pure || s.res.fuel <= 0 ? 0 : (push / sinh(s.w)) * DT;
}

function fly(s: ProtoState, steer: number): void {
  const wanted = clamp(steer, -1, 1);
  const turn = wanted * engineTurn(s);
  if (turn !== 0 && s.stun === 0) {
    point(s, s.bearing + turn);
    s.res.fuel = Math.max(0, s.res.fuel - Math.abs(wanted) * difficultyOf(s.run.system).burn * DT);
    if (s.res.fuel === 0) {
      s.log.push({ type: 'fuelEmpty' });
      s.events.push({ type: 'fuelEmpty' });
    }
  }
  const move = C_SU * tanh(s.w) * DT * s.clock;
  s.x += sin(s.bearing) * move;
  s.y += cos(s.bearing) * move;
}

/** Through the gate, or against the wall. */
function meetRim(s: ProtoState): void {
  const { gate } = s.system;
  const place = atan2(s.x, s.y);
  const isOutward = cos(s.bearing - place) > 0;
  if (!isOutward || hypot(s.x, s.y) < s.spec.radius) return;
  if (Math.abs(wrapPi(gate.bearing - place)) > gate.half) {
    hitWall(s, place);
    return;
  }
  s.mode = ShipMode.Exited;
  s.outcome = 'exited';
  s.exitBearing = s.bearing;
  s.log.push({
    type: 'gate',
    stars: starsNow(s),
    from: s.wEntry,
    to: s.w,
  });
  s.events.push({ type: 'exit', bearing: s.bearing, w: s.w });
}

/** Takes the speed and throws the ship back in, close to how it would bounce but toward a ring where there is one. */
function hitWall(s: ProtoState, place: number): void {
  const { least, seconds, step } = TUNING.wall;
  const { radius } = s.spec;
  const from = s.w;
  const inside = radius - TUNING.hit.gap;
  s.x = inside * sin(place);
  s.y = inside * cos(place);
  s.w = afterHit(s);
  const most = Math.PI / 2 - least;
  const inward = place + Math.PI;
  const bounced = clamp(-wrapPi(s.bearing - place), -most, most);
  let off: number | null = null;
  for (const any of [false, true]) {
    for (let k = 0; off === null && k * step <= 2 * most; k++) {
      for (const side of [-1, 1]) {
        const tried = bounced + side * k * step;
        if (off !== null || Math.abs(tried) > most) continue;
        if (typeof leadsTo(s, s.w, inward + tried, seconds, any) === 'number') off = tried;
      }
    }
  }
  point(s, inward + (off ?? bounced));
  pay(s, 'wall', -1, from, radius * sin(place), radius * cos(place));
}

/* ---------- contacts ---------- */

function touch(s: ProtoState): void {
  const b = cache(s);
  for (let i = 0; i < s.spec.bodies.length; i++) {
    const { collide, heat } = s.spec.bodies[i]!;
    if (collide === 'none' || (s.mode === ShipMode.Tethered && s.tBody === i)) continue;
    const o = i * BODY_STRIDE;
    const solid = b[o + RADIUS]!;
    const hot = heat !== null && heat.radius > solid;
    const reach = (hot ? heat.radius : solid) + SHIP_RADIUS_SU;
    const dx = s.x - b[o + X]!;
    const dy = s.y - b[o + Y]!;
    if (dx * dx + dy * dy >= reach * reach) continue;
    bounce(s, hot ? 'hot' : 'body', i, dx, dy, reach, b[o + VX]!, b[o + VY]!);
    if (s.outcome !== null) return;
  }
  if (s.invuln === 0) touchRocks(s);
}

function touchRocks(s: ProtoState): void {
  for (const h of s.spec.hazards) {
    if (h.kind !== 'belt') continue;
    const o = h.body * BODY_STRIDE;
    const dx = s.x - cache(s)[o + X]!;
    const dy = s.y - cache(s)[o + Y]!;
    const d = hypot(dx, dy);
    for (const rock of h.rocks) {
      const reach = rock.radius + SHIP_RADIUS_SU;
      if (Math.abs(d - rock.r) >= reach) continue;
      const { x, y, vx, vy } = rockAt(h, rock, s.t);
      const rx = dx - x;
      const ry = dy - y;
      if (rx * rx + ry * ry >= reach * reach) continue;
      bounce(s, 'rock', h.body, rx, ry, reach, vx, vy);
      return;
    }
  }
}

/** Reflects the ship off something at (dx, dy) from it that moves with (vx, vy), and makes it pay. */
function bounce(
  s: ProtoState,
  cause: HitCause,
  body: number,
  dx: number,
  dy: number,
  reach: number,
  vx: number,
  vy: number,
): void {
  const d = hypot(dx, dy);
  const nx = d > 0 ? dx / d : -sin(s.bearing);
  const ny = d > 0 ? dy / d : -cos(s.bearing);
  if (s.mode === ShipMode.Tethered) drop(s);
  const out = reach + TUNING.hit.gap;
  s.x += nx * out - dx;
  s.y += ny * out - dy;
  const from = s.w;
  const to = afterHit(s);
  const speed = tanh(to);
  let ux = sin(s.bearing) * speed - vx;
  let uy = cos(s.bearing) * speed - vy;
  const into = ux * nx + uy * ny;
  if (into < 0) {
    ux -= 2 * into * nx;
    uy -= 2 * into * ny;
  }
  ux += vx;
  uy += vy;
  // The way out must lead away from the thing, also when it chases a slow ship: then sideways off its path.
  if (ux * nx + uy * ny <= vx * nx + vy * ny) {
    const side = -ny * ux + nx * uy >= 0 ? 1 : -1;
    ux = nx - side * ny;
    uy = ny + side * nx;
  }
  s.w = to;
  point(s, atan2(ux, uy));
  const skin = SHIP_RADIUS_SU + TUNING.hit.gap;
  pay(s, cause, body, from, s.x - nx * skin, s.y - ny * skin);
}

/** Rapidity after a hit right now. Shortly after another one it costs nothing. */
function afterHit(s: ProtoState): number {
  if (s.invuln > 0) return s.w;
  return Math.max(TUNING.speed.minW, s.w - difficultyOf(s.run.system).hitLoss);
}

/** Takes the pip for a hit at (x, y) and tells about it. The speed is already what is left of `from`. */
function pay(
  s: ProtoState,
  cause: HitCause,
  body: number,
  from: number,
  x: number,
  y: number,
): void {
  if (s.invuln > 0) return;
  s.invuln = TUNING.hit.safe;
  s.hits += 1;
  if (!s.system.safe) s.res.hull -= 1;
  s.damageTaken += s.system.safe ? 0 : 1;
  s.log.push({ type: 'hit', cause, body, from, to: s.w, hull: s.res.hull, x, y });
  s.events.push(
    { type: 'collision', body, x, y },
    {
      type: 'damage',
      amount: s.system.safe ? 0 : 1,
      cause: cause === 'rock' ? 'asteroid' : cause === 'hot' ? 'star' : 'planet',
      hull: s.res.hull,
    },
  );
  if (s.res.hull <= 0) {
    s.mode = ShipMode.Dead;
    s.outcome = 'destroyed';
    s.log.push({ type: 'over' });
    s.events.push({ type: 'death', cause: 'hull' });
  }
}

/* ---------- pickups and rungs ---------- */

function collect(s: ProtoState): void {
  const { fuel, pickupReach } = TUNING;
  const row = difficultyOf(s.run.system);
  const canSteer = !TUNING.pure && row.push > 0;
  let passing = -1;
  for (const { id, kind, amount } of s.spec.pickups) {
    if (s.pickupTaken[id] === 1 || (kind !== 'fuel' && kind !== 'boost')) continue;
    if (kind === 'fuel' ? !canSteer : row.boostMax === 0) continue; // nothing to use it for yet
    pickupPos(s.spec, id, s.t, at);
    const x = at[0]!;
    const y = at[1]!;
    if (hypot(s.x - x, s.y - y) > pickupReach) continue;
    const before = s.res[kind];
    const most = kind === 'fuel' ? fuel.max : row.boostMax;
    // With no room it stays for when it is needed.
    if (before >= most) {
      passing = id;
      if (s.passing !== id) s.log.push({ type: 'full', kind, id, x, y });
      continue;
    }
    const total = Math.min(most, before + amount);
    const added = total - before;
    s.res[kind] = total;
    s.pickupTaken[id] = 1;
    s.pickupCount += 1;
    s.collected[kind] += added;
    s.log.push({ type: 'pickup', kind, id, added, total, x, y });
    s.events.push({ type: 'pickup', kind, amount: added, id, x, y, z: 0 });
  }
  s.passing = passing;
}

function countRungs(s: ProtoState): void {
  const { rungs } = TUNING.speed;
  while (s.rungs < rungs.length && s.w >= rungs[s.rungs]! - SLACK) {
    s.rungs += 1;
    s.log.push({ type: 'rung', rung: s.rungs });
  }
}
