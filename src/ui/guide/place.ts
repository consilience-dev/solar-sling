/** Where the card of a stop goes, and the arrow from it to the thing it is about. All in CSS pixels. */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Hole extends Rect {
  /** Corner radius. Half the size makes a circle. */
  round: number;
}
export interface Size {
  w: number;
  h: number;
}
export interface Point {
  x: number;
  y: number;
}

const TUNING = {
  /** Room for the arrow between the hole and the card, and the least there may be. */
  gap: 74,
  minGap: 26,
  edge: 16,
  /** Air around what the card must not cover. */
  keep: 8,
  /** The arrow stops this far from both ends, and bends by this share of its length. */
  clear: 9,
  bend: 0.16,
};

const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(v, high));

const isTouching = (a: Rect, b: Rect, air: number) =>
  a.x < b.x + b.w + air && a.x + a.w > b.x - air && a.y < b.y + b.h + air && a.y + a.h > b.y - air;

/**
 * Beside, under or over the hole: where the most room is left after the card. Sideways wins a tie. The card
 * slides along the hole, or takes the next best side, rather than lie over `keep`.
 */
export function placeCard(
  hole: Rect | null,
  card: Size,
  view: Size,
  keep: Rect | null = null,
): Point {
  const { edge, gap, minGap } = TUNING;
  const maxX = Math.max(edge, view.w - card.w - edge);
  const maxY = Math.max(edge, view.h - card.h - edge);
  const centre = { x: (view.w - card.w) / 2, y: (view.h - card.h) / 2 };
  if (!hole) return centre;
  const roomX = { after: view.w - (hole.x + hole.w), before: hole.x };
  const roomY = { after: view.h - (hole.y + hole.h), before: hole.y };
  const away = (room: number) => clamp(room, minGap, gap);
  const alongX = hole.x + hole.w / 2 - card.w / 2;
  const alongY = hole.y + hole.h / 2 - card.h / 2;
  const slideX = keep ? [keep.x - card.w - minGap, keep.x + keep.w + minGap] : [];
  const slideY = keep ? [keep.y - card.h - minGap, keep.y + keep.h + minGap] : [];
  const beside = (room: number, xOf: (away: number) => number) => ({
    room,
    spots: [alongY, ...slideY].map((y) => ({ x: xOf(away(room)), y })),
  });
  const over = (room: number, yOf: (away: number) => number) => ({
    room,
    spots: [alongX, ...slideX].map((x) => ({ x, y: yOf(away(room)) })),
  });
  const spots = [
    beside(roomX.after - card.w - edge, (d) => hole.x + hole.w + d),
    beside(roomX.before - card.w - edge, (d) => hole.x - d - card.w),
    over(roomY.after - card.h - edge, (d) => hole.y + hole.h + d),
    over(roomY.before - card.h - edge, (d) => hole.y - d - card.h),
  ]
    .sort((a, b) => b.room - a.room)
    .flatMap((side) => side.spots)
    .map(({ x, y }) => ({ x: clamp(x, edge, maxX), y: clamp(y, edge, maxY) }));
  const isFree = (at: Point) => {
    const box = { ...at, ...card };
    return !isTouching(box, hole, 0) && !(keep && isTouching(box, keep, TUNING.keep));
  };
  return spots.find(isFree) ?? spots[0] ?? centre;
}

const middle = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Where the line from the middle of a box toward a point leaves the box. */
function edgeToward(box: Rect, to: Point, isRound: boolean): Point {
  const from = middle(box);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const reach = isRound
    ? Math.max(box.w, box.h) / 2
    : Math.min(
        dx === 0 ? Number.POSITIVE_INFINITY : (box.w / 2 / Math.abs(dx)) * length,
        dy === 0 ? Number.POSITIVE_INFINITY : (box.h / 2 / Math.abs(dy)) * length,
      );
  return {
    x: from.x + (dx / length) * (reach + TUNING.clear),
    y: from.y + (dy / length) * (reach + TUNING.clear),
  };
}

export interface Arrow {
  from: Point;
  bend: Point;
  to: Point;
}

/** Null when the card touches or covers the hole. */
export function arrowTo(hole: Hole, card: Rect): Arrow | null {
  const isRound = hole.round >= Math.min(hole.w, hole.h) / 2 - 1;
  const from = edgeToward(card, middle(hole), false);
  const to = edgeToward(hole, middle(card), isRound);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const a = middle(card);
  const b = middle(hole);
  if (dx * (b.x - a.x) + dy * (b.y - a.y) <= 0) return null;
  const bend = {
    x: (from.x + to.x) / 2 - dy * TUNING.bend,
    y: (from.y + to.y) / 2 + dx * TUNING.bend,
  };
  return { from, bend, to };
}

/** The whole screen with the hole cut out, as an SVG path for `fill-rule: evenodd`. */
export function dimPath(hole: Hole | null, view: Size): string {
  const all = `M0 0H${view.w}V${view.h}H0Z`;
  if (!hole) return all;
  const { x, y, w, h } = hole;
  const r = Math.min(hole.round, w / 2, h / 2);
  const arc = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  return `${all}M${x + r} ${y}h${w - 2 * r}${arc(r, r)}v${h - 2 * r}${arc(-r, r)}h${2 * r - w}${arc(-r, -r)}v${2 * r - h}${arc(r, -r)}Z`;
}
