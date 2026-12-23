import type { ShotDef } from '../shots/types';
import { createTestField, type TestFieldOptions } from './testfield';

const EXPECT = { minLuma: 0.005, maxLuma: 0.6, minCoverage: 0.01, maxClipped: 0.15 };

const view = (id: string, options: TestFieldOptions): ShotDef => ({
  id,
  expect: EXPECT,
  setup({ ctx, width, height, present }) {
    const field = createTestField(ctx, width, height, options);
    present(field.scene, field.camera, { exposure: field.exposure });
  },
});

const speeds: ReadonlyArray<[label: string, beta: number]> = [
  ['000', 0],
  ['050', 0.5],
  ['090', 0.9],
  ['099', 0.99],
  ['0995', 0.995],
];

const shots: ShotDef[] = [
  ...speeds.flatMap(([label, beta]) => [
    view(`rel-beta-${label}`, { beta }),
    view(`rel-beta-${label}-rear`, { beta, rear: true }),
  ]),
  view('rel-exact-099', { beta: 0.99, exactBeaming: true }),
];
export default shots;
