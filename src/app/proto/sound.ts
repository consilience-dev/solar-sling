import { type CrossingSound, createAudio } from '@/audio';
import type { DamageCause, GameEvent } from '@/contracts/events';
import type { momentum } from '@/sim';

const TUNING = {
  volumes: { master: 0.8, music: 0.55, sfx: 1 },
  /** What a wisp and an orb are worth, as the game's pickup sound wants to hear it. */
  wispAmount: 6,
  orbAmount: 1,
  /** The rapidity a boost keeps, for the size of its sound. */
  boostW: 0.05,
  /** The gate of a system opens with the sound of a perfect sling that gave so much. */
  openW: 0.3,
  /** The hum is full at this speed of the ship, cu/s, and rises quickly at first: 160 cu/s gives two thirds. */
  hum: { full: 400, power: 0.45 },
  /** A hit this fast, cu/s, sounds in full, and the lightest at this share of it: every hit costs the same. */
  hit: { full: 250, least: 0.6 },
  /** A rock larger than this, cu, answers with a deep blow. */
  bigRock: 60,
  /** The field under the belly sounds like the tether of the slingshot at this many turns when fully pressed, rad/s. */
  field: 3,
};

/** What a hit rings like: the metal of a hull or a station, the skin of a star, a big body or a small rock. */
export function hitCause(leg: momentum.FlightLeg, { index }: momentum.FlightEvent): DamageCause {
  const rock = index === undefined ? undefined : leg.rocks[index];
  if (!rock) return 'debris';
  const { landmark } = leg as { landmark?: { kind: string; rock: number } };
  const kind = landmark?.rock === index ? landmark?.kind : undefined;
  if (kind === 'station' || kind === 'wreck') return 'debris';
  if (kind === 'star' || leg.lamps?.some((lamp) => lamp.rock === index)) return 'star';
  return rock.radius > TUNING.bigRock ? 'planet' : 'asteroid';
}

/** How much of its sound a hit makes, 0 to 1. */
function loudness(speed: number = TUNING.hit.full): number {
  const { full, least } = TUNING.hit;
  return least + (1 - least) * Math.min(1, speed / full);
}

/**
 * The prototype's events in the words of the game's sound, so that the page plays the sounds the game already
 * has. `streak` counts pickups in a row, which makes them climb the scale. A star that is taken has opened the last gate,
 * which is the largest thing that happens in a system. `causeOf` says what a hit was on.
 */
export function toGameEvents(
  events: readonly momentum.FlightEvent[],
  hull: number,
  streak: number,
  out: GameEvent[] = [],
  isStar: (gate: number) => boolean = () => false,
  causeOf: (hit: momentum.FlightEvent) => DamageCause = () => 'debris',
): GameEvent[] {
  for (const e of events) {
    const at = { x: e.x ?? 0, y: e.y ?? 0, z: e.z ?? 0 };
    const id = e.index ?? 0;
    if (e.type === 'hit')
      out.push({ type: 'damage', amount: loudness(e.speed), cause: causeOf(e), hull });
    // A broken rock gives fuel, and sounds like it.
    else if (e.type === 'wisp' || e.type === 'break') {
      out.push({
        type: 'pickup',
        kind: 'fuel',
        amount: TUNING.wispAmount,
        id,
        ...at,
        combo: ++streak,
      });
    } else if (e.type === 'orb') {
      out.push({
        type: 'pickup',
        kind: 'boost',
        amount: TUNING.orbAmount,
        id,
        ...at,
        combo: ++streak,
      });
    } else if (e.type === 'gate' && isStar(id)) {
      out.push({
        ...{ type: 'tetherRelease', body: id, dw: TUNING.openW, w: TUNING.openW, bearing: 0 },
        ...{ forced: false, quality: 'perfect' },
      });
    } else if (e.type === 'gate')
      out.push({ type: 'ringPass', destination: 0, index: id, clean: true });
    else if (e.type === 'boost') out.push({ type: 'boost', dw: TUNING.boostW, oberth: 1 });
    else if (e.type === 'dodge') out.push({ type: 'dodge', ...at });
    else if (e.type === 'stall') out.push({ type: 'dodge', ...at });
    else if (e.type === 'flipReset' || e.type === 'dodgeReady') out.push({ type: 'dodgeReset' });
    else if (e.type === 'empty') out.push({ type: 'fuelEmpty' });
    else if (e.type === 'arrive') {
      out.push({
        type: 'arrive',
        nodeId: 0,
        entryQuality: 1,
        missDistance: 0,
        towed: false,
      });
    } else if (e.type === 'wreck') out.push({ type: 'death', cause: 'hull' });
  }
  return out;
}

/** A ship that nothing moves past. */
const STILL = {
  ...{ beta: 0, w: 0, tetherOmega: 0, tetherHeat: 0, pace: 0, heat: 0, danger: 0, hunger: 0 },
  ...{ dwPreview: 0, flow: 0 },
};

/** How strong the engine's hum is, 0 to 1. It follows the ship's own speed, which a pilot has to judge, and not the stream's. */
export const humOf = (speed: number): number =>
  Math.min(1, speed / TUNING.hum.full) ** TUNING.hum.power;

/** The game's own sound and music, driven by the prototype's flight. Silent until `start`, and with M. */
export class Sound {
  private readonly audio = createAudio();
  private started = false;
  private muted = false;
  private streak = 0;
  private buoys = 0;
  private readonly out: GameEvent[] = [];

  /** Call from a click or a key press: a browser lets a page make sound only then. */
  start(seed: number): void {
    if (this.started) return;
    this.started = true;
    this.audio.setSeed(seed);
    this.audio.setVolumes(TUNING.volumes);
    this.audio.setMode('cruise');
    this.audio.init().catch(() => {
      // No sound in this browser or frame. The flight is the same without it.
    });
  }

  toggle(): boolean {
    this.muted = !this.muted;
    this.audio.setVolumes(this.muted ? { master: 0, music: 0, sfx: 0 } : TUNING.volumes);
    return this.muted;
  }

  /** A new flight starts its pickup scale from the bottom. */
  reset(): void {
    this.streak = 0;
  }

  /**
   * A click for each pair of buoys, higher with each `step`, so that their pace is heard as the speed toward the ring,
   * from the side of the picture that the ring is on, -1 left to 1 right.
   */
  ticks(passed: number, step: number, side: number): void {
    if (this.started && passed > this.buoys) this.audio.playLamp(step, side);
    this.buoys = passed;
  }

  /**
   * On every frame of a crossing between two stars, and once with null when it is over. What the flight before it
   * sounded like stops: nothing goes past a ship out there.
   */
  crossing(now: Readonly<CrossingSound> | null): void {
    if (!this.started) return;
    this.audio.setCrossing(now);
    if (now) this.audio.setParams(STILL);
  }

  frame(
    s: Readonly<momentum.Flight>,
    events: readonly momentum.FlightEvent[],
    danger: number,
  ): void {
    if (!this.started) return;
    this.out.length = 0;
    toGameEvents(
      events,
      s.hull,
      this.streak,
      this.out,
      (gate) => s.leg.gates[gate]?.light !== undefined,
      (hit) => hitCause(s.leg, hit),
    );
    for (const e of this.out) if (e.type === 'pickup') this.streak = e.combo ?? this.streak;
    if (this.out.length > 0) this.audio.handleEvents(this.out);
    this.audio.setParams({
      beta: humOf(Math.hypot(s.vx, s.vy, s.vz)),
      w: s.w,
      tetherOmega: TUNING.field * s.fieldPress,
      tetherHeat: 0,
      // Without the clicks of the winch.
      pace: 0,
      heat: 0,
      danger,
      hunger: 0,
      dwPreview: 0,
      flow: s.thrusting ? 1 : 0,
    });
  }
}
