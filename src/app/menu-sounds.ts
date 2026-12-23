import type { UiActions } from '@/contracts';
import type { MusicalAudio } from './types';

/** Everything that can be pressed in the menus. */
const CONTROLS = 'button, a[href], input, select, [role="button"], [tabindex]:not([tabindex="-1"])';

/** The same actions, each with its sound. A new deal and a card with a price sound like a purchase. */
export function withSounds(
  silent: UiActions,
  audio: MusicalAudio,
  isPaid: (card: number) => boolean,
): UiActions {
  // A copy, because the caller may write the result over the very object it passed in.
  const actions = { ...silent };
  const play: NonNullable<MusicalAudio['playUi']> = (name) => audio.playUi?.(name);
  // A copy, because the caller may put the result back into the same object.
  const silent = { ...actions };
  const { rerollUpgrades } = silent;
  return {
    ...silent,
    startRun(config) {
      play('uiSelect');
      silent.startRun(config);
    },
    chooseDestination(nodeId) {
      play('uiSelect');
      silent.chooseDestination(nodeId);
    },
    chooseUpgrade(card) {
      play(card !== null && isPaid(card) ? 'uiPurchase' : 'uiSelect');
      silent.chooseUpgrade(card);
    },
    ...(rerollUpgrades && {
      rerollUpgrades() {
        play('uiPurchase');
        rerollUpgrades();
      },
    }),
    chooseLane(lane) {
      play('uiSelect');
      silent.chooseLane(lane);
    },
    pause(paused) {
      play(paused ? 'uiBack' : 'uiSelect');
      silent.pause(paused);
    },
    abandonRun() {
      play('uiBack');
      silent.abandonRun();
    },
    backToTitle() {
      play('uiBack');
      silent.backToTitle();
    },
  };
}

/** A tick when the pointer or the keyboard reaches a control, once per control. */
export function connectHoverSounds(ui: HTMLElement, audio: MusicalAudio): void {
  let last: Element | null = null;
  const reach = ({ target }: Event) => {
    const control = target instanceof Element ? target.closest(CONTROLS) : null;
    if (control && control !== last) audio.playUi?.('uiHover');
    last = control;
  };
  ui.addEventListener('pointerover', reach);
  ui.addEventListener('focusin', reach);
}
