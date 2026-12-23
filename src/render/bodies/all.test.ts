// The star folder comes first on purpose: a registry that imports the body folders fails here.
import './star';
import type { WebGLRenderer } from 'three';
import { expect, it } from 'vitest';
import { createRenderContext } from '../core/context';
import { defaultQuality } from '../core/quality';
import { SAMPLE_VISUALS, sampleBody } from '../shots/debugSpecs';
import { bodyModules } from './all';
import { createBodyView } from './registry';

it('loads and registers every body folder, whichever loads first', () => {
  expect(Object.keys(bodyModules)).toEqual(
    expect.arrayContaining(['./planet/index.ts', './star/index.ts']),
  );
  const ctx = createRenderContext({} as WebGLRenderer, defaultQuality('high'));
  for (const type of ['star', 'planet'] as const) {
    const visual = SAMPLE_VISUALS.find((v) => v.type === type)!;
    const { object } = createBodyView(sampleBody(0, visual), ctx);
    // Only the placeholder has this uniform.
    const { material } = object as { material?: { uniforms?: Record<string, unknown> } };
    expect(material?.uniforms?.uNight).toBeUndefined();
  }
});
