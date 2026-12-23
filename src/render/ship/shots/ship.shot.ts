import { type Camera, Color, OrthographicCamera, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { LightInfo } from '../../core/types';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createShip, type ShipView, type ShipVisualState } from '..';
import { paintedBackdrop } from './backdrop';

const STEP = 1 / 60;

const REST: ShipVisualState = {
  beta: 0.4,
  w: 0.42,
  heading: new Vector3(0, 1, 0),
  steer: 0,
  boosting: false,
  tethered: false,
  tetherDir: null,
  heat: 0,
  invuln: false,
  hullFraction: 1,
  mode: 'transit',
};

const star = (x: number, y: number, z: number, hex: string): LightInfo => ({
  position: new Vector3(x, y, z),
  color: new Color(hex),
  intensity: 1,
  radius: 5,
});

/** Runs the ship's own animation for a moment so trails, puffs and sparks are mid-flight. */
function settle(
  ship: ShipView,
  camera: Camera,
  lights: LightInfo[],
  modeBlend: number,
  seconds: number,
  at: (t: number) => Partial<ShipVisualState> & { position?: Vector3 },
): void {
  camera.updateMatrixWorld();
  const frames = Math.round(seconds / STEP);
  for (let i = 0; i <= frames; i++) {
    const time = i * STEP;
    const { position, ...state } = at(time);
    if (position) ship.object.position.copy(position);
    const mode = modeBlend > 0.5 ? 'cruise' : 'transit';
    ship.update(
      { ...REST, mode, ...state },
      { time, dt: i === 0 ? 0 : STEP, lights, camera, modeBlend },
    );
  }
}

function topCamera(shot: ShotContext, unitsHigh: number): OrthographicCamera {
  const h = unitsHigh / 2;
  const w = (h * shot.width) / shot.height;
  const camera = new OrthographicCamera(-w, w, h, -h, 0.1, 200);
  camera.position.z = 100;
  return camera;
}

const hero: ShotDef = {
  id: 'ship-hero',
  expect: { minLuma: 0.06, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.03 },
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 3 }));
    const camera = new PerspectiveCamera(30, shot.width / shot.height, 0.1, 500);
    camera.position.set(-2.9, 2.5, -5.4);
    camera.lookAt(0.35, 0.05, 0.3);
    const ship = createShip(shot.ctx);
    scene.add(ship.object);
    settle(ship, camera, [star(-40, 14, -14, '#ffcf9a')], 1, 1.2, () => ({
      beta: 0.75,
      w: 1,
      heading: new Vector3(0, 0, -1),
      steer: -0.25,
    }));
    shot.present(scene, camera);
  },
};

const small: ShotDef = {
  id: 'ship-topdown-small',
  expect: { minLuma: 0.05, maxLuma: 0.75, minCoverage: 0.9 },
  setup(shot) {
    // Left half dark, right half a blazing backdrop. Top row 48 px wide ships, bottom row 24 px.
    const { renderer } = shot.ctx;
    renderer.autoClear = false;
    const scene = new Scene();
    const pxPerUnit = 12;
    const camera = topCamera(shot, 720 / pxPerUnit);
    const dark = paintedBackdrop(shot, { palette: 'teal', seed: 11, gain: 0.6 });
    const bright = paintedBackdrop(shot, {
      palette: 'amber',
      seed: 5,
      gain: 1.6,
      glow: [0.75, 0.5, 3.2],
    });
    bright.geometry.translate(1, 0, 0);
    bright.renderOrder = -9;
    scene.add(dark, bright);
    const headings = [0, 0.9, 2.2, -1.5];
    for (const half of [-1, 1]) {
      headings.forEach((bearing, i) => {
        for (const big of [true, false]) {
          const ship = createShip(shot.ctx);
          const heading = new Vector3(Math.sin(bearing), Math.cos(bearing), 0);
          scene.add(ship.object);
          const x = half * 26.6 + (i - 1.5) * 12;
          const y = big ? 13 : -13;
          if (big) ship.object.scale.setScalar(2);
          settle(ship, camera, [star(half * 26, 0, 5, '#ffcf96')], 0, 0.6, (t) => ({
            beta: 0.5,
            w: 0.55,
            heading,
            position: new Vector3(x, y, 0).addScaledVector(heading, (t - 0.6) * 20),
          }));
        }
      });
    }
    shot.present(scene, camera);
  },
};

const chase: ShotDef = {
  id: 'ship-cruise-chase',
  expect: { minLuma: 0.05, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.04 },
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 27, gain: 1.1 }));
    const camera = new PerspectiveCamera(60, shot.width / shot.height, 0.1, 500);
    camera.position.set(0, 2.8, 6.3);
    camera.lookAt(0, -0.25, -4);
    const ship = createShip(shot.ctx);
    scene.add(ship.object);
    settle(ship, camera, [star(-30, 30, -60, '#ffe0c0')], 1, 1, () => ({
      beta: 0.95,
      w: 1.83,
      heading: new Vector3(0, 0, -1),
      steer: 0.35,
    }));
    shot.present(scene, camera);
  },
};

const states: ShotDef = {
  id: 'ship-states',
  expect: { minLuma: 0.05, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.04 },
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 8, gain: 0.55 }));
    const camera = topCamera(shot, 9.4);
    const cells: Partial<ShipVisualState>[] = [
      { beta: 0.1, w: 0.1 },
      { steer: -1 },
      { boosting: true, beta: 0.8, w: 1.1 },
      { tethered: true, tetherDir: new Vector3(1, 0.15, 0).normalize(), beta: 0.6, w: 0.7 },
      { heat: 0.9 },
      { invuln: true },
      { hullFraction: 0.2 },
      { boosting: true, beta: 0.998, w: 3.5, heat: 0.3 },
    ];
    cells.forEach((state, i) => {
      const ship = createShip(shot.ctx);
      scene.add(ship.object);
      const col = i % 4;
      const row = Math.floor(i / 4);
      const heading = new Vector3(0.35, 1, 0).normalize();
      ship.object.position.set((col - 1.5) * 4.1, row === 0 ? 2.7 : -1.9, 0);
      settle(ship, camera, [star(-20, 20, 12, '#ffe2c4')], 0, 1, (t) => ({
        heading,
        ...state,
        // Burst effects start late so the frame catches them half way.
        boosting: Boolean(state.boosting) && t > 0.84,
        invuln: Boolean(state.invuln) && t > 0.8,
      }));
    });
    shot.present(scene, camera);
  },
};

const crew: ShotDef = {
  id: 'ship-aliens',
  expect: { minLuma: 0.06, maxLuma: 0.6, minCoverage: 0.9, maxClipped: 0.04 },
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 14, gain: 0.8 }));
    const camera = new PerspectiveCamera(22, shot.width / shot.height, 0.1, 500);
    camera.position.set(-0.7, 1.45, -4.2);
    camera.lookAt(0, 0.4, 0);
    const ship = createShip(shot.ctx);
    scene.add(ship.object);
    settle(ship, camera, [star(-40, 18, -12, '#ffd2a4')], 1, 1, () => ({
      beta: 0.3,
      w: 0.31,
      heading: new Vector3(0, 0, -1),
    }));
    shot.present(scene, camera);
  },
};

const playZoom: ShotDef = {
  id: 'ship-play-zoom',
  expect: { minLuma: 0.03, maxLuma: 0.5, minCoverage: 0.9, maxClipped: 0.02 },
  setup(shot) {
    // The size Transit really shows: 150 units of height. Trails must stay smooth lines here.
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 8, gain: 0.6 }));
    const camera = topCamera(shot, 150);
    const lights = [star(0, 0, 5, '#ffe2c4')];
    [14, 26, 40, 56].forEach((radius, i) => {
      const beta = 0.4 + 0.18 * i;
      const ship = createShip(shot.ctx);
      scene.add(ship.object);
      settle(ship, camera, lights, 0, 1.2, (t) => {
        const a = 0.6 + i * 1.4 + ((t - 1.2) * beta * 60) / radius;
        return {
          beta,
          w: Math.atanh(beta),
          // Transit enlarges the ship to stay readable; the innermost one shows the true size.
          scale: i === 0 ? 1 : 1 + i * 0.7,
          heading: new Vector3(-Math.sin(a), Math.cos(a), 0),
          position: new Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0),
        };
      });
    });
    shot.present(scene, camera);
  },
};

export default [hero, playZoom, small, chase, states, crew];
