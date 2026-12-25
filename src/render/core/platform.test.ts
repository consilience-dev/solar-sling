import { describe, expect, it } from 'vitest';
import { platformFor } from './platform';

describe('the kind of graphics chip', () => {
  it('knows a Mac with an Apple chip in Chrome and in Safari', () => {
    for (const name of [
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)',
      'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)',
      'Apple GPU',
    ])
      expect(platformFor(name)).toMatchObject({ id: 'apple', hasTiles: true });
  });

  it('leaves every other one as it is', () => {
    for (const name of [
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'ANGLE (Apple, ANGLE Metal Renderer: AMD Radeon Pro 5500M, Unspecified Version)',
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
      '',
    ])
      expect(platformFor(name)).toMatchObject({ id: 'other', hasTiles: false });
  });
});
