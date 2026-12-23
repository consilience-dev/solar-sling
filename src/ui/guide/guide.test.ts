// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGuide, type GuideHandle, type Lesson } from '.';
import { arrowTo, placeCard } from './place';

const VIEW = { w: 1280, h: 720 };
const CARD = { w: 430, h: 130 };

describe('place of the card', () => {
  const holes = [
    { x: 40, y: 20, w: 260, h: 110 },
    { x: 980, y: 20, w: 260, h: 110 },
    { x: 40, y: 620, w: 260, h: 80 },
    { x: 540, y: 300, w: 60, h: 60 },
    { x: 140, y: 230, w: 1000, h: 400 },
  ];
  it.each(holes)('leaves the lit thing free and stays on the screen: $x $y', (hole) => {
    const at = placeCard(hole, CARD, VIEW);
    expect(at.x).toBeGreaterThanOrEqual(0);
    expect(at.y).toBeGreaterThanOrEqual(0);
    expect(at.x + CARD.w).toBeLessThanOrEqual(VIEW.w);
    expect(at.y + CARD.h).toBeLessThanOrEqual(VIEW.h);
    const isApart =
      at.x >= hole.x + hole.w ||
      at.x + CARD.w <= hole.x ||
      at.y >= hole.y + hole.h ||
      at.y + CARD.h <= hole.y;
    expect(isApart).toBe(true);
  });

  it.each([
    [
      { w: 1280, h: 720 },
      CARD,
      { x: 560, y: 180, w: 120, h: 120 },
      { x: 560, y: 420, w: 160, h: 90 },
    ],
    [
      { w: 800, h: 450 },
      { w: 314, h: 122 },
      { x: 360, y: 90, w: 100, h: 100 },
      { x: 350, y: 260, w: 110, h: 70 },
    ],
    [
      { w: 390, h: 844 },
      { w: 314, h: 122 },
      { x: 60, y: 260, w: 120, h: 120 },
      { x: 130, y: 470, w: 150, h: 110 },
    ],
  ])('keeps clear of the ship when another place has room: $w', (view, card, hole, ship) => {
    const at = placeCard(hole, card, view, ship);
    const isApart = (b: typeof ship) =>
      at.x >= b.x + b.w || at.x + card.w <= b.x || at.y >= b.y + b.h || at.y + card.h <= b.y;
    expect(isApart(ship)).toBe(true);
    expect(isApart(hole)).toBe(true);
  });

  it('draws the arrow from the card to the thing, and none when they touch', () => {
    const hole = { x: 40, y: 20, w: 260, h: 110, round: 14 };
    const arrow = arrowTo(hole, { x: 400, y: 20, ...CARD })!;
    expect(arrow.from.x).toBeLessThan(400);
    expect(arrow.to.x).toBeGreaterThan(300);
    expect(arrow.to.x).toBeLessThan(arrow.from.x);
    expect(arrowTo(hole, { x: 305, y: 20, ...CARD })).toBeNull();
  });
});

describe('guide on a page of its own', () => {
  const lessons: Lesson[] = [
    { id: 'hold', text: 'Hold it.', key: 'Space', verb: 'Hold', until: { action: 'hold' } },
    { id: 'wait', text: 'Look.', until: { seconds: 2 } },
    { id: 'read', text: 'Read.', until: { key: true } },
  ];
  let mount: HTMLElement;
  let log: string[];
  let guide: GuideHandle;
  beforeEach(() => {
    mount = document.createElement('div');
    document.body.append(mount);
    log = [];
    guide = createGuide({
      mount,
      lessons,
      target: () => ({ x: 10, y: 10, w: 50, h: 50, round: true }),
      onFreeze: (id) => log.push(`freeze ${id}`),
      onResume: (id, skipped) => log.push(`resume ${id} ${skipped}`),
    });
  });
  afterEach(() => {
    guide.dispose();
    mount.remove();
  });
  const press = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code }));

  it('freezes, waits for the action it asks for, and is given once', () => {
    expect(guide.show('hold')).toBe(true);
    expect(mount.textContent).toContain('Hold it.');
    guide.frame(1);
    expect(guide.did('boost')).toBe(false);
    press('KeyX');
    expect(guide.active).toBe('hold');
    expect(guide.did('hold')).toBe(true);
    expect(log).toEqual(['freeze hold', 'resume hold false']);
    expect(mount.textContent).toBe('');
    expect(guide.show('hold')).toBe(false);
  });

  it('is not passed by a reflex', () => {
    guide.show('hold');
    guide.frame(0.1);
    expect(guide.did('hold')).toBe(false);
  });

  it('ends by itself, or with any key, when the lesson says so', () => {
    guide.show('wait');
    guide.frame(1.9);
    expect(guide.active).toBe('wait');
    guide.frame(0.2);
    expect(guide.active).toBeNull();
    guide.show('read');
    guide.frame(1);
    press('KeyX');
    expect(guide.active).toBeNull();
  });

  it('names the control of the device in use, and lets the page skip and go on', () => {
    guide.dispose();
    let isPad = false;
    guide = createGuide({
      mount,
      lessons: [
        {
          id: 'hold',
          text: 'Hold it.',
          key: () => (isPad ? 'A' : 'Space'),
          until: { action: 'x' },
        },
        { id: 'read', text: () => (isPad ? 'Pad.' : 'Keys.'), until: { key: true } },
      ],
      target: () => null,
      skipKey: () => (isPad ? 'Y' : 'T'),
      onFreeze: () => {},
      onResume: (id, skipped) => log.push(`${id} ${skipped}`),
    });
    const caps = () => [...mount.querySelectorAll('kbd')].map((k) => k.textContent).sort();
    guide.show('hold');
    expect(caps()).toEqual(['Space', 'T']);
    isPad = true;
    guide.frame(1);
    expect(caps()).toEqual(['A', 'Y']);
    guide.press();
    expect(guide.active).toBe('hold');
    guide.skip();
    guide.show('read');
    expect(mount.textContent).toContain('Pad.');
    guide.frame(1);
    guide.press();
    expect(log).toEqual(['hold true', 'read false']);
  });

  it('shows one lesson at a time, and one key skips only that one', () => {
    guide.show('hold');
    expect(guide.show('wait')).toBe(false);
    press('KeyT');
    expect(log.at(-1)).toBe('resume hold true');
    expect(guide.show('wait')).toBe(true);
    guide.skipAll();
    expect(guide.show('read')).toBe(false);
  });
});
