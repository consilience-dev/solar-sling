/** Keyboard codes per action. Plain data, so a settings screen can replace any entry. */
export interface Bindings {
  transit: {
    anchor: string[];
    left: string[];
    right: string[];
    boost: string[];
    reelIn: string[];
    reelOut: string[];
  };
  cruise: {
    left: string[];
    right: string[];
    up: string[];
    down: string[];
    boost: string[];
    dodge: string[];
    targetCam: string[];
  };
}

export const DEFAULT_BINDINGS: Bindings = {
  transit: {
    anchor: ['Space'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    boost: ['ShiftLeft', 'ShiftRight'],
    reelIn: ['KeyW', 'ArrowUp'],
    reelOut: ['KeyS', 'ArrowDown'],
  },
  cruise: {
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    boost: ['Space'],
    dodge: ['ShiftLeft', 'ShiftRight'],
    targetCam: ['KeyC'],
  },
};

/** Standard-mapping gamepad buttons. */
export const PAD = { a: 0, b: 1, x: 2, y: 3, rightShoulder: 5, rightTrigger: 7 } as const;
