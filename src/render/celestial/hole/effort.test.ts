import { Vector2 } from 'three';
import { expect, it } from 'vitest';
import { defaultQuality } from '../../core/quality';
import type { RenderContext } from '../../core/types';
import { setEffort } from '.';

it('follows the quality of the game while a hole is on the screen, unless its level is given', () => {
  const ctx = { quality: { ...defaultQuality('high') } } as RenderContext;
  const [effort, full, light] = [new Vector2(), new Vector2(), new Vector2()];
  setEffort(full, ctx, 'drawn');
  setEffort(light, ctx, 'light');
  expect(light.x * light.y).toBeLessThan(full.x * full.y);
  setEffort(effort, ctx);
  expect(effort).toEqual(full);
  ctx.quality.tier = 'low';
  setEffort(effort, ctx);
  expect(effort).toEqual(light);
});
