import { Color, Group, type Mesh, RingGeometry, SphereGeometry, Vector3 } from 'three';
import type { BodySpec, PlanetVisual } from '@/contracts';
import type { light } from '@/sim';
import { createPlanetView } from '../bodies/planet';
import type { BodyView, BodyViewFrame, LightInfo, RenderContext } from '../core/types';

type YardBody = light.YardBody;
type Look = Pick<PlanetVisual, 'class' | 'palette' | 'atmosphere' | 'seed'>;

const TUNING = {
  /** Finer than on the map of a system. The ship passes within a radius, and light speed stretches what is behind it. */
  sphere: [256, 160] as const,
  ring: [512, 40] as const,
  /** Far enough for its light to come in level, cu. */
  sunAway: 1e6,
};

const LOOKS: Readonly<Record<string, Look>> = {
  giant: {
    ...{ class: 'gasGiant', atmosphere: 0.6, seed: 21 },
    palette: ['#5a2a1c', '#d0884c', '#fff0d0'],
  },
  ice: {
    ...{ class: 'ice', atmosphere: 0.2, seed: 4 },
    palette: ['#24489c', '#7cc4f0', '#f2fcff'],
  },
  sea: {
    ...{ class: 'ocean', atmosphere: 0.8, seed: 9 },
    palette: ['#0b2a5e', '#14a3b8', '#c8ffe6'],
  },
  haze: {
    ...{ class: 'desert', atmosphere: 0.6, seed: 12 },
    palette: ['#5a3218', '#d99a3a', '#fff0b0'],
  },
  fire: {
    ...{ class: 'lava', atmosphere: 0.45, seed: 6 },
    palette: ['#2a0f2b', '#ff4a1c', '#ffc04a'],
  },
};
const RING_TINT = '#ffd9a8';
const POLE = new Vector3(0, 0, 1);

/** The planet, its rings and its moons, at their true sizes and places. */
export class YardBodies {
  readonly object = new Group();
  private readonly views: BodyView[] = [];
  private readonly own: (SphereGeometry | RingGeometry)[] = [];
  private readonly lights: LightInfo[];

  constructor(
    ctx: RenderContext,
    private readonly bodies: readonly YardBody[],
    sun: light.Yard['sun'],
  ) {
    const [x, y, z] = sun;
    const position = new Vector3(x, y, -z).multiplyScalar(TUNING.sunAway);
    this.lights = [{ position, color: new Color(1, 0.95, 0.86), intensity: 1, radius: 1 }];
    for (const body of bodies) this.add(ctx, body);
  }

  private add(ctx: RenderContext, body: YardBody): void {
    const { id, name, radius, look, rings } = body;
    const visual: PlanetVisual = {
      ...{ type: 'planet', axisTilt: 0, cityLights: false, ...LOOKS[look]! },
      rings: rings ? { inner: rings.inner, outer: rings.outer, tint: RING_TINT } : null,
    };
    const spec = { id: this.bodies.indexOf(body), name: id, radius } as BodySpec;
    const view = createPlanetView(spec, visual, ctx);
    view.object.name = name;
    view.object.position.set(body.x, body.y, -body.z);
    const [x, y, z] = rings?.axis ?? [0, 1, 0];
    // Its pole is along its own z.
    view.object.quaternion.setFromUnitVectors(POLE, new Vector3(x, y, -z).normalize());
    this.refine(view, 'surface', new SphereGeometry(1, ...TUNING.sphere).rotateX(Math.PI / 2));
    if (rings)
      this.refine(view, 'rings', new RingGeometry(rings.inner, rings.outer, ...TUNING.ring));
    this.views.push(view);
    this.object.add(view.object);
  }

  private refine(view: BodyView, name: string, geometry: SphereGeometry | RingGeometry): void {
    const mesh = view.object.getObjectByName(name) as Mesh;
    mesh.geometry.dispose();
    mesh.geometry = geometry;
    this.own.push(geometry);
  }

  update(frame: Pick<BodyViewFrame, 'time' | 'dt' | 'camera'>): void {
    this.views.forEach((view, i) => {
      view.update({ ...frame, lights: this.lights, modeBlend: 1 }, this.bodies[i]!.radius);
    });
  }

  dispose(): void {
    for (const view of this.views) view.dispose();
    for (const geometry of this.own) geometry.dispose();
    this.object.removeFromParent();
  }
}
