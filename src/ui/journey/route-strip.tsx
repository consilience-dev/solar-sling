import './route-strip.css';
import { useComputed } from '@preact/signals';
import { BurgerIcon } from '../components/icons';
import { useStore } from '../context';
import { SaucerMark } from '../screens/map/glyphs';
import { type RouteProgress, routeProgress, wayText } from './route';

/** The line itself: home on the left, a dot for every stop, the Diner on the right, and the saucer. */
function RouteLine({ steps, at }: RouteProgress) {
  const place = (stop: number) => `left: ${((stop / steps) * 100).toFixed(2)}%`;
  return (
    <span class="route-line" role="img" aria-label={wayText(at, steps)}>
      <i class="route-done" style={`width: ${((at / steps) * 100).toFixed(2)}%`} />
      {Array.from({ length: steps }, (_, stop) => (
        <i key={stop} class={`route-stop ${stop <= at ? 'is-past' : ''}`} style={place(stop)} />
      ))}
      <span class="route-diner">
        <BurgerIcon />
      </span>
      <span class="route-ship" style={place(at)}>
        <SaucerMark />
      </span>
    </span>
  );
}

/** Where the run is going and how far it has come. The same strip on every screen of a run. */
export function RouteStrip() {
  const { data, hud } = useStore();
  const { map, run } = data.value;
  // Hundredths of a step are all the eye can see, and spare a redraw in every frame.
  const at = useComputed(() =>
    map && run ? Math.round(routeProgress(map, run, hud.value).at * 100) / 100 : 0,
  ).value;
  if (!map || !run) return null;
  const steps = Math.max(1, map.layers.length - 1);
  return (
    <section class="route" aria-label="The way to the Diner" data-point="route">
      <RouteLine steps={steps} at={at} />
      <p class="route-left">{wayText(at, steps)}</p>
    </section>
  );
}
