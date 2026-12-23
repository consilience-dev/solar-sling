import { CREW, fill, RESOURCES } from '@/content';
import type { ResourceKind, RunState, StageResult } from '@/contracts';
import { BurgerIcon, GainIcon, LossIcon, RESOURCE_ICON } from '../../components/icons';
import { MEDAL_NAMES, type Medal, MedalIcon } from '../../components/medal';
import { formatDw, formatInt, formatRations } from '../../format';
import { prizeOf } from './effects';
import type { Remark } from './remarks';
import { TEXT } from './text';

const PURSE: readonly ResourceKind[] = ['scrap', 'exotic', 'snacks', 'fuel', 'hull'];
const LOOT: readonly ResourceKind[] = ['scrap', 'exotic', 'snacks', 'fuel', 'boost', 'hull'];

function amount(kind: ResourceKind, value: number): string {
  return kind === 'snacks' ? formatRations(value) : formatInt(value);
}
const capacityOf = ({ stats }: RunState): Partial<Record<ResourceKind, number>> => ({
  snacks: stats.maxSnacks,
  fuel: stats.maxFuel,
  hull: stats.maxHull,
});

/** What the ship carries, so prices can be weighed without leaving the screen. */
export function Purse({ run }: { run: RunState }) {
  const capacity = capacityOf(run);
  return (
    <ul class="purse" aria-label={TEXT.carrying}>
      {PURSE.map((kind) => {
        const Icon = RESOURCE_ICON[kind];
        const max = capacity[kind];
        return (
          <li key={kind} data-main={max === undefined ? '' : undefined}>
            <span style={{ color: `var(--c-${kind})` }}>
              <Icon />
            </span>
            <span class="ui-sr">{RESOURCES[kind].name}</span>
            <b class="ui-num">{amount(kind, run.res[kind])}</b>
            {max !== undefined && <small class="ui-num">/{Number(max.toFixed(1))}</small>}
          </li>
        );
      })}
    </ul>
  );
}

export function CrewRemark({ remark }: { remark: Remark }) {
  const { name, initials } = CREW[remark.speaker];
  return (
    <p class={`remark remark--${remark.speaker}`}>
      <span class="remark-face" aria-hidden="true">
        {initials}
      </span>
      <span>
        <b>{name}</b> {remark.text}
      </span>
    </p>
  );
}

interface AwardProps {
  medal: Medal;
  boostFactor: number;
  stars: number | undefined;
}

/** The medal of the stage, what it paid, and the stars collected so far. */
function MedalAward({ medal, boostFactor, stars }: AwardProps) {
  const paid = prizeOf(medal, boostFactor);
  const prize = (['scrap', 'exotic'] as const)
    .map((kind) => ({ kind, n: paid[kind] }))
    .filter(({ n }) => n > 0);
  return (
    <div class="award" data-medal={medal}>
      <MedalIcon medal={medal} />
      <p>
        <b>{MEDAL_NAMES[medal]}</b>
        {prize.length > 0 && (
          <span class="award-prize ui-num">
            {prize.map(({ kind, n }) => {
              const Icon = RESOURCE_ICON[kind];
              return (
                <span key={kind} style={{ color: `var(--c-${kind})` }}>
                  <Icon />
                  <span class="ui-sr">{RESOURCES[kind].name}</span>+{n}
                </span>
              );
            })}
          </span>
        )}
        {stars !== undefined && (
          <small class="ui-num">
            {stars === 1 ? TEXT.oneStar : fill(TEXT.stars, { n: stars })}
          </small>
        )}
      </p>
    </div>
  );
}

interface SummaryProps {
  stage: StageResult;
  boostFactor: number;
  stars?: number | undefined;
}

/** How the last stage went: the medal, speed, best sling, damage and loot. */
export function StageSummary({ stage, boostFactor, stars }: SummaryProps) {
  const gained = stage.wOut - stage.wIn;
  const isFaster = gained >= 0;
  const loot = LOOT.filter((kind) => (stage.pickups[kind] ?? 0) > 0);
  const facts = (
    <dl class="stage">
      <div data-tone={isFaster ? 'good' : undefined}>
        <dt>{TEXT.gained}</dt>
        <dd class="ui-num">
          {isFaster ? <GainIcon /> : <LossIcon />}
          <b>{formatDw(gained)}</b>
        </dd>
      </div>
      <div>
        <dt>{TEXT.bestSling}</dt>
        <dd class="ui-num">
          <b>{formatDw(stage.bestSling)}</b>
        </dd>
      </div>
      <div data-tone={stage.damageTaken > 0 ? 'bad' : 'good'}>
        <dt>{TEXT.damage}</dt>
        <dd class="ui-num">
          <b>{stage.damageTaken > 0 ? `−${formatInt(stage.damageTaken)}` : TEXT.noDamage}</b>
        </dd>
      </div>
      <div>
        <dt>{TEXT.loot}</dt>
        <dd class="ui-num stage-loot">
          {loot.length === 0 && <b>{TEXT.noLoot}</b>}
          {loot.map((kind) => {
            const Icon = RESOURCE_ICON[kind];
            return (
              <span key={kind}>
                <span style={{ color: `var(--c-${kind})` }}>
                  <Icon />
                </span>
                <span class="ui-sr">{RESOURCES[kind].name}</span>
                <b>{amount(kind, stage.pickups[kind] ?? 0)}</b>
              </span>
            );
          })}
        </dd>
      </div>
    </dl>
  );
  // A rest stop has no medal to win.
  if (stage.medal === undefined) return facts;
  return (
    <div class="stage-report">
      <MedalAward medal={stage.medal} boostFactor={boostFactor} stars={stars} />
      {facts}
    </div>
  );
}

/** The free top-up a kiosk hands to a hungry crew. */
export function DoggyBag({ snacks }: { snacks: number }) {
  return (
    <p class="doggy-bag">
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <path class="bag" d="M14 22h36l-3 38H17z" />
        <path class="fold" d="M14 22l5-9 5 6 5-7 6 7 5-6 5 6 5-5v8z" />
        <path class="ink" d="M24 36v-5l5 4h6l5-4v11a8 8 0 0 1-16 0z" />
        <path class="eyes" d="M28.500 40v.1M35.500 40v.1M30.500 45h3" />
      </svg>
      <span>
        <b>{TEXT.gift}</b>
        <span class="ui-num">
          <BurgerIcon />
          {snacks > 0 ? fill(TEXT.giftAmount, { n: formatRations(snacks) }) : TEXT.giftPlain}
        </span>
      </span>
    </p>
  );
}
