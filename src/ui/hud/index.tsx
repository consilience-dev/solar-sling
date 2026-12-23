import './hud.css';
import { useComputed } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { DEFAULT_BALANCE } from '@/contracts';
import { BigNumber } from '../components/big-number';
import {
  BurgerIcon,
  ChevronIcon,
  DodgeIcon,
  DropletIcon,
  HexNutIcon,
  MedalIcon,
  MeritStarIcon,
  PauseIcon,
  PlusIcon,
  StarIcon,
} from '../components/icons';
import { useStore } from '../context';
import {
  formatBeta,
  formatGamma,
  formatInt,
  formatLy,
  formatPieces,
  formatRations,
  fraction,
} from '../format';
import { RouteStrip } from '../journey';
import type { PanelName } from '../tutorial/model';
import { Counter, useShown } from '../tutorial/shown';
import { ShipGauges } from './ship-gauges';
import { useHud } from './use-hud';

const TUNING = {
  /** Right end of the speed bar. */
  maxW: DEFAULT_BALANCE.run.maxW,
  lowSnacks: DEFAULT_BALANCE.hunger.lowThreshold,
  lowFuel: 0.2,
  hot: 0.75,
  /** The ship counts as on the redline this close to it, in rapidity. */
  redlineSlack: 0.02,
};

/** Index is the medal in the model. */
const MEDALS = ['No medal yet', 'Bronze', 'Silver', 'Gold'] as const;

const percent = (v: number) => `${(v * 100).toFixed(1)}%`;

function SpeedBlock() {
  const beta = useHud((h) => formatBeta(h.beta));
  const gamma = useHud((h) => formatGamma(h.gamma));
  const fill = useHud((h) => `--fill: ${percent(fraction(h.w, h.limitW ?? TUNING.maxW))}`);
  const limit = useHud((h) => formatBeta(Math.tanh(h.limitW ?? TUNING.maxW)));
  const isMaxed = useHud((h) => h.w >= (h.limitW ?? TUNING.maxW) - TUNING.redlineSlack).value;
  const isBraking = useHud((h) => h.mode === 'finale').value;
  return (
    <section
      class={`hud-block hud-speed ${isMaxed && !isBraking ? 'is-redline' : ''}`}
      aria-label="Speed"
      data-point="speed"
    >
      <div class="hud-speed-value">
        <BigNumber class="hud-huge" text={beta.value} />
        <span class="hud-unit">c</span>
      </div>
      <div class="hud-rapidity">
        <div class="hud-bar hud-bar--speed" style={fill} />
      </div>
      <div class="hud-speed-notes">
        <p class="hud-limit">
          {isBraking ? (
            'brake to dock'
          ) : isMaxed ? (
            <b>REDLINE!</b>
          ) : (
            <>
              redline <span class="ui-num">{limit}</span>
            </>
          )}
        </p>
        <p class="hud-gamma">
          <i>γ</i> <span class="ui-num">{gamma}</span>
        </p>
      </div>
    </section>
  );
}

function NamesBlock() {
  const system = useHud((h) => h.systemName);
  // The last stop is called the same as its region.
  const region = useHud((h) => (h.regionName === h.systemName ? '' : h.regionName));
  const passed = useHud((h) => h.ringsPassed).value;
  const total = useHud((h) => (h.mode === 'cruise' ? h.ringsTotal : 0)).value;
  const cruising = useHud((h) => h.mode === 'cruise').value;
  return (
    <section class="hud-block hud-names" aria-label="Location" data-point="place">
      <p class="hud-system">
        {cruising && <span class="hud-dim">to </span>}
        {system}
      </p>
      <div class="hud-place">
        <p class="hud-region">{region}</p>
        <MedalBar />
      </div>
      {total > 0 && (
        <p class="hud-rings">
          <span class="hud-ring-pips" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => (
              <i key={i} class={i < passed ? 'is-on' : ''} />
            ))}
          </span>
          <span class="ui-num">
            {passed}/{total}
          </span>{' '}
          rings
        </p>
      )}
      <RouteStrip />
    </section>
  );
}

/** The medal this system is worth right now. Each one is also a star. */
function MedalBar() {
  const medal = useHud((h) => (h.mode === 'transit' ? h.medalNow : undefined)).value;
  if (medal === undefined) return null;
  const name = MEDALS[medal] ?? MEDALS[0];
  return (
    <p class="hud-medals" role="img" aria-label={`Medal: ${name}`}>
      {MEDALS.slice(1).map((m, i) => (
        <span key={m} class={`hud-medal hud-medal--${m.toLowerCase()} ${i < medal ? 'is-on' : ''}`}>
          <MedalIcon />
        </span>
      ))}
    </p>
  );
}

function JourneyBlock() {
  const { actions } = useStore();
  const distance = useHud((h) => formatLy(h.distanceLy));
  const ship = useHud((h) => formatInt(h.shipYears));
  const galaxy = useHud((h) => formatInt(h.galaxyYears));
  const score = useHud((h) => formatInt(h.score));
  // Points are counted at the end of a stage. A zero before that looks like failure.
  const hasScore = useHud((h) => h.score > 0).value;
  // The clocks run apart between the stars. In a system they only take up room.
  const cruising = useHud((h) => h.mode === 'cruise').value;
  return (
    <div class="hud-journey">
      <Counter name="journey">
        <section class="hud-block" aria-label="Journey" data-point="journey">
          <p class="hud-distance">
            <span class="ui-num hud-large">{distance}</span> <span class="hud-unit">ly</span>
          </p>
          <p class="hud-label">to the Diner</p>
          <dl class="hud-clocks">
            {cruising && (
              <>
                <dt>Ship time</dt>
                <dd>
                  <span class="ui-num">{ship}</span> yr
                </dd>
                <dt>Galaxy time</dt>
                <dd>
                  <span class="ui-num">{galaxy}</span> yr
                </dd>
              </>
            )}
            {hasScore && (
              <>
                <dt>Score</dt>
                <dd class="ui-num">{score}</dd>
              </>
            )}
          </dl>
        </section>
      </Counter>
      <button
        type="button"
        class="hud-pause"
        aria-label="Pause"
        // Kept out of the tab order so the space bar always belongs to the ship.
        tabIndex={-1}
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => actions.pause(true)}
      >
        <PauseIcon />
      </button>
    </div>
  );
}

const ARC = { cx: 50, cy: 50, start: 135, sweep: 270 };
/** SVG arc along the dial, from its start to `turn` (0..1). */
function arcPath(radius: number, turn: number): string {
  const point = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(ARC.cx + radius * Math.cos(a)).toFixed(2)} ${(ARC.cy + radius * Math.sin(a)).toFixed(2)}`;
  };
  const sweep = ARC.sweep * turn;
  return `M${point(ARC.start)}A${radius} ${radius} 0 ${sweep > 180 ? 1 : 0} 1 ${point(ARC.start + sweep)}`;
}

function HeatDial() {
  const heat = useHud((h) => `stroke-dasharray: ${fraction(h.heat, 1).toFixed(3)} 2`);
  const heatText = useHud((h) => `${Math.round(fraction(h.heat, 1) * 100)}`);
  const hot = useHud((h) => h.heat >= TUNING.hot).value;
  const tethered = useHud((h) => h.tethered).value;
  const tether = useHud((h) => `stroke-dasharray: ${fraction(h.tetherHeat, 1).toFixed(3)} 2`);
  const straining = useHud((h) => h.tetherHeat >= TUNING.hot).value;
  return (
    <div class={`hud-dial ${hot ? 'is-hot' : ''}`}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <path class="hud-arc-track" d={arcPath(35, 1)} />
        <path class="hud-arc hud-arc--heat" d={arcPath(35, 1)} pathLength={1} style={heat} />
        {tethered && (
          <>
            <path class="hud-arc-track hud-arc-track--thin" d={arcPath(46, 1)} />
            <path
              class={`hud-arc hud-arc--tether ${straining ? 'is-straining' : ''}`}
              d={arcPath(46, 1)}
              pathLength={1}
              style={tether}
            />
          </>
        )}
      </svg>
      <span class="hud-dial-text">
        <span class="ui-num">{heatText}</span>
        <small>{hot ? 'HOT' : 'heat'}</small>
      </span>
      {tethered && (
        <span class={`hud-dial-tether ${straining ? 'is-straining' : ''}`}>
          {straining ? 'LET GO!' : 'tether'}
        </span>
      )}
    </div>
  );
}

function Pips({
  label,
  count,
  max,
  class: extra,
  children,
}: {
  label: string;
  count: number;
  max: number;
  class: string;
  children: ComponentChildren;
}) {
  return (
    <div class={`hud-pips ${extra}`} role="img" aria-label={`${label}: ${count} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} class={i < count ? 'is-on' : ''}>
          {children}
        </span>
      ))}
    </div>
  );
}

function ShipBlock() {
  const hull = useHud((h) => h.hull).value;
  const maxHull = useHud((h) => h.maxHull).value;
  // Nobody has to be told to look at a dial that has just turned red.
  const isHot = useHud((h) => h.heat >= TUNING.hot || h.tetherHeat >= TUNING.hot).value;
  return (
    <section class="hud-block hud-ship" aria-label="Ship condition">
      <Counter name="heat" isUrgent={isHot}>
        <HeatDial />
      </Counter>
      <div data-point="hull">
        <p class="hud-label">{hull <= 1 ? 'Hull critical' : 'Hull'}</p>
        <Pips
          label="Hull"
          count={hull}
          max={maxHull}
          class={`hud-hull ${hull <= 1 ? 'is-low' : ''}`}
        >
          <PlusIcon />
        </Pips>
      </div>
    </section>
  );
}

function FlowBadge() {
  const active = useHud((h) => h.mode === 'cruise' && h.flow === true).value;
  const hungry = useHud((h) => !h.hungerOff).value;
  if (!active) return null;
  return (
    <p class="hud-flow">
      <b>FLOW</b>
      <small>{hungry ? 'snacks last longer' : 'wider pickup reach'}</small>
    </p>
  );
}

function DodgeGauge() {
  const cruising = useHud((h) => h.mode === 'cruise').value;
  const ready = useHud((h) => (h.dodgeReady ?? 1) >= 1).value;
  const arc = useHud((h) => `stroke-dasharray: ${fraction(h.dodgeReady ?? 1, 1).toFixed(3)} 2`);
  if (!cruising) return null;
  return (
    <div
      data-point="dodge"
      class={`hud-dodge ${ready ? 'is-ready' : ''}`}
      role="img"
      aria-label={ready ? 'Dodge ready' : 'Dodge recharging'}
    >
      <span class="hud-label">Dodge</span>
      <span class="hud-dodge-dial">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle class="hud-arc-track" cx="50" cy="50" r="43" />
          <circle
            class="hud-arc hud-arc--dodge"
            cx="50"
            cy="50"
            r="43"
            pathLength={1}
            transform="rotate(-90 50 50)"
            style={arc}
          />
        </svg>
        <DodgeIcon />
      </span>
    </div>
  );
}

/** The snack clock, for runs where the crew gets hungry. */
function SnackRows() {
  const snacks = useHud((h) => formatRations(h.snacks));
  const low = useHud((h) => h.snacks <= TUNING.lowSnacks).value;
  const snackBar = useHud((h) => {
    const left = fraction(h.snacks, h.maxSnacks);
    const cost = Math.min(left, fraction(h.legCostPreview ?? 0, h.maxSnacks));
    return `--fill: ${percent(left)}; --cost: ${percent(cost)}; --step: ${percent(fraction(1, h.maxSnacks))}`;
  });
  const legCost = useHud((h) =>
    h.legCostPreview === null ? null : `this leg: ${formatRations(h.legCostPreview)} rations`,
  ).value;
  const short = useHud((h) => h.legCostPreview !== null && h.legCostPreview > h.snacks).value;
  return (
    <>
      <div class={`hud-supply hud-supply--snacks ${low ? 'is-low' : ''}`}>
        <BurgerIcon />
        <div class="hud-bar hud-bar--snacks" style={snackBar} />
        <span class="ui-num hud-supply-value">{snacks}</span>
        <span class="ui-sr">rations</span>
      </div>
      {(low || legCost) && (
        <p class={`hud-note ${low || short ? 'is-low' : ''}`}>
          {low && <b>Snacks low</b>}
          {low && legCost && ' · '}
          {legCost}
          {short && ' (not enough)'}
        </p>
      )}
    </>
  );
}

function SuppliesBlock() {
  const { tutorial } = useStore();
  const shown = tutorial?.shown.value;
  // Beside the ship while there is one to stand beside.
  const isAtShip = useComputed(() => tutorial?.ship.value != null).value;
  const cruising = useHud((h) => h.mode === 'cruise').value;
  const hungry = useHud((h) => !h.hungerOff).value;
  const fuel = useHud((h) => formatInt(h.fuel));
  const fuelBar = useHud((h) => `--fill: ${percent(fraction(h.fuel, h.maxFuel))}`);
  const lowFuel = useHud((h) => fraction(h.fuel, h.maxFuel) <= TUNING.lowFuel).value;
  const boost = useHud((h) => Math.floor(h.boost)).value;
  const maxBoost = useHud((h) => h.maxBoost).value;
  const isTold = (name: PanelName) => !shown || shown.has(name);
  const hasRows =
    hungry ||
    (cruising && isTold('dodge')) ||
    (!isAtShip && (lowFuel || isTold('fuel') || isTold('boost')));
  return (
    <section class="hud-supplies" aria-label="Supplies">
      <FlowBadge />
      {hasRows && (
        <div class={`hud-block hud-supply-rows ${isAtShip && !hungry ? 'is-small' : ''}`}>
          {hungry && <SnackRows />}
          {!isAtShip && (
            <Counter name="fuel" isUrgent={lowFuel}>
              <div
                class={`hud-supply hud-supply--fuel ${lowFuel ? 'is-low' : ''}`}
                data-point="fuel"
              >
                <DropletIcon />
                <div class="hud-bar hud-bar--fuel" style={fuelBar} />
                <span class="ui-num hud-supply-value">{fuel}</span>
                <span class="ui-sr">fuel</span>
              </div>
            </Counter>
          )}
          <div class="hud-moves">
            {!isAtShip && (
              <Counter name="boost">
                <div class="hud-boost" data-point="boost">
                  <span class="hud-label">Boost</span>
                  <Pips label="Boost charges" count={boost} max={maxBoost} class="hud-boost-pips">
                    <ChevronIcon />
                  </Pips>
                </div>
              </Counter>
            )}
            <Counter name="dodge">
              <DodgeGauge />
            </Counter>
          </div>
        </div>
      )}
    </section>
  );
}

function CargoBlock() {
  const areStarsShown = useShown('stars');
  const scrap = useHud((h) => formatPieces(h.scrap));
  const exotic = useHud((h) => formatInt(h.exotic));
  const stars = useHud((h) => (h.stars === undefined ? null : formatInt(h.stars)));
  return (
    <section class="hud-block hud-cargo" aria-label="Cargo" data-point="cargo">
      <Counter name="scrap">
        <p class="hud-scrap">
          <HexNutIcon />
          <span class="ui-num">{scrap}</span>
          <span class="hud-label">scrap</span>
        </p>
      </Counter>
      <Counter name="exotic">
        <p class="hud-exotic">
          <StarIcon />
          <span class="ui-num">{exotic}</span>
          <span class="hud-label">exotic</span>
        </p>
      </Counter>
      {stars.value !== null && areStarsShown && (
        <p class="hud-stars">
          <MeritStarIcon />
          <span class="ui-num">{stars}</span>
          <span class="hud-label">stars</span>
        </p>
      )}
    </section>
  );
}

/** The flight display for Transit, Cruise and the finale. */
export function Hud() {
  return (
    <div class="hud">
      <ShipGauges />
      <SpeedBlock />
      <NamesBlock />
      <JourneyBlock />
      <ShipBlock />
      <SuppliesBlock />
      <Counter name="cargo">
        <CargoBlock />
      </Counter>
    </div>
  );
}
