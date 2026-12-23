/**
 * Structural rules every SystemSpec obeys, whoever wrote it.
 * Stand-in for `validateSpec` from src/sim/transit/validate.ts: delete this file once item T1 lands.
 */
import type { SystemSpec } from '@/contracts/system';
import { maxBeta, radialExtent } from './rails';

const LIMITS = { bodyBeta: 0.6, eccentricity: 0.95, lanes: 3 };

function nonFinitePaths(value: unknown, path: string, out: string[]): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path} is not a finite number`);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) nonFinitePaths(inner, `${path}.${key}`, out);
  }
}

/** Returns the broken rules, or an empty list. */
export function validateSpec(spec: SystemSpec): string[] {
  const bad: string[] = [];
  nonFinitePaths(spec, 'spec', bad);
  if (bad.length) return bad;
  const count = spec.bodies.length;
  const isBody = (id: number) => Number.isInteger(id) && id >= 0 && id < count;
  if (count === 0) bad.push('no bodies');
  if (spec.radius <= 0) bad.push('stage radius must be positive');

  spec.bodies.forEach((b, i) => {
    const at = `body ${i} (${b.name})`;
    if (b.id !== i) bad.push(`${at}: id ${b.id} is not its index`);
    if (b.parent >= i || b.parent < -1) bad.push(`${at}: parent ${b.parent} must come before it`);
    if (b.radius <= 0) bad.push(`${at}: radius must be positive`);
    if (b.orbit) {
      const { a, e, period } = b.orbit;
      if (a <= 0 || period <= 0) bad.push(`${at}: orbit size and period must be positive`);
      if (e < 0 || e >= LIMITS.eccentricity) bad.push(`${at}: eccentricity ${e} out of range`);
    }
  });
  if (bad.length) return bad;

  for (const b of spec.bodies) {
    const at = `body ${b.id} (${b.name})`;
    if (maxBeta(spec.bodies, b.id) >= LIMITS.bodyBeta) bad.push(`${at}: too fast`);
    if (!b.anchor) continue;
    if (b.anchor.minRadius <= b.radius) bad.push(`${at}: anchor minimum inside the body`);
    if (b.anchor.ringRadius <= b.anchor.minRadius) bad.push(`${at}: anchor ring is empty`);
    if (radialExtent(spec.bodies, b.id).hi + b.anchor.ringRadius > spec.radius) {
      bad.push(`${at}: anchor ring leaves the stage`);
    }
  }

  spec.pickups.forEach((k, i) => {
    if (k.id !== i) bad.push(`pickup ${i}: id ${k.id} is not its index`);
    if (k.body !== -1 && !isBody(k.body)) bad.push(`pickup ${i}: unknown body ${k.body}`);
    if (k.amount <= 0) bad.push(`pickup ${i}: amount must be positive`);
  });
  for (const f of [...spec.fields, ...spec.hazards]) {
    if (!isBody(f.body)) bad.push(`${f.kind}: unknown body ${f.body}`);
  }
  if (spec.dock && !isBody(spec.dock.body)) bad.push(`dock: unknown body ${spec.dock.body}`);

  const labels = spec.entryLanes.map((l) => l.label).join();
  if (spec.entryLanes.length !== LIMITS.lanes || labels !== 'port,centre,starboard') {
    bad.push('entry lanes must be port, centre, starboard');
  }
  if (spec.entryLanes.some((l) => Math.abs(l.offset) >= spec.radius)) {
    bad.push('entry lane outside the stage');
  }
  return bad;
}
