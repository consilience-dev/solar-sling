import {
  Color,
  CustomBlending,
  GLSL3,
  Group,
  Matrix3,
  Matrix4,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Quaternion,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { makeRng } from '@/core/prng';
import { bodies } from '@/sim';
import { starTint } from '../../../bodies/star/tempColor';
import type { LightInfo, RenderContext } from '../../../core/types';
import noiseChunk from '../../../worlds/glsl/world-noise.glsl?raw';
import { NOISE_CELLS } from '../../../worlds/noise';
import { borrowCap, CapView, returnCap } from '../../shared/cap';
import capVert from '../../shared/cap.vert.glsl?raw';
import { dwarfColours, fierceness } from '../../shared/dwarf-colours';
import { borrowNoise, returnNoise } from '../../shared/noise';
import type { Look, Member, Part, Partners } from '../../types';
import bodyChunk from './body.glsl?raw';
import { borrowCells, CELLS_ACROSS, returnCells } from './cells';
import { Fire, isFiery, paintOf } from './fire';
import glowFrag from './glow.frag.glsl?raw';
import { type Shape, surfaceTo } from './shape';
import surfaceFrag from './surface.frag.glsl?raw';

/** How a star of some kind looks. What follows from its heat, its colours and its glare, is worked out. */
interface Style {
  light: number;
  /** Cells of boiling gas across a radius. A giant has a few huge ones, a small star has thousands. */
  cells: number;
  contrast: number;
  broad: number;
  limb: number;
  corona: number;
  flames: number;
  wind: number;
  /** The light round it ends here, radii. */
  reach: number;
  bands: number;
  /** How far its face is too bright to have a colour, 0 to 1. */
  white: number;
  /** Its rays and its cross against those of other stars as hot. */
  glare: number;
}

const SMALL: Style = {
  ...{ light: 4.4, cells: 44, contrast: 0.4, broad: 0.55, limb: 0.55 },
  ...{ corona: 1.1, flames: 1, wind: 0, reach: 4.5, bands: 0, white: 0, glare: 1 },
};

const TUNING = {
  styles: {
    small: SMALL,
    giant: {
      ...{ ...SMALL, light: 3, cells: 4.2, contrast: 0.8, broad: 0.9, limb: 0.8 },
      ...{ corona: 0.9, flames: 0.75, reach: 3.4 },
    },
    hot: {
      ...{ ...SMALL, light: 4.6, cells: 14, contrast: 0.16, broad: 0.9, limb: 0.42 },
      ...{ corona: 1.25, flames: 0, reach: 6, white: 0.55 },
    },
    dead: {
      ...{ ...SMALL, light: 4.4, cells: 8, contrast: 0.12, broad: 0.8, limb: 0.35 },
      ...{ corona: 1.2, flames: 0, reach: 6, white: 0.7 },
    },
    stripped: {
      ...{ ...SMALL, light: 5, cells: 9, contrast: 0.2, broad: 0.9, limb: 0.4 },
      ...{ corona: 1.1, flames: 0, wind: 0.8, reach: 8, white: 0.75 },
    },
    brown: {
      ...{ ...SMALL, light: 2, cells: 9, contrast: 0.5, broad: 0.6, limb: 0.75 },
      ...{ corona: 0.12, flames: 0, reach: 2, bands: 1 },
    },
  } satisfies Record<string, Style>,
  /** The coolest white dwarf and the hottest. The others lie in between. */
  dwarfs: {
    calm: { light: 2.7, corona: 0.8, white: 0.6, glare: 0.3, contrast: 0.16, reach: 4 },
    fierce: { light: 5.6, corona: 1.7, white: 0.85, glare: 1.7, contrast: 0.08, reach: 7.5 },
  },
  /**
   * A ship's visor darkens before a fierce white dwarf, between these distances in radii: what is left close by of its
   * light, of its bare white and of its glow, how much stronger its cells show, and how far its face takes the colour
   * of its edge, so that it is hot gas and not marble. From afar it stays blinding.
   */
  visor: { from: 5, to: 1.9, light: 0.42, white: 0.5, glow: 0.7, contrast: 2.4, tint: 0.72 },
  /** Where a star is too bright for a colour of its own. */
  bare: new Color(0.9, 0.96, 1),
  /** Above so many K a star has no boiling skin to speak of, and glares. */
  hot: 7500,
  /** Larger than so many Suns it is a giant. */
  giant: 12,
  glare: { fromK: 6500, toK: 24_000, most: 1 },
  /** Lanes and bright cells against the rest, as shares of its heat: cool stars differ more than hot ones. */
  lanes: { cool: 0.72, hot: 0.88 },
  cells: 1.17,
  /** The painted colours are deeper than the true ones, so that the tone curve does not bleach them. */
  deep: { surface: 1.75, golden: 1.2, halo: 1.9 },
  blue: new Color(0.55, 0.77, 1),
  flame: new Color(1, 0.09, 0.05),
  brown: {
    ...{ cool: new Color(0.1, 0.012, 0.05), base: new Color(0.55, 0.09, 0.13) },
    ...{ hot: new Color(1, 0.42, 0.14), halo: new Color(0.6, 0.08, 0.2) },
  },
  /** The light round a star is thin for a ship nearer than the first, and whole from the second on, radii. */
  near: [1.5, 5] as const,
  order: { surface: -700, glow: -660 },
  /** Its light on a ship at its skin. */
  onShip: 7,
  /** What is left of its glow round the gas and the flames of a star by itself. */
  alone: 0.5,
  spread: 7,
  clock: 900,
};

function styleOf({ kind, kelvin = 0, radius, look }: bodies.Body): Style {
  const { styles, hot, giant } = TUNING;
  if (look === 'wolfRayet') return styles.stripped;
  if (kind === 'whiteDwarf') {
    const { calm, fierce } = TUNING.dwarfs;
    const f = fierceness(kelvin);
    const style: Style = { ...styles.dead };
    for (const key of Object.keys(calm) as (keyof typeof calm)[])
      style[key] = calm[key] + (fierce[key] - calm[key]) * f;
    return style;
  }
  if (kind === 'brownDwarf') return styles.brown;
  if (kelvin > hot) return styles.hot;
  return radius > giant * bodies.SUN_RADIUS ? styles.giant : styles.small;
}

/** As bright as it can be without a channel over 1. */
const brightest = (c: Color) => c.clone().multiplyScalar(1 / Math.max(c.r, c.g, c.b));
const deepen = (c: Color, by: number) => c.setRGB(c.r ** by, c.g ** by, c.b ** by);
const ease = (from: number, to: number, x: number) => {
  const f = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return f * f * (3 - 2 * f);
};

function coloursOf({ kind, kelvin = 3000, look }: bodies.Body) {
  const plain = TUNING.bare;
  if (kind === 'brownDwarf') return { ...TUNING.brown, flame: TUNING.brown.base, bare: plain };
  if (kind === 'whiteDwarf') {
    const { face, edge } = dwarfColours(kelvin);
    const [cool, base] = [0.6, 0.3].map((by) => face.clone().lerp(edge, by)) as [Color, Color];
    return { cool, base, hot: face, halo: edge, flame: edge, bare: face };
  }
  const { lanes, cells, deep, blue } = TUNING;
  const isHot = ease(6500, 11_000, kelvin);
  const lane = lanes.cool + (lanes.hot - lanes.cool) * isHot;
  const golden = deep.golden * ease(3700, 5400, kelvin) * (1 - isHot);
  const filter = new Color(1, 1, 1).lerp(blue, isHot);
  const tint = (by: number, power: number) => deepen(starTint(kelvin * by), power).multiply(filter);
  const cool = tint(lane, deep.surface + golden);
  const flame =
    look === 'wolfRayet' ? new Color(0.62, 0.16, 1) : TUNING.flame.clone().lerp(cool, 0.25);
  return {
    ...{
      cool,
      base: tint(1, deep.surface + golden),
      hot: tint(cells, deep.surface * 0.8 + golden),
    },
    ...{ halo: tint(0.95, deep.halo + golden), flame, bare: plain },
  };
}

/** Its colour as a light on other things. */
export const lightColour = (body: bodies.Body): Color => coloursOf(body).base;

/** One star of any kind, as a true ball for each pixel, or drawn out by the other one of a close pair. */
class StarPart implements Part {
  readonly object = new Group();
  private readonly view = new CapView();
  private readonly surface: Mesh;
  /** A star by itself has a face of threads in place of the plain one. */
  private readonly fire: Fire | null = null;
  private readonly glow: Mesh;
  private readonly own;
  private readonly style: Style;
  private readonly tilt = new Quaternion();
  private readonly spin = new Matrix4();
  private readonly turn = new Matrix4();
  private readonly colour: Color;
  private readonly toOther = new Vector3();
  private readonly side = new Vector3();
  private readonly farthest: number;
  private readonly shape: Shape | null;
  /** What the visor changes: a number of a shader, as it is from afar, and its share close by. */
  private readonly bare: { now: Color; far: Color; near: Color } | null = null;
  private readonly dimmed: { uniform: { value: number }; far: number; near: number }[] = [];
  private readonly place = new Vector3();

  constructor(
    private readonly ctx: RenderContext,
    private readonly star: Member,
    private readonly other: Member | null,
    partners: Partners | null,
  ) {
    const { body } = star;
    const style = styleOf(body);
    const isAlone = !partners && isFiery(body);
    this.style = style;
    const rng = makeRng(body.seed ?? 1).fork('celestial-star');
    const colours = coloursOf(body);
    if (isAlone) colours.halo = brightest(paintOf(body.kelvin ?? 0).rim);
    this.colour = colours.base;
    const { glare } = TUNING;
    const across = { value: 1 };
    const wide = { value: 1 };
    const shape = partners && other ? bodies.tideOf(star, other, partners.apart) : null;
    this.shape = shape;
    this.farthest = shape?.farthest ?? 1;
    this.own = {
      uToGround: { value: new Matrix3() },
      uSeed: {
        value: new Vector3(rng.float(), rng.float(), rng.float()).multiplyScalar(TUNING.spread),
      },
      uClock: { value: 0 },
      uNear: { value: 1 },
      uStruck: { value: new Vector4() },
      uToScreen: { value: new Matrix4() },
      uTide: { value: new Vector4(1, 0, 0, shape?.apart ?? 10) },
      uTideAxis: { value: partners?.normal ?? new Vector3(0, 1, 0) },
      uTideSum: { value: new Vector2(shape?.ratio ?? 0, shape?.level ?? 1) },
      uTideNeck: { value: shape?.neck ?? 9 },
      uTideFar: { value: this.farthest },
      across,
      wide,
    };
    const shared = {
      ...ctx.shared,
      ...this.view.uniforms,
      ...this.own,
      uWorldNoise: { value: borrowNoise() },
      uCellNoise: { value: borrowCells() },
    };
    ctx.registerChunk('world_noise', noiseChunk);
    ctx.registerChunk('celestial_star_body', bodyChunk);
    const defines = {
      ...{ NOISE_CELLS: NOISE_CELLS.toFixed(1), CELLS_ACROSS: CELLS_ACROSS.toFixed(1) },
      ...(shape && { TIDE: '' }),
    };
    const cap = borrowCap();
    const make = (name: string, frag: string, uniforms: object, isSolid: boolean) => {
      const mesh = new Mesh(
        cap,
        new ShaderMaterial({
          ...{ name: `celestial-star-${name}`, glslVersion: GLSL3, defines },
          ...{ vertexShader: ctx.glsl(capVert), fragmentShader: ctx.glsl(frag) },
          uniforms: { ...shared, ...uniforms },
          ...{ transparent: true, blending: CustomBlending, blendSrc: OneFactor },
          blendDst: isSolid ? OneMinusSrcAlphaFactor : OneFactor,
          ...{ depthWrite: isSolid, side: 2 },
        }),
      );
      mesh.name = `celestial-star-${name}`;
      mesh.frustumCulled = false;
      this.object.add(mesh);
      return mesh;
    };
    const value = <T>(x: T) => ({ value: x });
    this.surface = make(
      'surface',
      surfaceFrag,
      {
        uAcross: across,
        ...{ uCool: value(colours.cool), uBase: value(colours.base), uHot: value(colours.hot) },
        ...{ uRim: value(colours.halo), uLight: value(style.light), uCells: value(style.cells) },
        ...{
          uContrast: value(style.contrast),
          uBroad: value(style.broad),
          uLimb: value(style.limb),
        },
        uSpots: value(style.flames > 0 ? (body.activity ?? 0) : 0),
        uBands: value(style.bands),
        uWhite: value(style.white),
        uBare: value(colours.bare),
      },
      true,
    );
    this.surface.renderOrder = TUNING.order.surface;
    if (isAlone) {
      this.surface.visible = false;
      this.fire = new Fire(star, ctx);
      this.object.add(this.fire.object);
    }
    this.glow = make(
      'glow',
      glowFrag,
      {
        uAcross: wide,
        ...{ uReach: value(style.reach), uHalo: value(colours.halo), uFlame: value(colours.flame) },
        ...{
          uCorona: value(style.corona * (isAlone ? TUNING.alone : 1)),
          uWind: value(style.wind),
        },
        uFlames: value(isAlone ? 0 : style.flames * (0.3 + 0.7 * (body.activity ?? 0))),
        uGlare: value(style.glare * glare.most * ease(glare.fromK, glare.toK, body.kelvin ?? 0)),
      },
      false,
    );
    this.glow.renderOrder = TUNING.order.glow;
    if (body.kind === 'whiteDwarf') {
      const f = fierceness(body.kelvin ?? 0);
      const { light, white, glow, contrast, tint } = TUNING.visor;
      const wear = (mesh: Mesh, name: string, share: number) => {
        const uniform = (mesh.material as ShaderMaterial).uniforms[name] as { value: number };
        this.dimmed.push({ uniform, far: uniform.value, near: 1 + (share - 1) * f });
      };
      const { bare: far, halo } = colours;
      this.bare = { now: far.clone(), far, near: far.clone().lerp(halo, tint * f) };
      const { uniforms } = this.surface.material as ShaderMaterial;
      // Its bright cells have the same colour.
      uniforms.uBare!.value = uniforms.uHot!.value = this.bare.now;
      wear(this.surface, 'uLight', light);
      wear(this.surface, 'uWhite', white);
      wear(this.surface, 'uContrast', contrast);
      wear(this.glow, 'uCorona', glow);
      wear(this.glow, 'uGlare', glow);
    }
    this.tilt.setFromUnitVectors(new Vector3(0, 0, 1), star.axis);
  }

  surfaceTo(place: Vector3): number {
    const { shape, star, other, toOther, side } = this;
    if (!shape || !other) return star.radius;
    const at = this.place.copy(place).sub(star.position).divideScalar(star.radius);
    if (at.length() >= shape.farthest) return star.radius * shape.farthest;
    toOther.copy(other.position).sub(star.position).normalize();
    const up = this.own.uTideAxis.value;
    side.crossVectors(up, toOther).normalize();
    return star.radius * surfaceTo(shape, at.dot(toOther), at.dot(side), at.dot(up));
  }

  strike(way: Vector3): void {
    this.own.uStruck.value.set(way.x, way.y, way.z, 1);
  }

  update({ camera, time, dt }: Parameters<Part['update']>[0]): void {
    const { view, own, star, other, style, farthest } = this;
    view.look(camera, star.position, star.radius, this.ctx.shared.uResolution.value.y);
    own.across.value = view.across(farthest);
    own.wide.value = view.across(style.reach + farthest - 1);
    own.uNear.value = ease(TUNING.near[0], TUNING.near[1], view.away);
    const { from, to } = TUNING.visor;
    const close = 1 - ease(to, from, view.away);
    for (const { uniform, far, near } of this.dimmed)
      uniform.value = far * (1 + (near - 1) * close);
    this.bare?.now.lerpColors(this.bare.far, this.bare.near, close);
    own.uToScreen.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    own.uClock.value = time % TUNING.clock;
    // One of a close pair always shows the other the same side.
    if (other && farthest > 1) {
      this.toOther.copy(other.position).sub(star.position).normalize();
      own.uTide.value.set(this.toOther.x, this.toOther.y, this.toOther.z, own.uTide.value.w);
      const z = own.uTideAxis.value;
      const y = this.side.crossVectors(z, this.toOther).normalize();
      this.turn.makeBasis(this.toOther, y, z);
    } else {
      this.turn
        .makeRotationFromQuaternion(this.tilt)
        .multiply(this.spin.makeRotationZ((star.turn * time) % (2 * Math.PI)));
    }
    own.uToGround.value.setFromMatrix4(this.turn).transpose();
    this.fire?.update(camera, time, dt, this.ctx.shared.uResolution.value.y);
  }

  lightOn(ship: Vector3): LightInfo[] {
    const { position, radius } = this.star;
    const away = Math.max(1, ship.distanceTo(position) / radius);
    const { colour: color } = this;
    return [{ position, color, radius, intensity: TUNING.onShip / (away * away) }];
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const mesh of [this.surface, this.glow]) (mesh.material as ShaderMaterial).dispose();
    this.fire?.dispose();
    returnCap();
    returnNoise();
    returnCells();
  }
}

const look: Look = {
  make: (ctx, [star, other], partners) => new StarPart(ctx, star!, other ?? null, partners),
};
export default look;
