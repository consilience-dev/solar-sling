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
  /** The arrow stops this far from both ends, and bends by this share of its length. */
  clear: 9,
  bend: 0.16,
};

const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(v, high));

/** Beside, under or over the hole: where the most room is left after the card. Sideways wins a tie. */
export function placeCard(hole: Rect | null, card: Size, view: Size): Point {
  const { edge, gap, minGap } = TUNING;
  const maxX = Math.max(edge, view.w - card.w - edge);
  const maxY = Math.max(edge, view.h - card.h - edge);
  if (!hole) return { x: (view.w - card.w) / 2, y: (view.h - card.h) / 2 };
  const rooms = [
    { side: 'right', room: view.w - (hole.x + hole.w) - card.w - edge },
    { side: 'left', room: hole.x - card.w - edge },
    { side: 'below', room: view.h - (hole.y + hole.h) - card.h - edge },
    { side: 'above', room: hole.y - card.h - edge },
  ];
  const best = rooms.reduce((a, b) => (b.room > a.room ? b : a));
  const away = clamp(best.room, minGap, gap);
  const alongX = clamp(hole.x + hole.w / 2 - card.w / 2, edge, maxX);
  const alongY = clamp(hole.y + hole.h / 2 - card.h / 2, edge, maxY);
  switch (best.side) {
    case 'right':
      return { x: clamp(hole.x + hole.w + away, edge, maxX), y: alongY };
    case 'left':
      return { x: clamp(hole.x - away - card.w, edge, maxX), y: alongY };
    case 'below':
      return { x: alongX, y: clamp(hole.y + hole.h + away, edge, maxY) };
    default:
      return { x: alongX, y: clamp(hole.y - away - card.h, edge, maxY) };
  }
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
