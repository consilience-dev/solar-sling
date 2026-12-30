import { Color, type PerspectiveCamera, type Texture, Vector3, type Vector4 } from 'three';
import type { BodySpec, FrameInfo, StarVisual } from '@/contracts';
import type { ground, voyage } from '@/sim';
import { createStarView } from '../bodies/star';
import type { BodyView, RenderContext } from '../core/types';
import { dopplerOf, seenDirection } from '../crossing/boost';
import { Glare } from '../crossing/glare';
import { pointStar } from '../crossing/light';
import { blackbodyLinearRGB } from '../luts/blackbody';
import { World } from '../worlds/world';
import { AirSky, type AirUniforms, airUniforms, sunThrough } from './air';
import { type CloudKit, Clouds } from './clouds';
import { BALL_LOOKS, GROUND_LOOKS, type GroundLook } from './looks';
import { airLookOf, brightnessOf, type CloudLook, cloudLookOf, groundLookOf } from './made';
import { Relief } from './relief';
import { RINGS, Rings, toAxisOf } from './rings';
import { METRES } from './scale';
import { Terrain } from './terrain';
import { TreeShade } from './tree-shade';
import { TREES, Trees, treeShape } from './trees';

type Vec = voyage.Vec;

const TUNING = {
  /** Between these sizes on the screen, in pixels across, a body turns from a point of light into a disc. */
  disc: [1.2, 3.5] as const,
  /** Balls and stars are drawn no farther off than this, and smaller, so that they look the same. */
  far: 50_000,
  /** The light of a star on white ground, wherever the ship is: the eye adapts. */
  light: 2.7,
  /** The colour of a star's light is not taken as strong as it is, because eyes adapt to that too. */
  tint: 0.6,
  /** Ground is asked for when a body will look this wide within `ahead` seconds, rad. */
  wide: 0.004,
  ahead: 1.6,
  /** Where bodies come in the picture: after the sky and its stars, before the ship. Far ones first. */
  order: -700,
  each: 3,
  /** Nearer to a planet's middle than so many of its radii, its rings are seen through its air. */
  under: 1.02,
  /** The Sun's light at 1 au on a planet, for how bright planets are from afar. */
  au: 1.495978707e11,
  /** One of these looks: how round the edge of a star hides behind a mountain, as a share of its disc. */
  star: {
    ...{ type: 'star', lumClass: 'dwarf', coronaScale: 1.35, seed: 5 },
  } as const,
  /** A star's glare gives way to its disc between these sizes, as tangents of the half angle. */
  body: [0.004, 0.05] as const,
  shipShadow: 13,
  /** Planets glare less than a star of the same light: their light is spread over a disc. */
  point: 0.55,
};

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** What every body is told in a frame. */
export interface Sight {
  /** The ship from the star of its system, m, and how it moves. */
  at: Readonly<Vec>;
  v: Readonly<Vec>;
  /** How high the ground under the ship is over the nearest body's radius, m. */
  ground: number;
  camera: PerspectiveCamera;
  frame: FrameInfo;
  /** Of the way the ship moves, unit, and the factor of the shift dead ahead. */
  course: Vector3;
  boost: number;
  /** Angle of a pixel. */
  pixel: number;
}

const [way, rest, seen] = [new Vector3(), new Vector3(), new Vector3()];

/** The star of a system: a disc near by, a glare from afar. */
export class Star {
  readonly parts;
  private readonly view: BodyView;
  private readonly glare: Glare;
  /** Unit direction in which it is seen, and how much of the sky its light fills, 0 to 1. */
  readonly seen = new Vector3(0, 0, -1);
  shine = 0;

  constructor(
    ctx: RenderContext,
    readonly body: voyage.Body,
  ) {
    const shared = { ...ctx.shared, uRelBeta: { value: 0 }, uRelGamma: { value: 1 } };
    const tempK = body.tempK ?? 5772;
    const look = { ...TUNING.star, tempK, activity: tempK < 3500 ? 0.8 : 0.35 } as StarVisual;
    this.view = createStarView({ id: -1, radius: 1000 } as BodySpec, look, { ...ctx, shared });
    this.glare = new Glare(ctx, `glare-${body.id}`);
    this.glare.object.renderOrder = TUNING.order - 1;
    // Its rim is see-through, and would shine through a planet in front of it if it came later.
    this.view.object.traverse((o) => {
      o.renderOrder = TUNING.order - 2;
    });
    this.parts = [this.view.object, this.glare.object];
  }

  /** `through` is what the air leaves of its light, and `free` the share that nothing hides. */
  update(s: Sight, through: Color, free: number): void {
    const { body, view, glare } = this;
    const { at } = body;
    way.set(at[0] - s.at[0], at[1] - s.at[1], at[2] - s.at[2]);
    const away = way.length();
    rest.copy(way).divideScalar(away);
    const shift = dopplerOf(rest, s.course, s.boost);
    seenDirection(rest, s.course, s.boost, this.seen);
    const half = Math.tan(Math.asin(Math.min(0.999, body.radius / away)) / 2) / shift;
    const tangent = Math.tan(2 * Math.atan(half));
    const drawn = Math.min(TUNING.far, away / METRES);
    const radius = Math.sin(2 * Math.atan(half)) * drawn;
    view.object.position.copy(this.seen).multiplyScalar(drawn);
    view.object.scale.setScalar(radius / 1000);
    view.object.visible = tangent > TUNING.body[0] * 0.25;
    const { time, dt } = s.frame;
    if (view.object.visible)
      view.update({ time, dt, lights: [], camera: s.camera, modeBlend: 1 }, 1000);
    const light = pointStar(body.tempK ?? 5772, Math.PI * (body.radius / away) ** 2, shift);
    const isDisc = smooth(TUNING.body[0], TUNING.body[1], tangent);
    const color = light.color.map((c, k) => c * through.toArray()[k]!) as [number, number, number];
    const strength = Math.max(...through.toArray()) * free;
    this.shine = glare.update(this.seen, { suns: light.suns * strength, color }, 1 - 0.75 * isDisc);
  }

  dispose(): void {
    this.view.dispose();
    this.glare.dispose();
    for (const part of this.parts) part.removeFromParent();
  }
}

/** A planet or a moon: a point of light, and nearer by a ball, with ground and air if it has them. */
export class Planet {
  readonly parts;
  readonly terrain: Terrain | null = null;
  readonly trees: Trees | null = null;
  readonly air: AirUniforms;
  private readonly sky: AirSky | null = null;
  /** The light that the sky gets. Deep in gas it is less than what falls on the clouds above. */
  private readonly skyLight = new Color();
  private readonly clouds: Clouds | null = null;
  private readonly rings: Rings | null = null;
  private readonly cloudLook: CloudLook | null;
  private readonly hasAir: boolean;
  private readonly ball: World | null = null;
  private readonly glare: Glare;
  private readonly look: GroundLook | null;
  private readonly albedo: number;
  private readonly sun = new Vector3();
  private readonly fromStar: number;
  private readonly light: Color;
  private readonly tint: readonly [number, number, number];
  private readonly next: Vec = [0, 0, 0];
  private readonly ship: Vec = [0, 0, 0];
  /** m from the ship to its middle, and half the angle it fills. */
  away = Number.POSITIVE_INFINITY;
  half = 0;
  /** Off, its clouds are left out of the picture. */
  hasClouds = true;

  private readonly treeShade: TreeShade | null = null;
  private camera: PerspectiveCamera | null = null;

  constructor(
    private readonly ctx: RenderContext,
    readonly body: voyage.Body,
    star: voyage.Body,
    map: Texture | null,
    depth: { value: Vector4 },
    heights: readonly ground.HeightMap[] = [],
    forest: ground.ForestSpec | null = null,
    kit: CloudKit | null = null,
  ) {
    const { at, id, radius } = body;
    this.sun.set(-at[0], -at[1], -at[2]);
    this.fromStar = this.sun.length();
    this.sun.normalize();
    const { world } = body;
    this.look = GROUND_LOOKS[id] ?? (world && groundLookOf(world)) ?? null;
    const cloudLook = (world && cloudLookOf(world)) ?? null;
    this.cloudLook = cloudLook && {
      ...cloudLook,
      ...{ isFine: this.look?.isFine, isTall: this.look?.isTall },
    };
    const airLook = this.look?.air ?? (world?.gas ? airLookOf(world) : null);
    this.hasAir = airLook !== null;
    const ball = world ? undefined : BALL_LOOKS[id];
    const bright = this.cloudLook && world?.gas ? brightnessOf(this.cloudLook) : undefined;
    this.albedo = this.look?.albedo ?? bright ?? ball?.albedo ?? 0.3;
    const starK = star.tempK ?? 5772;
    const color = blackbodyLinearRGB(starK);
    const { tint, light } = TUNING;
    this.light = new Color(...color.map((c) => light * (1 + (c - 1) * tint)));
    this.tint = [this.light.r / light, this.light.g / light, this.light.b / light];
    this.air = airUniforms(airLook, radius, this.sun);
    this.air.uAirLight.value.copy(this.light);
    this.glare = new Glare(ctx, `glare-${id}`);
    this.parts = [this.glare.object as Glare['object'] | World['object']];
    const toAxis = toAxisOf(body.axis);
    if (RINGS[id]) {
      this.rings = new Rings(ctx, id, RINGS[id], this.air, starK, depth, toAxis);
      this.parts.push(this.rings.object as never);
    }
    if (this.cloudLook && kit) {
      const { air, cloudLook, hasAir } = this;
      this.clouds = new Clouds(
        kit,
        id,
        cloudLook,
        air,
        radius,
        starK,
        depth,
        hasAir,
        this.rings?.shade,
        toAxis,
      );
      this.parts.push(this.clouds.object as never, this.clouds.join as never);
    }
    if (this.look) {
      const relief = heights.length > 0 ? new Relief(heights, radius) : null;
      if (forest && this.look.isTall)
        this.treeShade = new TreeShade(treeShape(...TREES.cast), this.sun);
      this.terrain = new Terrain(ctx, body, this.look, this.air, map, starK, depth, {
        ...{
          relief,
          forest,
          hasSea: (world?.sea ?? 0) > 0,
          shade: this.clouds?.shade ?? null,
          kit,
          treeShade: this.treeShade,
        },
      });
      this.parts.push(this.terrain.object as never);
      if (forest) {
        this.trees = new Trees(
          ctx,
          body,
          this.air,
          starK,
          depth,
          forest.roof,
          this.clouds?.shade ?? null,
          this.look,
          this.treeShade,
        );
        this.parts.push(this.trees.object as never);
      }
    }
    if (this.hasAir) {
      const deep = this.cloudLook && world?.gas ? this.cloudLook.clouds.layers[0]!.top : 0;
      const lit = { ...this.air, uAirLight: { value: this.skyLight } };
      this.sky = new AirSky(ctx, id, lit, Math.max(0, -deep));
      this.parts.push(this.sky.object as never);
    }
    if (ball) {
      const reach = { exact: 1e12, double: 1, power: 0 };
      const position = new Vector3();
      this.ball = new World(ctx, { position, radius: 1, look: ball.look, seed: 7, reach });
      this.parts.push(this.ball.object);
    }
  }

  /** `rank` is 0 for the farthest body. `wants` tells it to be ready, however far away it is. */
  update(s: Sight, rank: number, wants: boolean): void {
    const { body, ship, next } = this;
    const { frame, camera, pixel } = s;
    this.camera = camera;
    let speed2 = 0;
    for (let k = 0; k < 3; k++) {
      ship[k] = s.at[k]! - body.at[k]!;
      next[k] = ship[k]! + s.v[k]! * TUNING.ahead;
      speed2 += s.v[k]! * s.v[k]!;
    }
    this.away = Math.hypot(...ship);
    this.half = Math.asin(Math.min(1, body.radius / this.away));
    const wide = (2 * this.half) / pixel;
    const isDisc = smooth(TUNING.disc[0], TUNING.disc[1], wide);
    const order = TUNING.order + TUNING.each * rank;

    const { terrain, sky, ball, clouds } = this;
    const at = this.air.uAirEye.value.copy(camera.position).multiplyScalar(METRES / 1000);
    at.x += ship[0] / 1000;
    at.y += ship[1] / 1000;
    at.z += ship[2] / 1000;
    if (sky) {
      sky.object.visible = isDisc > 0;
      sky.object.renderOrder = order - 0.5;
      sky.update(camera);
      this.failing(this.skyLight.copy(this.light));
    }
    clouds?.update(
      { camera, ship, half: this.half, pixel },
      isDisc > 0 && this.hasClouds,
      order + 0.55,
    );
    if (this.rings) {
      this.rings.object.visible = isDisc > 0;
      // In front of the clouds, but for one who looks up at them out of the clouds.
      const isIn = this.away < body.radius * TUNING.under;
      this.rings.update(camera, pixel, order + (isIn ? -0.6 : 0.58));
    }
    // Where the ship will be soon, but no lower than the ground lets it.
    const soon = Math.hypot(...next);
    const least = body.radius + Math.max(30, (this.away - body.radius) * 0.45);
    if (soon < least) for (let k = 0; k < 3; k++) next[k] = (next[k]! * least) / soon;
    const isNear = body.radius / Math.max(1, Math.min(soon, this.away)) > TUNING.wide;
    if (terrain) {
      const isOn = isNear || wants || isDisc > 0;
      terrain.object.visible = isDisc > 0 && terrain.isReady;
      if (isOn) terrain.update(ship, speed2 > 100 ? next : null, camera, frame.time, pixel, order);
      else terrain.rest();
      if (isOn) this.trees?.update(ship, s.ground, camera, pixel, order);
      else this.trees?.rest();
    }
    if (ball) {
      ball.object.visible = isDisc > 0;
      if (isDisc > 0) {
        const drawn = Math.min(1, TUNING.far / (this.away / METRES)) / METRES;
        ball.spec.position.set(-ship[0], -ship[1], -ship[2]).multiplyScalar(drawn);
        ball.spec.radius = body.radius * drawn;
        ball.update({ camera, time: frame.time, sun: this.sun, sunColor: this.light });
        for (const part of ball.object.children)
          part.renderOrder = order + (part.name === 'world-air' ? 0 : 0.2);
      }
    }
    this.point(s, isDisc, order);
  }

  /** Asks for the ground of a body in another system, to have it long before the ship is there. `way` leads to it. */
  prepare(s: Sight, way: Readonly<Vec>): void {
    const { ship, terrain } = this;
    for (let k = 0; k < 3; k++) ship[k] = -way[k]!;
    terrain?.update(ship, null, s.camera, s.frame.time, s.pixel, 0);
  }

  /** Nothing of it is wanted now. */
  rest(): void {
    this.terrain?.rest();
    this.trees?.rest();
    this.clouds?.rest();
    if (this.rings) this.rings.object.visible = false;
  }

  /** The shadows of its trees, before the picture itself. */
  prepareShade(): void {
    if (this.treeShade && this.camera) this.treeShade.render(this.ctx.renderer, this.camera);
  }
  /** The half-size picture of its clouds, before the picture itself. */
  prepareClouds(): void {
    this.clouds?.prepare();
  }
  /** Everything that is drawn once for its clouds, and once more when the graphics card lost it. */
  readyClouds(isLost = false): void {
    if (isLost) {
      this.clouds?.lost();
      this.treeShade?.lost();
    }
    this.clouds?.make();
  }

  /** Takes from a light what deep gas over the ship has taken from it. The same rule is in the shader of the clouds. */
  private failing(light: Color): Color {
    if (!this.cloudLook || !this.body.world?.gas) return light;
    const [, , from, over] = this.cloudLook.gas;
    const deep = Math.max(0, from - (this.away - this.body.radius) / 1000) / over;
    light.r *= Math.exp(-0.72 * deep);
    light.g *= Math.exp(-deep);
    light.b *= Math.exp(-1.55 * deep);
    return light;
  }

  /** The light of the whole body, as a point. */
  private point(s: Sight, isDisc: number, order: number): void {
    const { ship, sun, body, glare } = this;
    rest.set(-ship[0], -ship[1], -ship[2]).divideScalar(this.away);
    // How much of its day side it turns to the ship.
    const c = Math.min(1, Math.max(-1, -rest.dot(sun)));
    const angle = Math.acos(c);
    const phase = (Math.sin(angle) + (Math.PI - angle) * c) / Math.PI;
    const lit = (TUNING.au / this.fromStar) ** 2 * (body.radius / this.away) ** 2;
    const shift = dopplerOf(rest, s.course, s.boost);
    seenDirection(rest, s.course, s.boost, seen);
    const suns = this.albedo * phase * lit * shift ** 2;
    glare.object.renderOrder = order + 0.6;
    glare.update(seen, { suns, color: [...this.tint] }, TUNING.point * (1 - isDisc));
    glare.object.visible &&= isDisc < 1;
  }

  /** What the air leaves of the star's light at the eye. */
  through(out: Color): Color {
    if (!this.hasAir) return out.set(1, 1, 1);
    return this.failing(sunThrough(this.air, out));
  }

  /** Unit direction from the ground to the star. */
  get toStar(): Vector3 {
    return this.sun;
  }

  shadow(height: number, up: Vector3, nose: Vector3): void {
    this.terrain?.setShip(this.ship, up, nose, height < 4000 ? TUNING.shipShadow : 0);
  }

  dispose(): void {
    this.terrain?.dispose();
    this.trees?.dispose();
    this.treeShade?.dispose();
    this.sky?.dispose();
    this.clouds?.dispose();
    this.rings?.dispose();
    this.ball?.dispose();
    this.glare.dispose();
    for (const part of this.parts) part.removeFromParent();
  }
}
