import type { PlaceDef } from '@/render/celestial/study/places/types';

/** Every place that there is a file for, in the order of their buttons. */
export const PLACES: readonly PlaceDef[] = Object.values(
  import.meta.glob<PlaceDef[]>('../../render/celestial/study/places/*.place.ts', {
    eager: true,
    import: 'default',
  }),
)
  .flat()
  .sort((a, b) => a.order - b.order);
