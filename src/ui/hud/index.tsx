import './hud.css';
import { type ReadonlySignal, useComputed } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { DEFAULT_BALANCE } from '@/contracts';
import { BigNumber } from '../components/big-number';
import {
  BurgerIcon,
  ChevronIcon,
  DodgeIcon,
  DropletIcon,
  GainIcon,
  HexNutIcon,
  LossIcon,
  MedalIcon,
  MeritStarIcon,
  PauseIcon,
  PlusIcon,
  StarIcon,
} from '../components/icons';
import { useStore } from '../context';
import type { FlightHud } from '../cruise-moves';
import {
  formatBeta,
  formatDw,
  formatGamma,
  formatInt,
  formatLy,
  formatRations,
  fraction,
  PAR_LABEL,
  parState,
} from '../format';

const TUNING = {
  /** Right end of the speed bar. */
  maxW: DEFAULT_BALANCE.run.maxW,
  lowSnacks: DEFAULT_BALANCE.hunger.lowThreshold,
  lowFuel: 0.2,
  hot: 0.75,
  /** The combo badge appears from this many pickups in a row. */
  minCombo: 2,
  /** As in the simulation: bonus per further pickup, and the largest multiplier. */
  comboStep: 0.25,
  comboMax: 3,
};

/** Index is the medal in the model. */
const MEDALS = ['No medal yet', 'Bronze', 'Silver', 'Gold'] as const;

/**
 * One value derived from the HUD model. The app replaces the model every frame, but a component
 * re-renders only when its own derived value changes, and text and styles update without rendering.
 */
function useHud<T>(select: (h: FlightHud) => T): ReadonlySignal<T> {
  const { hud } = useStore();
  return useComputed(() => select(hud.value));
}
const percent = (v: number) => `${(v * 100).toFixed(1)}%`;

function SpeedBlock() {
  const beta = useHud((h) => formatBeta(h.beta));
  const gamma = useHud((h) => formatGamma(h.gamma));
  const fill = useHud((h) => `--fill: ${percent(fraction(h.w, TUNING.maxW))}`);
  const par = useHud((h) => `left: ${percent(fraction(h.parW, TUNING.maxW))}`);
  const state = useHud((h) => parState(h.w, h.parW)).value;
  return (
    <section class="hud-block hud-speed" aria-label="Speed">
      <div class="hud-speed-value">
        <BigNumber class="hud-huge" text={beta.value} />
        <span class="hud-unit">c</span>
      </div>
      <div class="hud-rapidity">
        <div class="hud-bar hud-bar--speed" style={fill} />
        <span class="hud-par-tick" style={par} />
      </div>
      <div class="hud-speed-notes">
        <p class={`hud-par hud-par--${state}`}>
          {state !== 'level' && (state === 'ahead' ? <GainIcon /> : <LossIcon />)}
          {PAR_LABEL[state]}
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
  const region = useHud((h) => h.regionName);
  const passed = useHud((h) => h.ringsPassed).value;
  const total = useHud((h) => (h.mode === 'cruise' ? h.ringsTotal : 0)).value;
  const cruising = useHud((h) => h.mode === 'cruise').value;
  return (
    <section class="hud-block hud-names" aria-label="Location">
      <p class="hud-system">
        {cruising && <span class="hud-dim">to </span>}
        {system}
      </p>
      <p class="hud-region">{region}</p>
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
      <MedalBar />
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
      <span class="hud-medal-name">{name}</span>
    </p>
  );
}

function JourneyBlock() {
  const { actions } = useStore();
  const distance = useHud((h) => formatLy(h.distanceLy));
  const ship = useHud((h) => formatInt(h.shipYears));
  const galaxy = useHud((h) => formatInt(h.galaxyYears));
  const score = useHud((h) => formatInt(h.score));
  return (
    <div class="hud-journey">
      <section class="hud-block" aria-label="Journey">
        <p class="hud-distance">
          <span class="ui-num hud-large">{distance}</span> <span class="hud-unit">ly</span>
        </p>
        <p class="hud-label">to Sgr A*</p>
        <dl class="hud-clocks">
          <dt>Ship time</dt>
          <dd>
            <span class="ui-num">{ship}</span> yr
          </dd>
          <dt>Galaxy time</dt>
          <dd>
            <span class="ui-num">{galaxy}</span> yr
          </dd>
          <dt>Score</dt>
          <dd class="ui-num">{score}</dd>
        </dl>
      </section>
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
      {tethered && <span class="hud-dial-tether">tether</span>}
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
  return (
    <section class="hud-block hud-ship" aria-label="Ship condition">
      <HeatDial />
      <div>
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

function ReleasePreview() {
  const shown = useHud((h) => h.tethered && h.dwPreview !== null).value;
  const gain = useHud((h) => (h.dwPreview ?? 0) >= 0).value;
  const text = useHud((h) => formatDw(h.dwPreview ?? 0));
  if (!shown) return null;
  return (
    <p class={`hud-release ${gain ? 'is-gain' : 'is-loss'}`}>
      {gain ? <GainIcon /> : <LossIcon />}
      <BigNumber text={text.value} />
      <small>if you release</small>
    </p>
  );
}

/** Cruise: clean flying has paid off. Sits where the release preview does in Transit. */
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

/** The chain of pickups, and what the next one is multiplied by. */
function ComboBadge() {
  const count = useHud((h) => ((h.combo ?? 0) >= TUNING.minCombo ? (h.combo ?? 0) : 0)).value;
  if (count === 0) return null;
  const multiplier = Math.min(TUNING.comboMax, 1 + TUNING.comboStep * (count - 1));
  return (
    // The key restarts the pop each time the chain grows.
    <p class="hud-combo" key={count}>
      <b class="ui-num">×{multiplier}</b> <small>{count} in a row</small>
    </p>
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
  const hungry = useHud((h) => !h.hungerOff).value;
  const fuel = useHud((h) => formatInt(h.fuel));
  const fuelBar = useHud((h) => `--fill: ${percent(fraction(h.fuel, h.maxFuel))}`);
  const lowFuel = useHud((h) => fraction(h.fuel, h.maxFuel) <= TUNING.lowFuel).value;
  const boost = useHud((h) => Math.floor(h.boost)).value;
  const maxBoost = useHud((h) => h.maxBoost).value;
  return (
    <section class="hud-supplies" aria-label="Supplies">
      <ReleasePreview />
      <FlowBadge />
      <ComboBadge />
      <div class="hud-block hud-supply-rows">
        {hungry && <SnackRows />}
        <div class={`hud-supply hud-supply--fuel ${lowFuel ? 'is-low' : ''}`}>
          <DropletIcon />
          <div class="hud-bar hud-bar--fuel" style={fuelBar} />
          <span class="ui-num hud-supply-value">{fuel}</span>
          <span class="ui-sr">fuel</span>
        </div>
        <div class="hud-moves">
          <div class="hud-boost">
            <span class="hud-label">Boost</span>
            <Pips label="Boost charges" count={boost} max={maxBoost} class="hud-boost-pips">
              <ChevronIcon />
            </Pips>
          </div>
          <DodgeGauge />
        </div>
      </div>
    </section>
  );
}

function CargoBlock() {
  const scrap = useHud((h) => formatInt(h.scrap));
  const exotic = useHud((h) => formatInt(h.exotic));
  const stars = useHud((h) => (h.stars === undefined ? null : formatInt(h.stars)));
  return (
    <section class="hud-block hud-cargo" aria-label="Cargo">
      <p class="hud-scrap">
        <HexNutIcon />
        <span class="ui-num">{scrap}</span>
        <span class="hud-label">scrap</span>
      </p>
      <p class="hud-exotic">
        <StarIcon />
        <span class="ui-num">{exotic}</span>
        <span class="hud-label">exotic</span>
      </p>
      {stars.value !== null && (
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
      <SpeedBlock />
      <NamesBlock />
      <JourneyBlock />
      <ShipBlock />
      <SuppliesBlock />
      <CargoBlock />
    </div>
  );
}
