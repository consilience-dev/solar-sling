// STUDY ONLY, not for merging: what the game paints today, straight from the real generator.
import { OrthographicCamera, Scene, Vector3 } from 'three';
import type { BackdropSpec, RegionId } from '@/contracts';
import { makeRng } from '@/core/prng';
import { backdropFor } from '@/gen/systems/visuals';
import type { ShotContext, ShotDef } from '@/render/shots/types';
import { createBackdrop } from '@/render/transit/backdrop/backdrop';

const VIEW_HEIGHT = 600;

function show(shot: ShotContext, spec: BackdropSpec): void {
  const aspect = shot.width / shot.height;
  const h = VIEW_HEIGHT;
  const camera = new OrthographicCamera(
    (-h * aspect) / 2,
    (h * aspect) / 2,
    h / 2,
    -h / 2,
    1,
    2000,
  );
  camera.position.set(0, 0, 1000);
  const scene = new Scene();
  const backdrop = createBackdrop(spec, shot.ctx);
  scene.add(backdrop.object);
  backdrop.update(new Vector3(0, 0, 1000), h, 0);
  shot.present(scene, camera);
}

const REGIONS: RegionId[] = [
  'localArm',
  'sagittariusArm',
  'scutumArm',
  'normaArm',
  'bulge',
  'cmz',
  'nuclearCluster',
  'sgrA',
];

const shots: ShotDef[] = [];
for (const region of REGIONS) {
  for (let n = 0; n < 4; n++) {
    const spec = backdropFor(region, makeRng(1000 + 37 * n + REGIONS.indexOf(region) * 101));
    shots.push({
      id: `bgstudy-today-${REGIONS.indexOf(region)}${region}-${n}`,
      setup: (shot) => show(shot, spec),
    });
  }
}
export default shots;
