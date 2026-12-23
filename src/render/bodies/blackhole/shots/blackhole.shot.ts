import { Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three';
import type { BlackHoleVisual } from '@/contracts';
import { setRelativity } from '../../../relativity/uniforms';
import type { ShotContext, ShotDef } from '../../../shots/types';
import { createStage, DEG, mapCamera, orbitCamera, SGR_A, STELLAR } from './stage';

const TIME = 7.3;
const EXPECT = { minLuma: 0.01, maxLuma: 0.5, minCoverage: 0.6, maxClipped: 0.12 };

function inclined(id: string, visual: BlackHoleVisual, above: number, distance = 26): ShotDef {
  return {
    id,
    expect: EXPECT,
    setup(shot) {
      const stage = createStage(shot, orbitCamera(shot, distance, above * DEG, 40, 0.12));
      stage.add(visual);
      stage.update(TIME, 1);
      shot.present(stage.scene, stage.camera);
    },
  };
}

function dots(shot: ShotContext, stage: ReturnType<typeof createStage>, list: number[][]) {
  for (const [x = 0, y = 0, r = 1, hue = 0] of list) {
    const material = new MeshBasicMaterial();
    material.color.setHSL(hue, 0.7, 0.35);
    const dot = new Mesh(new SphereGeometry(r, 32, 16), material);
    dot.position.set(x, y, 0);
    stage.scene.add(dot);
  }
  return shot;
}

const shots: ShotDef[] = [
  {
    id: 'bh-topdown',
    expect: EXPECT,
    setup(shot) {
      const stage = createStage(shot, mapCamera(shot, 190), { palette: 'violet' });
      dots(shot, stage, [
        [-95, 48, 5, 0.6],
        [88, -58, 7, 0.08],
        [104, 60, 3, 0.45],
      ]);
      stage.add(STELLAR, new Vector3(), 7);
      stage.update(TIME, 0);
      shot.present(stage.scene, stage.camera);
    },
  },
  inclined('bh-inclined-10', STELLAR, 10),
  inclined('bh-inclined-30', STELLAR, 30),
  inclined('bh-inclined-80', { ...STELLAR, spin: 0 }, 80),
  {
    id: 'bh-spin',
    expect: EXPECT,
    setup(shot) {
      const stage = createStage(shot, orbitCamera(shot, 80, 12 * DEG, 36), { palette: 'teal' });
      [0, 0.5, 0.95].forEach((spin, i) => {
        stage.add({ ...STELLAR, spin }, new Vector3((i - 1) * 30, 0, 0));
      });
      stage.update(TIME, 1);
      shot.present(stage.scene, stage.camera);
    },
  },
  {
    id: 'bh-binary',
    expect: EXPECT,
    setup(shot) {
      const stage = createStage(shot, mapCamera(shot, 220), { palette: 'rose' });
      stage.add(
        { ...STELLAR, disk: { inner: 3, outer: 6, tempK: 22000 } },
        new Vector3(-38, 12, 0),
        8,
      );
      stage.add({ ...STELLAR, seed: 5 }, new Vector3(42, -14, 0), 6);
      stage.update(TIME, 0);
      shot.present(stage.scene, stage.camera);
    },
  },
  {
    id: 'bh-small',
    expect: { ...EXPECT, minCoverage: 0.3 },
    setup(shot) {
      const stage = createStage(shot, mapCamera(shot, 720), { palette: 'indigo' });
      [20, 30, 40, 50, 60].forEach((px, i) => {
        // Shadow diameter in pixels at full scale.
        const tilt = i % 2 ? new Vector3(0.2, -0.95, 0.35) : new Vector3(0, 0, 1);
        const at = new Vector3((i - 2) * 235 + (i < 2 ? -20 : 20), i % 2 ? 130 : -90, 0);
        stage.add({ ...STELLAR, seed: i }, at, px / 5.196, tilt);
      });
      stage.update(TIME, 0);
      shot.present(stage.scene, stage.camera);
    },
  },
  {
    id: 'bh-jets',
    expect: EXPECT,
    setup(shot) {
      const stage = createStage(shot, orbitCamera(shot, 40, 16 * DEG, 50, 0.35), {
        palette: 'teal',
      });
      stage.add({ ...STELLAR, jets: true, spin: 0.9 });
      stage.update(TIME, 1);
      shot.present(stage.scene, stage.camera);
    },
  },
  {
    id: 'bh-sgra-topdown',
    expect: EXPECT,
    setup(shot) {
      const stage = createStage(shot, mapCamera(shot, 1100), { palette: 'abyss', clouds: 1.4 });
      dots(shot, stage, [
        [-330, 260, 13, 0.6],
        [420, -120, 9, 0.58],
        [-520, -240, 11, 0.62],
      ]);
      stage.add(SGR_A, new Vector3(), 60);
      stage.update(TIME, 0);
      shot.present(stage.scene, stage.camera);
    },
  },
  {
    id: 'bh-sgra-approach',
    width: 1920,
    height: 1080,
    expect: EXPECT,
    setup(shot) {
      const stage = createStage(shot, orbitCamera(shot, 17, 27 * DEG, 48, 0.2), {
        palette: 'violet',
      });
      stage.add(SGR_A);
      stage.update(TIME, 1);
      shot.present(stage.scene, stage.camera);
    },
  },
  {
    id: 'bh-moving',
    expect: EXPECT,
    setup(shot) {
      const camera = orbitCamera(shot, 17, 14 * DEG, 50, 0.12);
      const toward = camera.position.clone().normalize().multiplyScalar(-0.6);
      const stage = createStage(shot, camera);
      setRelativity(shot.ctx.shared, toward, camera.position, false);
      stage.add(STELLAR);
      stage.update(TIME, 1);
      shot.present(stage.scene, stage.camera);
    },
  },
];
export default shots;
