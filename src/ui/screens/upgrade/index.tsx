import './upgrade.css';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { RESOURCES, UI } from '@/content';
import type { PaletteId, RunState, UpgradeCard, UpgradeOffer } from '@/contracts';
import { derive } from '@/core';
import { Button, Panel, Screen } from '../../components/controls';
import { HexNutIcon, StarIcon } from '../../components/icons';
import { useStore } from '../../context';
import { RouteStrip } from '../../journey';
import { Backdrop } from '../../paint/backdrop';
import { canBuy, OfferCard } from './card';
import { type Remark, remarkOn } from './remarks';
import { doggyBag } from './state';
import { CrewRemark, DoggyBag, Purse, StageSummary } from './summary';
import { TEXT } from './text';

export { doggyBag } from './state';

const TUNING = {
  /** Presses this soon after the screen appears were meant for the ship, not for the shop. */
  armMs: 300,
  /** Room for rounding before a pantry counts as filled past its brim. */
  brimSlack: 0.05,
  /** The sky when the app does not say which system was flown. */
  palette: 'indigo' as PaletteId,
};

/** The accessible name the interface shell announces. */
const LABEL = 'Upgrades';

const slotKey = (card: UpgradeCard): string => `${card.kind}:${card.id}`;

/**
 * Sends each choice once. An answer locks the offer until the app shows a new one, so a double click
 * cannot buy twice. Leaving is only locked by leaving.
 */
function useChoice(offer: UpgradeOffer | null) {
  const { actions } = useStore();
  const openedAt = useRef(performance.now());
  const answered = useRef<UpgradeOffer | null>(null);
  const hasLeft = useRef(false);
  return (index: number | null) => {
    if (hasLeft.current || performance.now() - openedAt.current < TUNING.armMs) return;
    if (index === null) hasLeft.current = true;
    else if (answered.current === offer) return;
    answered.current = offer;
    actions.chooseUpgrade(index);
  };
}

/** Number keys press the card with that number, while this screen is on top. */
function useNumberKeys() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !/^[1-9]$/.test(e.key)) return;
      const root = ref.current;
      if (!root || root.closest('[inert]')) return;
      const card = root.querySelectorAll<HTMLElement>('.offer-card')[Number(e.key) - 1];
      if (!card) return;
      e.preventDefault();
      card.focus({ preventScroll: true });
      card.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return ref;
}

interface OfferProps {
  run: RunState;
  offer: UpgradeOffer;
  remark: Remark | null;
  choose(index: number | null): void;
}

/** Deals new cards, for scrap or on the house. Hidden unless the run offers it. */
function Reroll({ run, offer }: Pick<OfferProps, 'run' | 'offer'>) {
  const { actions } = useStore();
  const dealt = useRef<UpgradeOffer | null>(null);
  const { reroll } = offer;
  if (!reroll || !actions.rerollUpgrades) return null;
  const { scrap, exotic } = reroll;
  const canPay = run.res.scrap >= scrap && run.res.exotic >= exotic;
  return (
    <Button
      class="offer-reroll"
      disabled={!canPay}
      onClick={() => {
        // One press, one deal, until the new cards arrive.
        if (dealt.current === offer) return;
        dealt.current = offer;
        actions.rerollUpgrades?.();
      }}
    >
      {TEXT.reroll}
      <span class="offer-reroll-price ui-num">
        {scrap === 0 && exotic === 0 && TEXT.oneFree}
        {scrap > 0 && (
          <span style={{ color: 'var(--c-scrap)' }}>
            <HexNutIcon />
            {scrap}
            <span class="ui-sr">{RESOURCES.scrap.name}</span>
          </span>
        )}
        {exotic > 0 && (
          <span style={{ color: 'var(--c-exotic)' }}>
            <StarIcon />
            {exotic}
            <span class="ui-sr">{RESOURCES.exotic.name}</span>
          </span>
        )}
      </span>
    </Button>
  );
}

/** What the ship carries, and how far it still has to go. */
function OfferSide({ run }: { run: RunState }) {
  return (
    <div class="offer-side">
      <Purse run={run} />
      <RouteStrip />
    </div>
  );
}

function PickOne({ run, offer, remark, choose }: OfferProps) {
  const stage = run.history.at(-1);
  const { map } = useStore().data.value;
  const boostFactor = map?.nodes.find((n) => n.id === stage?.nodeId)?.boostFactor ?? 1;
  const first = offer.cards.findIndex((card) => canBuy(card, run));
  const isDraft =
    stage?.medal !== undefined &&
    offer.cards.every(({ cost }) => cost.scrap === 0 && cost.exotic === 0);
  const medal = stage?.medal ?? 0;
  const hasFreeDeal = offer.reroll?.scrap === 0 && offer.reroll.exotic === 0;
  const line = medal === 3 && !hasFreeDeal ? TEXT.goldDealt : TEXT.draft[medal];
  const subtitle = isDraft ? line : UI.upgrade.subtitle;
  return (
    <>
      <header class="offer-head">
        <div>
          <h2 class="ui-heading">
            {offer.cards.length === 1 ? UI.upgrade.titleSingle : UI.upgrade.title}
          </h2>
          <p>{subtitle}</p>
        </div>
        <OfferSide run={run} />
      </header>
      {stage && (
        <section class="offer-report">
          <StageSummary stage={stage} boostFactor={boostFactor} stars={run.stars} />
          {remark && <CrewRemark remark={remark} />}
        </section>
      )}
      <div data-point="offers" class="offer-cards" data-count={offer.cards.length}>
        {offer.cards.map((card, i) => (
          <OfferCard
            key={i}
            card={card}
            run={run}
            hotkey={i + 1}
            autofocus={i === first}
            onPick={() => choose(i)}
          />
        ))}
      </div>
      <div class="offer-actions">
        <Reroll run={run} offer={offer} />
        <Button class="offer-leave" autofocus={first < 0} onClick={() => choose(null)}>
          {UI.upgrade.skip}
        </Button>
      </div>
    </>
  );
}

function Kiosk({ run, offer, remark, choose }: OfferProps) {
  // The stock as it was on arrival: a bought card leaves a "sold" sign, so nothing moves and the
  // number keys keep their meaning.
  const stock = useRef<UpgradeCard[]>(offer.cards);
  const slots = stock.current.map((card, i) => {
    const index = offer.cards.findIndex((c) => slotKey(c) === slotKey(card));
    return { card: offer.cards[index] ?? card, index, hotkey: i + 1 };
  });
  const first = slots.find(({ card, index }) => index >= 0 && canBuy(card, run));
  const shelf = (wanted: (card: UpgradeCard) => boolean) =>
    slots
      .filter(({ card }) => wanted(card))
      .map(({ card, index, hotkey }) => (
        <OfferCard
          key={slotKey(card)}
          card={card}
          run={run}
          hotkey={hotkey}
          sold={index < 0}
          autofocus={hotkey === first?.hotkey}
          onPick={() => choose(index)}
        />
      ));
  const isGift = doggyBag.value > 0 || run.res.snacks > run.stats.maxSnacks + TUNING.brimSlack;
  return (
    <div class="kiosk">
      <div class="kiosk-awning" aria-hidden="true" />
      <header class="offer-head">
        <h2 class="ui-heading">{UI.upgrade.kioskTitle}</h2>
        <OfferSide run={run} />
      </header>
      <div class="kiosk-talk">
        {isGift && <DoggyBag snacks={doggyBag.value} />}
        {remark && <CrewRemark remark={remark} />}
      </div>
      <div class="kiosk-shelf" data-point="offers">
        {shelf((card) => card.kind !== 'supply')}
      </div>
      <div class="kiosk-counter">
        <h3 class="ui-sr">{TEXT.supplies}</h3>
        {shelf((card) => card.kind === 'supply')}
        <Button
          variant="primary"
          class="offer-leave"
          autofocus={!first}
          onClick={() => choose(null)}
        >
          {UI.upgrade.kioskLeave}
        </Button>
      </div>
    </div>
  );
}

/** What the player buys between stages: one of three cards, or anything at a snack kiosk. */
export function UpgradeScreen() {
  const { run, offer, nextSystem } = useStore().data.value;
  const choose = useChoice(offer);
  const ref = useNumberKeys();
  if (!run || !offer) {
    return (
      <Screen label={LABEL} dim>
        <Panel>
          <Button autofocus onClick={() => choose(null)}>
            {UI.common.continue}
          </Button>
        </Panel>
      </Screen>
    );
  }
  const stage = run.history.at(-1);
  // Only a docked outpost sells, so the last stage tells the two kinds of offer apart.
  const isKiosk = stage?.archetype === 'outpost';
  const isGift = isKiosk && doggyBag.value > 0;
  const remark = stage ? remarkOn(stage, run.config.seed, { isKiosk, isGift }) : null;
  const Offer = isKiosk ? Kiosk : PickOne;
  return (
    <Screen label={LABEL} class="offer">
      <Backdrop
        palette={nextSystem?.backdrop.palette ?? TUNING.palette}
        seed={derive(run.config.seed, 'counter', run.history.length)}
      />
      <div class="offer-page" ref={ref} data-interactive>
        <Offer run={run} offer={offer} remark={remark} choose={choose} />
      </div>
    </Screen>
  );
}
