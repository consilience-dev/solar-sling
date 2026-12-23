import type { BodySpec, BodyVisual } from '@/contracts';
import type { BodyView, BodyViewFactory, RenderContext } from '../core/types';
import { createPlaceholderView } from './placeholder';
import { createPlanetView } from './planet';
import { createStarView } from './star';

type VisualType = BodyVisual['type'];
type VisualOf<T extends VisualType> = Extract<BodyVisual, { type: T }>;

const factories = new Map<VisualType, BodyViewFactory>();

/** The last registration for a type wins. */
export function registerBodyView<T extends VisualType>(
  type: T,
  factory: BodyViewFactory<VisualOf<T>>,
): void {
  // createBodyView only calls a factory with the visual type it was registered for.
  factories.set(type, factory as unknown as BodyViewFactory);
}

// Listed here so no scene can forget to load them.
registerBodyView('star', createStarView);
registerBodyView('planet', createPlanetView);

/** Never fails to draw: types without a real view yet get a placeholder. */
export function createBodyView(body: BodySpec, ctx: RenderContext): BodyView {
  const factory = factories.get(body.visual.type) ?? createPlaceholderView;
  return factory(body, body.visual, ctx);
}
