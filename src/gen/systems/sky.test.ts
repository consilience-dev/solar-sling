import { describe, expect, it } from 'vitest';
import { DEFAULT_BALANCE } from '@/contracts/balance';
import { ARCHETYPE_IDS, type ArchetypeId, REGION_IDS, type RegionId } from '@/contracts/galaxy';
import type { PlaceKind } from '@/contracts/system';
import { generateMap } from '../galaxy';
import { runConfig } from '../galaxy/fixtures';
import { generateSystem, homeSystem } from './index';
import { backdropFor, type SkyNode, skyPlaceFor } from './sky';
import { SAMPLE_CONTEXT, sampleNode } from './testing';

const SEEDS = 1500;

function shares(region: RegionId, archetype: ArchetypeId = 'sunlike', layer = 3) {
  const count: Partial<Record<PlaceKind, number>> = {};
  for (let seed = 0; seed < SEEDS; seed++) {
    const { kind } = skyPlaceFor({ seed, region, archetype, layer });
    count[kind] = (count[kind] ?? 0) + 1 / SEEDS;
  }
  return count;
}

describe('the place of a system', () => {
  it.each(ARCHETYPE_IDS)('is the same for every layout of %s', (archetype) => {
    const node = sampleNode(archetype, 7);
    const skies = [0, 1, 2].map((attempt) => {
      const { kind, seed, palette, accent } = generateSystem(node, { ...SAMPLE_CONTEXT, attempt })
        .backdrop as ReturnType<typeof backdropFor>;
      return { kind, seed, palette, accent };
    });
    for (const sky of skies) expect(sky).toEqual(skyPlaceFor(node));
  });

  it('has two different colours, whatever the node', () => {
    for (const region of REGION_IDS)
      for (const archetype of ARCHETYPE_IDS)
        for (let seed = 0; seed < 20; seed++) {
          const { palette, accent } = skyPlaceFor({ seed, region, archetype, layer: 2 });
          expect(accent).not.toBe(palette);
        }
  });

  it('fits the region', () => {
    for (const region of ['localArm', 'sagittariusArm', 'scutumArm', 'normaArm'] as const) {
      expect(shares(region).bulge).toBeUndefined();
      expect(shares(region).nebula).toBeGreaterThan(0.25);
    }
    expect(shares('localArm').open).toBeGreaterThan(0.25);
    for (const region of ['bulge', 'cmz', 'nuclearCluster'] as const) {
      expect(shares(region).halo).toBeUndefined();
      expect(shares(region).open).toBeUndefined();
      expect(shares(region).bulge).toBeGreaterThan(0.15);
    }
    expect(shares('sgrA')).toEqual({ nebula: expect.closeTo(1) });
  });

  it('shows every kind in most runs, and rings stay special', () => {
    const maps = Array.from({ length: 200 }, (_, i) =>
      generateMap(runConfig(7919 * i + 1), DEFAULT_BALANCE).nodes.map((n) => skyPlaceFor(n).kind),
    );
    const all = maps.flat();
    const share = (kind: PlaceKind) => all.filter((k) => k === kind).length / all.length;
    expect(share('remnant')).toBeLessThan(0.12);
    expect(share('nebula')).toBeLessThan(0.45);
    for (const kind of new Set(all)) {
      expect(share(kind), kind).toBeGreaterThan(0.03);
      const runs = maps.filter((m) => m.includes(kind)).length / maps.length;
      expect(runs, kind).toBeGreaterThan(0.75);
    }
    expect(new Set(all).size).toBe(8);
  });

  it('fits the system', () => {
    expect(shares('normaArm', 'supernovaRemnant')).toEqual({ remnant: expect.closeTo(1) });
    expect(shares('localArm', 'cluster')).toEqual({ cluster: expect.closeTo(1) });
    const rings = shares('scutumArm', 'pulsar').remnant!;
    expect(rings).toBeGreaterThan(0.25);
    expect(rings).toBeLessThan(0.45);
    expect(shares('localArm', 'blueGiant').nebula).toBeGreaterThan(0.7);
  });

  it('does not give every nebula of a region the same extras', () => {
    const looks = Array.from({ length: 200 }, (_, seed) =>
      backdropFor({ seed, region: 'bulge', archetype: 'sunlike', layer: 9 }).features.join(),
    );
    expect(new Set(looks).size).toBeGreaterThan(4);
    const glowing = looks.filter((l) => l.includes('coreGlow')).length / looks.length;
    expect(glowing).toBeGreaterThan(0.4);
    expect(glowing).toBeLessThan(0.7);
  });

  it('keeps the small far spiral rare in every region', () => {
    for (const region of REGION_IDS) {
      const with_ = Array.from(
        { length: 400 },
        (_, seed) => backdropFor({ seed, region, archetype: 'sunlike', layer: 5 }).features,
      ).filter((f) => f.includes('distantCluster')).length;
      expect(with_ / 400, region).toBeGreaterThan(0.04);
      expect(with_ / 400, region).toBeLessThan(0.17);
    }
  });

  it('opens a run on a nebula', () => {
    for (let seed = 0; seed < 50; seed++) {
      const node: SkyNode = { seed, region: 'localArm', archetype: 'sunlike', layer: 0 };
      expect(skyPlaceFor(node).kind).toBe('nebula');
    }
    const home = homeSystem(sampleNode('sunlike', 3, 0), SAMPLE_CONTEXT);
    expect(home.backdrop.seed).toBe(backdropFor(sampleNode('sunlike', 3, 0)).seed);
  });
});
