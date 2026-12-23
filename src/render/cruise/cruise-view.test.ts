import {
  type BufferGeometry,
  type Material,
  type Mesh,
  Object3D,
  PerspectiveCamera,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import { type CruiseState, DEFAULT_BALANCE, type LegLandmark, type ShipStats } from '@/contracts';
import { aberrate, doppler } from '@/core/lorentz';
import { cruise as sim } from '@/sim';
import { createRenderContext } from '../core/context';
import { GAME_COLORS } from '../core/palettes';
import { defaultQuality } from '../core/quality';
import type { ViewHost } from '../core/views';
import { defaultPostParams } from '../post/params';
import { bendShare } from './approach';
import { ChaseCamera } from './camera';
import { gasColor } from './gas';
import { findFields, nextLandmarks, ringRadiusOf, wreckPlace } from './landmarks';
import { registerCruiseLayer } from './layers';
import { Glyph, type Marks } from './marks';
import type { Mastery } from './mastery';
import { Navigation, nextRing } from './nav';
import { createPose, hazardAt, interpolatePose, simSpeedOf } from './pose';
import { apparentSphere, CruiseRogues } from './rogues';
import { createCruiseView } from './view';

const FRAME = { alpha: 0.5, dt: 1 / 60, time: 1 };
const stats = {
  maxHull: 3,
  maxFuel: 100,
  maxBoost: 3,
  maxSnacks: 3,
  steerRateMul: 1,
  pickupRadius: 3,
  hungerMul: 1,
  fuelUseMul: 1,
  dustMul: 1,
  boostDw: 0.15,
} as ShipStats;

function makeState(w = 1): CruiseState {
  const start = { bearing: 0, w, targetNode: 2 };
  return sim.create(sim.fxFork, start, stats, { ...DEFAULT_BALANCE.run.start }, DEFAULT_BALANCE);
}

function makeHost(): ViewHost {
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    render: () => {},
  } as unknown as WebGLRenderer;
  const ctx = createRenderContext(renderer, defaultQuality('low'));
  return { ctx, post: defaultPostParams(), modeBlend: 1, aspect: 16 / 9 };
}

describe('interpolatePose', () => {
  it('maps sim z to world -z and blends between ticks', () => {
    const [a, b] = [makeState(1), makeState(1)];
    Object.assign(a, { x: 0, y: 0, z: 100, nx: 0, ny: 0, nz: 1 });
    Object.assign(b, { x: 2, y: 4, z: 110, nx: 0.6, ny: 0, nz: 0.8 });
    const pose = interpolatePose(a, b, 0.5, createPose());
    expect(pose.position.toArray()).toEqual([1, 2, -105]);
    expect(pose.heading.length()).toBeCloseTo(1, 12);
    expect(pose.heading.x).toBeGreaterThan(0);
    expect(pose.heading.z).toBeLessThan(0);
    expect(pose.beta).toBeCloseTo(Math.tanh(1), 12);
  });
});

describe('ChaseCamera', () => {
  const settle = (beta: number, target: Vector3 | null, heading = new Vector3(0, 0, -1)) => {
    const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 1e5);
    const chase = new ChaseCamera(camera);
    const pose = { ...createPose(), beta, heading };
    for (let i = 0; i < 240; i++) chase.update(pose, target, 1 / 60, i / 60, 1);
    return { camera, chase, pose };
  };
  it('sits 14 behind and 5 above, with a wider view at speed', () => {
    const slow = settle(0, null).camera;
    expect(slow.position.toArray().map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 5, 14]);
    expect(slow.fov).toBeCloseTo(70, 5);
    expect(settle(0.995, null).camera.fov).toBeGreaterThan(81);
  });
  it('puts the target on the vertical centre line with target cam', () => {
    const heading = new Vector3(0.2, 0, -1).normalize();
    const target = new Vector3(0, 0, -6000);
    const off = target.clone().project(settle(0.5, null, heading).camera);
    const on = target.clone().project(settle(0.5, target, heading).camera);
    expect(Math.abs(off.x)).toBeGreaterThan(0.1);
    expect(Math.abs(on.x)).toBeLessThan(0.02);
  });
  it('trails sideways moves by a limited amount and catches up', () => {
    const { camera, chase, pose } = settle(0.6, null);
    const gap = () => pose.position.x - camera.position.x;
    for (let i = 0; i < 18; i++) {
      pose.position.x += 70 / 18;
      pose.position.z -= 4;
      chase.update(pose, null, 1 / 60, i / 60, 0);
    }
    expect(gap()).toBeGreaterThan(5);
    expect(gap()).toBeLessThan(7.5);
    for (let i = 0; i < 90; i++) {
      pose.position.z -= 4;
      chase.update(pose, null, 1 / 60, i / 60, 0);
    }
    expect(Math.abs(gap())).toBeLessThan(0.05);
  });
  it('leaves no lag behind in straight flight, however fast', () => {
    const { camera, chase, pose } = settle(0.99, null);
    const back = camera.position.z - pose.position.z;
    for (let i = 0; i < 120; i++) {
      pose.position.z -= 12;
      chase.update(pose, null, 1 / 60, i / 60, 0);
    }
    expect(camera.position.z - pose.position.z).toBeCloseTo(back, 6);
    expect(camera.position.x).toBeCloseTo(0, 6);
  });
  it('never widens past 95 degrees', () => {
    const { camera, chase, pose } = settle(0.999, null);
    chase.punch(30);
    chase.update(pose, null, 1 / 60, 5, 1);
    expect(camera.fov).toBe(95);
  });
  it('leans into a turn, by at most 0.3 rad', () => {
    for (const side of [-1, 1]) {
      const { camera, chase, pose } = settle(0.6, null);
      for (let i = 0; i < 90; i++) {
        pose.heading.applyAxisAngle(new Vector3(0, 1, 0), (-side * 3) / 60);
        chase.update(pose, null, 1 / 60, i / 60, 0);
      }
      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      // Turning right dips the right side of the view.
      expect(-side * right.y).toBeGreaterThan(0.2);
      expect(-side * right.y).toBeLessThan(Math.sin(0.3) + 0.01);
    }
  });
  it('recovers from a punch and a jolt', () => {
    const { camera, chase, pose } = settle(0, null);
    chase.punch(9);
    chase.jolt(1);
    // A kick swells to its peak over kickAttack (0.05 s), so it needs a few frames to show in full.
    for (let i = 0; i < 4; i++) chase.update(pose, null, 1 / 60, 5 + i / 60, 1);
    expect(camera.fov).toBeGreaterThan(77);
    for (let i = 0; i < 300; i++) chase.update(pose, null, 1 / 60, 5 + i / 60, 1);
    expect(camera.fov).toBeCloseTo(70, 3);
    expect(camera.position.x).toBeCloseTo(0, 3);
  });
  it('swells into a punch over a few frames instead of popping', () => {
    const { camera, chase, pose } = settle(0, null);
    chase.punch(7);
    let last = camera.fov;
    let widest = last;
    let largestStep = 0;
    const frame = (i: number) => {
      chase.update(pose, null, 1 / 60, 5 + i / 60, 0);
      largestStep = Math.max(largestStep, Math.abs(camera.fov - last));
      last = camera.fov;
    };
    for (let i = 0; i < 4; i++) {
      frame(i);
      widest = Math.max(widest, camera.fov);
    }
    expect(widest).toBeGreaterThanOrEqual(76.9);
    for (let i = 4; i < 34; i++) frame(i);
    expect(camera.fov).toBeLessThan(widest - 3);
    // In one frame the whole picture would jump in scale.
    expect(largestStep).toBeLessThan(2.5);
  });
});

describe('landmarks', () => {
  const rock = (x: number, y: number, z: number) => ({
    kind: 'debris' as const,
    x,
    y,
    z,
    radius: 9,
    damage: 1,
  });
  it('moves drifting hazards and leaves the others alone', () => {
    const drifting = { ...rock(1, 2, 3), vx: 2, vz: -1 };
    expect(hazardAt(drifting, 4, new Vector3()).toArray()).toEqual([9, 2, -1]);
    expect(hazardAt(rock(1, 2, 3), 4, new Vector3()).toArray()).toEqual([1, 2, 3]);
  });
  it('keeps a wreck out of the clear lane', () => {
    const gap = { ax: 0, ay: 0, az: 1000, bx: 0, by: 0, bz: 1600, radius: 175 };
    const wreck: LegLandmark = { kind: 'wreck', x: 20, y: 0, z: 1300, radius: 300, gap };
    const place = wreckPlace(wreck);
    expect(Math.hypot(place.x, place.y)).toBeGreaterThan(200);
    expect(place.z).toBe(-1300);
    expect(wreckPlace({ ...wreck, x: 280 }).toArray()).toEqual([280, 0, -1300]);
  });
  it('shows the lanes of the nearest places ahead only', () => {
    const place = (z: number): LegLandmark => ({
      kind: 'rogue',
      x: 0,
      y: 0,
      z,
      radius: 200,
      gap: { ax: 0, ay: 0, az: z - 100, bx: 0, by: 0, bz: z + 100, radius: 175 },
    });
    const leg = { ...sim.fxFork, landmarks: [3000, 500, 4000, 1500].map(place) };
    expect(nextLandmarks(leg, 0, 2).map((l) => l.z)).toEqual([500, 1500]);
    expect(nextLandmarks(leg, 550, 2).map((l) => l.z)).toEqual([500, 1500]);
    expect(nextLandmarks(leg, 650, 2).map((l) => l.z)).toEqual([1500, 3000]);
    expect(nextLandmarks(sim.fxFork, 0, 2)).toEqual([]);
  });
  it('makes only the last ring tighter', () => {
    const leg = { ...sim.fxFork, ringRadius: 50, lastRingRadius: 30 };
    expect([0, 1, 2].map((i) => ringRadiusOf(leg, i, 3))).toEqual([50, 50, 30]);
    expect(ringRadiusOf(sim.fxFork, 2, 3)).toBe(sim.fxFork.ringRadius);
  });
  it('finds rock fields and ignores strays', () => {
    const near = [0, 1, 2, 3, 4].map((i) => rock(900 + 150 * i, 100, 2000));
    const hazards = [...near, rock(-900, 0, 500), rock(-900, 0, 4000)];
    const fields = findFields({ ...sim.fxFork, hazards });
    expect(fields).toHaveLength(1);
    expect(fields[0]!.center.toArray()).toEqual([1200, 100, -2000]);
    expect(fields[0]!.radius).toBeCloseTo(300);
  });
});

describe('gasColor', () => {
  it('shows oxygen green and hydrogen red at rest', () => {
    const [r, g, b] = gasColor(1, 1);
    expect(g).toBeGreaterThan(r);
    expect(g).toBeGreaterThan(b);
    const h = gasColor(0, 1);
    expect(h[0]).toBeGreaterThan(h[1]);
  });
  it('keeps some colour in view from D = 0.3 to D = 20', () => {
    for (let D = 0.3; D <= 20; D *= 1.05) {
      const total = ([0, 1] as const).map((s) => Math.max(...gasColor(s, D)) * D ** 2.4);
      expect(Math.max(...total), `D = ${D}`).toBeGreaterThan(0.03);
    }
  });
});

describe('apparentSphere', () => {
  it('agrees with core/lorentz on direction and keeps the distance', () => {
    const eye = new Vector3(3, -2, 5);
    const rest = new Vector3(90, 40, -200);
    const heading = new Vector3(0.1, 0, -1).normalize();
    const out = new Vector3();
    const scale = apparentSphere(rest, eye, heading, 0.9, out);
    const dir = rest.clone().sub(eye).normalize();
    const v = heading.clone().multiplyScalar(0.9);
    const want = aberrate(dir, v, { x: 0, y: 0, z: 0 });
    const got = out.clone().sub(eye);
    expect(got.length()).toBeCloseTo(rest.distanceTo(eye), 6);
    got.normalize();
    expect(got.distanceTo(new Vector3(want.x, want.y, want.z))).toBeLessThan(1e-9);
    expect(scale).toBeCloseTo(1 / doppler(dir, v), 9);
  });
  it('changes nothing at rest', () => {
    const rest = new Vector3(9, 4, -20);
    const out = new Vector3();
    expect(apparentSphere(rest, new Vector3(), new Vector3(0, 0, -1), 0, out)).toBe(1);
    expect(out.equals(rest)).toBe(true);
  });
});

describe('bending near a hazard', () => {
  const flying = (w: number) => {
    const pose = createPose();
    pose.w = w;
    pose.beta = Math.tanh(w);
    return pose;
  };

  it('draws planets at their true place by the time their rings show, at any speed', () => {
    const { ctx } = makeHost();
    const s = makeState();
    const hazard = { kind: 'rogue', body: 'planet', x: 90, y: 30, radius: 60, damage: 1 } as const;
    const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 20000);
    for (const w of [0.5, 1.5, 3]) {
      const pose = flying(w);
      const speed = 150 * (1 + w);
      const placeAt = (seconds: number) => {
        const z = seconds * speed;
        const leg = {
          ...s.leg,
          hazards: [{ ...hazard, z, flybyRadius: 130, flybyDw: 0.1 }],
        } as typeof s.leg;
        const rogues = new CruiseRogues(ctx, leg);
        rogues.update(camera, pose, pose.beta, speed, 0, 0);
        const { at, beta } = rogues.places[0]!;
        const shift = at.distanceTo(new Vector3(90, 30, -z));
        rogues.dispose();
        return { shift, beta: beta.value };
      };
      for (const seconds of [6, 3, 1, 0.2]) {
        expect(placeAt(seconds).shift).toBeLessThan(1e-6);
        expect(placeAt(seconds).beta).toBe(0);
      }
      expect(placeAt(12).beta).toBeCloseTo(pose.beta, 6);
      expect(placeAt(12).shift).toBeGreaterThan(20);
    }
  });

  it('moves over smoothly', () => {
    const pose = flying(2);
    let last = bendShare(pose, -300 * 11, 300);
    expect(last).toBe(1);
    for (let seconds = 11; seconds >= 0; seconds -= 1 / 60) {
      const share = bendShare(pose, -300 * seconds, 300);
      expect(share).toBeLessThanOrEqual(last);
      expect(last - share).toBeLessThan(0.01);
      last = share;
    }
    expect(last).toBe(0);
  });
});

describe('nextRing', () => {
  it('skips passed and missed rings of the right destination', () => {
    const s = makeState();
    expect(nextRing(s.leg, s.ringState, 1)).toBe(0);
    s.ringState[5] = 1;
    s.ringState[6] = 2;
    expect(nextRing(s.leg, s.ringState, 1)).toBe(2);
    expect(nextRing(s.leg, s.ringState, 0)).toBe(0);
    s.ringState.fill(1);
    expect(nextRing(s.leg, s.ringState, 2)).toBe(-1);
  });
});

describe('createCruiseView', () => {
  it('frees every geometry and material over 20 load and dispose cycles', async () => {
    const view = createCruiseView(makeHost());
    const live = new Set<BufferGeometry | Material>();
    for (let i = 0; i < 20; i++) {
      const s = makeState();
      await view.load(s.leg);
      view.update(s, s, FRAME, []);
      view.scene.traverse((o) => {
        const { geometry, material } = o as Partial<Mesh>;
        for (const r of [geometry, material as Material | undefined]) {
          if (!r || live.has(r)) continue;
          live.add(r);
          (r as Material).addEventListener('dispose', () => live.delete(r));
        }
      });
      expect(live.size).toBeGreaterThan(5);
      // A second load must free the first one too.
      if (i % 2) view.dispose();
    }
    expect(live.size).toBe(0);
    expect(view.scene.children).toHaveLength(0);
  });

  it('lets a layer replace the built-in sky and stars', async () => {
    let disposed = 0;
    const remove = registerCruiseLayer(() => ({
      object: new Object3D(),
      replaces: ['sky', 'stars'],
      update: () => {},
      dispose: () => {
        disposed++;
      },
    }));
    const view = createCruiseView(makeHost());
    await view.load(sim.fxFork);
    remove();
    const names: string[] = [];
    view.scene.traverse((o) => names.push(o.name));
    expect(names).not.toContain('cruise-sky');
    expect(names).not.toContain('cruise-stars');
    expect(names).toContain('ship-rig');
    view.dispose();
    expect(disposed).toBe(1);
  });

  it('turns bloom down toward light speed', async () => {
    const host = makeHost();
    const view = createCruiseView(host);
    const bloomAt = (w: number) => {
      const s = makeState(w);
      s.w = w;
      view.update(s, s, FRAME, []);
      return host.post.bloom;
    };
    await view.load(makeState().leg);
    expect(bloomAt(0)).toBe(1);
    expect(bloomAt(2)).toBeLessThan(0.6);
    expect(bloomAt(3)).toBeCloseTo(0.45);
    view.dispose();
  });

  it('gives layers its own camera and lets one replace the clouds', async () => {
    let seen: PerspectiveCamera | null = null;
    const remove = registerCruiseLayer((_leg, _ctx, camera) => {
      seen = camera;
      return {
        object: new Object3D(),
        replaces: ['clouds'],
        update: () => {},
        dispose: () => {},
      };
    });
    const s = makeState();
    expect(s.leg.hazards.some((h) => h.kind === 'dust' || h.kind === 'darkCloud')).toBe(true);
    const view = createCruiseView(makeHost());
    await view.load(s.leg);
    remove();
    expect(seen).toBe(view.camera);
    expect(view.scene.getObjectByName('cruise-clouds')).toBeUndefined();
    view.update(s, s, FRAME, []);
    await view.load(s.leg);
    expect(view.scene.getObjectByName('cruise-clouds')).toBeDefined();
    view.dispose();
  });

  it('moves a warning sign off the distance label', () => {
    const s = makeState();
    const warnings: string[] = [];
    const note = (kind: string) => (id: number) => {
      if (id === Glyph.Warning) warnings.push(kind);
    };
    const marks = {
      begin() {},
      end() {},
      hoop() {},
      screenText() {},
      glyph: note('world'),
      screenGlyph: note('screen'),
    } as unknown as Marks;
    const nav = new Navigation(marks);
    const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 20000);
    const pose = createPose();
    const mastery: Mastery = { dodgeReady: 1, dodging: false, flow: false };
    const d = s.leg.destinations.find((x) => x.nodeId === s.targetNode)!;
    const draw = (y: number) => {
      // A cloud straight ahead or well above the label, with the destination dead centre.
      s.leg = {
        ...s.leg,
        hazards: [{ kind: 'dust', x: d.x, y, z: 60, radius: 30 }] as typeof s.leg.hazards,
      };
      s.hazardFlag = new Uint8Array(1);
      warnings.length = 0;
      interpolatePose(s, s, 1, pose);
      pose.position.set(d.x, d.y, 0);
      pose.heading.set(0, 0, -1);
      camera.position.copy(pose.position);
      camera.lookAt(d.x, d.y, -s.leg.length);
      camera.updateMatrixWorld();
      nav.load(s.leg);
      nav.draw(s, pose, mastery, camera, 300, 0, 1 / 60);
      return [...warnings];
    };
    expect(draw(d.y - 4)).toEqual(['screen']);
    expect(draw(d.y + 20)).toEqual(['world']);
  });

  it('keeps the distance off the ship when the target is below the heading', () => {
    const s = makeState();
    let label = 0;
    let marker = { y: 0, alpha: 0 };
    const marks = {
      begin() {},
      end() {},
      hoop() {},
      glyph() {},
      screenText: (...a: Parameters<Marks['screenText']>) => {
        label = a[2];
      },
      screenGlyph: (...a: Parameters<Marks['screenGlyph']>) => {
        // The course map draws small markers of the same shape.
        if (a[0] === Glyph.Reticle && a[3] > 20) marker = { y: a[2], alpha: a[6] };
      },
    } as unknown as Marks;
    const nav = new Navigation(marks);
    nav.load(s.leg);
    const mastery: Mastery = { dodgeReady: 1, dodging: false, flow: false };
    const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 20000);
    const chase = new ChaseCamera(camera);
    const pose = createPose();
    interpolatePose(s, s, 1, pose);
    const d = s.leg.destinations.find((x) => x.nodeId === s.targetNode)!;
    pose.position.set(d.x, d.y, 0);
    let covered = 0;
    for (let pitch = 0; pitch <= 0.4; pitch += 0.02) {
      pose.heading.set(0, Math.sin(pitch), -Math.cos(pitch));
      chase.reset();
      chase.update(pose, null, 1 / 60, 0, 0);
      nav.draw(s, pose, mastery, camera, 300, 0, 1 / 60);
      const ship = pose.position.clone().project(camera).y * 540;
      // The hull is about 60 units tall to each side, the letters 13.
      expect(Math.abs(label - ship)).toBeGreaterThan(73);
      if (Math.abs(marker.y - ship) < 60) {
        covered++;
        expect(marker.alpha).toBeLessThan(0.5);
      }
    }
    expect(covered).toBeGreaterThan(0);
  });

  it('warns of a rock that will drift into the way, not of one that will have left it', () => {
    const s = makeState();
    const pose = createPose();
    interpolatePose(s, s, 1, pose);
    pose.position.set(0, 0, 0);
    pose.heading.set(0, 0, -1);
    const speed = simSpeedOf(s, pose.beta);
    const nav = (hazards: object[]) => {
      s.leg = { ...s.leg, hazards: hazards as typeof s.leg.hazards, landmarks: [] };
      s.hazardFlag = new Uint8Array(hazards.length);
      let gain = 0;
      let dots = 0;
      const marks = {
        begin() {},
        end() {},
        screenText() {},
        screenGlyph() {},
        hoop: (...a: Parameters<Marks['hoop']>) => {
          if (a[4] === GAME_COLORS.hazard) gain = a[5];
        },
        glyph: (...a: Parameters<Marks['glyph']>) => {
          if (a[0] === Glyph.Dot && a[7] === GAME_COLORS.hazard) dots++;
        },
      } as unknown as Marks;
      const n = new Navigation(marks);
      n.load(s.leg);
      const camera = new PerspectiveCamera(70, 16 / 9, 0.5, 20000);
      const mastery: Mastery = { dodgeReady: 1, dodging: false, flow: false };
      n.draw(s, pose, mastery, camera, speed, 0, 1 / 60);
      return { gain, dots };
    };
    const t = pose.t;
    const rock = { kind: 'debris', y: 0, z: 3 * speed, radius: 14, damage: 1 };
    const crossing = nav([{ ...rock, x: -90 - 30 * t, vx: 30 }]);
    const leaving = nav([{ ...rock, x: -30 * t, vx: 30 }]);
    const still = nav([{ ...rock, x: 0 }]);
    expect(crossing.gain).toBe(still.gain);
    expect(leaving.gain).toBeLessThan(still.gain);
    expect(crossing.dots).toBeGreaterThan(3);
    expect(still.dots).toBe(0);
  });

  it('keeps the course map on screen and off the centre, also on an upright phone', () => {
    const s = makeState();
    let panel = { x: 0, y: 0, halfWidth: 0, halfHeight: 0 };
    const marks = {
      begin() {},
      end() {},
      hoop() {},
      screenText() {},
      glyph() {},
      screenGlyph(...a: Parameters<Marks['screenGlyph']>) {
        const [id, x, y, px, , , , ratio] = a;
        if (id !== Glyph.Panel) return;
        const halfHeight = px * 0.94;
        panel = { x, y, halfHeight, halfWidth: halfHeight * (ratio ?? 1) };
      },
    } as unknown as Marks;
    const nav = new Navigation(marks);
    nav.load(s.leg);
    const pose = createPose();
    interpolatePose(s, s, 1, pose);
    const mastery: Mastery = { dodgeReady: 1, dodging: false, flow: false };
    for (const aspect of [16 / 9, 390 / 667, 390 / 844, 360 / 800]) {
      const camera = new PerspectiveCamera(70, aspect, 0.5, 20000);
      nav.draw(s, pose, mastery, camera, 300, 0, 1 / 60);
      // Clear of the target bracket and its distance label, which are about 90 units to each side.
      expect(panel.x - panel.halfWidth).toBeGreaterThan(90);
      expect(panel.x + panel.halfWidth).toBeLessThan(540 * aspect);
      // On a phone the HUD's top rows end about 275 of the 540 units above the centre.
      if (aspect < 0.8) expect(panel.y + panel.halfHeight).toBeLessThan(265);
    }
  });

  it('plays every effect to its end and comes back to the plain view', async () => {
    const view = createCruiseView(makeHost());
    const s = makeState();
    s.z = 1890;
    await view.load(s.leg);
    const step = (events: unknown[] = []) =>
      view.update(s, s, FRAME, events as Parameters<typeof view.update>[3]);
    step();
    const camera = view.camera as PerspectiveCamera;
    const fov = camera.fov;
    const vignette = view.scene.getObjectByName('cruise-vignette')!;
    step([
      { type: 'dodge', x: 0, y: 1, z: 0 },
      { type: 'dodgeReset' },
      { type: 'demolish', hazard: 3 },
      { type: 'flowStart' },
      { type: 'flyby', hazard: 5, dw: 0.1 },
      { type: 'boost', dw: 0.1, oberth: 1 },
      { type: 'ringPass', destination: 1, index: 0, clean: true },
      { type: 'pickup', kind: 'fuel', amount: 25, id: 0, x: 0, y: 0, z: 1890 },
      { type: 'damage', amount: 1, cause: 'debris', hull: 2 },
    ]);
    expect(camera.fov).toBeGreaterThan(fov + 3);
    expect(vignette.visible).toBe(true);
    for (let i = 0; i < 240; i++) step();
    expect(camera.fov).toBeCloseTo(fov, 3);
    expect(vignette.visible).toBe(false);
    view.dispose();
  });

  it('survives extreme speeds, empty tanks and missing rings', async () => {
    const view = createCruiseView(makeHost());
    for (const w of [0.05, 3.5]) {
      const s = makeState(w);
      s.leg = { ...sim.fxStraight, hazards: [], pickups: [] };
      s.targetNode = 99;
      s.res.fuel = 0;
      s.res.hull = 0;
      await view.load(s.leg);
      view.update(s, s, FRAME, [{ type: 'damage', amount: 1, cause: 'debris', hull: 0 }]);
      expect(view.camera.matrixWorld.elements.every(Number.isFinite)).toBe(true);
    }
    view.dispose();
  });
});
