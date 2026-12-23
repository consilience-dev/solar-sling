import type {
  CruiseState,
  GalaxyMap,
  GameMode,
  LegSpec,
  SystemSpec,
  TransitView,
} from '@/contracts';
import type { ContentSource } from './content';
import type { FlightView, Session } from './types';

const TUNING = {
  /** Frames to leave a new screen alone, so that its own opening is smooth. */
  settleFrames: 12,
  /** Layers of the sample map whose places are rehearsed behind the title. */
  sampleLayers: [0, 3],
  sampleSeed: 1,
  /** Share of a flight after which the system ahead is certain enough to be built again if the ship has turned away. */
  sureAfter: 0.6,
};

/** Screens on which a short pause goes unnoticed. */
const QUIET: ReadonlySet<GameMode> = new Set<GameMode>(['title', 'upgrade', 'map', 'ending']);

/** Makes every place of a run once and remembers it, so that it can be made before it is needed. */
export function rememberContent(source: ContentSource): ContentSource {
  let map: GalaxyMap | null = null;
  const systems = new Map<number, SystemSpec>();
  const legs = new Map<number, LegSpec>();
  const recall = <T>(of: GalaxyMap, known: Map<number, T>, id: number, make: () => T): T => {
    if (of !== map) {
      map = of;
      systems.clear();
      legs.clear();
    }
    let place = known.get(id);
    if (!place) {
      place = make();
      known.set(id, place);
    }
    return place;
  };
  return {
    map: (config, rules) => source.map(config, rules),
    system: (of, id) => recall(of, systems, id, () => source.system(of, id)),
    leg: (of, id) => recall(of, legs, id, () => source.leg(of, id)),
    beforeChoice: source.beforeChoice
      ? (of, run) => {
          const before = JSON.stringify(of);
          source.beforeChoice!(of, run);
          // The help may change what the next systems are, and with them the sky at the end of the flight.
          if (of !== map || JSON.stringify(of) === before) return;
          systems.clear();
          legs.clear();
        }
      : undefined,
  };
}

interface Loadable<P> {
  load(place: P): Promise<void>;
}

/** Loads a place, unless it is already in place and was never shown. `wasShown` says that it was. */
function once<P>(view: Loadable<P>) {
  let loaded: P | null = null;
  let loading: Promise<void> = Promise.resolve();
  return {
    load(place: P): Promise<void> {
      if (place !== loaded) {
        loaded = place;
        loading = view.load(place);
        loading.catch(() => {
          if (loaded === place) loaded = null;
        });
      }
      return loading;
    },
    wasShown() {
      loaded = null;
    },
  };
}

export function flightLoadedOnce(view: FlightView): FlightView {
  const { load, wasShown } = once<LegSpec>(view);
  return {
    load,
    update(...args) {
      wasShown();
      view.update(...args);
    },
    setTargetCam: (on) => view.setTargetCam?.(on),
    dispose: () => view.dispose(),
  };
}

export function systemLoadedOnce(view: TransitView): TransitView {
  const { load, wasShown } = once<SystemSpec>(view);
  return {
    load,
    update(...args) {
      wasShown();
      view.update(...args);
    },
    dispose: () => view.dispose(),
  };
}

/** The system a flight will end in, as far as one can tell now. */
export function likelyArrival(s: CruiseState): number {
  if (s.z < TUNING.sureAfter * s.leg.length) return s.targetNode;
  const offset = ({ x, y }: { x: number; y: number }) => Math.hypot(x - s.x, y - s.y);
  return s.leg.destinations.reduce((a, b) => (offset(b) < offset(a) ? b : a)).nodeId;
}

/** Draws places that nobody sees yet, so that the real ones start without a pause. */
export interface Rehearsals {
  flight(leg: LegSpec): void;
  system(spec: SystemSpec): void;
  /** The system that was loaded during the flight. Costs little, because it is there already. */
  loadedSystem(): void;
  /** One small job. Returns false when nothing is left to do. */
  step(): boolean;
  clear(): void;
}

interface AheadDeps {
  content: ContentSource;
  flight: FlightView;
  system: TransitView;
  /** The flight under way once its camera has settled, else null. The system left behind is on screen until then. */
  underway(): CruiseState | null;
  rehearsals: Rehearsals;
  /** Null on the title screen. */
  session(): Session | null;
  onError(error: unknown): void;
}

export interface Ahead {
  /** Call it every frame with the present mode. */
  step(mode: GameMode): void;
  /** True when the flight out of the present system can start at once. */
  isFlightReady(): boolean;
}

/** Prepares the next stages while the player looks at a menu. */
export function createAhead(deps: AheadDeps): Ahead {
  const { content, rehearsals } = deps;
  let mode: GameMode | null = null;
  let settling = 0;
  let jobs: (() => void)[] = [];
  /** Null until the title was first shown. A player in a hurry leaves some for the next menu. */
  let samples: (() => void)[] | null = null;
  let arrival: SystemSpec | null = null;
  let rehearsed: LegSpec | null = null;
  let ready: LegSpec | null = null;

  const makeSamples = () => {
    const sample = content.map({
      seed: TUNING.sampleSeed,
      difficulty: 'main',
      length: 'snack',
      reason: 'hungry',
      daily: null,
    });
    return TUNING.sampleLayers.flatMap((layer) => {
      const id = sample.layers[layer]?.[0];
      if (id === undefined || layer === sample.layers.length - 1) return [];
      return [
        () => rehearsals.flight(content.leg(sample, id)),
        () => rehearsals.system(content.system(sample, id)),
      ];
    });
  };

  const plan = (): (() => void)[] => {
    if (mode === 'title') {
      samples ??= makeSamples();
      return [];
    }
    const session = deps.session();
    if (!session || (mode !== 'upgrade' && mode !== 'map')) return [];
    const { map, run } = session;
    const routes = map.edges.filter((e) => e.from === run.nodeId);
    if (routes.length === 0) return [];
    const flight = () => {
      const leg = content.leg(map, run.nodeId);
      if (leg === rehearsed) return;
      rehearsed = leg;
      rehearsals.flight(leg);
    };
    const load = () => {
      const leg = content.leg(map, run.nodeId);
      const isReady = () => {
        ready = leg;
      };
      deps.flight.load(leg).then(isReady, () => {});
    };
    // Which systems come next, and what they offer, is only certain once the map is open.
    if (mode === 'upgrade') return [flight, load];
    return [
      flight,
      load,
      ...routes.map(
        ({ to }) =>
          () =>
            rehearsals.system(content.system(map, to)),
      ),
    ];
  };

  /** Builds the next system piece by piece during the flight. */
  const loadArrival = () => {
    const flight = deps.underway();
    const session = deps.session();
    if (!flight || flight.outcome || !session) return;
    const next = content.system(session.map, likelyArrival(flight));
    if (next !== arrival) {
      // What still waits to be drawn may be of the system that this one replaces.
      rehearsals.clear();
      arrival = next;
      const isThere = () => {
        if (arrival === next) rehearsals.loadedSystem();
      };
      deps.system.load(next).then(isThere, () => {});
    }
    rehearsals.step();
  };

  const step = (now: GameMode) => {
    try {
      if (now !== mode) {
        mode = now;
        settling = TUNING.settleFrames;
        arrival = null;
        jobs = QUIET.has(now) ? plan() : [];
        return;
      }
      if (now === 'cruise') loadArrival();
      if (!QUIET.has(now) || settling-- > 0) return;
      // One after the other, so that the real scene is loaded only when its shaders are ready.
      if (!rehearsals.step()) (jobs.shift() ?? samples?.shift())?.();
    } catch (error) {
      jobs = [];
      rehearsals.clear();
      deps.onError(error);
    }
  };

  return {
    step,
    isFlightReady() {
      const session = deps.session();
      return session !== null && ready === content.leg(session.map, session.run.nodeId);
    },
  };
}
