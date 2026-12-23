import type { InstancedBufferGeometry, Mesh, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import type { SystemSpec } from '@/contracts';
import { transit } from '@/sim';
import { defaultQuality } from '../../core/quality';
import type { RenderContext } from '../../core/types';
import { freeState } from '../shots/fixtures';
import { countSlices, HazardLayer } from './layer';

/** The layer only builds scene objects, so it needs no GPU here. */
const ctx = {
  quality: defaultQuality('high'),
  glsl: (s: string) => s,
  registerChunk: () => {},
} as unknown as RenderContext;

function drawn(layer: HazardLayer): Record<string, number> {
  const out: Record<string, number> = {};
  const visit = (o: Object3D) => {
    if (!o.visible) return;
    const { geometry, name } = o as Mesh<InstancedBufferGeometry>;
    if (geometry) out[name] = geometry.instanceCount;
    o.children.forEach(visit);
  };
  visit(layer.object);
  return out;
}
function at(spec: SystemSpec, t: number) {
  const s = freeState(spec, { t, x: 0, y: -100, w: 0.5, bearing: 0 });
  s.rockGone = new Uint8Array(countSlices(spec).rock);
  return s;
}

describe('HazardLayer', () => {
  it('draws every test system within its slice budget', () => {
    for (const { spec } of Object.values(transit.TRANSIT_FIXTURES)) {
      const layer = new HazardLayer(spec, ctx);
      const budget = countSlices(spec);
      for (let t = 0; t < 30; t += 0.7) {
        const s = at(spec, t);
        layer.update(s, s, { alpha: 1 });
        for (const [name, count] of Object.entries(drawn(layer))) {
          const kind = name.split('-')[1] as keyof typeof budget;
          if (name.startsWith('hazard-')) expect(count).toBeLessThanOrEqual(budget[kind]);
        }
      }
      layer.dispose();
    }
  });

  it('shows a flare only from its warning until it has burned out', () => {
    const layer = new HazardLayer(transit.fxFlare, ctx);
    const seen = [2.4, 2.6, 6, 9.5, 10.4].map((t) => {
      const s = at(transit.fxFlare, t);
      layer.update(s, s, { alpha: 1 });
      return drawn(layer)['hazard-flare-overlay'] ?? 0;
    });
    // The next event starts warning at 9.5.
    expect(seen).toEqual([0, 1, 1, 2, 1]);
  });

  it('drops destroyed rocks, counting across several belts', () => {
    const belt = transit.fxBelt.hazards[0]!;
    const spec = { ...transit.fxBelt, hazards: [belt, belt] };
    const layer = new HazardLayer(spec, ctx);
    const s = at(spec, 3);
    s.rockGone[61] = 1; // rock 1 of the second belt
    layer.update(s, s, { alpha: 1 });
    expect(drawn(layer)['hazard-rock-overlay']).toBe(119);
    const gone: number[] = [];
    layer.object.traverse((o) => {
      const look = (o as Mesh).geometry?.getAttribute('iLook');
      if (look) for (let i = 0; i < look.count; i++) if (look.getW(i) === 1) gone.push(i);
    });
    expect(gone).toHaveLength(1);
  });

  it('stays within the draw call budget with everything on screen', () => {
    const { fxPulsar, fxBelt, fxShell, fxFlare, fxJet } = transit;
    const hazards = [fxPulsar, fxBelt, fxShell, fxFlare, fxJet].flatMap((f) => f.hazards);
    const spec = { ...fxPulsar, hazards };
    const layer = new HazardLayer(spec, ctx);
    const s = at(spec, 5);
    layer.update(s, s, { alpha: 1 });
    expect(Object.keys(drawn(layer)).length).toBeLessThanOrEqual(20);
  });
});
