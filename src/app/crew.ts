import { type BarkTrigger, pickLine, rememberLine } from '@/content';
import type { GameEvent, Rng, RunState, SystemSpec } from '@/contracts';
import { pushToast, type UiStore } from '@/ui';

const TUNING = {
  /** Seconds between lines, so the crew does not talk over itself. */
  quietSeconds: 5,
  /** Rings passed in a row that earn a remark. */
  ringStreak: 3,
  speeds: [
    { beta: 0.9, trigger: 'speed090' },
    { beta: 0.99, trigger: 'speed099' },
  ] as const,
};

/** Said even when somebody has only just spoken. */
const URGENT: ReadonlySet<BarkTrigger> = new Set<BarkTrigger>([
  'runStart',
  'finaleStart',
  'win',
  'starved',
  'destroyed',
  'swallowed',
  'towed',
]);
/** Said at most once per run. */
const ONCE: ReadonlySet<BarkTrigger> = new Set<BarkTrigger>([
  'firstTether',
  'speed090',
  'speed099',
]);

/** Turns what happens into remarks from the crew. */
export class Crew {
  private recent: readonly string[] = [];
  private readonly said = new Set<BarkTrigger>();
  private quietUntil = 0;
  private now = 0;
  private streak = 0;

  constructor(
    private readonly store: UiStore,
    private readonly rng: Rng,
  ) {}

  startRun(): void {
    this.said.clear();
    this.streak = 0;
    this.quietUntil = 0;
  }

  advance(seconds: number): void {
    this.now += seconds;
  }

  say(trigger: BarkTrigger, spec: SystemSpec | null = null): void {
    // The lesson card is the crew talking already.
    const isBusy = this.now < this.quietUntil || Boolean(this.store.tutorial?.prompt.peek());
    if (isBusy && !URGENT.has(trigger)) return;
    if (ONCE.has(trigger) && this.said.has(trigger)) return;
    this.said.add(trigger);
    this.quietUntil = this.now + TUNING.quietSeconds;
    const place = spec ? { archetype: spec.archetype, region: spec.region } : {};
    const line = pickLine(trigger, { ...place, recent: this.recent }, this.rng);
    this.recent = rememberLine(this.recent, line.id);
    pushToast(this.store, { kind: 'crew', text: line.text, speaker: line.speaker });
  }

  speed(beta: number): void {
    for (const { beta: limit, trigger } of TUNING.speeds) if (beta >= limit) this.say(trigger);
  }

  events(events: readonly GameEvent[], spec: SystemSpec | null): void {
    for (const e of events) {
      const trigger = this.triggerOf(e);
      // At the diner losing speed is the whole point.
      if (trigger === 'badSling' && spec?.archetype === 'sgrA') continue;
      if (trigger) this.say(trigger, spec);
    }
  }

  ending(run: RunState): void {
    if (run.status === 'won') this.say('win');
    else if (run.status !== 'active' && run.status !== 'abandoned') this.say(run.status);
  }

  private triggerOf(e: GameEvent): BarkTrigger | null {
    switch (e.type) {
      case 'tetherEngage':
        return 'firstTether';
      case 'tetherRelease':
        if (e.quality === 'perfect') return 'perfectSling';
        return e.quality === 'bad' ? 'badSling' : null;
      case 'damage':
        return 'damage';
      case 'heatWarning':
        return 'heat';
      case 'snacksLow':
        return 'lowSnacks';
      case 'fuelEmpty':
        return 'lowFuel';
      case 'boost':
        return 'boost';
      case 'ringPass':
        this.streak++;
        return this.streak === TUNING.ringStreak ? 'ringStreak' : null;
      case 'arrive':
        this.streak = 0;
        return e.towed ? 'towed' : null;
      default:
        return null;
    }
  }
}
