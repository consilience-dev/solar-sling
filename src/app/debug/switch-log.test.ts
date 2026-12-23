import { expect, it } from 'vitest';
import { createSwitchLog } from './switch-log';

it('reports the longest frame of each switch, and nothing else', () => {
  const lines: string[] = [];
  const log = createSwitchLog((line) => lines.push(line));
  const run = (mode: 'map' | 'cruise' | 'transit', times: number[], isMoving: boolean) => {
    for (const ms of times) log(ms, mode, isMoving);
  };
  run('map', [900, 900], false);
  run('cruise', [900, 16, 48, 16], true);
  expect(lines).toEqual([]);
  run('cruise', Array(10).fill(17), false);
  expect(lines).toEqual([
    'Solar Sling, switch to the flight: longest frame 48 ms, 13 frames in 0.3 s',
  ]);
  run('cruise', [500], false);
  run('transit', [16, 30, ...Array(9).fill(16)], false);
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain('to the system: longest frame 30 ms');
});
