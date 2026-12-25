import { type BufferGeometry, Color, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { momentum } from '@/sim';
import type { Gate } from '../celestial/gate';
import type { RenderContext } from '../core/types';
import { ApproachRim } from './approach';
import { hasGate, NewGate } from './new-gate';
import { DESTINATION } from './rings';
import { SolidRings } from './solid-rings';

const base = momentum.makeLeg(3);
const leg = { ...base, destination: { ...base.destination, isShut: true } };
const ctx = {
  shared: { uTime: { value: 0 }, uResolution: { value: { x: 1920, y: 1080 } } },
  glsl: (s: string) => s,
} as unknown as RenderContext;

function make() {
  const object = new Group();
  const gate = { object, film: new Mesh(), update: vi.fn(), move: vi.fn(), dispose: vi.fn() };
  return { gate, body: new NewGate(ctx, gate as unknown as Gate) };
}

describe('a gate of the new look', () => {
  it('stands where the gate of the course is, as large as it, and only at one that shuts', () => {
    const { body } = make();
    body.load(leg);
    const { x, y, z, radius } = leg.destination;
    expect(body.object.position.toArray()).toEqual([x, y, -z]);
    expect(body.object.scale.x).toBe(radius);
    expect(body.object.visible).toBe(true);
    expect(hasGate(base)).toBe(false);
    body.load(base);
    expect(body.object.visible).toBe(false);
  });

  it('falls behind a ship that leaves, and comes back to its place', () => {
    const { gate, body } = make();
    body.load(leg);
    const home = body.object.position.clone();
    body.leave(new Vector3(0, 0, 500), 0.4, 0.3);
    expect(body.object.position.z).toBeCloseTo(home.z + 500);
    expect(gate.move).toHaveBeenLastCalledWith(0.4, 0.3);
    body.leave(null);
    expect(body.object.position.toArray()).toEqual(home.toArray());
    expect(gate.move).toHaveBeenLastCalledWith(0, 1);
  });

  it('takes the colour of what the flight says, but only when it is the one that is meant', () => {
    const { gate, body } = make();
    body.load(leg);
    const rim = Object.assign(new ApproachRim(), { level: 1 });
    rim.color.copy(new Color(1, 0, 0));
    const said = (lock: number) => {
      body.tell({ open: 1, charge: 1 }, lock, rim, null);
      body.update(new PerspectiveCamera(), 1);
      return gate.update.mock.lastCall![0].said.level;
    };
    expect(said(DESTINATION)).toBe(1);
    expect(said(0)).toBe(0);
  });

  it('takes the place of the last ring, whose buoys stay', () => {
    const count = (isLastHidden: boolean, name: string) => {
      const rings = new SolidRings(ctx, base);
      rings.isLastHidden = isLastHidden;
      const eyes = { ship: new Vector3(), eye: new Vector3() };
      rings.update(base, momentum.createFlight(base, 0), eyes, 0, -1);
      const { geometry } = rings.object.getObjectByName(name) as Mesh;
      return (geometry as BufferGeometry & { instanceCount: number }).instanceCount;
    };
    expect(count(true, 'solid-rings')).toBe(count(false, 'solid-rings') - 1);
    expect(count(true, 'ring-buoys')).toBe(count(false, 'ring-buoys'));
  });
});
