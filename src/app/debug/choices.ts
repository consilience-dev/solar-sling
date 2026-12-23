import { ARCHETYPE_NAMES, ENDINGS, PERKS, SUPPLIES, UPGRADES } from '@/content';
import type { UpgradeCard } from '@/contracts';
import type { UiStore } from '@/ui';
import type { Game } from '../game';

interface Option {
  label: string;
  detail: string;
  disabled?: boolean;
  pick(): void;
}
interface Card {
  title: string;
  lines: string[];
  options: Option[];
}

const CONTROLS = 'button, [role="button"], a[href], [tabindex]:not([tabindex="-1"])';

const TUNING = {
  /** Frames a new choice waits for the interface to draw its own screen before the plain menu steps in. */
  patienceFrames: 3,
};

/**
 * Plain menus for the choices of a run. They step in when the interface offers fewer controls than there
 * are choices, and so disappear by themselves once the real screens exist.
 */
export function createFallbackChoices(root: HTMLElement, game: Game, store: UiStore): () => void {
  const panel = document.createElement('div');
  panel.className = 'ui-screen ui-screen--dim';
  panel.setAttribute('role', 'region');
  /** The choice the panel shows now. */
  let shown: string | null = null;
  /** The choice of the last frame, and for how many frames it has been waiting. */
  let asked: string | null = null;
  let waited = 0;

  const hide = () => {
    panel.remove();
    shown = null;
  };

  /** Controls the interface itself offers, without the buttons of the plain menu. */
  const ownControls = () => {
    let count = 0;
    for (const control of root.querySelectorAll(CONTROLS)) if (!panel.contains(control)) count++;
    return count;
  };

  function draw(card: Card, key: string) {
    const box = document.createElement('div');
    box.className = 'ui-panel';
    box.style.cssText =
      'display:grid;gap:var(--s-3);width:min(92vw,calc(560 * var(--u)));background:var(--glass)';
    const title = document.createElement('h2');
    title.className = 'ui-heading';
    title.textContent = card.title;
    box.append(title);
    for (const line of card.lines) {
      const p = document.createElement('p');
      p.textContent = line;
      box.append(p);
    }
    for (const option of card.options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ui-btn';
      button.style.cssText = 'justify-content:space-between;text-align:left';
      button.disabled = option.disabled ?? false;
      const label = document.createElement('span');
      label.textContent = option.label;
      const detail = document.createElement('small');
      detail.textContent = option.detail;
      button.append(label, detail);
      button.addEventListener('click', option.pick);
      box.append(button);
    }
    panel.replaceChildren(box);
    panel.setAttribute('aria-label', card.title);
    panel.dataset.navScope = '';
    // Inside the interface's own root, so its keyboard and gamepad navigation covers these buttons.
    (root.querySelector('.ui-root') ?? root).append(panel);
    shown = key;
    box.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }

  /**
   * Call once per frame. The interface draws a new screen a moment after the mode changes, so the controls
   * are counted again every frame: a new choice waits a few frames, and the plain menu leaves as soon as the
   * real screen is there.
   */
  return function update() {
    const card = store.paused.peek() ? null : describe(game);
    if (!card) {
      if (shown !== null) hide();
      asked = null;
      return;
    }
    const key = JSON.stringify([game.mode, card.title, card.lines, card.options]);
    if (key === asked) waited++;
    else {
      // Buttons of an older choice must not stay up while the new one waits.
      if (shown !== null) hide();
      asked = key;
      waited = 0;
    }
    if (ownControls() >= card.options.length) {
      if (shown !== null) hide();
      return;
    }
    if (key !== shown && waited >= TUNING.patienceFrames) draw(card, key);
  };
}

const loot = (kinds: readonly string[]) => (kinds.length > 0 ? ` · ${kinds.join(', ')}` : '');

function describe(game: Game): Card | null {
  if (game.isChoosingLane) return laneCard(game);
  switch (game.mode) {
    case 'map':
      return mapCard(game);
    case 'upgrade':
      return offerCard(game);
    case 'ending':
      return endingCard(game);
    default:
      return null;
  }
}

function laneCard(game: Game): Card {
  const spec = game.session.spec!;
  const names = { port: 'Left lane', centre: 'Centre lane', starboard: 'Right lane' };
  // The centre lane first, because it is the safe default.
  const order = spec.entryLanes
    .map((lane, index) => ({ lane, index }))
    .sort((a, b) => Number(b.lane.label === 'centre') - Number(a.lane.label === 'centre'));
  const lines =
    game.mode === 'finale'
      ? ['Slow down and hold on to the diner until the ring fills. That is where the food is.']
      : [
          'Hold Space or the mouse button near a world to swing around it. Let go to fly off.',
          'Leave in the direction the world is moving to gain speed. W and S reel the line in and out, A and D steer, Shift boosts.',
        ];
  return {
    title: `Entering ${spec.name}`,
    lines,
    options: order.map(({ lane, index }) => ({
      label: names[lane.label],
      detail: '',
      pick: () => game.chooseLane(index),
    })),
  };
}

function mapCard(game: Game): Card {
  const { run, map } = game.session;
  const heading = Math.round((run.exitBearing * 180) / Math.PI);
  const routes = map.edges.filter((e) => e.from === run.nodeId);
  return {
    title: 'Where to next?',
    lines: [
      `Stop ${run.layer + 1} of ${map.layers.length}. You are flying ${side(heading)}. Turning costs fuel.`,
      'In flight: steer with the mouse or WASD through the blue rings. Space boosts.',
    ],
    options: routes.map((e) => {
      const node = map.nodes[e.to]!;
      const { preview } = node;
      return {
        label: `${node.name} (${ARCHETYPE_NAMES[node.archetype]})`,
        detail: `${side(Math.round((e.bearing * 180) / Math.PI))} · speed ${preview.boost}/5 · risk ${preview.risk}/5${loot(preview.loot)}`,
        pick: () => game.chooseDestination(e.to),
      };
    }),
  };
}

const side = (degrees: number): string =>
  degrees === 0 ? 'straight ahead' : `${Math.abs(degrees)}° ${degrees > 0 ? 'right' : 'left'}`;

function offerCard(game: Game): Card {
  const { run } = game.session;
  const cards = (run.offer?.cards ?? []).map((card, i): Option => {
    const about = cardText(card);
    const { scrap, exotic } = card.cost;
    const price = [scrap && `${scrap} scrap`, exotic && `${exotic} exotic`].filter(Boolean);
    return {
      label: `${about.name}${card.level ? ` ${card.level}` : ''}`,
      detail: `${about.description} · ${price.join(' + ') || 'free'}`,
      disabled: !card.affordable,
      pick: () => game.chooseUpgrade(i),
    };
  });
  return {
    title: 'Pick one',
    lines: [`You have ${Math.floor(run.res.scrap)} scrap and ${run.res.exotic} exotic matter.`],
    options: [...cards, { label: 'Skip', detail: '', pick: () => game.chooseUpgrade(null) }],
  };
}

function cardText({ kind, id }: UpgradeCard): { name: string; description: string } {
  const texts: Record<string, { name: string; description: string }> =
    kind === 'upgrade' ? UPGRADES : SUPPLIES;
  const found = kind === 'perk' ? PERKS.find((p) => p.id === id) : texts[id];
  return found ?? { name: id, description: '' };
}

function endingCard(game: Game): Card {
  const { run, map } = game.session;
  const text = ENDINGS[run.status === 'active' ? 'abandoned' : run.status];
  const { difficulty, length } = run.config;
  return {
    title: text.heading,
    lines: [
      text.summaries[run.config.seed % text.summaries.length]!,
      text.hint,
      `Reached stop ${run.layer + 1} of ${map.layers.length}. Top speed ${Math.tanh(run.maxW).toFixed(4)} c.`,
      `${Math.round(run.shipYears).toLocaleString('en')} years passed on board, ${Math.round(run.galaxyYears).toLocaleString('en')} in the galaxy.`,
    ],
    options: [
      {
        label: 'Fly again',
        detail: '',
        pick: () =>
          game.deps.store.actions.startRun({ seed: null, difficulty, length, daily: false }),
      },
      { label: 'Back to title', detail: '', pick: () => game.backToTitle() },
    ],
  };
}
