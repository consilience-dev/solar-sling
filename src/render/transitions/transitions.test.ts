import {
  BufferGeometry,
  Color,
  Group,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FrameInfo } from '@/contracts';
import { DEFAULT_BALANCE } from '@/contracts';
import { cruise, transit } from '@/sim';
import { createRenderContext } from '../core/context';
import { defaultQuality } from '../core/quality';
import type { CruiseSceneView, ViewHost } from '../core/views';
import { defaultPostParams } from '../post/params';
import type { StageView } from '../transit';
import { Transitions } from './transitions';

const { fxSunlike, transitSim } = transit;
const { cruiseSim, fxFork } = cruise;
const { ship, run } = DEFAULT_BALANCE;
const PATH = new Float32Array(0);

function setup() {
  const renderer = {
    domElement: { addEventListener() {}, removeEventListener() {} },
    getRenderTarget: () => null,
    setRenderTarget() {},
    clear() {},
    render: vi.fn(),
  };
  const ctx = createRenderContext(renderer as unknown as WebGLRenderer, defaultQuality('high'));
  ctx.shared.uResolution.value.set(1280, 720);
  const host = (): ViewHost => ({
    ctx,
    post: defaultPostParams(),
    modeBlend: 0.5,
    aspect: 16 / 9,
  });
  const blends: Record<string, number> = {};
  const map = new OrthographicCamera(-133, 133, 75, -75, 1, 1400);
  const chase = new PerspectiveCamera(74, 16 / 9, 0.1, 30_000);
  const drawnShip = new Group();
  drawnShip.name = 'ship';
  const backdrop = new Group();
  backdrop.name = 'backdrop';
  const glow = new Group();
  glow.position.z = -60;
  const zone = new Mesh(new BufferGeometry(), new ShaderMaterial());
  zone.name = 'hazard-zone-world';
  const hazards = new Group().add(new Group().add(glow), zone);
  const station = new Group();
  station.name = 'station-diner';
  const mat = new Group();
  mat.name = 'landing-mat';
  mat.position.set(5, 1, 9);
  station.add(mat);
  hazards.name = 'transit-hazards';
  const stageScene = new Scene().add(drawnShip, backdrop, hazards, station);
  const rig = new Group();
  rig.name = 'ship-rig';
  const inner = {
    stage: {
      scene: stageScene,
      camera: map,
      load: vi.fn(async () => {}),
      update: vi.fn(),
      setViewer: vi.fn(),
      dispose() {},
    } as unknown as StageView & { setViewer: ReturnType<typeof vi.fn> },
    flight: {
      scene: new Scene().add(rig),
      camera: chase,
      load: vi.fn(async () => {}),
      update: vi.fn((_, s) => {
        chase.position.set(s.x, s.y + 5, -s.z + 14);
        chase.lookAt(s.x, s.y, -s.z - 46);
        chase.updateMatrixWorld();
      }),
      dispose() {},
    } as unknown as CruiseSceneView,
  };
  const hosts = { stage: host(), flight: host() };
  const transitions = new Transitions();
  const stage = transitions.craft.wrapStage((h) => {
    blends.stage = h.modeBlend;
    h.post.exposure = 0.8;
    h.post.lift = new Color(0.1, 0, 0);
    return inner.stage;
  }, hosts.stage);
  const flight = transitions.craft.wrapFlight((h) => {
    blends.flight = h.modeBlend;
    h.post.autoExposure = 1;
    h.post.aberration = 0.8;
    return inner.flight;
  }, hosts.flight);
  const s = transitSim.create(fxSunlike, { lane: 1, w: 0.7 }, ship, run.start, DEFAULT_BALANCE);
  const c = cruiseSim.create(
    fxFork,
    { bearing: 0.3, w: 1.1, targetNode: fxFork.destinations[0]!.nodeId },
    ship,
    { ...run.start },
    DEFAULT_BALANCE,
  );
  let time = 0;
  const frame = (dt: number): FrameInfo => {
    time += dt;
    return { alpha: 1, dt, time };
  };
  const drawStage = (dt = 1 / 60) => {
    const f = frame(dt);
    stage.update(s, s, f, [], null, PATH, 0);
    stage.prepare!(f);
  };
  const drawFlight = (dt = 1 / 60) => {
    const f = frame(dt);
    flight.update(c, c, f, []);
    flight.prepare!(f);
  };
  return {
    glow,
    zone,
    station,
    blends,
    transitions,
    stage,
    flight,
    inner,
    hosts,
    map,
    chase,
    rig,
    ctx,
    drawStage,
    drawFlight,
  };
}

/** Lets promise callbacks run. */
const settle = () => new Promise((r) => setTimeout(r));

describe('Transitions', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  const play = (kind: 'depart' | 'arrive', options = {}) => {
    const over = vi.fn();
    void t.transitions.play(kind, options).then(over);
    return over;
  };

  it('starts and ends on the cameras of the views themselves', async () => {
    t.drawStage();
    const over = play('depart');
    t.drawFlight(0);
    expect(t.flight.camera).toBe(t.map);
    expect(t.flight.scene).toBe(t.inner.stage.scene);
    // Nothing of the transition is in the first picture yet, and the painted sky is still its own.
    const backdrop = t.inner.stage.scene.getObjectByName('backdrop')!;
    const floor = t.inner.stage.scene.getObjectByName('painted-floor')!;
    expect([backdrop.visible, floor.visible]).toEqual([true, false]);
    t.drawFlight(0.1);
    expect([backdrop.visible, floor.visible]).toEqual([false, true]);
    expect(t.flight.camera).toBe(t.transitions.swoop!.camera);
    let frames = 0;
    while (t.transitions.active && frames++ < 100) t.drawFlight(0.05);
    expect([backdrop.visible, floor.parent]).toEqual([true, null]);
    expect(frames * 0.05).toBeGreaterThan(1.6);
    expect(frames * 0.05).toBeLessThan(2.3);
    expect(t.flight.camera).toBe(t.chase);
    expect(t.flight.scene).toBe(t.inner.flight.scene);
    await settle();
    expect(over).toHaveBeenCalledOnce();

    void t.transitions.play('arrive');
    t.drawStage(0);
    expect(t.stage.camera).toBe(t.chase);
    frames = 0;
    while (t.transitions.active && frames++ < 100) t.drawStage(0.05);
    expect(t.stage.camera).toBe(t.map);
    expect(t.inner.stage.setViewer).toHaveBeenLastCalledWith(null);
    expect(t.ctx.shared.uRelBeta.value).toBe(0);
    expect(t.hosts.stage.post.exposure).toBeCloseTo(0.8);
    expect(t.hosts.stage.post.aberration).toBe(0);
  });

  it('leaves the chase camera and the ship as they were in every frame', () => {
    t.drawStage();
    play('depart');
    for (let i = 0; i < 30; i++) {
      t.drawFlight(0.05);
      const { position, fov, quaternion } = t.chase;
      expect(position.toArray()).toEqual([0, 5, 14]);
      expect(fov).toBeCloseTo(74, 6);
      expect(quaternion.x).toBeLessThan(0);
      expect(t.rig.visible).toBe(true);
    }
  });

  it('stands the station upright for the docking shot, and puts it back', () => {
    t.drawStage();
    t.transitions.cinematic('dock');
    for (let i = 0; i < 60; i++) t.drawStage(0.1);
    // The map looks down from +Z, so up is towards it.
    const up = new Vector3(0, 1, 0).applyQuaternion(t.station.quaternion);
    expect(up.z).toBeCloseTo(1, 5);
    // The saucer rests on the mat, not beside the building.
    const mat = t.station.children[0]!.getWorldPosition(new Vector3());
    const seat = vi.mocked(t.inner.stage.setViewer).mock.lastCall![0]!.ship.position;
    expect(Math.hypot(seat.x - mat.x, seat.y - mat.y)).toBeLessThan(0.01);
    expect(seat.z).toBeGreaterThan(mat.z);
    t.transitions.stop();
    expect(t.station.quaternion.toArray()).toEqual([0, 0, 0, 1]);
  });

  it('leaves the warning zones out of the docking shot, but not out of other endings', () => {
    t.drawStage();
    t.transitions.cinematic('dock');
    for (let i = 0; i < 60; i++) t.drawStage(0.1);
    expect(t.zone.visible).toBe(false);
    t.transitions.stop();
    expect(t.zone.visible).toBe(true);
    expect(t.zone.material.blendSrc).toBe(new ShaderMaterial().blendSrc);
    t.transitions.cinematic('starved');
    for (let i = 0; i < 60; i++) t.drawStage(0.1);
    expect(t.zone.visible).toBe(true);
    t.transitions.stop();
  });

  it('keeps the glow around a star centred on it while the view is tilted', () => {
    t.drawStage();
    t.transitions.cinematic('starved');
    for (let i = 0; i < 40; i++) t.drawStage(0.1);
    expect(t.glow.position.z).toBeCloseTo(0, 5);
    t.transitions.stop();
    expect(t.glow.position.z).toBe(-60);
  });

  it('tells each view its own mode, whatever the game mode says during a move', () => {
    expect(t.blends).toEqual({ stage: 0, flight: 1 });
  });

  it('can be skipped at any moment', async () => {
    for (const at of [0, 0.02, 0.5, 1.5, 2.1]) {
      t = setup();
      t.drawStage();
      const over = play('depart');
      t.drawFlight(0);
      for (let s = 0; s < at; s += 0.05) t.drawFlight(0.05);
      t.transitions.skip();
      for (let s = 0; s < 0.3; s += 0.05) t.drawFlight(0.05);
      expect(t.transitions.active).toBe(false);
      expect(t.flight.camera).toBe(t.chase);
      await settle();
      expect(over).toHaveBeenCalledOnce();
    }
  });

  it('ends at once without any frame when asked to', async () => {
    const over = play('arrive');
    t.transitions.skip(true);
    expect(t.transitions.active).toBe(false);
    await settle();
    expect(over).toHaveBeenCalledOnce();
  });

  it('dissolves between two still cameras with reduced motion', () => {
    t.transitions.reducedMotion = true;
    t.drawStage();
    play('depart');
    t.drawFlight(0);
    let frames = 0;
    while (t.transitions.active && frames++ < 100) {
      expect(t.flight.camera).toBe(t.map);
      t.drawFlight(0.02);
    }
    expect(frames * 0.02).toBeCloseTo(0.4, 1);
    const viewers = vi.mocked(t.inner.stage.setViewer).mock.calls.filter(([v]) => v !== null);
    expect(viewers).toHaveLength(0);
    expect(t.flight.camera).toBe(t.chase);
  });

  it('stands still while paused and after a hidden tab moves on by one short step', () => {
    t.drawStage();
    play('depart');
    t.drawFlight(0);
    t.drawFlight(0.1);
    const before = t.transitions.swoop!.progress;
    t.transitions.paused = true;
    for (let i = 0; i < 20; i++) t.drawFlight(0.1);
    expect(t.transitions.swoop!.progress).toBe(before);
    t.transitions.paused = false;
    t.drawFlight(30);
    expect(t.transitions.swoop!.progress - before).toBeLessThan(0.05);
  });

  it('follows a new screen shape in the middle of a move', () => {
    t.drawStage();
    play('depart');
    t.drawFlight(0);
    t.drawFlight(0.1);
    (t.hosts.stage as { aspect: number }).aspect = 0.6;
    t.chase.aspect = 0.6;
    t.drawFlight(0.1);
    expect(t.transitions.swoop!.camera.aspect).toBe(0.6);
  });

  it('keeps the last picture until the next view has loaded', async () => {
    t.drawFlight();
    void t.stage.load(fxSunlike);
    play('arrive');
    const waiting: FrameInfo = { alpha: 1, dt: 0.1, time: 1 };
    for (let i = 0; i < 10; i++) t.stage.prepare!(waiting);
    expect(t.stage.camera).toBe(t.chase);
    expect(t.transitions.swoop!.progress).toBeLessThan(0);
    t.drawStage(0.1);
    t.drawStage(0.1);
    t.drawStage(0.1);
    expect(t.stage.camera).toBe(t.transitions.swoop!.camera);
  });

  it('gives up on a view that never loads', async () => {
    const over = play('arrive');
    for (let i = 0; i < 60; i++) t.stage.prepare!({ alpha: 1, dt: 0.1, time: i });
    await settle();
    expect(over).toHaveBeenCalledOnce();
    expect(t.stage.camera).toBe(t.map);
  });

  it('shows the last flight while the player picks a lane', () => {
    t.drawFlight();
    void t.stage.load(fxSunlike);
    t.stage.prepare!({ alpha: 1, dt: 0.1, time: 1 });
    expect(t.stage.camera).toBe(t.chase);
    expect(t.ctx.shared.uRelBeta.value).toBeGreaterThan(0.5);
    t.transitions.reset();
    t.stage.prepare!({ alpha: 1, dt: 0.1, time: 1 });
    expect(t.stage.camera).toBe(t.map);
  });

  it('gives the sound a cue at both ends', async () => {
    const cues: string[] = [];
    t.transitions.onCue = (cue, kind) => cues.push(`${cue} ${kind}`);
    t.drawStage();
    play('depart');
    t.transitions.stop();
    await settle();
    expect(cues).toEqual(['transitionStart depart', 'transitionEnd depart']);
  });

  it('lets go of the picture when a cinematic is stopped or its stage is replaced', () => {
    t.drawStage();
    t.transitions.cinematic('destroyed');
    t.drawStage();
    t.drawStage();
    expect(t.stage.camera).not.toBe(t.map);
    expect(t.inner.stage.scene.getObjectByName('wreck')).toBeDefined();
    void t.stage.load(fxSunlike);
    expect(t.transitions.cinema).toBeNull();
    expect(t.stage.camera).toBe(t.map);
    expect(t.inner.stage.scene.getObjectByName('wreck')).toBeUndefined();
  });

  it('goes black and says so when the ship is swallowed', () => {
    const settled = vi.fn();
    t.drawStage();
    t.transitions.cinematic('swallowed', { onSettled: settled });
    for (let i = 0; i < 60; i++) t.drawStage(0.1);
    expect(settled).toHaveBeenCalledOnce();
    expect(t.transitions.cinema).not.toBeNull();
  });
});
