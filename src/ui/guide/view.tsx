import './guide.css';
import type { ComponentChildren, Ref } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Speaker } from '@/content/types';
import { CrewFace } from '../components/crew';
import {
  type Arrow,
  arrowTo,
  dimPath,
  type Hole,
  type Point,
  placeCard,
  type Rect,
  type Size,
} from './place';

const TUNING = {
  /** Length of the arrow's head, CSS pixels, and how far it opens, rad. */
  head: 13,
  wing: 0.5,
};

function ArrowMark({ arrow }: { arrow: Arrow }) {
  const { from, bend, to } = arrow;
  const angle = Math.atan2(to.y - bend.y, to.x - bend.x);
  const wing = (turn: number) =>
    `${to.x - TUNING.head * Math.cos(angle + turn)} ${to.y - TUNING.head * Math.sin(angle + turn)}`;
  const d = `M${from.x} ${from.y}Q${bend.x} ${bend.y} ${to.x} ${to.y}M${wing(TUNING.wing)}L${to.x} ${to.y}L${wing(-TUNING.wing)}`;
  return (
    <>
      <path class="stop-arrow stop-arrow--under" d={d} />
      <path class="stop-arrow" d={d} />
    </>
  );
}

export interface SpotlightProps {
  speaker?: Speaker | undefined;
  /** Shown before the text. */
  name?: string | undefined;
  text: string;
  /** What stays lit. Null dims everything and puts the card in the middle. */
  hole: Hole | null;
  /** The card goes somewhere else rather than cover this. */
  keep?: Rect | null;
  view: Size;
  /** What the game waits for: a line about a key, or a button. */
  children?: ComponentChildren;
  /** The control that ends the lessons. */
  skip?: ComponentChildren;
  /** With a button on it the card takes part in the keyboard navigation of the menus. */
  isDialog?: boolean;
  cardRef?: Ref<HTMLElement>;
}

/** Everything but one thing goes dark, and a card with one sentence points at it. Draws only what it is given. */
export function Spotlight(props: SpotlightProps) {
  const { speaker, name, text, hole, keep, view, children, skip, isDialog = false } = props;
  const card = useRef<HTMLElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const next = { w: el.offsetWidth, h: el.offsetHeight };
    if (next.w !== size?.w || next.h !== size.h) setSize(next);
  });
  const at: Point | null = size && placeCard(hole, size, view, keep);
  const arrow = hole && at && size ? arrowTo(hole, { ...at, ...size }) : null;
  return (
    <div class="stop">
      <svg class="stop-dim" viewBox={`0 0 ${view.w} ${view.h}`} aria-hidden="true">
        <path class="stop-shade" fill-rule="evenodd" d={dimPath(hole, view)} />
        {hole && (
          <rect
            class="stop-rim"
            x={hole.x}
            y={hole.y}
            width={hole.w}
            height={hole.h}
            rx={hole.round}
          />
        )}
        {arrow && <ArrowMark arrow={arrow} />}
      </svg>
      <section
        ref={card}
        class="stop-card"
        role={isDialog ? 'dialog' : 'status'}
        aria-label={text}
        data-nav-scope={isDialog ? '' : undefined}
        // Measured before it is placed. Not hidden by `visibility`, which would keep the focus out.
        style={at ? { left: `${at.x}px`, top: `${at.y}px` } : { opacity: 0 }}
      >
        {speaker && <CrewFace who={speaker} class="stop-face" />}
        <div class="stop-body">
          <p class="stop-text">
            {name && <b>{name}</b>} {text}
          </p>
          <div class="stop-foot">
            {children}
            {skip}
          </div>
        </div>
      </section>
    </div>
  );
}
