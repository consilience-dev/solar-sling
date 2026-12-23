import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Object3D,
  type PerspectiveCamera,
  Points,
  PointsMaterial,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three';
import type {
  BodyState,
  CruiseState,
  ReleasePreview,
  ResourceKind,
  TransitSimApi,
  TransitState,
} from '@/contracts';
import { SHIP_RADIUS_CU, SHIP_RADIUS_SU, ShipMode } from '@/contracts';
import { toOverlay } from '@/render/core/overlay';
import type { CruiseLayerFactory } from '@/render/cruise/layers';
import { type CruisePose, createPose, hazardAt, interpolatePose } from '@/render/cruise/pose';
import { apparentSphere } from '@/render/cruise/rogues';
import type { TransitLayerFactory } from '@/render/transit/layers';
import type { Spot, Subject } from '@/ui/tutorial/model';
import type { Candidate, TagWord } from './tags';

const TUNING = {
  /** How large a pickup is on the screen, in world units, for the word beside it. */
  pickupSu: 3,
  pickupCu: 6,
  /** Things further ahead than this are too small to name, in cruise units. */
  farCu: 1500,
  farPickupCu: 700,
  /** Letting go now is good from this share of the best release on, and only when there is something to win. */
  goodShare: 0.8,
  minGain: 0.02,
  /** Smallest circle around a thing that is pointed at, as a share of the screen height. */
  minSpot: 0.035,
  /** The drawn saucer with the light around it, and a world with its glow, in radii of what can be hit. */
  shipGlow: 3.5,
  worldGlow: 1.6,
  /** A ship this close to the ring of a world, in ring radii, is lit together with it. */
  nearRing: 1.1,
  /**
   * How far the release arrow and its number reach from the ship, and the room around the number, in pixels
   * of a picture `lines` high. The arrow does not shrink below `minScale`. Follows `marks.ts`.
   */
  arrow: { reach: 210, room: 64, lines: 1080, minScale: 0.62 },
};

const PICKUP_WORD: Record<ResourceKind, TagWord> = {
  boost: 'BOOST',
  hull: 'REPAIR',
  fuel: 'FUEL',
  scrap: 'SCRAP',
  snacks: 'SNACKS',
  exotic: 'EXOTIC',
};

/** What the lessons see of the picture: where on the screen each thing is. */
export interface WorldReader {
  /** The thing a stop points at now, or null. */
  readonly subject: Subject | null;
  /** Called while a frame is drawn, with everything in it that could carry a word. */
  see(candidates: readonly Candidate[], spot: Spot | null): void;
  /** Where the ship is in the picture. Null when it is not in it, or when the stage has ended. */
  follow(ship: Spot | null): void;
}

/** The smallest circle around both. `r` is a share of the height, so widths are compared by `aspect`. */
export function around(a: Spot, b: Spot, aspect: number): Spot {
  const dx = (b.x - a.x) * aspect;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d + b.r <= a.r) return a;
  if (d + a.r <= b.r) return b;
  const r = (d + a.r + b.r) / 2;
  const share = (r - a.r) / d;
  return { x: a.x + (b.x - a.x) * share, y: a.y + dy * share, r };
}

const size = new Vector2();
const v = new Vector3();
const seen = new Vector3();

/** Slingshot stage. The camera is only known while the stage is drawn, so the work is done then. */
export function transitWorld(sim: TransitSimApi, reader: WorldReader): TransitLayerFactory {
  return () => {
    const geometry = new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(new Float32Array(3), 3),
    );
    const material = new PointsMaterial({ colorWrite: false, depthTest: false, depthWrite: false });
    const object = toOverlay(new Points(geometry, material));
    object.frustumCulled = false;
    let state: { prev: TransitState; curr: TransitState; alpha: number } | null = null;
    const body: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };
    const at = new Float64Array(2);
    const preview: ReleasePreview = { w: 0, dw: 0, bearing: 0, wBest: 0, bearingBest: 0 };

    const read = (renderer: WebGLRenderer, camera: Camera) => {
      if (!state) return;
      const { prev, curr, alpha } = state;
      const { width, height } = renderer.getSize(size);
      const aspect = width / height;
      const t = prev.t + (curr.t - prev.t) * alpha;
      const ship = {
        x: prev.x + (curr.x - prev.x) * alpha,
        y: prev.y + (curr.y - prev.y) * alpha,
      };
      const spotOf = (x: number, y: number, radius: number): Spot => {
        v.set(x, y, 0).project(camera);
        const spot = { x: (v.x + 1) / 2, y: (1 - v.y) / 2, r: 0 };
        v.set(x, y + radius, 0).project(camera);
        spot.r = Math.abs((1 - v.y) / 2 - spot.y);
        return spot;
      };
      const shipSpot = () => spotOf(ship.x, ship.y, SHIP_RADIUS_SU);
      const shipGlow = () => spotOf(ship.x, ship.y, SHIP_RADIUS_SU * TUNING.shipGlow);
      const far = (x: number, y: number) => Math.hypot(x - ship.x, y - ship.y);
      const candidates: Candidate[] = [];
      const isTied = curr.mode === ShipMode.Tethered;

      const pickupSpot = (id: number) => {
        sim.pickupPos(curr.spec, id, t, at);
        return spotOf(at[0]!, at[1]!, TUNING.pickupSu);
      };
      curr.spec.pickups.forEach(({ id, kind }) => {
        if (curr.pickupTaken[id]) return;
        const spot = pickupSpot(id);
        const distance = far(at[0]!, at[1]!);
        candidates.push({
          ...spot,
          id: `pickup${id}`,
          word: PICKUP_WORD[kind],
          tone: 'good',
          distance,
        });
      });
      let near: Candidate | null = null;
      for (const b of curr.spec.bodies) {
        sim.bodyState(curr.spec, b.id, t, body);
        const distance = far(body.x, body.y);
        if (b.heat)
          candidates.push({
            ...spotOf(body.x, body.y, b.radius),
            id: `hot${b.id}`,
            word: 'HOT',
            tone: 'bad',
            distance: distance - b.heat.radius,
          });
        const reach = b.anchor ? b.anchor.ringRadius * curr.stats.anchorRingMul : 0;
        if (!isTied && distance < reach && distance < (near?.distance ?? Number.POSITIVE_INFINITY))
          near = {
            ...spotOf(body.x, body.y, b.radius),
            id: `hold${b.id}`,
            word: 'HOLD',
            tone: 'neutral',
            distance,
            isCue: true,
          };
      }
      if (near) candidates.push({ ...near, distance: 0 });
      if (isTied && sim.releasePreview(curr, preview)) {
        const best = preview.wBest - curr.tWIn;
        if (preview.dw >= TUNING.minGain && preview.dw >= TUNING.goodShare * best)
          candidates.push({
            ...shipSpot(),
            id: `go${curr.tBody}`,
            word: 'LET GO',
            tone: 'good',
            distance: 0,
            isCue: true,
          });
      }
      for (const [h, hazard] of curr.spec.hazards.entries()) {
        if (hazard.kind !== 'belt') continue;
        sim.bodyState(curr.spec, hazard.body, t, body);
        hazard.rocks.forEach((rock, i) => {
          const ratio = hazard.rRef / rock.r;
          const angle = rock.angle0 + hazard.dir * hazard.angVelRef * ratio * Math.sqrt(ratio) * t;
          const x = body.x + rock.r * Math.cos(angle);
          const y = body.y + rock.r * Math.sin(angle);
          candidates.push({
            ...spotOf(x, y, rock.radius),
            id: `rock${h}.${i}`,
            word: 'ROCK',
            tone: 'bad',
            distance: far(x, y),
          });
        });
      }

      /** Everything that says why now: the ship, its world, the arrow and what letting go would win. */
      const releaseSpot = () => {
        sim.bodyState(curr.spec, curr.tBody, t, body);
        const all = around(
          shipGlow(),
          spotOf(body.x, body.y, body.radius * TUNING.worldGlow),
          aspect,
        );
        if (!sim.releasePreview(curr, preview)) return all;
        const { reach, room, lines, minScale } = TUNING.arrow;
        const px = Math.max(1 / lines, minScale / height);
        const at = shipSpot();
        const tip = {
          x: at.x + (Math.sin(preview.bearing) * reach * px) / aspect,
          y: at.y - Math.cos(preview.bearing) * reach * px,
          r: room * px,
        };
        return around(all, tip, aspect);
      };

      const { subject } = reader;
      let spot: Spot | null = null;
      if (subject?.kind === 'ship') spot = shipSpot();
      else if (subject?.kind === 'release') spot = releaseSpot();
      else if (subject?.kind === 'pickup' && curr.spec.pickups[subject.id])
        spot = pickupSpot(subject.id);
      else if (subject?.kind === 'body') {
        const target = curr.spec.bodies[subject.id];
        if (target) {
          sim.bodyState(curr.spec, subject.id, t, body);
          const reach = target.anchor
            ? target.anchor.ringRadius * curr.stats.anchorRingMul
            : target.radius;
          spot = spotOf(body.x, body.y, reach);
          // The one that does the grabbing belongs in the picture.
          if (far(body.x, body.y) <= reach * TUNING.nearRing)
            spot = around(spot, shipGlow(), aspect);
        }
      }
      reader.follow(shipSpot());
      reader.see(candidates, spot && { ...spot, r: Math.max(spot.r, TUNING.minSpot) });
    };
    object.onBeforeRender = (renderer, _scene, camera) => read(renderer, camera);

    return {
      object,
      update(prev, curr, frame) {
        state = { prev, curr, alpha: frame.alpha };
      },
      dispose() {
        state = null;
        reader.follow(null);
        geometry.dispose();
        material.dispose();
      },
    };
  };
}

/** Flight between the stars. */
export function cruiseWorld(reader: WorldReader): CruiseLayerFactory {
  return (leg, _ctx, camera) => {
    const pose = createPose();
    const forward = new Vector3();
    return {
      object: new Object3D(),
      update(prev, curr, frame) {
        interpolatePose(prev, curr, frame.alpha, pose);
        camera.getWorldDirection(forward);
        const candidates = flightCandidates(curr, pose, camera, forward);
        const { subject } = reader;
        const ship = spotIn(camera, forward, v.copy(pose.position), SHIP_RADIUS_CU);
        reader.follow(ship);
        let spot: Spot | null = null;
        if (subject?.kind === 'ship') spot = ship;
        else if (subject?.kind === 'gate') spot = gateSpot(curr, camera, forward);
        else if (subject?.kind === 'pickup') {
          const p = leg.pickups[subject.id];
          if (p) spot = spotIn(camera, forward, v.set(p.x, p.y, -p.z), TUNING.pickupCu);
        } else if (subject?.kind === 'hazard' && leg.hazards[subject.index])
          spot = hazardSpot(curr, subject.index, pose, camera, forward);
        reader.see(candidates, spot && { ...spot, r: Math.max(spot.r, TUNING.minSpot) });
      },
      dispose() {
        reader.follow(null);
      },
    };
  };
}

/** Null for anything behind the camera. */
function spotIn(
  camera: PerspectiveCamera,
  forward: Vector3,
  at: Vector3,
  radius: number,
): Spot | null {
  const depth = seen.subVectors(at, camera.position).dot(forward);
  if (depth <= radius) return null;
  const half = Math.tan((camera.fov * Math.PI) / 360) * depth;
  at.project(camera);
  return { x: (at.x + 1) / 2, y: (1 - at.y) / 2, r: radius / (2 * half) };
}

/** Worlds and clouds are seen where their light comes from. Rocks and rings are drawn where they are. */
function hazardSpot(
  s: CruiseState,
  index: number,
  pose: CruisePose,
  camera: PerspectiveCamera,
  forward: Vector3,
): Spot | null {
  const h = s.leg.hazards[index]!;
  hazardAt(h, pose.t, v);
  v.z = -v.z;
  if (h.kind === 'debris') return spotIn(camera, forward, v, h.radius);
  const scale = apparentSphere(v.clone(), camera.position, pose.heading, pose.beta, v);
  return spotIn(camera, forward, v, h.radius * scale);
}

/** The next ring of the chosen destination. */
function gateSpot(s: CruiseState, camera: PerspectiveCamera, forward: Vector3): Spot | null {
  let first = 0;
  for (const d of s.leg.destinations) {
    const count = d.rings.length / 3;
    if (d.nodeId === s.targetNode) {
      for (let i = 0; i < count; i++) {
        if (s.ringState[first + i] !== 0) continue;
        v.set(d.rings[3 * i]!, d.rings[3 * i + 1]!, -d.rings[3 * i + 2]!);
        const isLast = i === count - 1;
        const radius = (isLast ? s.leg.lastRingRadius : undefined) ?? s.leg.ringRadius;
        return spotIn(camera, forward, v, radius);
      }
    }
    first += count;
  }
  return null;
}

const HAZARD_WORD = {
  debris: 'ROCK',
  rogue: 'PLANET',
  dust: 'DUST',
  darkCloud: 'SLOW',
} as const satisfies Record<string, TagWord>;

function flightCandidates(
  s: CruiseState,
  pose: CruisePose,
  camera: PerspectiveCamera,
  forward: Vector3,
): Candidate[] {
  const candidates: Candidate[] = [];
  const add = (spot: Spot | null, rest: Omit<Candidate, keyof Spot>) => {
    if (spot) candidates.push({ ...spot, ...rest });
  };
  s.leg.pickups.forEach((p, i) => {
    const ahead = p.z - s.z;
    if (s.pickupTaken[i] || ahead <= 0 || ahead > TUNING.farPickupCu) return;
    add(spotIn(camera, forward, v.set(p.x, p.y, -p.z), TUNING.pickupCu), {
      id: `pickup${i}`,
      word: PICKUP_WORD[p.kind],
      tone: 'good',
      distance: ahead,
    });
  });
  s.leg.hazards.forEach((h, i) => {
    const ahead = h.z - s.z;
    if (s.hazardFlag[i] || ahead <= 0 || ahead > TUNING.farCu) return;
    add(hazardSpot(s, i, pose, camera, forward), {
      id: `hazard${i}`,
      word: HAZARD_WORD[h.kind],
      tone: 'bad',
      distance: ahead,
    });
  });
  const gate = gateSpot(s, camera, forward);
  const passed = s.ringState.reduce((n, state) => n + Number(state !== 0), 0);
  add(gate, { id: `gate${passed}`, word: 'GATE', tone: 'neutral', distance: 0 });
  return candidates;
}
