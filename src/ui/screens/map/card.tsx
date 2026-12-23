import type { ComponentChildren } from 'preact';
import {
  ARCHETYPE_NAMES,
  archetypeCodexKey,
  CREW,
  codexEntry,
  fill,
  REGION_NAMES,
  RESOURCES,
  UI,
} from '@/content';
import type { GalaxyMap, MapNode, ResourceKind, RunState } from '@/contracts';
import { Button } from '../../components/controls';
import { ChevronIcon, RESOURCE_ICON, WarningIcon } from '../../components/icons';
import { formatInt, formatRations, fraction } from '../../format';
import { ARCHETYPE_TINT, Glyph, LifeRing } from './glyphs';
import { bearingText, MARGIN_TEXT, type Route, steerText } from './route';

const TUNING = {
  pips: 5,
  /** The compass exaggerates small angles so that a few degrees can be seen. */
  compassGain: 1.6,
  compassMax: 82,
  /** Smaller costs would round to nothing. */
  crumb: 0.05,
};

export function Pips({
  value,
  kind,
  label,
}: {
  value: number;
  kind: 'boost' | 'risk';
  label: string;
}) {
  return (
    <span class={`map-pips map-pips--${kind}`} role="img" aria-label={`${label}: ${value} of 5`}>
      {kind === 'boost' ? <ChevronIcon /> : <WarningIcon />}
      {Array.from({ length: TUNING.pips }, (_, i) => (
        <i key={i} class={i < value ? 'is-on' : ''} />
      ))}
    </span>
  );
}

export function Loot({ kinds }: { kinds: readonly ResourceKind[] }) {
  return (
    <span class="map-loot" role="img" aria-label={kinds.map((k) => RESOURCES[k].name).join(', ')}>
      {kinds.map((kind) => {
        const Icon = RESOURCE_ICON[kind];
        return (
          <span key={kind} style={{ color: `var(--c-${kind})` }}>
            <Icon />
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

function Trip({ route, map, run }: { route: Route; map: GalaxyMap; run: RunState }) {
  const { cost, left, margin, tow, edge } = route;
  const max = Math.max(run.stats.maxSnacks, run.res.snacks);
  const Snack = RESOURCE_ICON.snacks;
  const last = route.node.layer === map.layers.length - 1;
  return (
    <section class={`map-trip map-margin--${margin}`} aria-label="The trip">
      <p class="map-trip-cost">
        <Snack />
        <span>
          <b class="ui-num">{cost < TUNING.crumb ? 'Under 0.1' : formatRations(cost)}</b> rations,
          leaves <b class="ui-num map-left">{formatRations(left)}</b>
        </span>
      </p>
      <div class="map-pantry" aria-hidden="true">
        <i
          class="map-pantry-eaten"
          style={{ transform: `scaleX(${fraction(run.res.snacks, max)})` }}
        />
        <i class="map-pantry-left" style={{ transform: `scaleX(${fraction(left, max)})` }} />
      </div>
      <p class="map-trip-margin">{last && left > 0 ? 'Dinner is next' : MARGIN_TEXT[margin]}</p>
      {tow > 0 && (
        <p class="map-trip-tow">Includes {formatRations(tow)} for a tow: we left the wrong way.</p>
      )}
      <div class="map-heading-row">
        <Compass bearing={edge.bearing} heading={run.exitBearing} />
        <p>
          <span class="ui-num">{fill(UI.map.legLength, { n: formatInt(edge.legLy) })}</span>,{' '}
          {bearingText(edge.bearing)}
          <br />
          <span class="map-dim">{steerText(edge.bearing, run.exitBearing)}</span>
        </p>
      </div>
    </section>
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

/** Everything known about one system, and what getting there costs. */
export function SystemCard({ node, route, map, run, onChoose }: CardProps) {
  const entry = codexEntry(archetypeCodexKey(node.archetype));
  const example = entry?.realExamples[0];
  const open = route !== undefined && !route.closed;
  return (
    <aside
      class="map-card ui-panel"
      style={{ '--tint': ARCHETYPE_TINT[node.archetype] }}
      aria-live="polite"
    >
      <header class="map-card-head">
        <Glyph id={node.archetype} />
        <div>
          <h2>{node.name}</h2>
          <p class="map-card-kind">{ARCHETYPE_NAMES[node.archetype]}</p>
          <p class="map-dim map-card-region">{REGION_NAMES[node.region]}</p>
        </div>
      </header>
      {route?.closed && (
        <Note kind="closed">
          “Even a perfect sling there leaves us starving.” <b>{CREW.navigator.name}</b>
        </Note>
      )}
      {!route && <Note kind="far">No direct route from here.</Note>}
      {open && node.lifeline && <Note kind="lifeline">{UI.map.lifeline}</Note>}
      <p class="map-card-tagline">{entry?.tagline}</p>
      <dl class="map-facts">
        <div>
          <dt>{UI.map.boost}</dt>
          <dd>
            <Pips value={node.preview.boost} kind="boost" label={UI.map.boost} />
          </dd>
        </div>
        <div>
          <dt>{UI.map.risk}</dt>
          <dd>
            <Pips value={node.preview.risk} kind="risk" label={UI.map.risk} />
          </dd>
        </div>
        <div>
          <dt>{UI.map.loot}</dt>
          <dd>
            <Loot kinds={node.preview.loot} />
          </dd>
        </div>
      </dl>
      {route && <Trip route={route} map={map} run={run} />}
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
        <Button
          variant={open ? 'primary' : 'plain'}
          class="map-go"
          disabled={!open}
          onClick={onChoose}
        >
          {open ? UI.map.choose : 'Route closed'}
        </Button>
      )}
    </aside>
  );
}
