import { afterEach, describe, expect, it, vi } from 'vitest';
import { Pads, padName, readPad } from './pad';

function pad(o: { on?: Record<number, number>; stick?: number; mapping?: string } = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => {
    const value = o.on?.[i] ?? 0;
    return { value, pressed: value === 1, touched: value > 0 };
  });
  return {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    connected: true,
    mapping: o.mapping ?? 'standard',
    axes: [o.stick ?? 0, 0, 0, 0],
    buttons,
  } as unknown as Gamepad;
}

describe('one controller', () => {
  it('has the buttons of the standard mapping', () => {
    expect(readPad(pad({ on: { 0: 1 } }))).toMatchObject({ a: true, b: false, rt: false });
    expect(readPad(pad({ on: { 1: 1, 2: 1, 3: 1, 9: 1 } }))).toMatchObject({
      b: true,
      x: true,
      y: true,
      menu: true,
    });
  });
  it('takes a trigger as pulled from 0.3 on', () => {
    expect(readPad(pad({ on: { 7: 0.25 } })).rt).toBe(false);
    expect(readPad(pad({ on: { 7: 0.35 } })).rt).toBe(true);
  });
  it('steers with the stick past its dead zone, or with the cross', () => {
    expect(readPad(pad({ stick: 0.19 })).steer).toBeCloseTo(0);
    expect(readPad(pad({ stick: -1 })).steer).toBe(-1);
    expect(readPad(pad({ stick: 0.6 })).steer).toBeCloseTo(0.5);
    expect(readPad(pad({ on: { 14: 1 } })).steer).toBe(-1);
  });
  it('counts two buttons and one axis when the mapping is unknown', () => {
    const all = pad({ on: { 0: 1, 1: 1, 2: 1, 9: 1 }, stick: 1, mapping: '' });
    expect(readPad(all)).toMatchObject({ a: true, b: true, x: false, menu: false, steer: 1 });
  });
  it('is called by its name', () => {
    expect(padName(pad().id)).toBe('Xbox Wireless Controller');
    expect(padName('')).toBe('Controller');
  });
});

describe('the link to the controllers', () => {
  const stub = (getGamepads: () => unknown[], allows = true) => {
    vi.stubGlobal('navigator', { getGamepads });
    vi.stubGlobal('document', { featurePolicy: { allowsFeature: () => allows } });
    const pads = new Pads();
    pads.poll();
    return pads;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('tells connected, not found and blocked apart', () => {
    expect(stub(() => [null, pad()]).link).toEqual({
      status: 'connected',
      name: 'Xbox Wireless Controller',
    });
    expect(stub(() => [null, null]).link).toEqual({ status: 'none' });
    expect(stub(() => [], false).link).toEqual({ status: 'blocked' });
    const refuse = () => {
      throw new Error('SecurityError');
    };
    expect(stub(refuse).link).toEqual({ status: 'blocked' });
  });
  it('survives a controller without motors, or with one that refuses', () => {
    const dead = { ...pad(), vibrationActuator: { playEffect: () => Promise.reject(new Error()) } };
    const pads = stub(() => [pad(), dead]);
    expect(() => pads.rumble(1, 1, 100)).not.toThrow();
  });
});
