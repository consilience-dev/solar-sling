import { describe, expect, it } from 'vitest';
import { padPreset } from '../controls/bindings';
import { aim, noHands, nothingHeld } from '../controls/input';
import { PadReader } from '../controls/pad';
import { CardWalk, commandsIn, KEYS, padLine, type Row, type Shows, steer } from './pad';

const FEEL = { deadzone: 0.15, sensitivity: 1 };
const [A, B, LT, RT, MENU] = [0, 1, 6, 7, 9];

function xbox(shows: Shows) {
  const pulls = new Map<number, number>();
  const pad = () => ({
    ...{ id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true },
    ...{ mapping: 'standard' as const, axes: [0, 0, 0, 0] },
    buttons: Array.from({ length: 17 }, (_, i) => {
      const value = pulls.get(i) ?? 0;
      return { value, pressed: value > 0, touched: value > 0 };
    }),
  });
  const reader = new PadReader(commandsIn(shows));
  const read = () => {
    const held = nothingHeld();
    const fresh = reader.read([pad()], FEEL, padPreset('bumpers'), held);
    const { pad: own, shared } = commandsIn(shows);
    return { held, commands: fresh.map((b) => own[b] ?? shared[b]).filter(Boolean) };
  };
  read();
  return (button: number, pull = 1) => {
    pulls.clear();
    read();
    pulls.set(button, pull);
    return read();
  };
}

describe('an Xbox controller near light speed', () => {
  it('starts the flight from the card with A, the right trigger or Menu', () => {
    for (const button of [A, RT, MENU]) {
      expect(xbox('choices')(button).commands, `button ${button}`).toEqual(['go']);
    }
  });

  it('flies again with A, and not with the buttons that thrust', () => {
    const press = xbox('over');
    expect(press(A).commands).toEqual(['go']);
    expect(press(RT).commands).toEqual([]);
    expect(press(B).commands).toEqual([]);
  });

  it('gives no command in flight with the buttons that a pilot uses', () => {
    const press = xbox('flying');
    for (const button of [A, B, 2, 3, 4, 5, LT, RT, 12, 13, 14, 15]) {
      expect(press(button).commands, `button ${button}`).toEqual([]);
    }
  });

  it('thrusts with the right trigger and pushes back with the left one, as far as each is pulled', () => {
    const told = (button: number, pull: number) => {
      const { held } = xbox('flying')(button, pull);
      const looking = { cameraRight: [1, 0, 0], cameraUp: [0, 1, 0] } as const;
      const hands = aim(held, { engine: 'rocket', invertPitch: false, ...looking }, noHands());
      const out = { pitch: 0, yaw: 0, roll: 0, thrust: 0, reverse: 0 };
      steer(held, hands, out);
      return out;
    };
    expect(told(RT, 1)).toMatchObject({ thrust: 1, reverse: 0 });
    expect(told(LT, 1)).toMatchObject({ thrust: 0, reverse: 1 });
    expect(told(LT, 0.525).reverse).toBeCloseTo(0.5);
  });

  it('is told of on the card, also when the browser does not show it', () => {
    const status = { name: 'Xbox', names: 'xbox', standard: true } as const;
    expect(padLine({ ...status, state: 'none' })).toContain('Press any button');
    expect(padLine({ ...status, state: 'blocked' })).toContain('blocks');
    expect(padLine({ ...status, state: 'seen' })).toContain('A or RT flies');
  });
});

it('gives no key two meanings', () => {
  const all = Object.values(KEYS).flat();
  expect(new Set(all).size).toBe(all.length);
});

describe('walking through the choices on the card', () => {
  const row = (count: number, first: number) => {
    let at = first;
    const made: Row = {
      count,
      at: () => at,
      pick: (option) => {
        at = option;
      },
    };
    return made;
  };

  it('stops at the ends of the lines and of the card', () => {
    const rows = [row(3, 1), row(2, 0)];
    const walk = new CardWalk(rows);
    for (const step of ['up', 'right', 'right', 'down', 'down', 'right'] as const) walk.move(step);
    expect(walk.row).toBe(1);
    expect(rows.map((r) => r.at())).toEqual([2, 1]);
  });

  it('moves once for each push of the stick, and not for one held since the flight', () => {
    const rows = [row(4, 0)];
    const walk = new CardWalk(rows);
    walk.stick(1, 0, false);
    walk.stick(1, 0, true);
    expect(rows[0]!.at()).toBe(0);
    walk.stick(0, 0, true);
    walk.stick(0.9, 0.2, true);
    walk.stick(1, 0.2, true);
    expect(rows[0]!.at()).toBe(1);
  });
});
