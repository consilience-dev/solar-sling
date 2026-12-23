import { useLayoutEffect, useRef } from 'preact/hooks';
import type { PaletteId } from '@/contracts';
import { paintSky } from '../../paint/sky';

const TUNING = { width: 1920, height: 1080 };

/** The sky of the system just flown, painted behind the counter. */
export function Backdrop({ palette, seed }: { palette: PaletteId; seed: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (ref.current) paintSky(ref.current, palette, seed);
  }, [palette, seed]);
  return (
    <div class="offer-sky" aria-hidden="true">
      <canvas ref={ref} width={TUNING.width} height={TUNING.height} />
    </div>
  );
}
