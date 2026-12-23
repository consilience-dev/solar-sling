// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { UpgradeCard } from '@/contracts';
import { defaultQuality } from '@/render/core/quality';
import type { Game } from '../game';
import { createStore } from '../store';
import { createFallbackChoices } from './choices';

const FRAMES = 10;
const PANEL = '[role="region"]';

const card = (id: string): UpgradeCard =>
  ({
    kind: 'upgrade',
    id,
    level: 1,
    cost: { scrap: 15, exotic: 0 },
    affordable: true,
  }) as UpgradeCard;

/** A game that is waiting on the upgrade screen with three cards, so four choices with Skip. */
function upgradeGame(): Game {
  const run = {
    offer: { cards: [card('a'), card('b'), card('c')] },
    res: { scrap: 25, exotic: 0 },
  };
  return { isChoosingLane: false, mode: 'upgrade', session: { run } } as unknown as Game;
}

/** What the interface draws once it has caught up with the mode: a screen with its own buttons. */
function drawRealScreen(root: HTMLElement, buttons: number): void {
  const screen = document.createElement('section');
  for (let i = 0; i < buttons; i++) screen.append(document.createElement('button'));
  root.append(screen);
}

describe('fallback choices', () => {
  let root: HTMLElement;
  let update: () => void;

  beforeEach(() => {
    document.body.replaceChildren();
    root = document.createElement('div');
    document.body.append(root);
    update = createFallbackChoices(root, upgradeGame(), createStore(defaultQuality('high')));
  });

  it('stays away when the interface draws its own screen right after the mode change', () => {
    // The frame of the mode change: the interface has not drawn the new screen yet.
    update();
    drawRealScreen(root, 4);
    for (let i = 0; i < FRAMES; i++) update();
    expect(root.querySelector(PANEL)).toBeNull();
  });

  it('steps in when the interface offers fewer controls than there are choices', () => {
    drawRealScreen(root, 1);
    for (let i = 0; i < FRAMES; i++) update();
    expect(root.querySelectorAll(`${PANEL} button`)).toHaveLength(4);
  });

  it('does not take its own buttons for a real screen', () => {
    for (let i = 0; i < FRAMES; i++) update();
    const panel = root.querySelector(PANEL);
    for (let i = 0; i < FRAMES; i++) update();
    expect(root.querySelector(PANEL)).toBe(panel);
  });

  it('leaves when the real screen arrives late', () => {
    for (let i = 0; i < FRAMES; i++) update();
    expect(root.querySelector(PANEL)).not.toBeNull();
    drawRealScreen(root, 4);
    update();
    expect(root.querySelector(PANEL)).toBeNull();
  });
});
