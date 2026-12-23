import type { ComponentChildren } from 'preact';
import {
  ARCHETYPE_NAMES,
  archetypeCodexKey,
  codexEntry,
  fill,
  REGION_NAMES,
  RESOURCES,
  UI,
} from '@/content';
import type { GalaxyMap, MapNode, ResourceKind, RunState } from '@/contracts';
import { Button } from '../../components/controls';
import { RESOURCE_ICON } from '../../components/icons';
import { formatInt } from '../../format';
import { Paper, SystemPicture } from './art';
import { regionPalette } from './galaxy-paint';
import { Boost, Chilli, LifeRing, Star } from './glyphs';
import {
  bearingText,
  boostText,
  MEDAL_TEXT,
  type Medal,
  medalAt,
  offersSpeed,
  pathTaken,
  RISK_TEXT,
  type Route,
  steerText,
} from './route';

const TUNING = {
  pips: 5,
  /** The compass exaggerates small angles so that a few degrees can be seen. */
  compassGain: 1.6,
  compassMax: 82,
};

export function Pips({
  value,
  kind,
  label,
  brief = false,
}: {
  value: number;
  kind: 'boost' | 'risk';
  label: string;
  /** One sign and a number, where five would be too small to count. */
  brief?: boolean;
}) {
  const Mark = kind === 'boost' ? Boost : Chilli;
  return (
    <span class={`map-pips map-pips--${kind}`} role="img" aria-label={`${label}: ${value} of 5`}>
      {brief && <b class="ui-num">{value}</b>}
      {Array.from({ length: brief ? 1 : TUNING.pips }, (_, i) => (
        <i key={i} class={i < value ? 'is-on' : ''}>
          <Mark />
        </i>
      ))}
    </span>
  );
}

/** What a system is good for. `named` spells it out for anyone who does not know the icons yet. */
export function Loot({ kinds, named }: { kinds: readonly ResourceKind[]; named?: boolean }) {
  return (
    <span class="map-loot" role="img" aria-label={kinds.map((k) => RESOURCES[k].name).join(', ')}>
      {kinds.map((kind) => {
        const Icon = RESOURCE_ICON[kind];
        return (
          <span key={kind} style={{ color: `var(--c-${kind})` }}>
            <Icon />
            {named && <b>{RESOURCES[kind].name}</b>}
          </span>
        );
      })}
    </span>
  );
}

function Compass({ bearing, heading }: { bearing: number; heading: number }) {
  const turn = (rad: number) => {
    const deg = ((rad * 180) / Math.PI) * TUNING.compassGain;
    return Math.max(-TUNING.compassMax, Math.min(TUNING.compassMax, deg)).toFixed(1);
  };
  return (
    <svg class="map-compass" viewBox="0 0 64 40" aria-hidden="true" focusable="false">
      <path class="map-compass-dial" d="M4 36a28 28 0 0 1 56 0" />
      <path
        class="map-compass-ticks"
        d="M32 8v5M12.200 16.200l3.500 3.500M51.800 16.200l-3.500 3.500"
      />
      <path class="map-compass-now" d="M32 36V12" transform={`rotate(${turn(heading)} 32 36)`} />
      <path
        class="map-compass-need"
        d="M32 6l4.500 9h-3v21h-3V15h-3z"
        transform={`rotate(${turn(bearing)} 32 36)`}
      />
    </svg>
  );
}

function Trip({ route, run }: { route: Route; run: RunState }) {
  const { bearing, legLy } = route.edge;
  return (
    <section class="map-trip" aria-label="The trip">
      <Compass bearing={bearing} heading={run.exitBearing} />
      <p>
        <span class="ui-num">{fill(UI.map.legLength, { n: formatInt(legLy) })}</span>,{' '}
        {bearingText(bearing)}
        <br />
        <span class="map-dim">{steerText(bearing, run.exitBearing)}</span>
      </p>
    </section>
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

/** Everything known about one system, and the way there. */
export function SystemCard({ node, route, map, run, onChoose }: CardProps) {
  const entry = codexEntry(archetypeCodexKey(node.archetype));
  const example = entry?.realExamples[0];
  const { boost, risk, loot } = node.preview;
  const visited = pathTaken(map, run).includes(node.id);
  const [, shadow, mid] = regionPalette(node.region);
  return (
    <aside class="map-card" style={{ '--region-ink': shadow, '--region': mid }} aria-live="polite">
      <Paper region={node.region} />
      <SystemPicture id={node.archetype} region={node.region} />
      <header class="map-card-head">
        <h2>{node.name}</h2>
        <p class="map-card-kind">
          {ARCHETYPE_NAMES[node.archetype]}
          {REGION_NAMES[node.region] !== node.name && <span>, {REGION_NAMES[node.region]}</span>}
        </p>
      </header>
      {visited && (
        <Note kind="far">
          You flew here. {MEDAL_TEXT[medalAt(run, node.id)]}{' '}
          <MedalMark medal={medalAt(run, node.id)} />
        </Note>
      )}
      {!route && !visited && <Note kind="far">No direct route from here.</Note>}
      {route && node.lifeline && <Note kind="lifeline">{UI.map.lifeline}</Note>}
      <p class="map-card-tagline">{entry?.tagline}</p>
      <dl class="map-facts">
        <div>
          <dt>{UI.map.boost}</dt>
          <dd>
            <b class="ui-num map-fact map-fact--boost">{boostText(node)}</b>
            {offersSpeed(node) && <Pips value={boost} kind="boost" label={UI.map.boost} />}
          </dd>
        </div>
        <div>
          <dt>{UI.map.risk}</dt>
          <dd>
            <b class="map-fact map-fact--risk">{RISK_TEXT[risk]}</b>
            <Pips value={risk} kind="risk" label={UI.map.risk} />
          </dd>
        </div>
        {loot.length > 0 && (
          <div>
            <dt>{UI.map.loot}</dt>
            <dd>
              <Loot kinds={loot} named />
            </dd>
          </div>
        )}
      </dl>
      {route && <Trip route={route} run={run} />}
      {/* Paragraphs that do not fit are left out whole. */}
      <div class="map-card-more">
        <p class="map-card-how">{entry?.howItPlays}</p>
        {example && (
          <p class="map-card-example">
            <b>A real one: {example.name}.</b> {example.note}
          </p>
        )}
      </div>
      {route && (
        <Button variant="primary" class="map-go" onClick={onChoose}>
          {UI.map.choose}
        </Button>
      )}
    </aside>
  );
}
