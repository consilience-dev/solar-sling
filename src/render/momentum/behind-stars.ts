import { type Material, type Mesh, NoBlending, type Object3D } from 'three';

const TUNING = {
  /** After the fire of a star, which is drawn at -690, and the unseen ball in it at -680. Before everything clear. */
  order: -600,
};

/**
 * A star is painted over the sky, and only then blocks what is behind it. So a solid thing has to be drawn after that, or
 * it shines through the star. For a map where a ship can see things behind its star.
 */
export function behindStars(object: Object3D): void {
  object.traverse((o) => {
    const { material } = o as Partial<Mesh>;
    for (const m of material ? ([material].flat() as Material[]) : []) {
      if (m.transparent) continue;
      // Among the clear things, but as solid as before.
      m.transparent = true;
      m.blending = NoBlending;
      o.renderOrder = TUNING.order;
    }
  });
}
