import type { BoundDevice, Place, Scope } from '../../bindings';

/** Words only this screen uses. */
export const TEXT = {
  title: 'Controls',
  devices: { desk: 'Keyboard and mouse', pad: 'Controller', touch: 'Touch' },
  scopes: {
    transit: 'Slingshots',
    cruise: 'Flying between stars',
    common: 'Any time',
  } satisfies Record<Scope, string>,
  how: 'Choose a key, then press the new one. The cross takes it away, and so does Delete.',
  howPad: (remove: string) =>
    `Choose a button, then press the new one or push a stick. ${remove} takes one away.`,
  press: {
    desk: 'Press a key or mouse button',
    pad: 'Press a button or push a stick',
  } satisfies Record<BoundDevice, string>,
  waiting: { desk: 'Press a key…', pad: 'Press…' } satisfies Record<BoundDevice, string>,
  cancel: { desk: 'Esc to keep it as it is.', pad: 'Esc or Menu to keep it as it is.' },
  reserved: 'That one is kept free: it pauses, or the browser uses it.',
  noPad: 'No controller seen yet. Connect one and press any of its buttons.',
  names: 'Button names',
  auto: 'Automatic',
  mouseSteer: 'Fly toward the mouse pointer',
  mouseSteerNote: 'Turn this off to fly with keys on a trackpad',
  invert: 'Swap up and down when flying',
  deadZone: 'Stick dead zone',
  sensitivity: 'Stick sensitivity',
  reset: { desk: 'Reset keyboard and mouse', pad: 'Reset controller' },
  wasReset: 'Everything here is back to how it was at first.',
  fixed:
    'Esc, P and Menu always pause. Arrow keys, Enter, the D-pad and A or Cross always work in menus.',
};

const ACTIONS: { [S in Scope]: Record<Extract<Place, { scope: S }>['action'], string> } = {
  transit: {
    anchor: 'Hold on',
    left: 'Steer left',
    right: 'Steer right',
    reelIn: 'Reel in',
    reelOut: 'Let line out',
    boost: 'Boost',
  },
  cruise: {
    left: 'Turn left',
    right: 'Turn right',
    up: 'Nose up',
    down: 'Nose down',
    dodge: 'Dodge',
    boost: 'Boost',
    targetCam: 'Look at the goal',
  },
  common: { skip: 'Skip a lesson' },
};
export const actionName = ({ scope, action }: Place): string =>
  (ACTIONS[scope] as Record<string, string>)[action] ?? action;

export const TOUCH_ROWS: ReadonlyArray<readonly [string, string]> = [
  ['Hold on', 'Keep a finger down'],
  ['Reel in or out', 'Drag it up or down'],
  ['Turn when flying', 'Drag anywhere'],
  ['Dodge', 'Double-tap left or right'],
  ['Boost', 'Tap with a second finger'],
];
