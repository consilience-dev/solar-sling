import { Group, Vector3 } from 'three';
import type { SkyPlace } from '@/contracts';
import { makeRng } from '@/core/prng';
import type { RenderContext } from '../../core/types';
import type { PlaceLook } from '../sky/place';
import { DeepBaker } from './baker';
import { DeepGalaxy, GalaxyMap } from './galaxy';
import { DeepNebula } from './nebula';
import { type Subjects, subjectsOf } from './subjects';

const TUNING = {
  /** How far the ship comes towards a cloud over a leg, of the distance to it, and to a galaxy. */
  nears: { nebula: 0.3, galaxy: 0.35 },
  seedSpread: 40,
} as const;

/** What stands at one end of a leg. */
class End {
  readonly nebula: DeepNebula | null;
  readonly galaxies: DeepGalaxy[];
  constructor(
    ctx: RenderContext,
    baker: DeepBaker,
    map: () => GalaxyMap,
    private readonly subjects: Subjects,
    private readonly isGoal: boolean,
    object: Group,
  ) {
    this.nebula = subjects.nebula && new DeepNebula(ctx, baker, subjects.nebula);
    this.galaxies = subjects.galaxies.map((look) => new DeepGalaxy(ctx, map(), look));
    for (const it of [this.nebula, ...this.galaxies]) if (it) object.add(it.object);
  }

  update(progress: number, time: number): void {
    const fade = this.isGoal ? progress : 1 - progress;
    // It is as placed where the ship meets it: at the start of the leg behind, at the end of the leg ahead.
    const come = this.isGoal ? progress - 1 : progress;
    const { nears } = TUNING;
    if (this.nebula) {
      this.nebula.eye.z = nears.nebula * come;
      this.nebula.update(time, fade);
    }
    this.galaxies.forEach((it, i) => {
      const { way, away } = this.subjects.galaxies[i]!;
      it.moved.copy(way).multiplyScalar(nears.galaxy * away * come);
      it.update(fade);
    });
  }

  dispose(): void {
    this.nebula?.dispose();
    for (const it of this.galaxies) it.dispose();
  }
}

/**
 * The far things of a leg that are too fine for the painted sky: a nebula, a whole galaxy, small ones.
 * Each is painted once, a tile for each frame, and then only looked up.
 */
export class DeepSky {
  readonly object = new Group();
  private readonly baker: DeepBaker;
  private map: GalaxyMap | null = null;
  private readonly start: End;
  private goal: End | null = null;
  private time = 0;

  constructor(
    private readonly ctx: RenderContext,
    private readonly seed: number,
    place: SkyPlace | undefined,
    look: PlaceLook,
  ) {
    this.object.name = 'deep-sky';
    this.baker = new DeepBaker(ctx);
    this.start = this.end(place, look, false);
  }

  private end(place: SkyPlace | undefined, look: PlaceLook, isGoal: boolean): End {
    const subjects = subjectsOf(place, look);
    const map = () => {
      const rng = makeRng(this.seed).fork('deep-galaxy');
      const s = TUNING.seedSpread;
      const at = new Vector3(rng.range(0, s), rng.range(0, s), rng.range(0, s));
      this.map ??= new GalaxyMap(this.ctx, this.baker, at, subjects.hasWhole);
      return this.map;
    };
    return new End(this.ctx, this.baker, map, subjects, isGoal, this.object);
  }

  /** What stands where the leg leads to. */
  headFor(place: SkyPlace, look: PlaceLook): void {
    this.goal?.dispose();
    this.goal = this.end(place, look, true);
  }

  private next() {
    return [this.start.nebula, this.map?.baking, this.goal?.nebula].find(
      (it) => it && !('done' in it ? it.done : it.isReady),
    );
  }

  /** Paints one more tile. False when all is there. */
  advance(): boolean {
    const next = this.next();
    next?.advance();
    return next !== undefined;
  }

  /** Paints what stands at the start of the leg, now. */
  finishStart(): void {
    while (this.start.nebula && !this.start.nebula.isReady) this.start.nebula.advance();
    while (this.map && !this.map.baking.done) this.map.baking.advance();
  }

  update(progress: number, dt: number): void {
    this.time += dt;
    this.start.update(progress, this.time);
    this.goal?.update(progress, this.time);
  }

  contextRestored(): void {
    this.baker.restart();
    this.map?.baking.restart();
    this.start.nebula?.restart();
    this.goal?.nebula?.restart();
  }

  dispose(): void {
    this.object.removeFromParent();
    this.start.dispose();
    this.goal?.dispose();
    this.map?.baking.dispose();
    this.baker.dispose();
  }
}
