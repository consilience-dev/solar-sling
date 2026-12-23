/** Structural checks every SystemSpec must pass before the sim may run it. */
import type { BodySpec, SystemSpec } from '@/contracts';
import { C_SU, SHIP_RADIUS_SU } from '@/contracts';
import { TAU } from '@/core/dmath';

const TUNING = {
  maxEccentricity: 0.95,
  maxBodyBeta: 0.6,
  lanes: 3,
};

/** Farthest the body gets from the origin and the fastest it moves (beta units), summed up its parents. */
function reach(spec: SystemSpec, body: BodySpec): { distance: number; beta: number } {
  let distance = 0;
  let beta = 0;
  for (let b: BodySpec | undefined = body; b !== undefined; b = spec.bodies[b.parent]) {
    const o = b.orbit;
    if (o === null) continue;
    distance += o.a * (1 + o.e);
    beta += ((TAU * o.a) / (o.period * C_SU)) * Math.sqrt((1 + o.e) / (1 - o.e));
  }
  return { distance, beta };
}

function findNonFinite(value: unknown, path: string, problems: string[]): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) problems.push(`${path} is not finite`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => {
      findNonFinite(v, `${path}[${i}]`, problems);
    });
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, v] of Object.entries(value)) findNonFinite(v, `${path}.${key}`, problems);
  }
}

function checkBody(spec: SystemSpec, b: BodySpec, i: number): string[] {
  const problems: string[] = [];
  const check = (ok: boolean, what: string) => {
    if (!ok) problems.push(`body ${i} (${b.name}): ${what}`);
  };
  check(b.id === i, `id ${b.id} is not its index`);
  const parentOk = Number.isInteger(b.parent) && b.parent >= -1 && b.parent < i;
  check(parentOk, `parent ${b.parent} does not come before it`);
  check(b.radius > 0, 'radius must be positive');
  check(b.damage >= 0, 'damage is negative');
  const o = b.orbit;
  if (o !== null) {
    check(o.a > 0 && o.period > 0, 'orbit size and period must be positive');
    check(o.e >= 0 && o.e < TUNING.maxEccentricity, `eccentricity ${o.e} is out of range`);
    check(o.dir === 1 || o.dir === -1, 'orbit dir must be 1 or -1');
  }
  if (b.pulsation !== null) {
    const { amplitude, period } = b.pulsation;
    check(amplitude >= 0 && amplitude < 1 && period > 0, 'pulsation is out of range');
  }
  const a = b.anchor;
  const swell = 1 + (b.pulsation?.amplitude ?? 0);
  if (a !== null) {
    // Any closer and the ship would touch the body in the tick it engages.
    const clearance = b.collide === 'none' ? 0 : SHIP_RADIUS_SU;
    const shrink = 1 - (b.pulsation?.amplitude ?? 0);
    check((a.minRadius - b.radius) * shrink > clearance, 'anchor minRadius is inside the body');
    check(a.ringRadius > a.minRadius * swell, 'anchor ring is not wider than minRadius');
  }
  if (b.heat !== null) check(b.heat.radius > b.radius * swell, 'heat zone is inside the body');
  if (b.scoop !== null) check(b.scoop.outer > b.scoop.inner, 'scoop band is empty');
  if (b.spin !== null) {
    check(a !== null && b.spin.zoneRadius > a.minRadius * swell, 'spin zone cannot be reached');
  }
  if (b.decay !== null) {
    check(a !== null && b.decay.iscoRadius > a.minRadius * swell, 'decay zone cannot be reached');
  }
  if (parentOk && Number.isFinite(b.radius)) {
    const { distance, beta } = reach(spec, b);
    const outer = Math.max(b.radius * swell, a?.ringRadius ?? 0);
    check(distance + outer <= spec.radius, 'its ring leaves the stage disc');
    check(beta < TUNING.maxBodyBeta, `moves at up to ${beta.toFixed(3)} c`);
  }
  return problems;
}

/** Returns one line per problem. An empty list means the spec is safe to simulate. */
export function validateSpec(spec: SystemSpec): string[] {
  const problems: string[] = [];
  findNonFinite(spec, 'spec', problems);
  const check = (ok: boolean, what: string) => {
    if (!ok) problems.push(what);
  };
  spec.bodies.forEach((b, i) => {
    problems.push(...checkBody(spec, b, i));
  });
  const isBody = (i: number) => Number.isInteger(i) && i >= 0 && i < spec.bodies.length;
  spec.fields.forEach((f, i) => {
    check(isBody(f.body), `field ${i} (${f.kind}): no body ${f.body}`);
  });
  spec.hazards.forEach((h, i) => {
    check(isBody(h.body), `hazard ${i} (${h.kind}): no body ${h.body}`);
  });
  spec.pickups.forEach((p, i) => {
    check(p.id === i, `pickup ${i}: id ${p.id} is not its index`);
    const known = p.body === -1 || isBody(p.body);
    check(known, `pickup ${i}: no body ${p.body}`);
    check(p.amount > 0 && p.r >= 0, `pickup ${i}: amount or radius is out of range`);
    if (known) {
      const parent = spec.bodies[p.body];
      const far = p.r + (parent === undefined ? 0 : reach(spec, parent).distance);
      check(far < spec.radius, `pickup ${i}: leaves the stage disc`);
    }
  });
  check(spec.entryLanes.length === TUNING.lanes, `needs exactly ${TUNING.lanes} entry lanes`);
  spec.entryLanes.forEach((lane, i) => {
    check(Math.abs(lane.offset) < spec.radius, `lane ${i} is outside the stage disc`);
  });
  if (spec.dock !== null) {
    const { body, radius, holdSeconds, maxRelBeta } = spec.dock;
    check(isBody(body), `dock: no body ${body}`);
    check(radius > 0 && holdSeconds > 0 && maxRelBeta > 0, 'dock: limits must be positive');
  }
  return problems;
}
