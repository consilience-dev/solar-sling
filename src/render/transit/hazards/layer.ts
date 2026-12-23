import { Color, Group, type IUniform, Vector2 } from 'three';
import type { BodyState, FlareEvent, HazardSpec, SystemSpec, TransitState } from '@/contracts';
import { clamp, lerp, TAU, wrapPi } from '@/core/dmath';
import { transit } from '@/sim';
import { roughStarColor } from '../../bodies/placeholder';
import { GAME_COLORS, PALETTES } from '../../core/palettes';
import type { RenderContext } from '../../core/types';
import { type Point, shipPosition } from '../interpolate';
import { LAYER_Z, type TransitLayer } from '../layers';
import { beamAngle, type FlareNow, flareAt, gwavePhase, rockAngle, shellFront } from './geometry';
import beamFrag from './glsl/beam.frag.glsl?raw';
import fieldFrag from './glsl/field.frag.glsl?raw';
import flareFrag from './glsl/flare.frag.glsl?raw';
import jetFrag from './glsl/jet.frag.glsl?raw';
import rockRingFrag from './glsl/rock-ring.frag.glsl?raw';
import shellFrag from './glsl/shell.frag.glsl?raw';
import zoneFrag from './glsl/zone.frag.glsl?raw';
import { RockField } from './rocks';
import { SectorBatch, type SectorOptions } from './sectors';

const { bodyState } = transit.transitSim;

const TUNING = {
  segments: { wedge: 48, ring: 192, rock: 24 },
  pad: { beam: 9, flare: 6, shell: 8, jet: 8, zone: 2, field: 2, rock: 1 },
  /** Seconds ahead for which the next sweep of a beam is shown. */
  beamLead: 0.5,
  /** Glowing gas behind a flare front, su. */
  flareWake: 70,
  /** Seconds a spent flare or shell takes to disappear. It is harmless by then. */
  burnOut: 0.7,
  shellWake: 45,
  dust: {
    drag: 0.95,
    beltHaze: 0.7,
    beltMargin: 14,
    swirl: -1,
    /** Linear. Mixed into the region palette, so dust stays warm everywhere. */
    dark: [0.16, 0.06, 0.04] as const,
    light: [0.95, 0.42, 0.16] as const,
  },
  /** World z of the zones around bodies. Between the fields and the bodies. */
  zoneZ: -40,
  beltLight: 6000,
};

const Zone = { Heat: 0, Spin: 1, Decay: 2 } as const;
const Field = { Wind: 0, Dust: 1, Gravity: 2, Wave: 3 } as const;
const Flare = { Warn: 0, Front: 1 } as const;
const Beam = { Now: 0, Next: 1 } as const;

type Batches = Record<
  'beam' | 'flare' | 'shell' | 'jet' | 'zone' | 'field' | 'rock',
  SectorBatch | null
>;

/** How many slices each batch can need at once. Kinds the system does not have cost nothing. */
export function countSlices(spec: SystemSpec): Record<keyof Batches, number> {
  const n = { beam: 0, flare: 0, shell: 0, jet: 0, zone: 0, field: spec.fields.length, rock: 0 };
  for (const h of spec.hazards) {
    if (h.kind === 'beam') n.beam += 2 * h.count;
    else if (h.kind === 'flare') n.flare += h.events.length;
    else if (h.kind === 'belt') {
      n.rock += h.rocks.length;
      n.field += 1;
    } else n[h.kind] += 1;
  }
  for (const b of spec.bodies) n.zone += +!!b.heat + +!!b.spin + +!!b.decay;
  return n;
}

export class HazardLayer implements TransitLayer {
  readonly object = new Group();
  private readonly uSimTime: IUniform<number> = { value: 0 };
  private readonly uShip = { value: new Vector2() };
  private readonly uCalm: IUniform<number> = { value: 0 };
  private readonly batches: Batches;
  private readonly rocks: Array<RockField | null>;
  private readonly bodies: BodyState[];
  private readonly ship: Point = { x: 0, y: 0 };
  private readonly flareNow: FlareNow = { stage: 'idle', warned: 0, front: 0 };
  private readonly scratch: BodyState = { x: 0, y: 0, vx: 0, vy: 0, radius: 0 };

  constructor(
    private readonly spec: SystemSpec,
    private readonly ctx: RenderContext,
  ) {
    this.object.name = 'transit-hazards';
    this.bodies = spec.bodies.map(() => ({ x: 0, y: 0, vx: 0, vy: 0, radius: 0 }));
    const palette = PALETTES[spec.backdrop.palette];
    const uniforms: Record<string, IUniform> = {
      uSimTime: this.uSimTime,
      uShip: this.uShip,
      uCalm: this.uCalm,
      uHazard: { value: GAME_COLORS.hazard },
      uLoss: { value: GAME_COLORS.loss },
      uGain: { value: GAME_COLORS.gain },
      uDust: { value: palette[1]!.clone().lerp(new Color(...TUNING.dust.dark), 0.5) },
      uDustLight: { value: palette[3]!.clone().lerp(new Color(...TUNING.dust.light), 0.65) },
    };
    const count = countSlices(spec);
    const make = (
      name: keyof Batches,
      frag: string,
      z: number,
      segments: number,
      passes: SectorOptions['passes'] = ['world', 'overlay'],
    ): SectorBatch | null => {
      if (count[name] === 0) return null;
      const pad = TUNING.pad[name];
      const options = { frag, capacity: count[name], z, pad, segments, passes, uniforms };
      const batch = new SectorBatch(name, ctx, options);
      this.object.add(batch.object);
      return batch;
    };
    const { wedge, ring, rock } = TUNING.segments;
    this.batches = {
      field: make('field', fieldFrag, LAYER_Z.fields, ring),
      zone: make('zone', zoneFrag, TUNING.zoneZ, ring),
      shell: make('shell', shellFrag, LAYER_Z.hazards, ring),
      jet: make('jet', jetFrag, LAYER_Z.hazards, wedge),
      flare: make('flare', flareFrag, LAYER_Z.hazards, wedge),
      beam: make('beam', beamFrag, LAYER_Z.hazards, wedge),
      rock: make('rock', rockRingFrag, LAYER_Z.bodies, rock, ['overlay']),
    };
    let firstRock = 0;
    this.rocks = spec.hazards.map((h) => {
      if (h.kind !== 'belt') return null;
      const field = new RockField(h, firstRock, this.lightAt(h.body), ctx, this.uSimTime);
      field.object.position.z = LAYER_Z.bodies;
      this.object.add(field.object);
      firstRock += h.rocks.length;
      return field;
    });
  }

  private lightAt(body: number): Color {
    const visual = this.spec.bodies[body]?.visual;
    return roughStarColor(visual?.type === 'star' ? visual.tempK : TUNING.beltLight);
  }

  private readonly bodyAt = (id: number, t: number, out: Point): Point => {
    bodyState(this.spec, id, t, this.scratch);
    out.x = this.scratch.x;
    out.y = this.scratch.y;
    return out;
  };

  update(prev: TransitState, curr: TransitState, frame: { alpha: number }): void {
    const { spec, bodies, batches } = this;
    const t = lerp(prev.t, curr.t, frame.alpha);
    this.uSimTime.value = t;
    this.uCalm.value = this.ctx.quality.reducedFlashing ? 1 : 0;
    shipPosition(prev, curr, frame.alpha, this.bodyAt, this.ship);
    this.uShip.value.set(this.ship.x, this.ship.y);
    for (let i = 0; i < bodies.length; i++) bodyState(spec, i, t, bodies[i]!);

    for (const key in batches) batches[key as keyof Batches]?.begin();
    this.drawFields(t);
    this.drawZones();
    let firstRock = 0;
    for (let i = 0; i < spec.hazards.length; i++) {
      const h = spec.hazards[i]!;
      const at = bodies[h.body]!;
      switch (h.kind) {
        case 'beam':
          this.drawBeams(h, at, t);
          break;
        case 'flare':
          for (let k = 0; k < h.events.length; k++) this.drawFlare(h.events[k]!, k, at, t);
          break;
        case 'shell':
          this.drawShell(h, at, t);
          break;
        case 'jet':
          batches.jet?.push(at.x, at.y, h.innerRadius, h.length, h.angle, h.halfWidth, 0, i * 3.7);
          break;
        case 'belt':
          this.rocks[i]!.update(at.x, at.y, curr.rockGone);
          this.drawRockEdges(h, firstRock, curr.rockGone, at, t);
          firstRock += h.rocks.length;
          break;
      }
    }
    for (const key in batches) batches[key as keyof Batches]?.end();
  }

  private drawFields(t: number): void {
    const { field } = this.batches;
    if (!field) return;
    const { drag, beltHaze, beltMargin, swirl } = TUNING.dust;
    for (const f of this.spec.fields) {
      const { x, y } = this.bodies[f.body]!;
      const seed = f.body * 5.3 + 1;
      if (f.kind === 'wind') field.push(x, y, 0, f.radius, 0, Math.PI, Field.Wind, seed);
      else if (f.kind === 'drag')
        field.push(x, y, f.inner, f.outer, 0, Math.PI, Field.Dust, seed, drag, swirl);
      else if (f.kind === 'gravity')
        field.push(x, y, 0, f.maxRadius, 0, Math.PI, Field.Gravity, seed, f.soft);
      else {
        const phase = wrapPi(gwavePhase(f, 0, 0, t));
        field.push(x, y, 0, f.radius, 0, Math.PI, Field.Wave, seed, phase, f.wavelength);
      }
    }
    for (const h of this.spec.hazards) {
      if (h.kind !== 'belt') continue;
      let inner = Number.POSITIVE_INFINITY;
      let outer = 0;
      for (const rock of h.rocks) {
        inner = Math.min(inner, rock.r);
        outer = Math.max(outer, rock.r);
      }
      const { x, y } = this.bodies[h.body]!;
      const from = Math.max(0, inner - beltMargin);
      const to = outer + beltMargin;
      field.push(x, y, from, to, 0, Math.PI, Field.Dust, 8.1, beltHaze, h.dir * swirl, 1);
    }
  }

  private drawZones(): void {
    const { zone } = this.batches;
    if (!zone) return;
    for (const b of this.spec.bodies) {
      const { x, y, radius } = this.bodies[b.id]!;
      const min = b.anchor?.minRadius ?? radius;
      const turn = b.spin?.sense ?? 1;
      const half = Math.PI;
      if (b.heat)
        zone.push(x, y, radius, b.heat.radius, 0, half, Zone.Heat, b.id, radius, b.heat.rate);
      if (b.spin)
        zone.push(x, y, min, b.spin.zoneRadius, 0, half, Zone.Spin, b.id, min, b.spin.sense);
      if (b.decay)
        zone.push(x, y, radius, b.decay.iscoRadius, 0, half, Zone.Decay, b.id, min, turn);
    }
  }

  private drawBeams(h: Extract<HazardSpec, { kind: 'beam' }>, at: BodyState, t: number): void {
    const { beam } = this.batches;
    const lead = Math.min(Math.abs(h.angVel) * TUNING.beamLead, TAU / h.count - 2 * h.halfWidth);
    const sense = Math.sign(h.angVel);
    for (let i = 0; i < h.count; i++) {
      const angle = beamAngle(h, i, t);
      const { innerRadius: inner, length, halfWidth } = h;
      if (lead > 0) {
        // From the beam's leading edge to where that edge will be.
        const mid = angle + sense * (halfWidth + lead / 2);
        beam?.push(at.x, at.y, inner, length, mid, lead / 2, Beam.Next, i, 1 / length, sense);
      }
      beam?.push(at.x, at.y, inner, length, angle, halfWidth, Beam.Now, i * 9.1, 1 / length);
    }
  }

  private drawFlare(e: FlareEvent, seed: number, at: BodyState, t: number): void {
    const { flare } = this.batches;
    const now = flareAt(e, at.radius, t, this.flareNow);
    const { angle, halfWidth: half, range } = e;
    if (now.stage === 'warn') {
      const r = at.radius;
      flare?.push(at.x, at.y, r, range, angle, half, Flare.Warn, seed, now.warned, r, range);
    } else if (now.stage !== 'idle') {
      const fade = clamp(1 - (now.front - range) / (e.speed * TUNING.burnOut), 0, 1);
      if (fade <= 0) return;
      const inner = Math.max(at.radius, now.front - TUNING.flareWake);
      const outer = Math.max(range, now.front + e.thickness / 2);
      const { front } = now;
      const { x, y, radius } = at;
      // biome-ignore format: one argument group per meaning
      flare?.push(x, y, inner, outer, angle, half, Flare.Front, seed * 7.7, front, e.thickness, range, fade, radius);
    }
  }

  private drawShell(h: Extract<HazardSpec, { kind: 'shell' }>, at: BodyState, t: number): void {
    const front = shellFront(h, t);
    const fade = clamp(1 - (front - h.maxRadius) / (h.speed * TUNING.burnOut), 0, 1);
    if (front <= 0 || fade <= 0) return;
    const inner = Math.max(0, front - TUNING.shellWake);
    const outer = front + h.thickness / 2;
    const { shell } = this.batches;
    shell?.push(at.x, at.y, inner, outer, 0, Math.PI, 0, 3.1, front, h.thickness, fade);
  }

  private drawRockEdges(
    h: Extract<HazardSpec, { kind: 'belt' }>,
    firstRock: number,
    gone: Uint8Array,
    at: BodyState,
    t: number,
  ): void {
    for (let i = 0; i < h.rocks.length; i++) {
      if (gone[firstRock + i] === 1) continue;
      const { r, radius } = h.rocks[i]!;
      const a = rockAngle(h, i, t);
      const x = at.x + r * Math.cos(a);
      const y = at.y + r * Math.sin(a);
      this.batches.rock?.push(x, y, radius, radius, 0, Math.PI, 0, 0);
    }
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const key in this.batches) this.batches[key as keyof Batches]?.dispose();
    for (const r of this.rocks) r?.dispose();
  }
}
