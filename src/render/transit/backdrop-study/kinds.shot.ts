// STUDY ONLY, not for merging: new kinds of place painted by a copy of the backdrop painter.
import { OrthographicCamera, Scene, Vector3 } from 'three';
import type { PaletteId } from '@/contracts';
import type { ShotContext, ShotDef } from '../../shots/types';
import { createBackdrop } from './backdrop';
import { KINDS, type PlaceKind, type StudySpec } from './compose';

const VIEW_HEIGHT = 600;

function show(shot: ShotContext, spec: StudySpec): void {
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

const PAIRS: Array<[PaletteId, PaletteId]> = [
  ['indigo', 'teal'],
  ['violet', 'indigo'],
  ['crimson', 'rose'],
  ['emerald', 'teal'],
  ['abyss', 'amber'],
  ['teal', 'violet'],
  ['rose', 'amber'],
  ['amber', 'crimson'],
];
/** Palettes that suit each kind, in the order the seeds use them. */
const LOOKS: Record<PlaceKind, number[]> = {
  nebula: [0, 2, 3, 1, 6, 5],
  open: [0, 1, 4, 5, 3, 2],
  plane: [0, 4, 1, 2, 5, 6],
  cluster: [0, 4, 1, 5, 3, 2],
  halo: [0, 1, 5, 4, 3, 2],
  bulge: [4, 0, 1, 4, 2, 5],
  darkCloud: [0, 2, 1, 3, 5, 4],
  remnant: [5, 1, 0, 2, 3, 4],
};
const SEEDS = 6;

const shots: ShotDef[] = [];
for (const kind of KINDS) {
  for (let n = 0; n < SEEDS; n++) {
    const [palette, accent] = PAIRS[LOOKS[kind][n]!]!;
    const spec: StudySpec = {
      kind,
      palette,
      accent,
      seed: 4000 + 131 * n + 17 * KINDS.indexOf(kind),
      nebulaDensity: 0.6,
      starDensity: 0.4,
      features: kind === 'remnant' ? ['remnantWisps'] : [],
    };
    shots.push({ id: `bgkind-${kind}-${n}`, setup: (shot) => show(shot, spec) });
  }
}
export default shots;
