import type { UiActions } from '@/contracts';
import './travel-card.css';

const TUNING = {
  /** Frames drawn behind the card before it goes, so that it never uncovers a half-finished picture. */
  framesBehind: 2,
  /** Milliseconds to wait for the card to be painted, at most. A hidden page paints nothing. */
  paintLimit: 150,
};

export interface TravelCard {
  /** Shows `text` and resolves once it is on screen. */
  show(text: string): Promise<void>;
  /** Call every frame. Takes the card away once the game has drawn the next place. */
  frame(isBusy: boolean): void;
}

/** A picture over the wait between two places, because painting one can keep the page busy for a moment. */
export function createTravelCard(parent: HTMLElement): TravelCard {
  const card = document.createElement('div');
  card.className = 'travel-card';
  card.setAttribute('role', 'status');
  const sky = document.createElement('div');
  sky.className = 'travel-card-sky';
  const words = document.createElement('div');
  card.append(sky, words);
  parent.append(card);
  let isWaiting = false;
  let framesLeft = -1;
  return {
    async show(text) {
      words.textContent = text;
      card.classList.add('is-shown');
      isWaiting = true;
      framesLeft = TUNING.framesBehind;
      await new Promise<void>((done) => {
        setTimeout(done, TUNING.paintLimit);
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      });
      isWaiting = false;
    },
    frame(isBusy) {
      if (framesLeft < 0 || isWaiting || isBusy) return;
      if (framesLeft-- === 0) card.classList.remove('is-shown');
    },
  };
}

/**
 * The same actions. Those that travel first put up the card, and are ignored while one is under way. A flight that is
 * ready needs no card: the camera swings straight from the map into it.
 */
export function withTravelCard(
  actions: UiActions,
  show: TravelCard['show'],
  nameOf: (nodeId: number) => string,
  isFlightReady: () => boolean,
): UiActions {
  let isLeaving = false;
  const travel = (text: string, go: () => void) => {
    if (isLeaving) return;
    isLeaving = true;
    void show(text).then(() => {
      isLeaving = false;
      go();
    });
  };
  const { startRun, chooseDestination } = actions;
  return {
    ...actions,
    startRun: (config) => travel('Starting the engine', () => startRun(config)),
    chooseDestination: (nodeId) => {
      if (isFlightReady() && !isLeaving) chooseDestination(nodeId);
      else travel(`Off to ${nameOf(nodeId)}`, () => chooseDestination(nodeId));
    },
  };
}
