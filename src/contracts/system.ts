import type { ArchetypeId, RegionId } from './galaxy';
import type { ResourceKind } from './run';

/**
 * SystemSpec: the complete, data-only description of one star system stage.
 * Produced by src/gen/systems, consumed by the Transit sim, the bots and the renderer.
 * Semantics of every field are defined in 03-transit-spec.md. Frame and units: see units.ts.
 */

export type BodyKind =
  | 'star'
  | 'brownDwarf'
  | 'whiteDwarf'
  | 'neutronStar'
  | 'blackHole'
  | 'planet'
  | 'moon'
  | 'asteroid'
  | 'station';

/** What happens when the ship touches the body's collision radius. */
export type CollideMode =
  | 'bounce' // reflect, lose hull and some speed
  | 'burn' // stars: reflect, lose more hull, heat set to full
  | 'horizon' // black holes: the run ends
  | 'none'; // stations and decorative bodies

/** Kepler orbit around the parent (or around the barycentre when parent = -1). */
export interface OrbitSpec {
  /** Semi-major axis, su. */
  a: number;
  /** Eccentricity, 0 <= e < 0.95. */
  e: number;
  /** Argument of periapsis, rad. */
  argPeri: number;
  /** Mean anomaly at t = 0, rad. */
  meanAnomaly0: number;
  /** Orbital period, seconds of system time. */
  period: number;
  /** +1 counter-clockwise, -1 clockwise. */
  dir: 1 | -1;
}

/** Tether ("gravity anchor") availability around a body. */
export interface AnchorSpec {
  /** The tether can be engaged while the ship is within this distance of the body centre (before ship upgrades). */
  ringRadius: number;
  /** It cannot be engaged closer than this. Always > body radius. */
  minRadius: number;
}

/** Heat builds while the ship is inside `radius`: rate per second = `rate` at the body surface, falling linearly to 0 at `radius`. */
export interface HeatZone {
  radius: number;
  rate: number;
}

/** Continuous resource collection while the ship is between inner and outer (distance from body centre). */
export interface ScoopBand {
  inner: number;
  outer: number;
  resource: ResourceKind;
  /** Units per second. */
  rate: number;
}

/**
 * Spin coupling (rotating black holes, pulsars): while tethered inside zoneRadius the ship's body-frame rapidity
 * changes by `rate` per second at the anchor minRadius, falling linearly to 0 at zoneRadius.
 * It is a gain when the tether rotates in the same sense as the spin, a loss when opposite.
 */
export interface SpinCoupling {
  zoneRadius: number;
  rate: number;
  sense: 1 | -1;
}

/** Inside iscoRadius a tether spirals inward: radius shrinks by `rate` su/s at the anchor minRadius, falling linearly to 0 at iscoRadius. */
export interface TetherDecay {
  iscoRadius: number;
  rate: number;
}

/** Radius pulsation (Cepheids, Miras): R(t) = radius * (1 + amplitude * sin(2 PI t / period + phase0)). */
export interface Pulsation {
  period: number;
  amplitude: number;
  phase0: number;
}

export interface BodySpec {
  /** Equal to the index in SystemSpec.bodies. Parents always come before children. */
  id: number;
  kind: BodyKind;
  name: string;
  /** Index of the parent body, or -1 for the system barycentre at the origin. */
  parent: number;
  /** null = sits exactly at the parent position (or at the origin). */
  orbit: OrbitSpec | null;
  /** Collision radius, su. */
  radius: number;
  /** Relative mass, for gravity wells and visuals only (Sun-like star = 1). */
  mass: number;
  collide: CollideMode;
  /** Hull pips lost on contact (bounce and burn). */
  damage: number;
  anchor: AnchorSpec | null;
  heat: HeatZone | null;
  scoop: ScoopBand | null;
  spin: SpinCoupling | null;
  decay: TetherDecay | null;
  pulsation: Pulsation | null;
  visual: BodyVisual;
}

/* ---------- visuals: data the renderer needs to draw a body (08-art-bible.md §4) ---------- */

export type PaletteId = 'crimson' | 'indigo' | 'emerald' | 'amber' | 'violet' | 'teal' | 'rose' | 'abyss';

export interface StarVisual {
  type: 'star';
  /** Effective temperature in kelvin (2,400 to 45,000). Drives colour via the blackbody LUT. */
  tempK: number;
  lumClass: 'dwarf' | 'giant' | 'supergiant' | 'whiteDwarf' | 'brownDwarf' | 'wolfRayet';
  /** 0..1 surface activity: granulation contrast, spots, prominences, flares. */
  activity: number;
  /** Corona and glow extent as a multiple of the radius. */
  coronaScale: number;
  seed: number;
}
export interface PlanetVisual {
  type: 'planet';
  class: 'rocky' | 'lava' | 'desert' | 'ocean' | 'terran' | 'ice' | 'gasGiant' | 'iceGiant';
  /** Three sRGB hex colours (dark, mid, light) the surface shader blends. */
  palette: [string, string, string];
  seed: number;
  /** 0..1 atmosphere rim strength. */
  atmosphere: number;
  /** Ring inner and outer radii as multiples of the planet's radius (for example 1.35 and 2.3). */
  rings: { inner: number; outer: number; tint: string } | null;
  /** Radians the spin axis leans away from the orbital-plane normal toward the plane (kept large so bands read top-down). */
  axisTilt: number;
  cityLights: boolean;
}
export interface NeutronStarVisual {
  type: 'neutronStar';
  beams: boolean;
  /** Half-angle of each beam cone, rad. */
  beamHalfAngle: number;
  magnetar: boolean;
  seed: number;
}
export interface BlackHoleVisual {
  type: 'blackHole';
  /** Event-horizon radius in su (equals the body's collision radius). */
  horizonRadius: number;
  /** Accretion disk inner and outer radii in su (absolute, not multiples). */
  disk: { inner: number; outer: number; tempK: number } | null;
  /** 0..1 dimensionless spin, for the look of the disk and the spin-zone swirl. */
  spin: number;
  jets: boolean;
  seed: number;
}
export interface AsteroidVisual {
  type: 'asteroid';
  seed: number;
  tint: string;
}
export interface StationVisual {
  type: 'station';
  style: 'diner' | 'kiosk' | 'beacon';
  seed: number;
}
export type BodyVisual =
  | StarVisual
  | PlanetVisual
  | NeutronStarVisual
  | BlackHoleVisual
  | AsteroidVisual
  | StationVisual;

/* ---------- force fields acting on the free-flying ship ---------- */

export type FieldSpec =
  /** Attractive well: dp/dt = -mu * r_hat / (r^2 + soft^2) inside maxRadius. */
  | { kind: 'gravity'; body: number; mu: number; soft: number; maxRadius: number }
  /** Radial outflow: dp/dt = +strength * (1 - r/radius) * r_hat inside radius. */
  | { kind: 'wind'; body: number; strength: number; radius: number }
  /** Drag in an annulus (inner may be 0): dp/dt = -k * p. */
  | { kind: 'drag'; body: number; inner: number; outer: number; k: number }
  /** Gravitational-wave ripples from a compact binary (stylised): radial push A * cos(2 (theta - omega t) + 2 PI r / wavelength). */
  | { kind: 'gwave'; body: number; amplitude: number; wavelength: number; omega: number; radius: number };

/* ---------- hazards ---------- */

export interface FlareEvent {
  /** System time the flare front leaves the stellar surface. A telegraph is shown for `warn` seconds before. */
  t0: number;
  warn: number;
  /** Central direction, rad from +x. */
  angle: number;
  halfWidth: number;
  /** Front speed, su/s. */
  speed: number;
  /** Maximum distance from the body centre. */
  range: number;
  /** Radial thickness of the damaging front, su. */
  thickness: number;
}
export interface BeltRock {
  /** Orbit radius around the belt's body, su. */
  r: number;
  angle0: number;
  /** Collision radius, su. */
  radius: number;
}

export type HazardSpec =
  /** Rotating beams (pulsars). `count` beams evenly spaced; beam i points at phase0 + angVel t + i 2PI/count. */
  | { kind: 'beam'; body: number; count: number; halfWidth: number; innerRadius: number; length: number; angVel: number; phase0: number; damage: number; stunSeconds: number }
  /** Stellar flares: expanding arc fronts. */
  | { kind: 'flare'; body: number; damage: number; events: FlareEvent[] }
  /** Asteroid belt: rocks on circular orbits, all with angular velocity angVelRef * (rRef / r)^1.5 * dir. */
  | { kind: 'belt'; body: number; rRef: number; angVelRef: number; dir: 1 | -1; damage: number; rocks: BeltRock[] }
  /** Expanding shell (supernova remnant, nova): front radius = speed * (t - t0), clamped to [0, maxRadius]. */
  | { kind: 'shell'; body: number; t0: number; speed: number; thickness: number; maxRadius: number; heat: number; kick: number }
  /** In-plane jet (artistic licence, see 06 §4): inside the wedge the ship gains rapidity along the jet axis and builds heat. */
  | { kind: 'jet'; body: number; angle: number; halfWidth: number; innerRadius: number; length: number; dwPerSecond: number; heatRate: number };

/* ---------- pickups ---------- */

export interface PickupSpec {
  /** Equal to the index in SystemSpec.pickups. */
  id: number;
  kind: ResourceKind;
  amount: number;
  /** Body the pickup orbits, or -1 for the system origin. */
  body: number;
  /** Position = bodyPos + r * (cos, sin)(angle0 + angVel * t). angVel = 0 for pickups fixed relative to the body. */
  r: number;
  angle0: number;
  angVel: number;
}

/* ---------- stage frame ---------- */

export interface EntryLane {
  /** Lateral offset of the entry point, su (x coordinate). The ship enters at (offset, -sqrt(R^2 - offset^2)) moving +y. */
  offset: number;
  label: 'port' | 'centre' | 'starboard';
}

/** Optional (v7, CCR SKY-1): the kind of place a system sits in, chosen by PG for the 2D and 3D skies. */
export type PlaceKind = 'nebula' | 'open' | 'plane' | 'cluster' | 'halo' | 'bulge' | 'darkCloud' | 'remnant';
/** What the sky of a system shows. The painted 2D sky and the 3D flight sky draw the same one. */
export interface SkyPlace {
  kind: PlaceKind;
  seed: number;
  palette: PaletteId;
  accent: PaletteId | null;
}

/** Painted backdrop behind the system (rendered once per stage). */
export interface BackdropSpec {
  /** Optional (v7, CCR SKY-1). Absent = 'nebula'. */
  kind?: PlaceKind;
  palette: PaletteId;
  /** Secondary palette blended in, or null. */
  accent: PaletteId | null;
  seed: number;
  /** 0..1 */
  nebulaDensity: number;
  /** 0..1, rises toward the galactic centre. */
  starDensity: number;
  features: Array<'dustLane' | 'galaxyBand' | 'distantCluster' | 'remnantWisps' | 'coreGlow'>;
}

/** Docking goal for outposts and the finale: be inside `radius` of `body` with relative speed below maxRelBeta for holdSeconds. */
export interface DockGoal {
  body: number;
  radius: number;
  maxRelBeta: number;
  holdSeconds: number;
}

export interface SystemSpec {
  version: number;
  nodeId: number;
  seed: number;
  archetype: ArchetypeId;
  region: RegionId;
  name: string;
  /** 0..1 difficulty tier. */
  tier: number;
  /** Radius of the stage disc, su. Crossing it ends the stage. */
  radius: number;
  bodies: BodySpec[];
  fields: FieldSpec[];
  hazards: HazardSpec[];
  pickups: PickupSpec[];
  /** Exactly three lanes: port, centre, starboard. */
  entryLanes: EntryLane[];
  /** Bearings of the onward map edges (rad from +y), shown as exit markers on the rim. Empty for the finale. */
  exitBearings: number[];
  dock: DockGoal | null;
  backdrop: BackdropSpec;
  /** Key into the codex content. */
  codexKey: string;
  /** Par rapidity gain this stage is built for. */
  dwPar: number;
  /** Optional (v7): the node's boostFactor, copied in by the system generator so the view can draw medal thresholds (medals.* x dwPar x boostFactor). Absent = 1. */
  boostFactor?: number;
}
