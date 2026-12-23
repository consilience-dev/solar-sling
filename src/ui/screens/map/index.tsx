import './map.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  ARCHETYPE_NAMES,
  HOME_SYSTEM_NAME,
  MODE_NAMES,
  REASON_NAMES,
  REGION_NAMES,
  RESOURCES,
  reasonOf,
  UI,
} from '@/content';
import type { GalaxyMap, MapNode, ResourceKind, RunState } from '@/contracts';
import { Screen } from '../../components/controls';
import { BurgerIcon, RESOURCE_ICON } from '../../components/icons';
import { useStore } from '../../context';
import { stopsText } from '../../journey';
import { prepare, SystemMark } from './art';
import { SystemCard } from './card';
import { paintGalaxy, regionColour } from './galaxy-paint';
import { ARCHETYPE_TINT, LifeRing, SaucerMark, Star } from './glyphs';
import { type ChartLayout, layoutChart, pointOn, routeCurve } from './layout';
import { Sign } from './reason';
import {
  hasScanner,
  isCharted,
  isShortRun,
  medalAt,
  pathTaken,
  type Route,
  routesFrom,
  starsOf,
  suggestedRoute,
} from './route';
import { Dots, SimpleChoice } from './simple';
import { lightSpeed, rungOf } from './stake';

const TUNING = {
  /** From choosing to leaving the map. Matches `--t-leave` in map.css. */
  leaveMs: 800,
  leaveReducedMs: 60,
  /** Repaint only after the window has kept its size for this long. */
  resizeMs: 180,
  maxPixelRatio: 2,
  /** A region's name is left out when its rows of systems are closer than this, in pixels. */
  ringRoom: 26,
  /** Where a region's name may sit on its ring, in half chart widths from the middle. The first free place wins. */
  regionShifts: [-0.4, -0.55, -0.25, -0.7, 0.4, 0.25, 0.55, 0.7, -0.1, 0.1],
  /** Room for a region's name on a 1280x720 page: width of a letter, and distance to a system above or below. */
  regionLetter: 7.4,
  regionClear: 21,
  /** Rings narrower than this many half chart widths stay unnamed. */
  regionRoom: 1.1,
  /** Widest label, and the gap kept between two, in pixels. */
  labelMax: 320,
  labelGap: 4,
  /** On the last leg the centre moves down this share of the chart, clear of the heading. */
  finalDrop: 0.15,
  /** Printed border, as a share of the shorter side. */
  borderInset: 0.016,
  /** Used when the page has no layout, as in tests. */
  fallback: { width: 1280, height: 720 },
};

/** Where every route ends. */
const DINER = 'A★ Diner';

const STRIP: readonly ResourceKind[] = ['snacks', 'hull', 'fuel', 'boost', 'scrap', 'exotic'];

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function MapScreen() {
  const { data } = useStore();
  const { map, run } = data.value;
  if (!map || !run) return <Screen label={MODE_NAMES.map}>{null}</Screen>;
  // A new system means a new choice: start from a clean state.
  return <Chart key={`${map.seed}:${run.nodeId}`} map={map} run={run} />;
}

/** The view picked by hand, kept for the rest of a run. */
const views = new Map<number, boolean>();

function Chart({ map, run }: { map: GalaxyMap; run: RunState }) {
  const store = useStore();
  const routes = useMemo(() => routesFrom(map, run), [map, run]);
  const first = useMemo(() => suggestedRoute(routes, run.exitBearing), [routes, run.exitBearing]);
  const [selected, setSelected] = useState(first?.node.id ?? -1);
  /** A system without a route that the pointer is resting on. */
  const [peek, setPeek] = useState<number | null>(null);
  const [leaving, setLeaving] = useState<number | null>(null);
  const { stage, canvas, layout } = useChart(map, run);
  const [simple, setSimple] = useState(() => views.get(map.seed) ?? isShortRun(map));

  /** How the current press began, and which system a finger or the mouse has already picked. */
  const pointer = useRef('');
  const armed = useRef<number | null>(null);

  const choose = (id: number) => {
    const route = routes.find((r) => r.node.id === id);
    if (!route || leaving !== null) return;
    setPeek(null);
    setSelected(id);
    setLeaving(id);
  };
  const press = (id: number) => {
    // The first press shows the card, the second goes. Enter and the pad's A go at once.
    const pointed = pointer.current !== '';
    pointer.current = '';
    setPeek(null);
    setSelected(id);
    if (pointed && armed.current !== id) {
      armed.current = id;
      return;
    }
    choose(id);
  };

  useEffect(() => {
    for (const { node } of routes) prepare(node.archetype, node.region);
  }, [routes]);

  const toggle = () => {
    if (leaving !== null) return;
    setPeek(null);
    setSimple(!simple);
    views.set(map.seed, !simple);
  };
  // The buttons are not the same ones in the other view: hand the focus over, or the keys go dead.
  const shown = useRef(simple);
  useLayoutEffect(() => {
    if (shown.current === simple) return;
    shown.current = simple;
    document.querySelector<HTMLElement>('.map-choice.is-selected')?.focus({ preventScroll: true });
  }, [simple]);
  const onKey = useRef(toggle);
  onKey.current = toggle;
  const paused = store.paused.value;
  useEffect(() => {
    if (paused) return;
    const press = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      onKey.current();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [paused]);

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
    <Screen
      label={MODE_NAMES.map}
      class={`map ${simple ? 'map--simple' : ''} ${leaving === null ? '' : 'map--leaving'}`}
    >
      <canvas class="map-galaxy" ref={canvas} />
      <div class="map-stage" ref={stage} />
      {simple ? (
        <>
          <Dots map={map} run={run} leaving={leaving !== null} />
          <SimpleChoice
            map={map}
            run={run}
            routes={routes}
            first={first}
            selected={selected}
            leaving={leaving}
            onSelect={(id) => leaving === null && setSelected(id)}
            onChoose={choose}
          />
        </>
      ) : (
        <>
          <Placemat map={map} run={run} layout={layout} />
          <Edges {...nodeProps} routes={routes} selected={selected} path={path} />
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
            <div class="map-choices" data-point="choices" role="group" aria-label={UI.map.title}>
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
        </>
      )}
      <Header run={run} title={routes.length > 1 ? UI.map.title : 'Next stop'} simple={simple} />
      <button type="button" class="ui-btn map-view" onClick={toggle}>
        {simple ? 'Whole map' : 'Next stops only'} <kbd>M</kbd>
      </button>
      {!simple && shownNode && (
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
  const { node } = route;
  const kind = ARCHETYPE_NAMES[node.archetype];
  return (
    <button
      type="button"
      class={`map-node map-choice ${selected ? 'is-selected' : ''}`}
      style={{ ...at(layout.nodes[node.id]), '--tint': ARCHETYPE_TINT[node.archetype] }}
      data-node={node.id}
      data-autofocus={first ? '' : undefined}
      aria-label={`${node.name}, ${kind}${node.lifeline ? ', suggested' : ''}`}
      onFocus={() => onSelect(node.id)}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') e.currentTarget.focus({ preventScroll: true });
      }}
      onPointerDown={(e) => onDown(e.pointerType)}
      onClick={() => onPress(node.id)}
    >
      <Disc node={node} />
      <Label node={node} />
    </button>
  );
}

function Disc({ node }: { node: MapNode }) {
  return (
    <span class="map-disc" data-point-part>
      <SystemMark id={node.archetype} />
      {node.lifeline && <LifeRing />}
    </span>
  );
}

/** The headline of a stop, at a glance. */
const Headline = ({ node }: { node: MapNode }) => (
  <span class="map-label-reason">
    <Sign reason={reasonOf(node.archetype)} />
    {REASON_NAMES[reasonOf(node.archetype)]}
  </span>
);

function Label({ node }: { node: MapNode }) {
  const last = node.archetype === 'sgrA';
  return (
    <span class="map-label" data-point-part>
      {last ? <span class="map-label-reason">{DINER}</span> : <Headline node={node} />}
      <span class="map-kind">{ARCHETYPE_NAMES[node.archetype]}</span>
      <span class="map-name">{node.name}</span>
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
  // What lies behind and was not visited is of no use any more.
  if (node.id === run.nodeId || (node.layer <= run.layer && !visited)) return null;
  const goal = node.layer === map.layers.length - 1;
  const next = node.layer === run.layer + 1;
  const charted = !visited && !goal && isCharted(node, run);
  const known = charted || visited;
  const medal = medalAt(run, node.id);
  const style = { ...at(layout.nodes[node.id]), '--tint': ARCHETYPE_TINT[node.archetype] };
  if (goal) {
    return (
      <div class="map-node map-goal" style={style}>
        <BurgerIcon />
        <span class="map-goal-label">
          {DINER} <small>{stopsText(run.layer, map.layers.length - 1)}</small>
        </span>
      </div>
    );
  }
  const state = visited ? 'is-visited' : next ? 'is-near' : 'is-far';
  return (
    <div
      class={`map-node ${state} ${visited ? `map-medal--${medal}` : ''}`}
      style={style}
      data-interactive={known ? '' : undefined}
      onPointerEnter={known ? () => onPeek(node.id) : undefined}
      onPointerLeave={known ? (e) => e.pointerType === 'mouse' && onPeek(null) : undefined}
      onPointerDown={known ? () => onPeek(node.id) : undefined}
    >
      {visited ? (
        <span class="map-disc map-visit">
          <Star />
        </span>
      ) : (
        <Disc node={node} />
      )}
      {charted && next && <Label node={node} />}
      {charted && !next && (
        <span class="map-label map-label--small">
          <Sign reason={reasonOf(node.archetype)} />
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
      {routes.map(({ node }) => (
        <path
          key={node.id}
          class="map-edge map-edge--route"
          style={{ '--tint': ARCHETYPE_TINT[node.archetype] }}
          d={curve(run.nodeId, node.id)}
        />
      ))}
      {chosen && (
        <g style={{ '--tint': ARCHETYPE_TINT[chosen.node.archetype] }}>
          <path class="map-edge map-edge--under" d={curve(run.nodeId, selected)} />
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

/** A place on a ring where a name is not covered by any system, if there is one. */
export function freeSpot(layout: ChartLayout, d: number, text: string) {
  const { frame, aspect, nodes } = layout;
  const unit = Math.max(Math.min(frame.width / 1280, frame.height / 720), 0.7);
  const clear = TUNING.regionClear * unit;
  const half = (text.length * TUNING.regionLetter * unit) / 2;
  return TUNING.regionShifts
    .map((shift) => pointOn(frame, aspect, d, frame.halfWidth * shift))
    .find((spot) => {
      return !nodes.some((n) => {
        // The name follows its ring, so compare with the ring at the system's place.
        const ring = pointOn(frame, aspect, d, n.x - frame.coreX);
        return Math.abs(n.x - spot.x) < half + clear * 0.7 && Math.abs(n.y - ring.y) < clear;
      });
    });
}

/** The printed part of the chart: border, distance rings and region names. */
function Placemat({ map, run, layout }: { map: GalaxyMap; run: RunState; layout: ChartLayout }) {
  const { frame, aspect, reach } = layout;
  const { width, height, coreX, coreY } = frame;
  const rings = map.layers.flatMap((ids, k) => {
    const region = map.nodes[ids[0] ?? -1]?.region;
    const before = map.nodes[map.layers[k - 1]?.[0] ?? -1]?.region;
    const outer = reach[k - 1];
    if (!region || region === before || outer === undefined || k <= run.layer + 1) return [];
    // The border runs between two rows of systems, clear of both.
    const d = ((reach[k] ?? 0) + outer) / 2;
    return outer - (reach[k] ?? 0) > TUNING.ringRoom ? [{ region, d }] : [];
  });
  return (
    <svg
      class="map-placemat"
      data-scanned={hasScanner(run) ? '' : undefined}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
    >
      {rings.map(({ region, d }) => {
        const rx = aspect * d;
        const name = freeSpot(layout, d, REGION_NAMES[region]);
        const slope = !name
          ? 0
          : ((name.x - coreX) * d) / (rx * aspect * Math.max(name.y - coreY, 1));
        const tilt = (Math.atan(-slope) * 180) / Math.PI;
        return (
          <g key={region} style={{ '--region': regionColour(region) }}>
            <path
              class="map-ring"
              d={`M${(coreX - rx).toFixed(1)} ${coreY}A${rx.toFixed(1)} ${d.toFixed(1)} 0 0 0 ${(coreX + rx).toFixed(1)} ${coreY}`}
            />
            {name && rx > frame.halfWidth * TUNING.regionRoom && (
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

function Header({ run, title, simple }: { run: RunState; title: string; simple: boolean }) {
  const { next, done } = rungOf(run.w);
  return (
    <header class="map-header">
      <div class="map-title">
        <h1>{title}</h1>
        <p class="map-stars" role="img" aria-label={`Stars: ${starsOf(run)}`}>
          <Star />
          <b class="ui-num">{starsOf(run)}</b>
        </p>
      </div>
      <div class="map-speed">
        <div class="map-gauge" aria-hidden="true">
          <i style={{ clipPath: `inset(0 ${((1 - done) * 100).toFixed(1)}% 0 0)` }} />
        </div>
        <p>
          <span>
            <b class="ui-num">{lightSpeed(run.w)}</b> light speed
          </span>
          {next && <span class="map-rung">Next: {next}</span>}
        </p>
      </div>
      {!simple && <Strip run={run} />}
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
          <li
            key={kind}
            style={{ color: `var(--c-${kind})` }}
            title={`${RESOURCES[kind].name}: ${RESOURCES[kind].description}`}
            data-interactive=""
          >
            <Icon />
            <span class="ui-sr">{RESOURCES[kind].name}</span>
            <b class="ui-num">{Math.round(value * 10) / 10}</b>
          </li>
        );
      })}
    </ul>
  );
}
