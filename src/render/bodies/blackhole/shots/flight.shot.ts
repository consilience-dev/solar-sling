import { Group, Vector3 } from 'three';
import {
  type BlackHoleVisual,
  DEFAULT_BALANCE,
  type FrameInfo,
  type LegSpec,
  type ShipStats,
} from '@/contracts';
import { cruise as sim } from '@/sim';
import { defaultQuality } from '../../../core/quality';
import { createRenderer } from '../../../core/renderer';
import '../../../cruise';
import { registerCruiseLayer } from '../../../cruise/layers';
import { sampleBody } from '../../../shots/debugSpecs';
import type { ShotDef } from '../../../shots/types';
import { createBlackHoleView } from '../index';
import { SGR_A, STELLAR } from './stage';

/** Black holes as the crew meets them in the real 3D flight view, with its sky, stars and saucer. */
const FPS = 60;
const SETTLE = 60;

interface Meeting {
  visual: BlackHoleVisual;
  /** Horizon radius, cu, and where the hole is relative to the ship: right, up, ahead. */
  radius: number;
  offset: [number, number, number];
  /** Spin axis in world axes. */
  axis: [number, number, number];
  beta: number;
  leg?: LegSpec;
}

const flight = (id: string, m: Meeting): ShotDef => ({
  id: `bh-flight-${id}`,
  expect: { minLuma: 0.01, maxLuma: 0.6, minCoverage: 0.5, maxClipped: 0.12 },
  async setup(shot) {
    const leg = m.leg ?? sim.fxFork;
    const goal = leg.destinations[0]!;
    const start = 600;
    const at = new Vector3(m.offset[0], m.offset[1], -(start + m.offset[2]));
    const remove = registerCruiseLayer((_leg, ctx, camera) => {
      const { disk } = m.visual;
      const visual = {
        ...m.visual,
        horizonRadius: m.radius,
        disk: disk && { ...disk, inner: disk.inner * m.radius, outer: disk.outer * m.radius },
      };
      const view = createBlackHoleView(sampleBody(0, visual, { radius: m.radius }), visual, ctx);
      const object = new Group();
      object.add(view.object);
      object.position.copy(at);
      object.quaternion.setFromUnitVectors(
        new Vector3(0, 0, 1),
        new Vector3(...m.axis).normalize(),
      );
      return {
        object,
        update: (_prev, _curr, frame) =>
          view.update(
            { time: frame.time, dt: frame.dt, lights: [], camera, modeBlend: 1 },
            m.radius,
          ),
        dispose: view.dispose,
      };
    });
    const game = createRenderer({ renderer: shot.renderer, dynamicResolution: false });
    await game.init(shot.canvas, defaultQuality('high'));
    game.resize(shot.width, shot.height, 1);
    game.setMode('cruise');
    const s = sim.create(
      { ...leg, hazards: [], pickups: [] },
      { bearing: 0, w: Math.atanh(m.beta), targetNode: goal.nodeId },
      { maxFuel: 100, maxHull: 3, maxSnacks: 3, maxBoost: 3, pickupRadius: 3 } as ShipStats,
      { ...DEFAULT_BALANCE.run.start },
      DEFAULT_BALANCE,
    );
    await game.cruise.load(s.leg);
    remove();
    const { speedFloor } = DEFAULT_BALANCE.cruise;
    const step = (150 * (speedFloor + (1 - speedFloor) * m.beta)) / FPS;
    let frame: FrameInfo = { alpha: 1, dt: 0, time: 0 };
    for (let i = 0; i <= SETTLE; i++) {
      [s.x, s.y, s.z] = [0, 0, start - step * (SETTLE - i)];
      [s.nx, s.ny, s.nz] = [0, 0, 1];
      s.t = i / FPS;
      frame = { alpha: 1, dt: i === 0 ? 0 : 1 / FPS, time: 10 + i / FPS };
      game.cruise.update(s, s, frame, []);
    }
    game.render(frame);
  },
});

export default [
  flight('b050', {
    visual: STELLAR,
    radius: 9,
    offset: [70, 38, 300],
    axis: [0.25, 1, 0.22],
    beta: 0.5,
  }),
  flight('b090', {
    visual: STELLAR,
    radius: 20,
    offset: [110, 60, 300],
    axis: [-0.2, 1, 0.3],
    beta: 0.9,
  }),
  flight('sgra', {
    visual: SGR_A,
    radius: 60,
    offset: [30, 150, 1100],
    axis: [0.2, 1, 0.35],
    beta: 0.6,
    leg: sim.fxCore,
  }),
];
