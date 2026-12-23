import {
  AdditiveBlending,
  type Camera,
  Color,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  type ShaderMaterial,
  Vector3,
} from 'three';
import type { StationVisual } from '@/contracts';
import type { LightInfo } from '../../core/types';
import { installRelativityLUTs, setRelativity } from '../../relativity/uniforms';
import { createShip } from '../../ship';
import { paintedBackdrop } from '../../ship/shots/backdrop';
import { sampleBody } from '../../shots/debugSpecs';
import { backgroundPlate } from '../../shots/plate';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createStation } from './station';

type Style = StationVisual['style'];
const EXPECT = { minLuma: 0.03, maxLuma: 0.55, minCoverage: 0.9, maxClipped: 0.05 };

const star = (x: number, y: number, z: number, hex: string): LightInfo => ({
  position: new Vector3(x, y, z),
  color: new Color(hex),
  intensity: 1,
  radius: 5,
});

/** A plain star or galactic-core glow behind the station. `at` and `size` are fractions of the picture height. */
function sun(shot: ShotContext, at: [number, number], size: number, hex: string) {
  const plate = backgroundPlate(
    shot.ctx,
    `uniform vec3 uSun; uniform vec3 uSunColor; uniform float uAspect;
    void main() {
      float r = length((vUv - uSun.xy) * vec2(uAspect, 1.0)) / uSun.z;
      float disc = 1.0 - smoothstep(0.94, 1.0, r);
      vec3 c = mix(uSunColor, vec3(1.0), 0.45) * 5.0 * disc * (0.6 + 0.4 * sqrt(max(1.0 - r * r, 0.0)));
      c += uSunColor * (0.9 / (0.6 + r * r)) * (1.0 - disc);
      outColor = vec4(c, 1.0);
    }`,
    {
      uSun: { value: new Vector3(at[0], at[1], size) },
      uSunColor: { value: new Color(hex) },
      uAspect: { value: shot.width / shot.height },
    },
  );
  const material = plate.material as ShaderMaterial;
  // Stays in the opaque pass, so the station draws over it.
  material.blending = AdditiveBlending;
  plate.renderOrder = -5;
  return plate;
}

function place(
  shot: ShotContext,
  scene: Scene,
  camera: Camera,
  style: Style,
  opts: {
    at?: [number, number, number];
    radius: number;
    time?: number;
    mode?: number;
    light: LightInfo;
  },
): void {
  const visual: StationVisual = { type: 'station', style, seed: 7 };
  const view = createStation(sampleBody(0, visual), visual, shot.ctx);
  view.object.position.set(...(opts.at ?? [0, 0, 0]));
  scene.add(view.object);
  camera.updateMatrixWorld();
  const time = opts.time ?? 1;
  shot.ctx.shared.uTime.value = time;
  view.update(
    { time, dt: 0, lights: [opts.light], camera, modeBlend: opts.mode ?? 0 },
    opts.radius,
  );
}

function topCamera(shot: ShotContext, unitsHigh: number): OrthographicCamera {
  const h = unitsHigh / 2;
  const w = (h * shot.width) / shot.height;
  const camera = new OrthographicCamera(-w, w, h, -h, 0.1, 300);
  camera.position.z = 150;
  return camera;
}

/** Straight down, as the slingshot camera sees it, but large. */
const topdown = (style: Style, palette: 'violet' | 'teal' | 'amber', seed: number): ShotDef => ({
  id: `station-${style}${style === 'beacon' ? '' : '-topdown'}`,
  expect: EXPECT,
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette, seed, gain: 0.7 }));
    const camera = topCamera(shot, 26);
    place(shot, scene, camera, style, { radius: 9, light: star(-60, 45, 30, '#ffd9b0') });
    shot.present(scene, camera);
  },
});

const kioskClose: ShotDef = {
  id: 'station-kiosk-close',
  expect: EXPECT,
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'teal', seed: 5, gain: 0.8 }));
    const camera = new PerspectiveCamera(32, shot.width / shot.height, 0.1, 500);
    camera.position.set(-1.2, 0.8, 4.2);
    camera.lookAt(-0.02, 0.05, 0);
    place(shot, scene, camera, 'kiosk', {
      radius: 1,
      mode: 1,
      light: star(-30, 24, 14, '#ffd2a0'),
    });
    shot.present(scene, camera);
  },
};

const dinerClose: ShotDef = {
  id: 'station-diner-close',
  width: 1920,
  height: 1080,
  expect: EXPECT,
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'violet', seed: 44, gain: 0.85 }));
    scene.add(sun(shot, [0.2, 0.7], 0.085, '#ffc27a'));
    const camera = new PerspectiveCamera(30, shot.width / shot.height, 0.1, 500);
    camera.position.set(0.5, 0.55, 5);
    camera.lookAt(0.02, 0.06, 0);
    place(shot, scene, camera, 'diner', {
      radius: 1,
      mode: 1,
      light: star(-40, 22, -14, '#ffc890'),
    });
    shot.present(scene, camera);
  },
};

const arrival = (id: string, beta: number): ShotDef => ({
  id,
  expect: EXPECT,
  setup(shot) {
    const scene = new Scene();
    scene.add(paintedBackdrop(shot, { palette: 'amber', seed: 12, gain: 0.6 }));
    scene.add(sun(shot, [0.5, 0.63], 0.12, '#ffb060'));
    const camera = new PerspectiveCamera(70, shot.width / shot.height, 0.1, 500);
    camera.position.set(0, 5, 14);
    camera.lookAt(0, 1.5, -20);
    const light = star(0, 30, -120, '#ffd6a0');
    if (beta > 0) {
      installRelativityLUTs(shot.ctx.shared);
      setRelativity(shot.ctx.shared, { x: 0, y: 0, z: -beta }, camera.position, false);
    }
    place(shot, scene, camera, 'diner', { at: [0, 4, -26], radius: 11, mode: 1, light });
    const ship = createShip(shot.ctx);
    scene.add(ship.object);
    for (let i = 0; i < 40; i++) {
      ship.update(
        {
          beta: 0.4,
          w: 0.42,
          heading: new Vector3(0, 0, -1),
          steer: 0,
          boosting: false,
          tethered: false,
          tetherDir: null,
          heat: 0,
          invuln: false,
          hullFraction: 1,
          mode: 'cruise',
        },
        { time: i / 60, dt: 1 / 60, lights: [light], camera, modeBlend: 1 },
      );
    }
    shot.present(scene, camera);
  },
});

/**
 * Builds, draws and frees each station twice. The second round must leave the GPU holding what it held after
 * the first, which also uploads the lookup textures that all bodies share.
 */
function assertNoLeaks(shot: ShotContext): void {
  const { renderer } = shot.ctx;
  const camera = topCamera(shot, 4);
  let held = { geometries: 0, textures: 0 };
  const styles = ['diner', 'kiosk', 'beacon'] as const;
  [...styles, ...styles].forEach((style, i) => {
    if (i === styles.length) held = { ...renderer.info.memory };
    const visual: StationVisual = { type: 'station', style, seed: 1 };
    const view = createStation(sampleBody(0, visual), visual, shot.ctx);
    const scene = new Scene();
    scene.add(view.object);
    camera.updateMatrixWorld();
    view.update({ time: 0, dt: 0, lights: [], camera, modeBlend: 0 }, 1);
    renderer.render(scene, camera);
    if (renderer.info.render.calls > 4) throw new Error(`${style} took more than 4 draw calls`);
    view.dispose();
  });
  const after = renderer.info.memory;
  if (after.geometries !== held.geometries || after.textures !== held.textures) {
    throw new Error('stations left GPU resources behind');
  }
}

/** Each station at 60, 44 and 28 px across, over a dark and a bright sky. One world unit is one pixel. */
const lineup: ShotDef = {
  id: 'station-lineup-small',
  expect: EXPECT,
  setup(shot) {
    assertNoLeaks(shot);
    shot.ctx.renderer.autoClear = false;
    const scene = new Scene();
    const camera = topCamera(shot, 720);
    const bright = paintedBackdrop(shot, {
      palette: 'amber',
      seed: 5,
      gain: 4,
    });
    bright.geometry.translate(1, 0, 0);
    bright.renderOrder = -9;
    scene.add(paintedBackdrop(shot, { palette: 'teal', seed: 11, gain: 0.6 }), bright);
    const styles: Style[] = ['diner', 'kiosk', 'beacon'];
    for (const half of [-1, 1]) {
      styles.forEach((style, row) => {
        [60, 44, 28].forEach((px, col) => {
          place(shot, scene, camera, style, {
            at: [half * 320 + (col - 1) * 150, (1 - row) * 190, 0],
            radius: px / 2,
            light: star(-2000, 1500, 1500, '#ffe2c4'),
          });
        });
      });
    }
    shot.present(scene, camera);
  },
};

export default [
  topdown('kiosk', 'teal', 8),
  topdown('diner', 'violet', 19),
  topdown('beacon', 'teal', 30),
  kioskClose,
  dinerClose,
  arrival('station-diner-arrival', 0),
  arrival('station-diner-moving', 0.5),
  lineup,
];
