import {
  BufferGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  GLSL3,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  OneFactor,
  type PerspectiveCamera,
  ShaderMaterial,
  Sphere,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three';
import { ground, planets, type voyage } from '@/sim';
import type { RenderContext } from '../core/types';
import type { AirUniforms } from './air';
import { type Clouds, cloudDefines } from './clouds';
import treesFrag from './glsl/trees.frag.glsl?raw';
import treesVert from './glsl/trees.vert.glsl?raw';
import { METRES } from './scale';
import type { Wish } from './source';
import type { TreeShade } from './tree-shade';

export const TREES = {
  /** Single trees stand this far from the eye, m. From this share of it on they give way to a roof of leaves. */
  reach: 1500,
  fade: 0.62,
  /** Behind them the ground is a roof of leaves from this share of that on, so that no dark floor shows where they thin out. */
  roof: 0.75,
  /** A tree has light and colour of its own as near as this, m, and those of the roof from the second on. */
  blends: [120, 700] as const,
  /** Light that a leaf gives back for each part of the roof's, which has the gaps between crowns in it. */
  leaf: 1.15,
  /** Squares are grown before the eye needs them, m. */
  ahead: 260,
  /** Squares kept, so that one who turns back finds them there. */
  keep: 260,
  /** Where a finer shape gives way to the next, m, and over which share of that. */
  shapes: [95, 420] as const,
  blend: 0.18,
  /** Balls of leaves, how often each is cut finer, sides of the stem, and sprays, for each shape. */
  make: [
    [9, 0, 5, 126],
    [3, 0, 3, 24],
    [1, 0, 0, 0],
  ] as readonly (readonly [number, number, number, number])[],
  /** The same for the shape that throws the shadows. */
  cast: [5, 0, 3, 0] as const,
  /** How soon a square is wanted beside the ground: the ground's pieces count by their level. */
  score: 15,
  /** Light left on the crown behind its sprays, for each shape. */
  core: [0.35, 0.7, 1] as const,
  /** Trees in reach of a finer shape are picked again once the eye has gone so far, m. */
  stale: 6,
  period: 16_384,
  bark: [0.05, 0.038, 0.03] as const,
};

/** Bunches of leaves on a tree that is 1 high: where, how wide and how high. The last shapes have only the first ones. */
const BUNCHES: readonly (readonly [number, number, number, number, number])[] = [
  [0, 0.66, 0, 0.25, 0.27],
  [0.02, 0.86, -0.01, 0.14, 0.15],
  [0.19, 0.55, 0.06, 0.16, 0.14],
  [-0.15, 0.52, 0.13, 0.16, 0.13],
  [-0.08, 0.6, -0.18, 0.17, 0.15],
  [0.12, 0.74, -0.12, 0.14, 0.14],
  [-0.14, 0.76, 0.05, 0.14, 0.14],
  [0.08, 0.72, 0.16, 0.13, 0.13],
  [0.1, 0.43, -0.13, 0.11, 0.09],
];
/** Half the width of a spray where there is only one. */
const SPRAY_SIZE = 1.15;
const GOLDEN = 2.399963;
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, -1],
  [1, 1],
  [-1, 1],
] as const;
const MIDDLE = new Vector3(0, 0.6, 0);

/**
 * One shape: `bunches` balls of leaves cut `cuts` times, on a stem with so many sides, and `sprays` flat sprays of leaves
 * that stand out of the balls and hide them.
 */
export function treeShape(
  bunches: number,
  cuts: number,
  sides: number,
  sprays: number,
): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const p = new Vector3();
  const o = new Vector3();
  // With fewer balls the first one has to stand for them all.
  const swell = (bunches < 3 ? 1.32 : 1) * (sprays > 0 ? 0.86 : 1);
  for (const [x, y, z, wide, high] of BUNCHES.slice(0, bunches)) {
    const ball = new IcosahedronGeometry(1, cuts);
    const at = ball.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i).normalize();
      // Dents, the same on every corner that several triangles share.
      const dent =
        1 + 0.16 * Math.sin(5.1 * p.x + 9 * x + 3 * Math.sin(4.3 * p.y + 7 * z) + 4 * p.z);
      normal.push(p.x, p.y, p.z);
      p.multiplyScalar(dent * swell);
      position.push(x + p.x * wide, y + p.y * high, z + p.z * wide);
      o.set(x + p.x * wide, y + p.y * high, z + p.z * wide)
        .sub(MIDDLE)
        .normalize();
      part.push(o.x, o.y, o.z, 1);
    }
    ball.dispose();
  }
  const spray = new Float32Array((position.length / 3 + 6 * sprays + 6 * sides) * 3);
  const size = SPRAY_SIZE / Math.sqrt(Math.max(sprays, 1));
  const face = new Vector3();
  const side = new Vector3();
  const rise = new Vector3();
  for (let i = 0; i < sprays; i++) {
    // Even steps round each ball, the big ones getting no more than the small, which stand out farther.
    const [x, y, z, wide, high] = BUNCHES[i % bunches]!;
    const k = Math.floor(i / bunches) + 0.5;
    const up = 1 - (1.7 * k) / Math.ceil(sprays / bunches);
    const a = GOLDEN * i + x * 40;
    const level = Math.sqrt(Math.max(0, 1 - up * up));
    o.set(Math.cos(a) * level, up, Math.sin(a) * level);
    p.set(x + o.x * wide * 0.92, y + o.y * high * 0.92, z + o.z * wide * 0.92);
    // Turned half away from the ball, so that some are always seen flat on and none lies along it.
    face.set(o.x + 0.8 * Math.sin(7 * a), o.y + 0.5, o.z + 0.8 * Math.cos(5 * a)).normalize();
    side.set(face.z, 0, -face.x).normalize();
    rise.crossVectors(face, side);
    o.copy(p).sub(MIDDLE).normalize();
    for (const [u, v] of CORNERS) {
      spray.set([u, v, i], position.length);
      position.push(
        p.x + size * (u * side.x + v * rise.x),
        p.y + size * (u * side.y + v * rise.y),
        p.z + size * (u * side.z + v * rise.z),
      );
      normal.push(face.x, face.y, face.z);
      part.push(o.x, o.y, o.z, 2);
    }
  }
  const top = 0.62;
  const ring = (k: number, y: number, r: number) => {
    const a = (2 * Math.PI * k) / sides;
    return [Math.cos(a) * r, y, Math.sin(a) * r] as const;
  };
  for (let k = 0; k < sides; k++) {
    const [a, b, c, d] = [
      ring(k, 0, 0.028),
      ring(k + 1, 0, 0.028),
      ring(k, top, 0.01),
      ring(k + 1, top, 0.01),
    ];
    for (const v of [a, c, b, b, c, d]) {
      position.push(...v);
      const l = Math.hypot(v[0], v[2]) || 1;
      normal.push(v[0] / l, 0, v[2] / l);
      part.push(v[0] / l, 0, v[2] / l, 0);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(position, 3));
  shape.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  shape.setAttribute('aPart', new Float32BufferAttribute(part, 4));
  shape.setAttribute('aSpray', new Float32BufferAttribute(spray, 3));
  return shape;
}

/** Straight out of the ground that these trees stand on: the plane that lies best through their feet. */
export function lieOf(place: ArrayLike<number>, up: Readonly<Vector3>, out: Vector3): Vector3 {
  const count = place.length / 4;
  out.copy(up);
  if (count < 8) return out;
  const east = new Vector3(up.z, 0, -up.x).normalize();
  const north = new Vector3().crossVectors(up, east);
  const p = new Vector3();
  // Sums of the two ways along the ground, of the height, and of their products.
  let [x, y, h, xx, xy, yy, xh, yh] = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < count; i++) {
    p.set(place[4 * i]!, place[4 * i + 1]!, place[4 * i + 2]!);
    const [a, b, c] = [p.dot(east), p.dot(north), p.dot(up)];
    x += a;
    y += b;
    h += c;
    xx += a * a;
    xy += a * b;
    yy += b * b;
    xh += a * c;
    yh += b * c;
  }
  xx -= (x * x) / count;
  xy -= (x * y) / count;
  yy -= (y * y) / count;
  xh -= (x * h) / count;
  yh -= (y * h) / count;
  const whole = xx * yy - xy * xy;
  // Trees in one row do not tell how the ground lies.
  if (whole < 1e-3 * xx * yy) return out;
  return out
    .addScaledVector(east, -(xh * yy - yh * xy) / whole)
    .addScaledVector(north, -(yh * xx - xh * xy) / whole)
    .normalize();
}

interface Square {
  key: string;
  /** One mesh for each shape, or none where no tree grows. */
  meshes: Mesh<InstancedBufferGeometry, ShaderMaterial>[];
  middle: readonly [number, number, number];
  place: Float32Array;
  nature: Uint8Array;
  /** Where the eye was, m, when the trees of each finer shape were picked. */
  picked: Vector3[];
  wanted: number;
}

/** The single trees round the eye. Farther out the ground itself is painted as a wood. */
export class Trees {
  readonly object = new Group();
  private readonly shapes = TREES.make.map((numbers) => treeShape(...numbers));
  private readonly materials: ShaderMaterial[];
  private readonly squares = new Map<string, Square>();
  private readonly wishes = new Map<string, { wish: Wish; score: number }>();
  private readonly level: number;
  private readonly wide: number;
  private readonly eye = new Vector3();
  /** The place on the ground right below the eye. */
  private readonly under = new Vector3();
  private readonly spot = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly out: [number, number, number] = [0, 0, 0];
  private frame = 0;
  /** Squares near enough to be seen that are not there. */
  missing = 0;

  constructor(
    ctx: RenderContext,
    readonly body: voyage.Body,
    air: AirUniforms,
    starK: number,
    depth: { value: Vector4 },
    /** What the roof of leaves gives back, and the shadows of the clouds over it. */
    roof: ground.Tone,
    shade: Clouds['shade'] | null,
    look: { isFine?: boolean; isTall?: boolean } = {},
    private readonly cast: TreeShade | null = null,
  ) {
    this.level = ground.groveLevel(body.radius);
    this.wide = ground.tileCell(body.radius, this.level) * ground.TILE.steps;
    const { shapes, blend, reach, fade } = TREES;
    const [a, b] = shapes;
    const ranges = [
      [-2, -1, a * (1 - blend), a],
      [a * (1 - blend), a, b * (1 - blend), b],
      [b * (1 - blend), b, reach * fade, reach],
    ];
    this.materials = ranges.map(
      (range, i) =>
        new ShaderMaterial({
          name: `trees-${body.id}-${i}`,
          glslVersion: GLSL3,
          vertexShader: ctx.glsl(treesVert),
          fragmentShader: ctx.glsl(treesFrag),
          uniforms: {
            ...ctx.shared,
            ...air,
            uTileAt: { value: new Vector3() },
            uAnchor: { value: new Vector3() },
            uUp: { value: new Vector3(0, 1, 0) },
            uMetres: { value: METRES },
            uDepth: depth,
            uRange: { value: new Vector4(...range) },
            ...shade,
            ...cast?.uniforms,
            uLie: { value: new Vector3(0, 1, 0) },
            uBlends: { value: new Vector2(...TREES.blends) },
            uRoof: { value: new Vector3(...roof) },
            uLeaf: { value: new Vector3(...roof).multiplyScalar(TREES.leaf) },
            uBark: { value: new Vector3(...TREES.bark) },
            uPixel: { value: 0.001 },
            uStarK: { value: starK },
            uCore: { value: TREES.core[i] },
          },
          ...(shade && {
            defines: {
              ...{ SHADE: '', LIFT: planets.MOST_LIFT.toFixed(1) },
              ...cloudDefines(look, body.radius),
              ...(cast && { CASTS: '' }),
            },
          }),
          // Drawn among the pieces of the ground, which the renderer takes for see-through.
          transparent: true,
          side: DoubleSide,
          blending: CustomBlending,
          blendSrc: OneFactor,
          blendDst: ZeroFactor,
        }),
    );
    this.object.name = `trees-${body.id}`;
    // One tree of each shape that is never seen: with it the shaders are ready before the first wood is here.
    for (const mesh of this.makeMeshes(new Float32Array([0, 0, 0, 1]), new Uint8Array(4))) {
      mesh.visible = false;
      this.object.add(mesh);
    }
  }

  add(key: string, grove: ground.GroveData): void {
    if (this.squares.has(key)) return;
    const { place, nature, middle } = grove;
    const meshes = place.length > 0 ? this.makeMeshes(place, nature) : [];
    for (const mesh of meshes) {
      const own = mesh.userData as { at: Vector3; up: Vector3; anchor: Vector3; lie: Vector3 };
      own.at.set(...middle).multiplyScalar(0.001);
      own.up.set(...middle).normalize();
      lieOf(place, own.up, own.lie);
      own.anchor.set(...(middle.map((v) => v % TREES.period) as [number, number, number]));
      this.object.add(mesh);
    }
    const all = meshes.at(-1);
    if (all) this.cast?.add(key, all.geometry, (all.userData as { up: Vector3 }).up);
    this.squares.set(key, {
      ...{ key, meshes, middle, place, nature, wanted: this.frame },
      picked: TREES.shapes.map(() => new Vector3(Number.POSITIVE_INFINITY, 0, 0)),
    });
  }

  /** `ship` is the ship from the planet's middle, m, and `floor` how high the ground is there over the radius, m. */
  update(
    ship: Readonly<voyage.Vec>,
    floor: number,
    camera: PerspectiveCamera,
    pixel: number,
    order: number,
  ): void {
    this.frame++;
    this.wishes.clear();
    this.missing = 0;
    const { eye, spot, body, wide } = this;
    for (const { meshes } of this.squares.values()) for (const m of meshes) m.visible = false;
    eye
      .copy(camera.position)
      .multiplyScalar(METRES)
      .add(spot.set(...(ship as voyage.Vec)));
    const base = body.radius + floor;
    this.cast?.aim(eye, eye.length() - base, camera);
    const { reach, ahead } = TREES;
    if (eye.length() - base > 2 * (reach + ahead)) {
      this.forget();
      return;
    }
    for (const m of this.materials) m.uniforms.uPixel!.value = pixel;
    const far = reach + ahead + wide;
    this.under.copy(eye).setLength(base);
    const tall = Math.max(0, eye.length() - base);
    const visit = (f: number, l: number, x: number, y: number): void => {
      const size = 2 / 2 ** l;
      ground.directionOf(f, (x + 0.5) * size - 1, (y + 0.5) * size - 1, this.out);
      spot.set(...this.out).multiplyScalar(base);
      const half = (wide * 2 ** (this.level - l)) / Math.SQRT2;
      // Along the ground only: how high it is over there is not known here.
      const off = spot.distanceTo(this.under);
      if (off - half > far) return;
      if (l < this.level) {
        for (let c = 0; c < 4; c++) visit(f, l + 1, 2 * x + (c & 1), 2 * y + (c >> 1));
        return;
      }
      const key = `trees/${f}/${x}/${y}`;
      const square = this.squares.get(key);
      if (!square) {
        const id = { face: f, level: l, x, y };
        const near = Math.max(0, off - half);
        this.wishes.set(key, {
          wish: { body: body.id, key, id, isGrove: true },
          score: TREES.score + (4 * near) / reach,
        });
        // From high up not even the nearest tree stands alone yet.
        if (Math.hypot(near, tall) < reach * TREES.fade) this.missing++;
        return;
      }
      square.wanted = this.frame;
      this.show(square, ship, order);
    };
    for (let f = 0; f < 6; f++) visit(f, 0, 0, 0);
    this.forget();
  }

  *wanted(): Iterable<{ wish: Wish; score: number }> {
    yield* this.wishes.values();
  }

  rest(): void {
    this.wishes.clear();
    this.missing = 0;
    for (const { meshes } of this.squares.values()) for (const m of meshes) m.visible = false;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { meshes } of this.squares.values()) for (const m of meshes) m.geometry.dispose();
    this.squares.clear();
    for (const m of this.materials) m.dispose();
    for (const s of this.shapes) s.dispose();
  }

  private show(square: Square, ship: Readonly<voyage.Vec>, order: number): void {
    const { middle, meshes } = square;
    if (meshes.length === 0) return;
    const { shapes, blend, reach } = TREES;
    const [a, b] = shapes;
    this.spot.set(...(middle as [number, number, number]));
    const round = (meshes[0]!.geometry.boundingSphere as Sphere).radius;
    const near = this.spot.distanceTo(this.eye) - round;
    const far = near + 2 * round;
    if (this.cast) {
      const { matrix } = this;
      matrix
        .makeScale(1 / METRES, 1 / METRES, 1 / METRES)
        .setPosition(
          (middle[0] - ship[0]) / METRES,
          (middle[1] - ship[1]) / METRES,
          (middle[2] - ship[2]) / METRES,
        );
      this.cast.show(square.key, matrix, this.eye, this.spot);
    }
    const ends = [
      [0, a],
      [a * (1 - blend), b],
      [b * (1 - blend), reach],
    ] as const;
    const scale = 1 / METRES;
    meshes.forEach((mesh, i) => {
      const [from, to] = ends[i]!;
      if (far < from || near > to) return;
      if (i < shapes.length && !this.pick(square, i, from, to)) return;
      mesh.matrix
        .makeScale(scale, scale, scale)
        .setPosition(
          (middle[0] - ship[0]) * scale,
          (middle[1] - ship[1]) * scale,
          (middle[2] - ship[2]) * scale,
        );
      mesh.matrixWorldNeedsUpdate = true;
      mesh.visible = true;
      // Before the ground, which they hide.
      mesh.renderOrder = order - 0.2 + 0.05 * i + (0.04 * Math.max(0, near)) / reach;
    });
  }

  /** Hands a fine shape only the trees that may show it, or the card works on thousands to throw them away. */
  private pick(square: Square, shape: number, from: number, to: number): boolean {
    const { place, nature, middle, meshes, picked } = square;
    const { geometry } = meshes[shape]!;
    const last = picked[shape]!;
    if (last.distanceTo(this.eye) > TREES.stale) {
      last.copy(this.eye);
      const x = last.x - middle[0];
      const y = last.y - middle[1];
      const z = last.z - middle[2];
      const least = Math.max(0, from - TREES.stale) ** 2;
      const most = (to + TREES.stale) ** 2;
      const trees = geometry.getAttribute('aTree') as InstancedBufferAttribute;
      const natures = geometry.getAttribute('aNature') as InstancedBufferAttribute;
      let n = 0;
      for (let i = 0; i < place.length; i += 4) {
        const far = (place[i]! - x) ** 2 + (place[i + 1]! - y) ** 2 + (place[i + 2]! - z) ** 2;
        if (far < least || far > most) continue;
        for (let k = 0; k < 4; k++) {
          trees.array[n + k] = place[i + k]!;
          natures.array[n + k] = nature[i + k]!;
        }
        n += 4;
      }
      for (const list of [trees, natures]) {
        list.clearUpdateRanges();
        list.addUpdateRange(0, n);
        list.needsUpdate = n > 0;
      }
      geometry.instanceCount = n / 4;
    }
    return geometry.instanceCount > 0;
  }

  private makeMeshes(place: Float32Array, nature: Uint8Array): Square['meshes'] {
    const count = place.length / 4;
    const bound = new Sphere();
    const p = this.spot;
    for (let i = 0; i < count; i++)
      bound.radius = Math.max(
        bound.radius,
        p.fromArray(place, 4 * i).length() + 1.2 * place[4 * i + 3]!,
      );
    return this.shapes.map((shape, i) => {
      const geometry = new InstancedBufferGeometry();
      for (const name of ['position', 'normal', 'aPart', 'aSpray'])
        geometry.setAttribute(name, shape.getAttribute(name));
      const own = i < TREES.shapes.length;
      const trees = new InstancedBufferAttribute(own ? place.slice() : place, 4);
      const natures = new InstancedBufferAttribute(own ? nature.slice() : nature, 4, true);
      if (own) for (const list of [trees, natures]) list.setUsage(DynamicDrawUsage);
      geometry.setAttribute('aTree', trees);
      geometry.setAttribute('aNature', natures);
      geometry.instanceCount = count;
      geometry.boundingSphere = bound;
      const material = this.materials[i]!;
      const mesh = new Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      const spots = {
        ...{ at: new Vector3(0, 1, 0), up: new Vector3(0, 1, 0) },
        ...{ anchor: new Vector3(), lie: new Vector3(0, 1, 0) },
      };
      mesh.userData = spots;
      mesh.onBeforeRender = () => {
        material.uniforms.uTileAt!.value.copy(spots.at);
        material.uniforms.uUp!.value.copy(spots.up);
        material.uniforms.uLie!.value.copy(spots.lie);
        material.uniforms.uAnchor!.value.copy(spots.anchor);
        material.uniformsNeedUpdate = true;
      };
      return mesh;
    });
  }

  private forget(): void {
    const over = this.squares.size - TREES.keep;
    if (over <= 0) return;
    const old = [...this.squares.values()]
      .filter((s) => s.wanted < this.frame - 60)
      .sort((a, b) => a.wanted - b.wanted)
      .slice(0, over);
    for (const { key, meshes } of old) {
      this.squares.delete(key);
      this.cast?.drop(key);
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
    }
  }
}
