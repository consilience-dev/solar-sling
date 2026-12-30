import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  GLSL3,
  Group,
  Mesh,
  OneFactor,
  type PerspectiveCamera,
  ShaderMaterial,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three';
import { ground, planets, type voyage } from '@/sim';
import type { RenderContext } from '../core/types';
import type { AirUniforms } from './air';
import { type CloudKit, type Clouds, cloudDefines } from './clouds';
import groundFrag from './glsl/ground.frag.glsl?raw';
import groundVert from './glsl/ground.vert.glsl?raw';
import fineFrag from './glsl/ground-fine.frag.glsl?raw';
import type { GroundLook } from './looks';
import { RELIEF, type Relief, type ReliefSpot } from './relief';
import { METRES } from './scale';
import type { Wish } from './source';
import type { TreeShade } from './tree-shade';
import { TREES } from './trees';

const { TILE } = ground;

const TUNING = {
  /** A piece is cut in four when the eye is nearer to it than so many of its widths. */
  split: 1.4,
  /** The same for the wide pieces of a look that is fine, whose steps are longer than `coarse` m: from high up the
   * colours and coasts are only as sharp as the points. */
  wide: 2.1,
  /** Between these heights, m: low down the far land lies too flat to the eye to show it. */
  above: [9000, 32_000] as const,
  coarse: 90,
  /** Between these shares of that distance, counted for its parent, a piece lies down on its parent. */
  glide: [0.68, 0.96] as const,
  /** A piece that comes in late does so over this long, s. */
  fresh: 0.6,
  /** The finest steps, m. */
  finest: 0.55,
  /** So many pieces of one planet stay on the graphics card. */
  keep: 460,
  /** Pieces of these levels stay as long as the planet is there. */
  always: 1,
  /** Ground out of sight waits this much longer than ground in sight, and ground for later this much. With 6, coarse
   *  ground behind the eye went before fine ground in front of it. */
  behind: 64,
  later: 2.5,
  /** What the frame shows, and a little more, as a tangent. */
  margin: 0.08,
  /** The pattern of the finest ground repeats after so many metres. A power of two. */
  period: 16_384,
  order: 0.5,
  steps: 7,
};

/** What the shader has to know of one piece. */
interface Own extends Record<string, unknown> {
  glide: Vector3;
  at: Vector3;
  anchor: Vector3;
  relief: ReliefSpot | null;
  cell: number;
  height: number;
}

interface Piece {
  key: string;
  id: ground.TileId;
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  middle: readonly [number, number, number];
  reach: number;
  /** The three half edges of the box that it fills, m, for a look that is fine. */
  box: readonly Vector3[] | null;
  low: number;
  high: number;
  /** Frames and seconds: when it was last wanted, last drawn, and first drawn in a row. */
  wanted: number;
  drawn: number;
  born: number;
}

const keyOf = (f: number, l: number, x: number, y: number) => `${f}/${l}/${x}/${y}`;
const triangles = { list: null as Uint16Array | null };

const nextDirection: [number, number, number] = [0, 0, 0];

/** What only some planets have. */
export interface TerrainParts {
  relief: Relief | null;
  forest: ground.ForestSpec | null;
  hasSea: boolean;
  /** Where clouds stand, for their shadows. */
  shade: Clouds['shade'] | null;
  /** Blocks of noise and of things, for a look that is fine. */
  kit?: CloudKit | null;
  /** The map of the trees' shadows. */
  treeShade?: TreeShade | null;
}

/** The ground of one planet, drawn from pieces that fit each other at every distance. */
export class Terrain {
  readonly object = new Group();
  private readonly pieces = new Map<string, Piece>();
  private readonly spare: Mesh<BufferGeometry, ShaderMaterial>[] = [];
  private readonly material: ShaderMaterial;
  private readonly finest: number;
  private readonly relief: Relief | null;
  private frame = 0;
  private time = 0;
  /** The eye from the planet's middle, m, and its distance. */
  private readonly eye = new Vector3();
  private away = 1;
  /** The four sides of what the frame shows, pointing in, from the eye. */
  private readonly sides = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  private readonly spot = new Vector3();
  private readonly off = new Vector3();
  private readonly isFine: boolean;
  private wide = TUNING.split;
  private readonly wishes = new Map<string, { wish: Wish; score: number }>();
  private readonly show: Piece[] = [];
  /** Pieces drawn, and wanted in sight but not there, in the last frame. */
  drawn = 0;
  missing = 0;

  constructor(
    ctx: RenderContext,
    readonly body: voyage.Body,
    look: GroundLook,
    air: AirUniforms,
    map: Texture | null,
    starK: number,
    depth: { value: Vector4 },
    parts: TerrainParts,
  ) {
    const { relief, forest, hasSea, shade, kit, treeShade } = parts;
    this.relief = relief;
    this.isFine = look.isFine ?? false;
    const { finest, period, steps } = TUNING;
    this.finest = Math.max(0, Math.ceil(Math.log2(ground.tileCell(body.radius, 0) / finest)));
    this.material = new ShaderMaterial({
      name: `ground-${body.id}`,
      glslVersion: GLSL3,
      vertexShader: ctx.glsl(groundVert),
      fragmentShader: ctx.glsl(look.isFine ? fineFrag : groundFrag),
      uniforms: {
        ...ctx.shared,
        ...air,
        uGlide: { value: new Vector3() },
        uTileAt: { value: new Vector3() },
        uAnchor: { value: new Vector3() },
        uCell: { value: 1 },
        uTreesEnd: {
          value: new Vector2(TREES.roof * TREES.fade * TREES.reach, TREES.fade * TREES.reach),
        },
        uLitter: { value: new Vector3(...(look.litter ?? [0, 0, 0])) },
        uHeight: { value: 0 },
        uWall: { value: new Vector3(...look.wall) },
        ...(look.isFine &&
          kit && { uSoft: kit.soft, uCrags: kit.crags, uThings: kit.things, uCrowns: kit.crowns }),
        ...relief?.uniforms,
        ...shade,
        ...treeShade?.uniforms,
        uMetres: { value: METRES },
        uDepth: depth,
        uGrain: { value: new Vector2(...look.grain) },
        uPixel: { value: 0.001 },
        uShip: { value: new Vector4() },
        uShipDown: { value: new Vector3(0, 1, 0) },
        uShipNose: { value: new Vector3(0, 0, 1) },
        uStarK: { value: starK },
        ...(map && { uMap: { value: map }, uMapMean: { value: new Color(...look.map!.mean) } }),
      },
      defines: {
        PERIOD: `${period}.0`,
        PATTERN: `${period}`,
        GROUND_STEPS: `${steps}`,
        ...cloudDefines(look, body.radius),
        ...(map && { HAS_MAP: '' }),
        ...(look.air && { HAS_AIR: '' }),
        ...(forest && { FOREST: '' }),
        ...(hasSea && { SEA: '' }),
        ...(shade && { SHADE: '', LIFT: planets.MOST_LIFT.toFixed(1) }),
        ...(treeShade && { CASTS: '' }),
        ...(relief && { RELIEF: `${relief.count}`, RELIEF_BLUR: RELIEF.blur.toFixed(2) }),
      },
      // Not see-through, but drawn after the sky and the air, which the renderer takes for see-through.
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: ZeroFactor,
    });
    this.object.name = `ground-${body.id}`;
    // One without any ground in it: with it the shader is made ready before the first real piece is here.
    const empty = this.makeMesh();
    empty.geometry.setDrawRange(0, 0);
    empty.geometry.setIndex(null);
    for (const name of NAMES) {
      const attribute = empty.geometry.getAttribute(name) as BufferAttribute;
      attribute.array = new Float32Array(3 * attribute.itemSize);
    }
    empty.visible = false;
    this.object.add(empty);
  }

  /** Whether there is enough of it to be drawn as a ball. */
  get isReady(): boolean {
    for (let f = 0; f < 6; f++) if (!this.pieces.has(keyOf(f, 0, 0, 0))) return false;
    return true;
  }

  /** Takes a piece that was built. */
  add(key: string, tile: ground.TileData): void {
    if (this.pieces.has(key)) return;
    const mesh = this.spare.pop() ?? this.makeMesh();
    const { geometry } = mesh;
    const lists = [
      tile.place,
      tile.toParent,
      tile.normal,
      tile.parentNormal,
      tile.tone,
      tile.parentTone,
    ];
    NAMES.forEach((name, i) => {
      const attribute = geometry.getAttribute(name) as BufferAttribute;
      attribute.array = lists[i] ?? tile.cover;
      attribute.needsUpdate = true;
    });
    mesh.visible = false;
    this.object.add(mesh);
    const { middle, reach, low, high } = tile;
    const id = { face: tile.face, level: tile.level, x: tile.x, y: tile.y };
    const relief = this.relief?.spotOf(middle) ?? null;
    mesh.userData.relief = relief;
    mesh.userData.height = Math.hypot(...middle) - this.body.radius;
    mesh.userData.cell = ground.tileCell(this.body.radius, tile.level);
    this.pieces.set(key, {
      ...{ key, id, mesh, middle, reach, box: this.boxOf(id, tile) },
      ...{ low, high, wanted: this.frame, drawn: -2, born: 0 },
    });
  }

  /**
   * Chooses the pieces for this frame. `ship` is the ship from the planet's middle, m, `next` where it will be soon.
   * The camera is in the scene, where the ship is the middle of everything.
   */
  update(
    ship: Readonly<voyage.Vec>,
    next: Readonly<voyage.Vec> | null,
    camera: PerspectiveCamera,
    time: number,
    pixel: number,
    order: number,
  ): void {
    this.frame++;
    this.time = time;
    const { eye, wishes, show, material } = this;
    wishes.clear();
    show.length = 0;
    this.missing = 0;
    material.uniforms.uPixel!.value = pixel;
    if (next) {
      eye.set(...(next as [number, number, number]));
      this.away = eye.length();
      this.lookFor(TUNING.later);
    }
    eye
      .copy(camera.position)
      .multiplyScalar(METRES)
      .add(this.spot.set(...(ship as voyage.Vec)));
    this.away = eye.length();
    const [low, high] = TUNING.above;
    const above = Math.min(1, Math.max(0, (this.away - this.body.radius - low) / (high - low)));
    this.wide = TUNING.split + (TUNING.wide - TUNING.split) * above;
    this.setSides(camera);
    for (let f = 0; f < 6; f++) this.visit(f, 0, 0, 0);
    this.drawn = show.length;
    for (const piece of this.pieces.values()) piece.mesh.visible = false;
    for (const piece of show) this.place(piece, ship, order);
    this.forget();
  }

  /** What is missing, with how much each is wanted: less is sooner. */
  *wanted(): Iterable<{ wish: Wish; score: number }> {
    yield* this.wishes.values();
  }

  rest(): void {
    this.wishes.clear();
    this.drawn = this.missing = 0;
  }

  /** The ship's shadow. `radius` 0 for none. */
  setShip(ship: Readonly<voyage.Vec>, up: Vector3, nose: Vector3, radius: number): void {
    const { period } = TUNING;
    const [x, y, z] = ship.map((v) => v % period) as voyage.Vec;
    this.material.uniforms.uShip!.value.set(x, y, z, radius);
    this.material.uniforms.uShipDown!.value.copy(up);
    this.material.uniforms.uShipNose!.value.copy(nose);
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const { mesh } of this.pieces.values()) this.spare.push(mesh);
    for (const mesh of this.spare) mesh.geometry.dispose();
    this.pieces.clear();
    this.spare.length = 0;
    this.material.dispose();
    this.relief?.dispose();
  }

  private makeMesh(): Mesh<BufferGeometry, ShaderMaterial> {
    triangles.list ??= ground.tileTriangles();
    const geometry = new BufferGeometry();
    geometry.setIndex(new BufferAttribute(triangles.list, 1));
    NAMES.forEach((name, i) => {
      const isPlace = i < 2;
      const Kind = isPlace ? Float32Array : i < 4 ? Int8Array : Uint8Array;
      geometry.setAttribute(name, new BufferAttribute(new Kind(0), isPlace ? 3 : 4, !isPlace));
    });
    const mesh = new Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.onBeforeRender = () => {
      const { uniforms } = this.material;
      const own = mesh.userData as Own;
      if (own.relief) this.relief?.set(own.relief);
      uniforms.uCell!.value = own.cell;
      uniforms.uHeight!.value = own.height;
      uniforms.uGlide!.value.copy(own.glide);
      uniforms.uTileAt!.value.copy(own.at);
      uniforms.uAnchor!.value.copy(own.anchor);
      this.material.uniformsNeedUpdate = true;
    };
    mesh.userData = {
      ...{ glide: new Vector3(), at: new Vector3(), anchor: new Vector3() },
      ...{ relief: null, cell: 1, height: 0 },
    } satisfies Own;
    return mesh;
  }

  private setSides(camera: PerspectiveCamera): void {
    const e = camera.matrixWorld.elements;
    const high = Math.tan((camera.fov * Math.PI) / 360) + TUNING.margin;
    const wide = high * camera.aspect;
    const [right, left, top, bottom] = this.sides as [Vector3, Vector3, Vector3, Vector3];
    // Each side is square to its edge: ahead times the tangent, and inward.
    for (const [side, column, sign, t] of [
      [right, 0, -1, wide],
      [left, 0, 1, wide],
      [top, 4, -1, high],
      [bottom, 4, 1, high],
    ] as const)
      side
        .set(e[column]! * sign, e[column + 1]! * sign, e[column + 2]! * sign)
        .addScaledVector(this.spot.set(-e[8]!, -e[9]!, -e[10]!), t)
        .normalize();
  }

  /** The middle of a piece and how far it reaches, m, as well as it is known. */
  private boundsOf(f: number, l: number, x: number, y: number): number {
    const piece = this.pieces.get(keyOf(f, l, x, y));
    if (piece) {
      this.spot.set(...(piece.middle as [number, number, number]));
      return piece.reach;
    }
    const wide = 2 / 2 ** l;
    ground.directionOf(f, (x + 0.5) * wide - 1, (y + 0.5) * wide - 1, nextDirection);
    // Its parent is about as high.
    const parent = this.pieces.get(keyOf(f, l - 1, x >> 1, y >> 1));
    const height = parent ? (parent.low + parent.high) / 2 : 0;
    this.spot.set(...nextDirection).multiplyScalar(this.body.radius + height);
    return ground.tileCell(this.body.radius, l) * TILE.steps * 0.75;
  }

  private splitOf(level: number): number {
    const isWide = this.isFine && ground.tileCell(this.body.radius, level) > TUNING.coarse;
    return isWide ? this.wide : TUNING.split;
  }

  /** A ball round a flat piece reaches far beyond it. With its box, a third fewer pieces are made and drawn. */
  private boxOf(id: ground.TileId, tile: ground.TileData): Vector3[] | null {
    // The widest pieces bulge out of any box.
    if (!this.isFine || id.level < 3) return null;
    const { middle, low, high } = tile;
    const { radius } = this.body;
    const wide = 2 / 2 ** id.level;
    const [x, y] = [id.x * wide - 1, id.y * wide - 1];
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => {
      ground.directionOf(id.face, x + (c & 1) * wide, y + ((c >> 1) & 1) * wide, nextDirection);
      const at = new Vector3(...nextDirection).multiplyScalar(radius + (c > 3 ? high : low));
      return at.sub(new Vector3(...middle));
    });
    const up = new Vector3(...middle).normalize();
    const along = new Vector3().subVectors(corners[1]!, corners[0]!).cross(up).normalize();
    const over = new Vector3().crossVectors(up, along);
    return [up, along, over].map((axis) => {
      const most = Math.max(...corners.map((c) => Math.abs(c.dot(axis))));
      return axis.multiplyScalar(most);
    });
  }

  /** How far the eye is from the nearest place of a piece whose middle is `spot`, m. */
  private nearTo(box: readonly Vector3[] | null, reach: number): number {
    if (!box) return Math.max(0, this.spot.distanceTo(this.eye) - reach);
    const off = this.off.subVectors(this.eye, this.spot);
    let sum = 0;
    for (const half of box) {
      const l = half.length();
      const out = Math.max(0, Math.abs(off.dot(half)) / l - l);
      sum += out * out;
    }
    return Math.sqrt(sum);
  }

  /** Hidden behind the bulge of the planet. */
  private isBelow(reach: number): boolean {
    const { radius } = this.body;
    const { spot, eye, away } = this;
    const floor = radius * 0.998 - 200;
    if (away <= floor) return false;
    const far = spot.length() + reach;
    // From the eye to where the line touches the ball, and from there to the top of the piece.
    const seen =
      Math.sqrt(away * away - floor * floor) + Math.sqrt(Math.max(0, far * far - floor * floor));
    return spot.distanceTo(eye) - reach > seen;
  }

  private isInSight(reach: number, box: readonly Vector3[] | null = null): boolean {
    const { spot, eye } = this;
    const x = spot.x - eye.x;
    const y = spot.y - eye.y;
    const z = spot.z - eye.z;
    return this.sides.every((s) => {
      const out = box ? box.reduce((sum, half) => sum + Math.abs(s.dot(half)), 0) : reach;
      return s.x * x + s.y * y + s.z * z > -out;
    });
  }

  private wish(f: number, l: number, x: number, y: number, score: number): void {
    const key = keyOf(f, l, x, y);
    const old = this.wishes.get(key);
    if (old && old.score <= score) return;
    const wish = old?.wish ?? { body: this.body.id, key, id: { face: f, level: l, x, y } };
    this.wishes.set(key, { wish, score });
  }

  /** Asks for everything that an eye at `eye` would need, and draws nothing. */
  private lookFor(weight: number): void {
    const go = (f: number, l: number, x: number, y: number): void => {
      const reach = this.boundsOf(f, l, x, y);
      if (this.isBelow(reach)) return;
      const wide = ground.tileCell(this.body.radius, l) * TILE.steps;
      const piece = this.pieces.get(keyOf(f, l, x, y));
      const near = this.nearTo(piece?.box ?? null, reach);
      if (piece) piece.wanted = this.frame;
      else {
        this.wish(f, l, x, y, l + Math.log2(weight) + near / wide / 4);
        return;
      }
      if (l >= this.finest || near > wide * this.splitOf(l)) return;
      for (let c = 0; c < 4; c++) go(f, l + 1, 2 * x + (c & 1), 2 * y + (c >> 1));
    };
    for (let f = 0; f < 6; f++) go(f, 0, 0, 0);
  }

  /** Chooses this piece or its children. The parent is there and says so. */
  private visit(f: number, l: number, x: number, y: number): void {
    const reach = this.boundsOf(f, l, x, y);
    const piece = this.pieces.get(keyOf(f, l, x, y));
    if (piece) piece.wanted = this.frame;
    if (this.isBelow(reach)) return;
    const wide = ground.tileCell(this.body.radius, l) * TILE.steps;
    const box = piece?.box ?? null;
    const near = this.nearTo(box, reach);
    const sees = this.isInSight(reach, box);
    if (!piece) {
      this.wish(f, l, x, y, l + (sees ? 0 : Math.log2(TUNING.behind)));
      if (sees) this.missing++;
      return;
    }
    if (l < this.finest && near < wide * this.splitOf(l)) {
      let isWhole = true;
      for (let c = 0; c < 4; c++) {
        const [cx, cy] = [2 * x + (c & 1), 2 * y + (c >> 1)];
        const child = this.pieces.get(keyOf(f, l + 1, cx, cy));
        if (child) {
          child.wanted = this.frame;
          continue;
        }
        const r = this.boundsOf(f, l + 1, cx, cy);
        if (this.isBelow(r)) continue;
        const isSeen = sees && this.isInSight(r);
        this.wish(
          f,
          l + 1,
          cx,
          cy,
          l + 1 + near / wide / 4 + (isSeen ? 0 : Math.log2(TUNING.behind)),
        );
        if (!isSeen) continue;
        isWhole = false;
        this.missing++;
      }
      if (isWhole) {
        for (let c = 0; c < 4; c++) this.visit(f, l + 1, 2 * x + (c & 1), 2 * y + (c >> 1));
        return;
      }
    }
    if (sees) this.show.push(piece);
  }

  private place(piece: Piece, ship: Readonly<voyage.Vec>, order: number): void {
    const { mesh, middle, id } = piece;
    const { glide, fresh, period } = TUNING;
    const split = this.splitOf(id.level - 1);
    if (piece.drawn < this.frame - 1) piece.born = this.time;
    piece.drawn = this.frame;
    const own = mesh.userData as Own;
    const scale = 1 / METRES;
    mesh.matrix
      .makeScale(scale, scale, scale)
      .setPosition(
        (middle[0] - ship[0]) * scale,
        (middle[1] - ship[1]) * scale,
        (middle[2] - ship[2]) * scale,
      );
    const wide = 2 * ground.tileCell(this.body.radius, id.level) * TILE.steps * split * scale;
    const isTop = id.level === 0;
    const late = Math.max(0, 1 - (this.time - piece.born) / fresh);
    mesh.matrixWorldNeedsUpdate = true;
    own.glide.set(
      isTop ? 1e20 : wide * glide[0],
      isTop ? 2e20 : wide * glide[1],
      isTop ? 0 : late * late * (3 - 2 * late),
    );
    own.at.set(...(middle as [number, number, number])).multiplyScalar(0.001);
    own.anchor.set(middle[0] % period, middle[1] % period, middle[2] % period);
    mesh.visible = true;
    // The near ones first, so that they spare the far ones behind them.
    this.spot.set(...(middle as [number, number, number]));
    const near = Math.max(1, this.spot.distanceTo(this.eye));
    mesh.renderOrder = order + TUNING.order * Math.min(1, Math.log2(near) / 40);
  }

  /** Gives the oldest pieces back when there are too many. */
  private forget(): void {
    const { keep, always } = TUNING;
    const over = this.pieces.size - keep;
    if (over <= 0) return;
    const old = [...this.pieces.values()]
      .filter((p) => p.id.level > always && p.wanted < this.frame - 60)
      .sort((a, b) => a.wanted - b.wanted)
      .slice(0, over);
    for (const { key, mesh } of old) {
      this.pieces.delete(key);
      mesh.removeFromParent();
      this.spare.push(mesh);
    }
  }
}

const NAMES = [
  'position',
  'aToParent',
  'aNormal',
  'aParentNormal',
  'aTone',
  'aParentTone',
  'aCover',
];
