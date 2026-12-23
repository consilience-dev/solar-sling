import { TUNING as RULES } from '../tuning';
import { formatPercent } from '../view/ladder';
import type { Cue } from '../view/picture';
import type { App, Phase } from './app';
import { TICK } from './flight';
import type { Controls } from './input';

export interface ProtoSummary {
  phase: Phase;
  /** World seconds and real seconds in this system. */
  t: number;
  seconds: number;
  w: number;
  percent: string;
  /** A press now would grab a world that still pays. */
  inReach: boolean;
  mode: 'free' | 'held' | 'stunned' | 'over';
  stage: string | null;
  promised: number | null;
  inWindow: boolean;
  /** Letting go now, or flying on, reaches a ring that still pays or the gate. */
  isGood: boolean;
  isMax: boolean;
  /** Seconds until the line snaps, 0 off it. */
  left: number;
  /** Turn from the course to the thing to go for, rad, positive to the right. */
  turn: number;
  boost: number;
  fuel: number;
  hull: number;
  stars: number;
  wrecks: number;
  /** 0 is home. */
  system: number;
  /** The world to go for, or -1 for the gate. */
  next: number;
  x: number;
  y: number;
  bearing: number;
  lesson: string | null;
  /** Share of the picture's height that the flown circle takes, 0 off the line. */
  circle: number;
  /** Everything that happened since the last call. */
  events: Cue[];
}

export interface ProtoHooks {
  ready: boolean;
  /** Starts a run without the start card. `guide: false` leaves the tour out, `look: false` the look around. */
  start(o?: { seed?: number; system?: number; guide?: boolean; look?: boolean }): Promise<void>;
  /** Stops the draw loop, flies `n` ticks of 1/120 s and draws one picture. */
  step(n: number, isShown?: boolean): void;
  /** Draws this instant again, after steps that were not shown. */
  draw(): void;
  resume(): void;
  /** Merged into what was set before. null gives control back to the player. */
  setInput(controls: Partial<Controls> | null): void;
  state(): ProtoSummary;
  tuning: typeof RULES;
}

/** Pages draw in 60ths of a second. Longer steps are cut up, so the camera and the text move as in play. */
const FRAME_TICKS = 2;

export function installHooks(app: App, loop: { isManual: boolean }): ProtoHooks {
  const hooks: ProtoHooks = {
    ready: false,
    async start({ seed = 1, system = 0, guide = true, look = true } = {}) {
      if (!guide) app.skipTour();
      await app.start(seed, system);
      if (!look) app.go(false);
    },
    step(n, isShown = true) {
      loop.isManual = true;
      for (let left = n; left > 0; left -= FRAME_TICKS) {
        const dt = Math.min(left, FRAME_TICKS) * TICK;
        app.advance(dt);
        app.draw(dt, isShown && left <= FRAME_TICKS);
        // Text effects are CSS animations: without this they would run on the wall clock.
        for (const a of document.getAnimations()) {
          a.pause();
          a.currentTime = Number(a.currentTime ?? 0) + dt * 1000;
        }
      }
    },
    draw: () => app.draw(0),
    resume() {
      loop.isManual = false;
      for (const a of document.getAnimations()) a.play();
    },
    setInput: (controls) => app.input.drive(controls),
    state() {
      const { flight: f } = app;
      const { curr } = f;
      return {
        phase: app.phase,
        t: curr.t,
        seconds: curr.tick * TICK,
        w: f.w,
        percent: formatPercent(f.promise ?? f.w),
        inReach: app.inReach(),
        mode: f.outcome ? 'over' : f.isHeld ? 'held' : curr.stun > 0 ? 'stunned' : 'free',
        stage: f.hold?.stage ?? null,
        promised: f.promise,
        inWindow: f.hold?.inWindow ?? false,
        isGood: f.course.isGood,
        isMax: f.hold?.max ?? false,
        left: f.isHeld ? curr.hold.left : 0,
        turn: f.turnToNext,
        boost: curr.res.boost,
        fuel: curr.res.fuel,
        hull: f.hull,
        stars: f.stars,
        wrecks: app.run.wrecks,
        system: app.run.system,
        next: f.next,
        x: curr.x,
        y: curr.y,
        bearing: curr.bearing,
        lesson: app.guide.active,
        circle: app.circleShare(),
        events: app.log.splice(0),
      };
    },
    tuning: RULES,
  };
  // Not a global type: the page of prototype B declares its own.
  Object.assign(window, { __proto: hooks });
  return hooks;
}
