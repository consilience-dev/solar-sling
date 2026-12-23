import { ARCHETYPE_NAMES, REASON_NAMES, reasonOf, UI } from '@/content';
import type { GalaxyMap, RunState } from '@/contracts';
import { BurgerIcon } from '../../components/icons';
import { Paper, SystemPicture } from './art';
import { SmallPrint } from './card';
import { regionPalette } from './galaxy-paint';
import { SaucerMark, Star } from './glyphs';
import { Why } from './reason';
import { medalAt, pathTaken, type Route } from './route';
import { stakeOf } from './stake';

/** The stops of a run as dots: the ones behind, the ship, the ones to come, the Diner. */
export function Dots({ map, run, leaving }: { map: GalaxyMap; run: RunState; leaving: boolean }) {
  const last = map.layers.length - 1;
  const left = last - run.layer;
  const path = pathTaken(map, run);
  return (
    <div
      class={`map-dots ${leaving ? 'is-leaving' : ''}`}
      role="img"
      aria-label={
        left === 1 ? 'Next stop: the Diner' : `${left} stops to go, the last is the Diner`
      }
      style={{ '--here': run.layer, '--gaps': last }}
    >
      {map.layers.map((ids, layer) => {
        const been = path.find((id) => map.nodes[id]?.layer === layer);
        const medal = layer < run.layer && been !== undefined ? medalAt(run, been) : 0;
        return (
          <span
            key={ids[0]}
            class={`map-dot ${layer < run.layer ? `is-behind map-medal--${medal}` : ''} ${layer === last ? 'is-diner' : ''}`}
          >
            {layer < run.layer && <Star />}
            {layer === last && <BurgerIcon />}
          </span>
        );
      })}
      <span class="map-dots-ship">
        <SaucerMark />
      </span>
    </div>
  );
}

/** The choice on its own: one large card per stop, and nothing else of the galaxy. */
export function SimpleChoice({
  map,
  run,
  routes,
  first,
  selected,
  leaving,
  onSelect,
  onChoose,
}: {
  map: GalaxyMap;
  run: RunState;
  routes: readonly Route[];
  first: Route | undefined;
  selected: number;
  leaving: number | null;
  onSelect: (id: number) => void;
  onChoose: (id: number) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out as a row
    <div class="map-picks" data-point="choices" role="group" aria-label={UI.map.title}>
      {routes.map((route) => {
        const { node } = route;
        const [, shadow, mid] = regionPalette(node.region);
        const { text } = stakeOf(node, map, run);
        const state = leaving === null ? '' : leaving === node.id ? 'is-going' : 'is-left';
        return (
          <button
            key={node.id}
            type="button"
            class={`map-choice map-pick ${node.id === selected ? 'is-selected' : ''} ${state}`}
            style={{ '--region-ink': shadow, '--region': mid }}
            data-node={node.id}
            data-autofocus={route === first ? '' : undefined}
            aria-label={`${REASON_NAMES[reasonOf(node.archetype)]}: ${text}. ${node.name}, ${ARCHETYPE_NAMES[node.archetype]}`}
            onFocus={() => onSelect(node.id)}
            onPointerEnter={(e) => {
              if (e.pointerType === 'mouse') e.currentTarget.focus({ preventScroll: true });
            }}
            onClick={() => onChoose(node.id)}
          >
            <Paper region={node.region} />
            <SystemPicture node={node} map={map} run={run} />
            <Why node={node} map={map} run={run} />
            <span class="map-pick-foot">
              <b class="map-name">{node.name}</b>
              <SmallPrint node={node} edge={route.edge} />
            </span>
            <span class="map-pick-go">{UI.map.choose}</span>
          </button>
        );
      })}
    </div>
  );
}
