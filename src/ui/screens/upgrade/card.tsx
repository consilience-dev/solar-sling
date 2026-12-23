import { UI } from '@/content';
import { DEFAULT_BALANCE, MAX_UPGRADE_LEVEL, type RunState, type UpgradeCard } from '@/contracts';
import { HexNutIcon, StarIcon } from '../../components/icons';
import { formatInt } from '../../format';
import { describeCard, isFull, shortfall } from './effects';
import { accentOf, CardIcon } from './icons';
import { TEXT } from './text';

export const canBuy = (card: UpgradeCard, run: RunState): boolean =>
  card.affordable && !isFull(card, run);

function Pips({ level }: { level: number }) {
  return (
    <span class="offer-pips">
      <span class="ui-sr">
        {UI.upgrade.level.replace('{n}', String(level))} of {MAX_UPGRADE_LEVEL}
      </span>
      {Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => (
        <i key={i} data-state={i + 1 === level ? 'next' : i < level ? 'owned' : 'open'} />
      ))}
    </span>
  );
}

function Price({ card }: { card: UpgradeCard }) {
  const { scrap, exotic } = card.cost;
  if (!scrap && !exotic) return <span class="offer-price">{UI.upgrade.free}</span>;
  return (
    <span class="offer-price ui-num">
      <span class="ui-sr">{UI.upgrade.cost}</span>
      {scrap > 0 && (
        <span class="offer-coin offer-coin--scrap">
          <HexNutIcon />
          {formatInt(scrap)}
          <span class="ui-sr">scrap</span>
        </span>
      )}
      {exotic > 0 && (
        <span class="offer-coin offer-coin--exotic">
          <StarIcon />
          {formatInt(exotic)}
          <span class="ui-sr">exotic matter</span>
        </span>
      )}
    </span>
  );
}

/** Why a card cannot be bought, or null. */
function obstacle(card: UpgradeCard, run: RunState): string | null {
  if (isFull(card, run)) return TEXT.full;
  if (card.affordable) return null;
  const { scrap, exotic } = shortfall(card, run.res);
  const missing = [scrap && `${formatInt(scrap)} scrap`, exotic && `${exotic} exotic`].filter(
    Boolean,
  );
  return missing.length > 0 ? `${missing.join(', ')} short` : UI.upgrade.tooExpensive;
}

const KIND = {
  upgrade: UI.upgrade.kindUpgrade,
  perk: UI.upgrade.kindPerk,
  supply: UI.upgrade.kindSupply,
};

export interface OfferCardProps {
  card: UpgradeCard;
  run: RunState;
  /** Number key that picks the card. */
  hotkey: number;
  sold?: boolean;
  autofocus?: boolean;
  onPick(): void;
}

/**
 * One thing for sale. A card that cannot be bought stays focusable, so keyboard and gamepad players can
 * read it too, and a card just bought keeps the focus instead of passing it to its neighbour.
 */
export function OfferCard({ card, run, hotkey, sold, autofocus, onPick }: OfferCardProps) {
  const effect = describeCard(card, run);
  const problem = sold ? null : obstacle(card, run);
  const isOff = sold || problem !== null;
  const isUpgrade = card.kind === 'upgrade' && card.id in DEFAULT_BALANCE.upgrades;
  return (
    <button
      type="button"
      class="offer-card"
      data-kind={card.kind}
      data-id={card.id}
      data-sold={sold ? '' : undefined}
      data-autofocus={autofocus ? '' : undefined}
      aria-disabled={isOff || undefined}
      style={{ '--accent': accentOf(card.id), '--i': hotkey }}
      onClick={() => {
        if (!isOff) onPick();
      }}
    >
      <kbd class="offer-key">{hotkey}</kbd>
      <span class="offer-medal">
        <CardIcon id={card.id} />
      </span>
      <span class="offer-body">
        <span class="offer-kind">
          {KIND[card.kind]}
          {isUpgrade && <Pips level={card.level} />}
        </span>
        <strong class="offer-name">{effect.name}</strong>
        <span class="offer-gain">{effect.gain}</span>
        {effect.note && <span class="offer-note">{effect.note}</span>}
        {effect.change && !sold && (
          <span class="offer-change ui-num">
            <span>{effect.change.label}</span>
            <span>
              {effect.change.from}
              <span class="ui-sr"> to </span>
              <span class="offer-arrow" aria-hidden="true" />
              <b>{effect.change.to}</b>
            </span>
          </span>
        )}
      </span>
      <span class="offer-foot">
        {sold ? <span class="offer-sold">{TEXT.sold}</span> : <Price card={card} />}
        {problem && <span class="offer-problem">{problem}</span>}
      </span>
    </button>
  );
}
