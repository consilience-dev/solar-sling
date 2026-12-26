import { Group, Mesh, MeshBasicMaterial, NoBlending } from 'three';
import { expect, it } from 'vitest';
import { blockOf } from '../celestial/study/places/sheet';
import { behindStars } from './behind-stars';

it('draws a solid thing after the ball that hides what is behind a star, and leaves clear things alone', () => {
  const rock = new Mesh(undefined, new MeshBasicMaterial());
  const glass = new Mesh(undefined, new MeshBasicMaterial({ transparent: true }));
  const order = glass.renderOrder;
  behindStars(new Group().add(rock, glass));
  // Clear things come after all solid ones, and among them the order counts.
  expect(rock.material).toMatchObject({
    transparent: true,
    blending: NoBlending,
    depthWrite: true,
  });
  expect(rock.renderOrder).toBeGreaterThan(blockOf(1).renderOrder);
  expect(glass.renderOrder).toBe(order);
});
