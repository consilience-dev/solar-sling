const TUNING = {
  /** The trigger is analogue, so it counts from here on. */
  trigger: 0.3,
  deadZone: 0.2,
};

/** Button numbers of the standard mapping, by their names on an Xbox controller. */
const BUTTON = { a: 0, b: 1, x: 2, y: 3, rt: 7, view: 8, menu: 9, left: 14, right: 15 } as const;

/** What the player does with a controller. */
export interface PadState {
  a: boolean;
  b: boolean;
  x: boolean;
  y: boolean;
  rt: boolean;
  view: boolean;
  menu: boolean;
  /** -1 left, 1 right. */
  steer: number;
}

export const IDLE: PadState = {
  a: false,
  b: false,
  x: false,
  y: false,
  rt: false,
  view: false,
  menu: false,
  steer: 0,
};

type PadLike = Pick<Gamepad, 'mapping' | 'axes' | 'buttons'>;

/**
 * One controller in one moment. Without the standard mapping nobody knows what the other buttons are, so only the
 * first two and the first axis count.
 */
export function readPad(pad: PadLike): PadState {
  const on = (i: number) => {
    const button = pad.buttons[i];
    return button !== undefined && (button.pressed || button.value > TUNING.trigger);
  };
  const stick = pad.axes[0] ?? 0;
  const past = Math.max(0, Math.abs(stick) - TUNING.deadZone) / (1 - TUNING.deadZone);
  const steer = Math.sign(stick) * past;
  const basic = { ...IDLE, a: on(BUTTON.a), b: on(BUTTON.b), steer };
  if (pad.mapping !== 'standard') return basic;
  const cross = Number(on(BUTTON.right)) - Number(on(BUTTON.left));
  return {
    ...basic,
    x: on(BUTTON.x),
    y: on(BUTTON.y),
    rt: on(BUTTON.rt),
    view: on(BUTTON.view),
    menu: on(BUTTON.menu),
    steer: Math.min(1, Math.max(-1, steer + cross)),
  };
}

export type PadLink =
  | { status: 'connected'; name: string }
  /** A browser shows a controller only after a press on it. */
  | { status: 'none' }
  /** The frame around the page keeps controllers from it. */
  | { status: 'blocked' };

/** "Xbox 360 Controller (XInput STANDARD GAMEPAD)" is an Xbox 360 Controller. */
export function padName(id: string): string {
  return id.replace(/\s*\(.*$/, '').trim() || 'Controller';
}

/** Every connected controller, or null where the page may not see them. */
function findPads(): Gamepad[] | null {
  try {
    const { featurePolicy } = document as Document & {
      featurePolicy?: { allowsFeature(name: string): boolean };
    };
    if (featurePolicy?.allowsFeature('gamepad') === false) return null;
    return [...navigator.getGamepads()].filter((p): p is Gamepad => p?.connected === true);
  } catch {
    return null;
  }
}

/** The controllers plugged in right now, taken as one. Read it every frame: connect events are not reliable. */
export class Pads {
  state: PadState = IDLE;
  link: PadLink = { status: 'none' };
  private pads: Gamepad[] = [];

  poll(): void {
    const found = findPads();
    this.pads = found ?? [];
    const first = this.pads[0];
    if (!found) this.link = { status: 'blocked' };
    else if (!first) this.link = { status: 'none' };
    else if (this.link.status !== 'connected' || this.link.name !== padName(first.id))
      this.link = { status: 'connected', name: padName(first.id) };
    this.state = this.pads.map(readPad).reduce(
      (all, p) => ({
        a: all.a || p.a,
        b: all.b || p.b,
        x: all.x || p.x,
        y: all.y || p.y,
        rt: all.rt || p.rt,
        view: all.view || p.view,
        menu: all.menu || p.menu,
        steer: Math.min(1, Math.max(-1, all.steer + p.steer)),
      }),
      IDLE,
    );
  }

  /** Strengths from 0 to 1: `heavy` is the slow motor, `light` the quick one. Silent where there is none. */
  rumble(heavy: number, light: number, ms: number): void {
    for (const pad of this.pads) {
      try {
        void pad.vibrationActuator
          ?.playEffect('dual-rumble', {
            duration: ms,
            strongMagnitude: Math.min(1, heavy),
            weakMagnitude: Math.min(1, light),
          })
          .catch(() => {});
      } catch {
        // A controller without motors plays just as well.
      }
    }
  }
}
