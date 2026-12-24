import { Color, GLSL3, IcosahedronGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { BodySpec, PlanetVisual } from '@/contracts';
import { createPlanetView } from '../bodies/planet';
import type { BodyView, LightInfo, RenderContext } from '../core/types';
import ballFrag from './glsl/ball.frag.glsl?raw';
import ballVert from './glsl/ball.vert.glsl?raw';
import type { Landmark } from './landmark';
import { bodyContext, type CourseBody } from './leaving';
import { Scars } from './scars';

/**
 * The big things that are no stars. A ship hits a ball, so each of them is one: a moon, a round station with lit
 * decks, and the burnt-out shell of such a station.
 */
const TUNING = {
  moon: {
    ...{ type: 'planet', class: 'rocky', palette: ['#2c2644', '#8d7c8c', '#e8d6bd'], seed: 5 },
    ...{ atmosphere: 0.12, rings: null, axisTilt: 0.4, cityLights: false },
  } satisfies PlanetVisual,
  /** Where its light comes from, in radii, as for the ship: from above on the left. */
  light: { at: [-40, 60, 50] as const, warm: [1, 0.88, 0.72] as const },
  /** The sky on its dark side, from the other way and faint: enough to show that it is a ball. */
  sky: { at: [40, -45, -35] as const, color: [0.42, 0.46, 0.95] as const, share: 0.2 },
  detail: 24,
  /** Plates from pole to pole and round the middle. */
  plates: [14, 28] as const,
  /** Where a slow noise from 0 to 1 is above this, a wreck is open to its burning inside. */
  torn: 0.54,
};

type Camera = Parameters<BodyView['update']>[0]['camera'];

export class LandmarkBody implements CourseBody {
  readonly object: BodyView['object'];
  private readonly moon: BodyView | null = null;
  private readonly ball: Mesh<IcosahedronGeometry, ShaderMaterial> | null = null;
  private readonly lights: LightInfo[];
  private readonly place: Vector3;
  private readonly move: ReturnType<typeof bodyContext>['move'];

  constructor(
    ctx: RenderContext,
    private readonly at: Landmark,
    seed: number,
    scars = new Scars(),
  ) {
    const { light, sky, detail, plates, torn } = TUNING;
    const place = new Vector3(at.x, at.y, -at.z);
    this.place = place;
    const own = bodyContext(ctx);
    this.move = own.move;
    const from = (way: readonly [number, number, number], color: Color, intensity: number) => ({
      position: new Vector3(...way).multiplyScalar(at.radius).add(place),
      ...{ color, intensity, radius: at.radius },
    });
    this.lights = [
      from(light.at, new Color(...light.warm), 1),
      from(sky.at, new Color(...sky.color), sky.share),
    ];
    if (at.kind === 'moon') {
      // As with the star: it stands where it is hit, however fast the stream is.
      const body = { id: at.rock, radius: at.radius } as BodySpec;
      this.moon = createPlanetView(body, { ...TUNING.moon, seed }, own.ctx);
      this.object = this.moon.object;
    } else {
      const isWreck = at.kind === 'wreck';
      this.ball = new Mesh(
        new IcosahedronGeometry(at.radius, detail),
        new ShaderMaterial({
          name: 'landmark-ball',
          glslVersion: GLSL3,
          vertexShader: ballVert,
          fragmentShader: ctx.glsl(ballFrag),
          uniforms: { uTime: ctx.shared.uTime, uSeed: { value: seed % 97 }, ...scars.uniforms },
          defines: {
            ...scars.defines,
            PLATES: `vec2(${plates.map((x) => x.toFixed(1)).join(', ')})`,
            TORN: torn.toFixed(3),
            ...(isWreck && { WRECK: '' }),
          },
        }),
      );
      this.object = this.ball;
    }
    this.object.position.copy(place);
  }

  /** A station and a wreck have no colours for a fast ship, so they only fall behind. */
  leave(back: Vector3 | null, beta = 0, beam = 1): void {
    this.object.position.copy(this.place);
    if (back) this.object.position.add(back);
    this.move(beta, beam);
  }

  update(camera: Camera, time: number, dt: number): void {
    this.moon?.update({ time, dt, lights: this.lights, camera, modeBlend: 1 }, this.at.radius);
  }

  dispose(): void {
    this.moon?.dispose();
    this.ball?.removeFromParent();
    this.ball?.geometry.dispose();
    this.ball?.material.dispose();
  }
}
