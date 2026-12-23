import './map.css';
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ARCHETYPE_NAMES,
  HOME_SYSTEM_NAME,
  MODE_NAMES,
  REGION_NAMES,
  RESOURCES,
  UI,
} from '@/content';
import type { GalaxyMap, MapNode, ResourceKind, RunState, UiData } from '@/contracts';
import { tanh } from '@/core';
import { Screen } from '../../components/controls';
import { BurgerIcon, RESOURCE_ICON } from '../../components/icons';
import { useStore } from '../../context';
import { formatBeta, formatRations, fraction } from '../../format';
import { Loot, Pips, SystemCard } from './card';
import { paintGalaxy, regionColour } from './galaxy-paint';
import { ARCHETYPE_TINT, Glyph, LifeRing, SaucerMark } from './glyphs';
import { type ChartLayout, layoutChart, pointOn, routeCurve } from './layout';
import {
  BEHIND_NOTE,
  isCharted,
  pathTaken,
  type Route,
  routesFrom,
  SCHEDULE_TEXT,
  scheduleOf,
  suggestedRoute,
} from './route';

const TUNING = {
  /** From choosing to leaving the map. Matches `--t-leave` in map.css. */
  leaveMs: 800,
  leaveReducedMs: 60,
  /** Repaint only after the window has kept its size for this long. */
  resizeMs: 180,
  maxPixelRatio: 2,
  /** Room at the end of the speed gauge past the highest par. */
  gaugeHeadroom: 1.08,
  /** A region's name is left out when its rows of systems are closer than this, in pixels. */
  ringRoom: 26,
  /** Where a region's name sits on its ring, in half chart widths left of the middle. */
  regionShift: 0.4,
  /** Rings narrower than this many half chart widths stay unnamed. */
  regionRoom: 1.1,
  /** Widest label, and the gap kept between two, in pixels. */
  labelMax: 420,
  labelGap: 4,
  /** On the last leg the centre moves down this share of the chart, clear of the heading. */
  finalDrop: 0.15,
  /** Printed border, as a share of the shorter side. */
  borderInset: 0.016,
  /** Used when the page has no layout, as in tests. */
  fallback: { width: 1280, height: 720 },
};

const STRIP: readonly ResourceKind[] = ['snacks', 'hull', 'fuel', 'boost', 'scrap', 'exotic'];

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `closedNodes` arrives with contracts v3; until then nothing is closed. */
const closedOf = (data: UiData): readonly number[] =>
  (data as { closedNodes?: readonly number[] }).closedNodes ?? [];

export function MapScreen() {
  const { data } = useStore();
  const { map, run } = data.value;
  if (!map || !run) return <Screen label={MODE_NAMES.map}>{null}</Screen>;
  // A new system means a new choice: start from a clean state.
  return <Chart key={`${map.seed}:${run.nodeId}`} map={map} run={run} />;
}

function Chart({ map, run }: { map: GalaxyMap; run: RunState }) {
  const store = useStore();
  const closed = closedOf(store.data.value);
  const routes = useMemo(() => routesFrom(map, run, closed), [map, run, closed]);
  const first = useMemo(() => suggestedRoute(routes, run.exitBearing), [routes, run.exitBearing]);
  const [selected, setSelected] = useState(first?.node.id ?? -1);
  /** A system without a route that the pointer is resting on. */
  const [peek, setPeek] = useState<number | null>(null);
  const [leaving, setLeaving] = useState<number | null>(null);
  const { stage, canvas, layout } = useChart(map, run);

  /** How the current press began, and which system a finger has already picked. */
  const pointer = useRef('');
  const armed = useRef<number | null>(null);

  const choose = (id: number) => {
    const route = routes.find((r) => r.node.id === id);
    if (!route || route.closed || leaving !== null) return;
    setPeek(null);
    setSelected(id);
    setLeaving(id);
  };
  const press = (id: number) => {
    const touch = pointer.current === 'touch';
    pointer.current = '';
    setPeek(null);
    setSelected(id);
    if (touch && armed.current !== id) {
      armed.current = id;
      return;
    }
    choose(id);
  };

  const paused = store.paused.value;
  useEffect(() => {
    if (leaving === null || paused) return;
    const wait = reducedMotion() ? TUNING.leaveReducedMs : TUNING.leaveMs;
    const timer = setTimeout(() => store.actions.chooseDestination(leaving), wait);
    return () => clearTimeout(timer);
  }, [leaving, paused, store]);

  const path = pathTaken(map, run);
  const shownNode = map.nodes[peek ?? selected];
  const nodeProps = { map, run, layout };
  const flight =
    leaving === null
      ? null
      : {
          from: layout.nodes[run.nodeId],
          to: layout.nodes[leaving],
        };
  return (
    <Screen label={MODE_NAMES.map} class={`map ${leaving === null ? '' : 'map--leaving'}`}>
      <canvas class="map-galaxy" ref={canvas} />
      <Placemat map={map} layer={run.layer} layout={layout} />
      <Edges {...nodeProps} routes={routes} selected={selected} path={path} />
      <div class="map-stage" ref={stage} />
      <div
        class="map-systems"
        style={{ '--label-max': `${labelRoom(map, run, layout).toFixed(0)}px` }}
      >
        {map.nodes.map((node) => {
          const route = routes.find((r) => r.node.id === node.id);
          if (route) return null;
          return (
            <Marker
              key={node.id}
              {...nodeProps}
              node={node}
              visited={path.includes(node.id)}
              onPeek={setPeek}
            />
          );
        })}
        {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be laid out over the chart */}
        <div class="map-choices" role="group" aria-label={UI.map.title}>
          {routes.map((route) => (
            <Choice
              key={route.node.id}
              route={route}
              layout={layout}
              first={route === first}
              selected={route.node.id === selected}
              onSelect={(id) => {
                if (leaving !== null) return;
                setPeek(null);
                setSelected(id);
              }}
              onDown={(type) => {
                pointer.current = type;
              }}
              onPress={press}
            />
          ))}
        </div>
      </div>
      <Ship {...nodeProps} flight={flight} />
      <Header map={map} run={run} />
      <Strip run={run} />
      {shownNode && (
        <SystemCard
          node={shownNode}
          route={routes.find((r) => r.node.id === shownNode.id)}
          map={map}
          run={run}
          onChoose={() => choose(shownNode.id)}
        />
      )}
      <div class="map-fade" aria-hidden="true" />
    </Screen>
  );
}

/** Labels of the next systems may be this wide before they touch. */
function labelRoom(map: GalaxyMap, run: RunState, layout: ChartLayout): number {
  const xs = (map.layers[run.layer + 1] ?? [])
    .map((id) => layout.nodes[id]?.x ?? 0)
    .sort((a, b) => a - b);
  const gaps = xs.slice(1).map((x, i) => x - (xs[i] ?? 0));
  return Math.max(Math.min(...gaps, TUNING.labelMax) - TUNING.labelGap, 0);
}

/** Measures the space the style sheet leaves for the chart, and keeps the painting in step with it. */
function useChart(map: GalaxyMap, run: RunState) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = run.layer >= map.layers.length - 2;
  const [frame, setFrame] = useState(() => frameOf(null, last));
  const layout = useMemo(() => layoutChart(map, run.layer, frame), [map, run.layer, frame]);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () =>
      setFrame((old) => {
        const next = frameOf(el, last);
        return JSON.stringify(next) === JSON.stringify(old) ? old : next;
      });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.parentElement) observer.observe(el.parentElement);
    return () => observer.disconnect();
  }, [last]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let job: { cancel(): void } | null = null;
    const start = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, TUNING.maxPixelRatio);
      job = paintGalaxy(el, map, layout, ratio, () => {
        el.dataset.painted = '';
      });
    };
    const wait = el.dataset.painted === undefined ? 0 : TUNING.resizeMs;
    const timer = setTimeout(start, wait);
    return () => {
      clearTimeout(timer);
      job?.cancel();
    };
  }, [map, layout]);
  return { stage, canvas, layout };
}

function frameOf(stage: HTMLElement | null, lastLeg: boolean) {
  const { width: w, height: h } = TUNING.fallback;
  const width = stage?.parentElement?.clientWidth || w;
  const height = stage?.parentElement?.clientHeight || h;
  const inner = {
    x: stage?.offsetLeft ?? 0,
    y: stage?.offsetTop ?? 0,
    w: stage?.offsetWidth || width,
    h: stage?.offsetHeight || height,
  };
  return {
    width,
    height,
    coreX: inner.x + inner.w / 2,
    coreY: inner.y + (lastLeg ? inner.h * TUNING.finalDrop : 0),
    shipY: inner.y + inner.h,
    halfWidth: inner.w / 2,
  };
}

const at = (p: { x: number; y: number } | undefined) => ({
  left: `${(p?.x ?? 0).toFixed(1)}px`,
  top: `${(p?.y ?? 0).toFixed(1)}px`,
});

function Choice({
  route,
  layout,
  first,
  selected,
  onSelect,
  onDown,
  onPress,
}: {
  route: Route;
  layout: ChartLayout;
  first: boolean;
  selected: boolean;
  onSelect: (id: number) => void;
  onDown: (pointerType: string) => void;
  onPress: (id: number) => void;
}) {
  const { node, closed } = route;
  const { boost, risk, loot } = node.preview;
  const kind = ARCHETYPE_NAMES[node.archetype];
  return (
    <button
      type="button"
      class={`map-node map-choice ${selected ? 'is-selected' : ''} ${closed ? 'is-closed' : ''}`}
      style={{ ...at(layout.nodes[node.id]), '--tint': ARCHETYPE_TINT[node.archetype] }}
      data-node={node.id}
      data-autofocus={first ? '' : undefined}
      aria-disabled={closed || undefined}
      aria-label={`${node.name}, ${kind}${closed ? ', route closed' : ''}${node.lifeline ? ', suggested' : ''}`}
      onFocus={() => onSelect(node.id)}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') e.currentTarget.focus({ preventScroll: true });
      }}
      onPointerDown={(e) => onDown(e.pointerType)}
      onClick={() => onPress(node.id)}
    >
      <Disc node={node} crossed={closed} />
      <Label node={node}>
        <span class="map-label-pips">
          <Pips value={boost} kind="boost" label={UI.map.boost} />
          <Pips value={risk} kind="risk" label={UI.map.risk} />
          <Loot kinds={loot} />
        </span>
      </Label>
    </button>
  );
}

function Disc({ node, crossed = false }: { node: MapNode; crossed?: boolean }) {
  return (
    <span class="map-disc">
      <Glyph id={node.archetype} />
      {crossed && (
        <svg class="map-cross" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          <path d="M6 7c7 6 13 12 20 19M26 6C19 13 13 19 6 26" />
        </svg>
      )}
      {node.lifeline && <LifeRing />}
    </span>
  );
}

function Label({ node, children }: { node: MapNode; children?: ComponentChildren }) {
  return (
    <span class="map-label">
      <span class="map-name">{node.name}</span>
      <span class="map-kind">{ARCHETYPE_NAMES[node.archetype]}</span>
      {children}
    </span>
  );
}

/** Any system that cannot be chosen now: visited, out of reach, or still in the fog. */
function Marker({
  node,
  map,
  run,
  layout,
  visited,
  onPeek,
}: {
  node: MapNode;
  map: GalaxyMap;
  run: RunState;
  layout: ChartLayout;
  visited: boolean;
  onPeek: (id: number | null) => void;
}) {
  if (node.id === run.nodeId) return null;
  const goal = node.layer === map.layers.length - 1;
  const next = node.layer === run.layer + 1;
  const past = node.layer <= run.layer;
  const charted = !past && !goal && isCharted(node, run);
  const style = { ...at(layout.nodes[node.id]), '--tint': ARCHETYPE_TINT[node.archetype] };
  if (goal) {
    return (
      <div class="map-node map-goal" style={style}>
        <BurgerIcon />
        <span class="map-goal-label">Dinner</span>
      </div>
    );
  }
  const state = visited ? 'is-visited' : past ? 'is-past' : next ? 'is-near' : 'is-far';
  const { boost, risk, loot } = node.preview;
  return (
    <div
      class={`map-node ${state} ${charted ? 'is-charted' : ''}`}
      style={style}
      data-interactive={charted ? '' : undefined}
      onPointerEnter={charted ? () => onPeek(node.id) : undefined}
      onPointerLeave={charted ? (e) => e.pointerType === 'mouse' && onPeek(null) : undefined}
      onPointerDown={charted ? () => onPeek(node.id) : undefined}
    >
      <Disc node={node} />
      {charted && next && (
        <Label node={node}>
          <span class="map-label-pips">
            <Pips value={boost} kind="boost" label={UI.map.boost} />
            <Pips value={risk} kind="risk" label={UI.map.risk} />
            <Loot kinds={loot} />
          </span>
        </Label>
      )}
      {charted && !next && (
        <span class="map-label map-label--small">
          <Pips value={boost} kind="boost" label={UI.map.boost} />
          <Pips value={risk} kind="risk" label={UI.map.risk} />
        </span>
      )}
    </div>
  );
}

function Edges({
  map,
  run,
  layout,
  routes,
  selected,
  path,
}: {
  map: GalaxyMap;
  run: RunState;
  layout: ChartLayout;
  routes: readonly Route[];
  selected: number;
  path: readonly number[];
}) {
  const curve = (from: number, to: number) => {
    const a = layout.nodes[from];
    const b = layout.nodes[to];
    return a && b ? routeCurve(a, b) : '';
  };
  const chosen = routes.find((r) => r.node.id === selected);
  const { width, height } = layout.frame;
  return (
    <svg class="map-edges" viewBox={`0 0 ${width} ${height}`} aria-hidden="true" focusable="false">
      <path
        class="map-edge map-edge--far"
        d={map.edges
          .filter((e) => (map.nodes[e.from]?.layer ?? 0) > run.layer)
          .map((e) => curve(e.from, e.to))
          .join('')}
      />
      <path
        class="map-edge map-edge--path"
        d={path
          .slice(1)
          .map((to, i) => curve(path[i] ?? to, to))
          .join('')}
      />
      {routes.map(({ node, closed, margin }) => (
        <path
          key={node.id}
          class={`map-edge map-edge--route map-margin--${margin} ${closed ? 'is-closed' : ''}`}
          d={curve(run.nodeId, node.id)}
        />
      ))}
      {chosen && !chosen.closed && (
        <g class={`map-margin--${chosen.margin}`}>
          <path class="map-edge map-edge--glow" d={curve(run.nodeId, selected)} />
          <path class="map-edge map-edge--chosen" d={curve(run.nodeId, selected)} />
        </g>
      )}
    </svg>
  );
}

function Ship({
  map,
  run,
  layout,
  flight,
}: {
  map: GalaxyMap;
  run: RunState;
  layout: ChartLayout;
  flight: null | {
    from: ChartLayout['nodes'][number] | undefined;
    to: ChartLayout['nodes'][number] | undefined;
  };
}) {
  const here = map.nodes[run.nodeId];
  const spot = layout.nodes[run.nodeId];
  /** The name goes on the side with more room. */
  const right = (spot?.x ?? 0) > layout.frame.coreX + 1;
  const curve = flight?.from && flight.to ? routeCurve(flight.from, flight.to) : null;
  return (
    <>
      <div class={`map-here ${right ? 'is-right' : ''}`} style={at(spot)}>
        <i class="map-pulse" />
        <p class="map-here-label">
          <span class="map-dim">You are here</span>
          <b>{here?.name ?? HOME_SYSTEM_NAME}</b>
        </p>
      </div>
      <div
        class={`map-ship ${curve ? 'is-flying' : ''}`}
        style={curve ? { offsetPath: `path("${curve}")` } : at(layout.nodes[run.nodeId])}
      >
        <SaucerMark />
      </div>
    </>
  );
}

/** The printed part of the chart: border, distance rings and region names. */
function Placemat({ map, layer, layout }: { map: GalaxyMap; layer: number; layout: ChartLayout }) {
  const { frame, aspect, reach } = layout;
  const { width, height, coreX, coreY } = frame;
  const rings = map.layers.flatMap((ids, k) => {
    const region = map.nodes[ids[0] ?? -1]?.region;
    const before = map.nodes[map.layers[k - 1]?.[0] ?? -1]?.region;
    const outer = reach[k - 1];
    if (!region || region === before || outer === undefined || k <= layer + 1) return [];
    // The border runs between two rows of systems, clear of both.
    const d = ((reach[k] ?? 0) + outer) / 2;
    return outer - (reach[k] ?? 0) > TUNING.ringRoom ? [{ region, d, k }] : [];
  });
  return (
    <svg
      class="map-placemat"
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      {rings.map(({ region, d, k }) => {
        const rx = aspect * d;
        const name = pointOn(frame, aspect, d, -frame.halfWidth * TUNING.regionShift);
        const slope = ((name.x - coreX) * d) / (rx * aspect * Math.max(name.y - coreY, 1));
        const tilt = (Math.atan(-slope) * 180) / Math.PI;
        return (
          <g key={region} style={{ '--region': regionColour(region) }}>
            <path
              class="map-ring"
              d={`M${(coreX - rx).toFixed(1)} ${coreY}A${rx.toFixed(1)} ${d.toFixed(1)} 0 0 0 ${(coreX + rx).toFixed(1)} ${coreY}`}
            />
            {rx > frame.halfWidth * TUNING.regionRoom && (
              <text
                class="map-region"
                transform={`translate(${name.x} ${name.y - 5}) rotate(${tilt.toFixed(1)})`}
              >
                {REGION_NAMES[region]}
              </text>
            )}
          </g>
        );
      })}
      <Border width={width} height={height} />
    </svg>
  );
}

/** A printed double line with a starburst in each corner. */
function Border({ width, height }: { width: number; height: number }) {
  const inset = Math.min(width, height) * TUNING.borderInset;
  const line = (gap: number) => (
    <rect
      x={gap}
      y={gap}
      width={Math.max(width - gap * 2, 0)}
      height={Math.max(height - gap * 2, 0)}
      rx={inset}
    />
  );
  const r = inset * 0.8;
  const burst = `M0 ${-r}L${r * 0.22} ${-r * 0.22}L${r} 0L${r * 0.22} ${r * 0.22}L0 ${r}L${-r * 0.22} ${r * 0.22}L${-r} 0L${-r * 0.22} ${-r * 0.22}Z`;
  return (
    <g class="map-border">
      {line(inset)}
      {line(inset * 1.45)}
      {[inset, width - inset].flatMap((x) =>
        [inset, height - inset].map((y) => (
          <path key={`${x},${y}`} d={burst} transform={`translate(${x} ${y})`} />
        )),
      )}
    </g>
  );
}

function Header({ map, run }: { map: GalaxyMap; run: RunState }) {
  const { par, state } = scheduleOf(map, run);
  const top = Math.max(...map.parW, run.w) * TUNING.gaugeHeadroom;
  return (
    <header class="map-header">
      <h1>{UI.map.title}</h1>
      <div class={`map-schedule map-schedule--${state}`}>
        <div class="map-gauge" aria-hidden="true">
          <i style={{ transform: `scaleX(${fraction(run.w, top)})` }} />
          <b style={{ left: `${fraction(par, top) * 100}%` }} />
        </div>
        <p>
          <span class="ui-num">{formatBeta(tanh(run.w))}c</span>
          <span>{SCHEDULE_TEXT[state]}</span>
        </p>
        {state === 'behind' && <p class="map-schedule-note">{BEHIND_NOTE}</p>}
      </div>
    </header>
  );
}

function Strip({ run }: { run: RunState }) {
  return (
    <ul class="map-strip" aria-label="On board">
      {STRIP.map((kind) => {
        const Icon = RESOURCE_ICON[kind];
        const value = run.res[kind];
        return (
          <li key={kind} style={{ color: `var(--c-${kind})` }}>
            <Icon />
            <span class="ui-sr">{RESOURCES[kind].name}</span>
            <b class="ui-num">{kind === 'snacks' ? formatRations(value) : Math.round(value)}</b>
          </li>
        );
      })}
    </ul>
  );
}
