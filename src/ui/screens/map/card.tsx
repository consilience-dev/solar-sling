import type { ComponentChildren } from 'preact';
import { ARCHETYPE_NAMES, UI } from '@/content';
import type { GalaxyMap, MapEdge, MapNode, RunState } from '@/contracts';
import { Button } from '../../components/controls';
import { formatInt } from '../../format';
import { Paper, SystemPicture } from './art';
import { regionPalette } from './galaxy-paint';
import { Chilli, LifeRing, Star } from './glyphs';
import { Why } from './reason';
import { MEDAL_TEXT, type Medal, medalAt, pathTaken, RISK_TEXT, type Route } from './route';

const TUNING = { pips: 5 };

/** The line beneath the headline: kind, danger, distance. */
export function SmallPrint({ node, edge }: { node: MapNode; edge?: MapEdge | undefined }) {
  const { risk } = node.preview;
  return (
    <span class="map-small">
      {ARCHETYPE_NAMES[node.archetype]}
      <span class="map-pips" role="img" aria-label={`${UI.map.risk}: ${RISK_TEXT[risk]}`}>
        {Array.from({ length: TUNING.pips }, (_, i) => (
          <i key={i} class={i < risk ? 'is-on' : ''}>
            <Chilli />
          </i>
        ))}
      </span>
      {edge && <span class="ui-num">{formatInt(edge.legLy)} light-years</span>}
    </span>
  );
}

/** Stars earned in a system, as the medal that pays them. */
export function MedalMark({ medal }: { medal: Medal }) {
  return (
    <span class={`map-medal map-medal--${medal}`} role="img" aria-label={MEDAL_TEXT[medal]}>
      {Array.from({ length: medal }, (_, i) => (
        <Star key={i} />
      ))}
    </span>
  );
}

function Note({ children, kind }: { children: ComponentChildren; kind: string }) {
  return (
    <p class={`map-note map-note--${kind}`}>
      {kind === 'lifeline' && <LifeRing />}
      <span>{children}</span>
    </p>
  );
}

export interface CardProps {
  node: MapNode;
  /** Missing when no route leads there from here. */
  route: Route | undefined;
  map: GalaxyMap;
  run: RunState;
  onChoose: () => void;
}

/** One stop of the full map: why to go there, and the small print. */
export function SystemCard({ node, route, map, run, onChoose }: CardProps) {
  const visited = pathTaken(map, run).includes(node.id);
  const [, shadow, mid] = regionPalette(node.region);
  return (
    <aside class="map-card" style={{ '--region-ink': shadow, '--region': mid }} aria-live="polite">
      <Paper region={node.region} />
      <SystemPicture node={node} map={map} run={run} />
      {!visited && <Why node={node} map={map} run={run} />}
      <header class="map-card-head">
        <h2>{node.name}</h2>
        <SmallPrint node={node} edge={route?.edge} />
      </header>
      {visited && (
        <Note kind="far">
          You flew here. {MEDAL_TEXT[medalAt(run, node.id)]}{' '}
          <MedalMark medal={medalAt(run, node.id)} />
        </Note>
      )}
      {!route && !visited && <Note kind="far">No direct route from here.</Note>}
      {route && node.lifeline && <Note kind="lifeline">{UI.map.lifeline}</Note>}
      {route && (
        <Button variant="primary" class="map-go" onClick={onChoose}>
          {UI.map.choose}
        </Button>
      )}
    </aside>
  );
}
