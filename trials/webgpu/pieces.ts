import type { PerspectiveCamera } from 'three/webgpu';
import { directionOf, TILE, type TileData, type TileId, tileCell } from '@/sim/ground';
import { EAST, PLACE, SOUTH, toPlace, UP, type Vec } from './place';

/**
 * Chooses the pieces of ground for a frame. The same rules as src/render/voyage/terrain.ts, but the pieces live in one
 * buffer of the graphics card, and one draw shows them all.
 */
export const PIECES = {
  /** A piece is cut in four when the eye is nearer to it than so many of its widths. */
  split: 1.4,
  /** From high up fewer pieces are in sight, so there they can be finer: up to this, between these heights, m. */
  splitHigh: 3.8,
  heights: [6000, 60_000] as const,
  /** Between these shares of that distance, counted for its parent, a piece lies down on its parent. */
  glide: [0.68, 0.96] as const,
  /** A piece that comes in late does so over this long, s. */
  fresh: 1.2,
  /** The finest steps, m. */
  finest: 0.55,
  /** So many pieces stay on the graphics card: what a low flight needs, or `few` on a card that takes no buffer so big. */
  keep: 960,
  few: 640,
  /** Pieces of these levels stay for good. */
  always: 1,
  /** Ground out of sight waits this much longer than ground in sight, and ground for later this much. */
  behind: 6,
  later: 2.5,
  margin: 0.08,
  /** Ground farther past the picture's edge than this share of its distance is not cut finer. Or it would fill all
   * places, and the ground before the eye would never be whole. */
  beside: 0.35,
  /** The pattern of the ground repeats after so many m. */
  period: 16_384,
  /** So many pieces go to the graphics card in one frame. */
  perFrame: 4,
  /** Numbers for each point of a piece, and for each piece that is drawn. */
  stride: 10,
  own: 16,
};
const SIDE = TILE.steps + 1;
export const POINTS = SIDE * SIDE + 4 * SIDE;

export interface Piece {
  key: string;
  slot: number;
  id: TileId;
  middle: readonly [number, number, number];
  /** The same in the frame of the place, and its height over the planet's radius, m. */
  at: Vec;
  height: number;
  cell: number;
  reach: number;
  low: number;
  high: number;
  /** The last frame that asked for it, that needed it for what is in sight, and that drew it. */
  wanted: number;
  needed: number;
  drawn: number;
  born: number;
}
export interface Wish {
  key: string;
  id: TileId;
  score: number;
}

const { radius } = PLACE;
const keyOf = (f: number, l: number, x: number, y: number) => `${f}/${l}/${x}/${y}`;
const spot: Vec = [0, 0, 0];
const FRAME = [EAST, UP, SOUTH];

export class Pieces {
  readonly all = new Map<string, Piece>();
  readonly show: Piece[] = [];
  readonly points: Uint32Array;
  /** What the shader has to know of each piece that is drawn. */
  readonly owns: Float32Array;
  readonly ownSlots: Uint32Array;
  readonly finest = Math.max(0, Math.ceil(Math.log2(tileCell(radius, 0) / PIECES.finest)));
  missing = 0;
  private readonly free: number[];
  private readonly wishes = new Map<string, Wish>();
  private readonly eye: Vec = [0, 0, 0];
  private readonly sides: Vec[] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  /** What the last frame missed in sight. */
  private readonly sights = new Set<string>();
  private away = 1;
  private split = PIECES.split;
  private frame = 0;
  private time = 0;

  constructor(keep: number) {
    this.points = new Uint32Array(keep * POINTS * PIECES.stride);
    this.owns = new Float32Array(keep * PIECES.own);
    this.ownSlots = new Uint32Array(this.owns.buffer);
    this.free = Array.from({ length: keep }, (_, i) => keep - 1 - i);
  }

  /** Takes a piece that was built and says where it lies in the buffer, or -1 if there is no room. */
  add(key: string, tile: TileData): number {
    if (this.all.has(key)) return -1;
    if (this.free.length === 0) this.forget(8, this.sights.has(key));
    const slot = this.free.pop();
    if (slot === undefined) return -1;
    const { points } = this;
    const { stride } = PIECES;
    const lists = [tile.normal, tile.parentNormal, tile.tone, tile.parentTone].map(
      (l) => new Uint32Array(l.buffer, l.byteOffset, l.byteLength >> 2),
    );
    const place = new Uint32Array(tile.place.buffer);
    const toParent = new Uint32Array(tile.toParent.buffer);
    let at = slot * POINTS * stride;
    for (let n = 0; n < POINTS; n++, at += stride) {
      for (let k = 0; k < 3; k++) {
        points[at + k] = place[3 * n + k]!;
        points[at + 3 + k] = toParent[3 * n + k]!;
      }
      for (let k = 0; k < 4; k++) points[at + 6 + k] = lists[k]![n]!;
    }
    const { middle, reach, low, high, face, level, x, y } = tile;
    this.all.set(key, {
      ...{ key, slot, middle, reach, low, high, id: { face, level, x, y } },
      at: toPlace(middle),
      height: Math.hypot(...middle) - radius,
      cell: tileCell(radius, level),
      ...{ wanted: this.frame, needed: this.frame, drawn: -2, born: 0 },
    });
    return slot;
  }

  /** The eye and where it will be soon, from the planet's middle. The camera looks along the axes of the place. */
  update(eye: Readonly<Vec>, next: Readonly<Vec> | null, camera: PerspectiveCamera, time: number) {
    this.frame++;
    this.time = time;
    this.wishes.clear();
    this.sights.clear();
    this.show.length = 0;
    this.missing = 0;
    if (next) {
      this.setEye(next);
      for (let f = 0; f < 6; f++) this.lookFor(f, 0, 0, 0);
    }
    this.setEye(eye);
    const [low, top] = PIECES.heights;
    const t = Math.max(
      0,
      Math.min(1, Math.log((this.away - radius + 4000) / low) / Math.log(top / low)),
    );
    this.split = PIECES.split + (PIECES.splitHigh - PIECES.split) * t;
    this.setSides(camera);
    for (let f = 0; f < 6; f++) this.visit(f, 0, 0, 0);
    this.write(toPlace(eye));
    this.forget(0);
  }

  wanted(): Wish[] {
    const list = [...this.wishes.values()].sort((a, b) => a.score - b.score);
    // With no room left, only what is in sight is worth building: it takes the place of something that is not.
    return this.free.length < 12 ? list.filter((w) => this.sights.has(w.key)) : list;
  }

  private setEye(eye: Readonly<Vec>): void {
    for (let i = 0; i < 3; i++) this.eye[i] = eye[i]!;
    this.away = Math.hypot(...eye);
  }

  private write(eye: Vec): void {
    const { glide, fresh, period, own } = PIECES;
    const { split } = this;
    // The near ones first, so that they spare the far ones behind them.
    const far = (p: Piece) =>
      Math.hypot(p.at[0] - eye[0], p.at[1] - eye[1], p.at[2] - eye[2]) - p.reach;
    this.show.sort((a, b) => far(a) - far(b));
    this.show.forEach((piece, i) => {
      const { at, height, cell, slot, id, middle } = piece;
      // It lies down on its parent only where the parent was seen a moment ago. One that comes in from the side is
      // whole at once: nobody saw what was there before.
      if (piece.drawn < this.frame - 1) piece.born = this.followed(id) ? this.time : -1e9;
      piece.drawn = this.frame;
      const wide = 2 * cell * TILE.steps * split;
      const isTop = id.level === 0;
      const late = Math.max(0, 1 - (this.time - piece.born) / fresh);
      const n = i * own;
      this.owns.set([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]], n);
      this.ownSlots[n + 3] = slot;
      this.owns.set(
        [
          ...[isTop ? 1e20 : wide * glide[0], isTop ? 2e20 : wide * glide[1]],
          ...[isTop ? 0 : late * late * (3 - 2 * late), cell],
          ...[at[0] % period, at[1] % period, at[2] % period, height],
          ...[middle[0] / 1000, middle[1] / 1000, middle[2] / 1000, 0],
        ],
        n + 4,
      );
    });
  }

  /** Whether a coarser piece showed this ground in the last frame. */
  private followed({ face, level, x, y }: TileId): boolean {
    for (let up = 1; up <= level; up++)
      if (this.all.get(keyOf(face, level - up, x >> up, y >> up))?.drawn === this.frame - 1)
        return true;
    return false;
  }

  private setSides(camera: PerspectiveCamera): void {
    const e = camera.matrixWorld.elements;
    const high = Math.tan((camera.fov * Math.PI) / 360) + PIECES.margin;
    const wide = high * camera.aspect;
    const sets = [
      [0, -1, wide],
      [0, 1, wide],
      [4, -1, high],
      [4, 1, high],
    ] as const;
    sets.forEach(([column, sign, t], i) => {
      const side: Vec = [0, 0, 0];
      for (let k = 0; k < 3; k++) side[k] = e[column + k]! * sign - e[8 + k]! * t;
      const l = Math.hypot(...side);
      // The pieces are known in the planet's axes, so the sides are turned there.
      for (let k = 0; k < 3; k++)
        this.sides[i]![k] =
          (side[0] * FRAME[0]![k]! + side[1] * FRAME[1]![k]! + side[2] * FRAME[2]![k]!) / l;
    });
  }

  private boundsOf(f: number, l: number, x: number, y: number): number {
    const piece = this.all.get(keyOf(f, l, x, y));
    if (piece) {
      for (let k = 0; k < 3; k++) spot[k] = piece.middle[k]!;
      return piece.reach;
    }
    const wide = 2 / 2 ** l;
    directionOf(f, (x + 0.5) * wide - 1, (y + 0.5) * wide - 1, spot);
    const parent = this.all.get(keyOf(f, l - 1, x >> 1, y >> 1));
    const height = parent ? (parent.low + parent.high) / 2 : 0;
    for (let k = 0; k < 3; k++) spot[k]! *= radius + height;
    return tileCell(radius, l) * TILE.steps * 0.75;
  }

  private fromEye(): number {
    const { eye } = this;
    return Math.hypot(spot[0] - eye[0], spot[1] - eye[1], spot[2] - eye[2]);
  }

  /** Hidden behind the bulge of the planet. */
  private isBelow(reach: number): boolean {
    const floor = radius * 0.998 - 200;
    if (this.away <= floor) return false;
    const far = Math.hypot(...spot) + reach;
    const seen =
      Math.sqrt(this.away * this.away - floor * floor) +
      Math.sqrt(Math.max(0, far * far - floor * floor));
    return this.fromEye() - reach > seen;
  }

  private isInSight(reach: number): boolean {
    const x = spot[0] - this.eye[0];
    const y = spot[1] - this.eye[1];
    const z = spot[2] - this.eye[2];
    return this.sides.every((s) => s[0] * x + s[1] * y + s[2] * z > -reach);
  }

  /** In sight or not far beside it. */
  private isBeside(reach: number): boolean {
    return this.isInSight(reach + PIECES.beside * this.fromEye());
  }

  /** Whether a ball at a place, seen from the eye and in the axes of the place, is in the picture. */
  sees(at: Readonly<Vec>, reach: number): boolean {
    return this.sides.every((s) => {
      const side = FRAME.map((axis) => s[0] * axis[0] + s[1] * axis[1] + s[2] * axis[2]) as Vec;
      return side[0] * at[0] + side[1] * at[1] + side[2] * at[2] > -reach;
    });
  }

  private wish(f: number, l: number, x: number, y: number, score: number): void {
    const key = keyOf(f, l, x, y);
    const old = this.wishes.get(key);
    if (old && old.score <= score) return;
    this.wishes.set(key, { key, id: { face: f, level: l, x, y }, score });
  }

  get used(): number {
    return this.all.size;
  }

  /** Asks for what an eye here would need, and draws nothing. */
  private lookFor(f: number, l: number, x: number, y: number): void {
    const reach = this.boundsOf(f, l, x, y);
    if (this.isBelow(reach)) return;
    const wide = tileCell(radius, l) * TILE.steps;
    const near = Math.max(0, this.fromEye() - reach);
    const piece = this.all.get(keyOf(f, l, x, y));
    if (!piece) {
      this.wish(f, l, x, y, l + Math.log2(PIECES.later) + near / wide / 4);
      return;
    }
    piece.wanted = this.frame;
    if (l >= this.finest || near > wide * this.split || !this.isBeside(reach)) return;
    for (let c = 0; c < 4; c++) this.lookFor(f, l + 1, 2 * x + (c & 1), 2 * y + (c >> 1));
  }

  private visit(f: number, l: number, x: number, y: number): void {
    const reach = this.boundsOf(f, l, x, y);
    const piece = this.all.get(keyOf(f, l, x, y));
    if (piece) piece.wanted = this.frame;
    if (this.isBelow(reach)) return;
    const wide = tileCell(radius, l) * TILE.steps;
    const near = Math.max(0, this.fromEye() - reach);
    const sees = this.isInSight(reach);
    if (piece && sees) piece.needed = this.frame;
    const waits = Math.log2(PIECES.behind);
    if (!piece) {
      this.wish(f, l, x, y, l + (sees ? 0 : waits));
      if (sees) {
        this.missing++;
        this.sights.add(keyOf(f, l, x, y));
      }
      return;
    }
    if (l < this.finest && near < wide * this.split && this.isBeside(reach)) {
      let isWhole = true;
      for (let c = 0; c < 4; c++) {
        const [cx, cy] = [2 * x + (c & 1), 2 * y + (c >> 1)];
        const child = this.all.get(keyOf(f, l + 1, cx, cy));
        const isNear = this.isBeside(this.boundsOf(f, l + 1, cx, cy));
        if (!isNear && l >= PIECES.always) continue;
        if (child) {
          child.wanted = this.frame;
          if (sees && this.isInSight(this.boundsOf(f, l + 1, cx, cy))) child.needed = this.frame;
          continue;
        }
        const r = this.boundsOf(f, l + 1, cx, cy);
        if (this.isBelow(r)) continue;
        const isSeen = sees && this.isInSight(r);
        this.wish(f, l + 1, cx, cy, l + 1 + near / wide / 4 + (isSeen ? 0 : waits));
        if (!isSeen) continue;
        this.sights.add(keyOf(f, l + 1, cx, cy));
        isWhole = false;
        this.missing++;
      }
      if (isWhole) {
        for (let c = 0; c < 4; c++) {
          const [cx, cy] = [2 * x + (c & 1), 2 * y + (c >> 1)];
          if (l < PIECES.always || this.isBeside(this.boundsOf(f, l + 1, cx, cy)))
            this.visit(f, l + 1, cx, cy);
        }
        return;
      }
    }
    if (sees) this.show.push(piece);
  }

  /** Gives the oldest pieces back so that a few places stay free. For what is in sight, what is not has to go. */
  private forget(more: number, isUrgent = false): void {
    const spare = 16 + more;
    if (this.free.length >= spare) return;
    const last = (p: Piece) => (isUrgent ? p.needed : p.wanted);
    const old = [...this.all.values()]
      .filter((p) => p.id.level > PIECES.always && last(p) < this.frame)
      .sort((a, b) => last(a) - last(b))
      .slice(0, spare - this.free.length);
    for (const { key, slot } of old) {
      this.all.delete(key);
      this.free.push(slot);
    }
  }
}
