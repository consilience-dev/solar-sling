/** Reads the controller that the player is using. */
const TUNING = {
  /** Tilt that counts as pushing a stick, when a stick is used like a button. */
  pushed: 0.5,
  /** Axes above these are not sticks. Some drivers rest them at -1. */
  stickAxes: 4,
};

let last = -1;

/** The controller touched last, or the first one there is. A second one may be a driver's ghost. */
export function readPad(): Gamepad | null {
  const pads = navigator.getGamepads?.() ?? [];
  const isThere = (p: Gamepad | null | undefined): p is Gamepad => !!p && p.connected !== false;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (isThere(pad) && isPadUsed(pad)) last = i;
  }
  const latest = pads[last];
  return isThere(latest) ? latest : (Array.from(pads).find(isThere) ?? null);
}

export const isPadUsed = (pad: Gamepad): boolean =>
  pad.buttons.some((b) => b.pressed) ||
  pad.axes.slice(0, TUNING.stickAxes).some((a) => Math.abs(a) > TUNING.pushed);

/** Whether a `Pad…` or `Axis…` code is held on this controller. */
export function isPadCodeDown(pad: Gamepad, code: string): boolean {
  const axis = /^Axis(\d+)([+-])$/.exec(code);
  if (axis) return (pad.axes[Number(axis[1])] ?? 0) * (axis[2] === '+' ? 1 : -1) > TUNING.pushed;
  return code.startsWith('Pad') && pad.buttons[Number(code.slice(3))]?.pressed === true;
}
