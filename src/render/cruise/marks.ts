import {
  type Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector4,
} from 'three';
import type { ResourceKind } from '@/contracts';
import { toOverlay } from '../core/overlay';
import type { RenderContext } from '../core/types';
import glyphFrag from './glsl/glyph.frag.glsl?raw';
import glyphVert from './glsl/glyph.vert.glsl?raw';
import hoopFrag from './glsl/hoop.frag.glsl?raw';
import hoopVert from './glsl/hoop.vert.glsl?raw';

const TUNING = {
  maxHoops: 160,
  maxGlyphs: 420,
  hoopSegments: 128,
  /** Pixel sizes everywhere in the navigation layer are for a screen this many lines high. */
  referenceHeight: 1080,
};

/** Ids of the shapes in glyph.frag.glsl. */
export const Glyph = {
  Reticle: 0,
  Diamond: 1,
  Dot: 8,
  Warning: 9,
  Arrow: 10,
  Segments: 11,
  Arc: 12,
  Circle: 13,
  Panel: 14,
  Glow: 15,
  Plate: 16,
  Swirl: 17,
  Bend: 18,
  Bar: 19,
} as const;

export const RESOURCE_GLYPH: Record<ResourceKind, number> = {
  fuel: 2,
  snacks: 3,
  hull: 4,
  boost: 5,
  scrap: 6,
  exotic: 7,
};

const DIGITS = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
const LETTERS: Record<string, number> = { c: 88, u: 28, L: 56, S: 109, Y: 110, '.': 128, ' ': 0 };
const charBits = (c: string) => LETTERS[c] ?? DIGITS[c.charCodeAt(0) - 48] ?? 0;

export interface HoopStyle {
  widthPx: number;
  dashes?: number;
  fill?: number;
  turn?: number;
  billboard?: boolean;
  /** Unit vector that the circle faces. Without it, it lies across the leg. */
  normal?: { x: number; y: number; z: number };
}

/** A growing list of instances with a fixed capacity. Extra instances are dropped. */
export class Instances {
  private readonly attributes: InstancedBufferAttribute[] = [];
  count = 0;

  constructor(
    readonly geometry: InstancedBufferGeometry,
    readonly capacity: number,
    layout: Record<string, number>,
  ) {
    for (const [name, size] of Object.entries(layout)) {
      const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      attribute.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
      this.attributes.push(attribute);
    }
    geometry.instanceCount = 0;
  }
  /** Index for the next instance, or -1 when full. */
  next(): number {
    return this.count < this.capacity ? this.count++ : -1;
  }
  array(i: number): Float32Array {
    return this.attributes[i]!.array as Float32Array;
  }
  upload(): void {
    this.geometry.instanceCount = this.count;
    for (const a of this.attributes) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

/**
 * Immediate-mode drawing for the navigation layer: call `begin`, add hoops and glyphs, call `end`.
 * Positions are true world positions. Two draw calls in total, on the overlay.
 */
export class Marks {
  readonly object = new Group();
  private readonly hoops: Instances;
  private readonly glyphs: Instances;
  private readonly pxPerUnit: IUniform<number> = { value: 1 };
  private readonly aspect: IUniform<number> = { value: 1 };
  private readonly free: IUniform<Vector4> = { value: new Vector4(0, 0, 0, 1) };

  constructor(ctx: RenderContext) {
    const uniforms = { uPxPerUnit: this.pxPerUnit, uAspect: this.aspect, uClear: this.free };
    const material = (vertexShader: string, fragmentShader: string) =>
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader: ctx.glsl(fragmentShader),
        uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: 2,
      });
    const add = (name: string, g: InstancedBufferGeometry, m: ShaderMaterial, order: number) => {
      const mesh = new Mesh(g, m);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.object.add(mesh);
    };
    this.hoops = new Instances(hoopGeometry(), TUNING.maxHoops, {
      iCenter: 3,
      iShape: 4,
      iColor: 4,
      iStyle: 2,
      iNormal: 3,
    });
    const quad = new PlaneGeometry(2, 2);
    const glyphGeometry = new InstancedBufferGeometry();
    glyphGeometry.setIndex(quad.index);
    glyphGeometry.setAttribute('position', quad.getAttribute('position'));
    this.glyphs = new Instances(glyphGeometry, TUNING.maxGlyphs, {
      iPlace: 4,
      iSize: 4,
      iColor: 4,
      iGlyph: 2,
    });
    add('nav-hoops', this.hoops.geometry, material(hoopVert, hoopFrag), 10);
    add('nav-glyphs', this.glyphs.geometry, material(glyphVert, glyphFrag), 11);
    toOverlay(this.object);
  }

  begin(camera: PerspectiveCamera): void {
    this.hoops.count = 0;
    this.glyphs.count = 0;
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    this.pxPerUnit.value = halfHeight / (TUNING.referenceHeight / 2);
    this.aspect.value = camera.aspect;
  }
  /** Fades everything inside a disc on the screen to `left`. Reference pixels from the centre. */
  keepClear(x: number, y: number, radius: number, left: number): void {
    this.free.value.set(x, y, radius, left);
  }
  end(): void {
    this.hoops.upload();
    this.glyphs.upload();
  }

  /** Circle in the plane across the leg, or facing the camera. */
  hoop(
    x: number,
    y: number,
    z: number,
    radius: number,
    color: Color,
    gain: number,
    alpha: number,
    style: HoopStyle,
  ): void {
    if (alpha <= 0.004) return;
    const i = this.hoops.next();
    if (i < 0) return;
    put3(this.hoops.array(0), i, x, y, z);
    put4(this.hoops.array(1), i, radius, style.widthPx, style.dashes ?? 0, style.fill ?? 1);
    put4(this.hoops.array(2), i, color.r * gain, color.g * gain, color.b * gain, alpha);
    const s = this.hoops.array(3);
    s[i * 2] = style.billboard ? 1 : 0;
    s[i * 2 + 1] = style.turn ?? 0;
    const { x: nx, y: ny, z: nz } = style.normal ?? { x: 0, y: 0, z: 0 };
    put3(this.hoops.array(4), i, nx, ny, nz);
  }

  /** Icon at a world position. `size` is its half size in cu, kept between two pixel sizes. */
  glyph(
    id: number,
    x: number,
    y: number,
    z: number,
    size: number,
    minPx: number,
    maxPx: number,
    color: Color,
    gain: number,
    alpha: number,
    param = 0,
    turn = 0,
  ): void {
    if (alpha <= 0.004) return;
    this.put(id, x, y, z, 0, size, minPx, maxPx, color, gain, alpha, param, turn);
  }

  /** Icon at a screen position, in reference pixels from the centre, +y up. */
  screenGlyph(
    id: number,
    x: number,
    y: number,
    px: number,
    color: Color,
    gain: number,
    alpha: number,
    param = 0,
    turn = 0,
  ): void {
    if (alpha <= 0.004) return;
    this.put(id, x, y, 0, 1, 0, px, px, color, gain, alpha, param, turn);
  }

  /** Digits, `cu`, `L`, `Y`, dot and space, centred on (x, y) in reference pixels. */
  screenText(
    text: string,
    x: number,
    y: number,
    px: number,
    color: Color,
    gain: number,
    alpha: number,
  ): void {
    const step = px * 1.5;
    this.screenGlyph(
      Glyph.Plate,
      x,
      y,
      px * 2.1,
      color,
      1,
      0.6 * alpha,
      (text.length * 0.78 + 0.6) / 1.3,
    );
    for (let i = 0; i < text.length; i++) {
      const at = x + (i - (text.length - 1) / 2) * step;
      this.screenGlyph(Glyph.Segments, at, y, px, color, gain, alpha, charBits(text[i]!));
    }
  }

  private put(
    id: number,
    x: number,
    y: number,
    z: number,
    space: number,
    size: number,
    minPx: number,
    maxPx: number,
    color: Color,
    gain: number,
    alpha: number,
    param: number,
    turn: number,
  ): void {
    const i = this.glyphs.next();
    if (i < 0) return;
    put4(this.glyphs.array(0), i, x, y, z, space);
    put4(this.glyphs.array(1), i, size, minPx, maxPx, turn);
    put4(this.glyphs.array(2), i, color.r * gain, color.g * gain, color.b * gain, alpha);
    const g = this.glyphs.array(3);
    g[i * 2] = id;
    g[i * 2 + 1] = param;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const child of this.object.children as Mesh<InstancedBufferGeometry, ShaderMaterial>[]) {
      child.geometry.dispose();
      child.material.dispose();
    }
    this.object.clear();
  }
}

function put3(a: Float32Array, i: number, x: number, y: number, z: number): void {
  a[i * 3] = x;
  a[i * 3 + 1] = y;
  a[i * 3 + 2] = z;
}
function put4(a: Float32Array, i: number, x: number, y: number, z: number, w: number): void {
  a[i * 4] = x;
  a[i * 4 + 1] = y;
  a[i * 4 + 2] = z;
  a[i * 4 + 3] = w;
}

/** A closed strip: x = share of a turn, y = -1 inside, +1 outside. */
function hoopGeometry(): InstancedBufferGeometry {
  const n = TUNING.hoopSegments;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    position.push(i / n, -1, 0, i / n, 1, 0);
    if (i < n) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}
