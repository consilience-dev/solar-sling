import { BoxGeometry, type Color, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from 'three';
import { derive, makeRng } from '../../../core/prng';
import type { Jet } from './bursts';
import { BEAM_WAY, cutPoint, WHEN } from './script';

/**
 * The great wound when its fire is out, as the crew who are pulled out of it see it: a few cold lamps are left in the
 * torn hall, some of them red, and the air streams straight out.
 */
const TUNING = {
  /** How many lamps hang along the hall, how far to each side and how deep below the cut, and their size. */
  lamps: { many: 46, side: 0.5, deep: [0.45, 1.35], size: [0.014, 0.012, 0.11], lit: 0.75 },
  white: [2.6, 3.2, 3.8],
  red: { share: 0.22, color: [4, 0.16, 0.08] },
  /** The air: how many streams, how long they blow, how high, how wide and how thick. */
  air: {
    ...{ many: 16, life: [3, 4.6], long: [3.4, 6.5], mouth: [0.1, 0.24] },
    ...{ spread: 0.13, dense: [0.3, 0.75], tilts: 0.12, deep: 0.15 },
  },
} as const;
const between = (ends: readonly number[], k: number) => ends[0]! + (ends[1]! - ends[0]!) * k;

export function chill(): { lamps: InstancedMesh; air: readonly Jet[] } {
  const rng = makeRng(derive(0, 'attack-chill'));
  const { lamps, white, red, air } = TUNING;
  const m = new MeshBasicMaterial();
  const all = new InstancedMesh(new BoxGeometry(...lamps.size), m, lamps.many);
  const [at, place] = [new Vector3(), new Matrix4()];
  const color = m.color.clone() as Color;
  for (let i = 0; i < lamps.many; i++) {
    cutPoint((i + rng.float()) / lamps.many, at);
    at.addScaledVector(BEAM_WAY, between(lamps.deep, rng.float()));
    at.x += (i % 2 ? 1 : -1) * lamps.side * (0.6 + 0.6 * rng.float());
    const isLit = rng.float() < lamps.lit;
    const isRed = rng.float() < red.share;
    color.fromArray(isRed ? red.color : white).multiplyScalar(isLit ? 1 : 0.01);
    all.setMatrixAt(i, place.makeTranslation(at));
    all.setColorAt(i, color);
  }
  all.frustumCulled = false;
  all.visible = false;
  const streams = Array.from({ length: air.many }, (_, i): Jet => {
    const lean = () => (rng.float() - 0.5) * 2 * air.tilts;
    return {
      at: cutPoint((i + rng.float()) / air.many).addScaledVector(BEAM_WAY, air.deep),
      way: new Vector3(lean(), 1, lean()).normalize(),
      from: WHEN.sweepEnd - 0.4,
      life: between(air.life, rng.float()),
      long: between(air.long, rng.float()),
      mouth: between(air.mouth, rng.float()),
      spread: air.spread,
      ...{ hot: 0, dense: between(air.dense, rng.float()), piece: -1, seed: rng.float() },
    };
  });
  return { lamps: all, air: streams };
}
