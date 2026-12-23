import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '@/core';
import { cameraMoves, endingCamera, NO_MOVES } from './camera-moves';
import { Crew } from './crew';
import { CONFIG, headlessGame } from './test-kit';

const player = () => ({
  active: true,
  play: vi.fn(() => Promise.resolve()),
  cinematic: vi.fn(),
  skip: vi.fn(),
  reset: vi.fn(),
});

describe('camera moves', () => {
  it('shows each swoop in full twice a run, then the short one', () => {
    const p = player();
    const moves = cameraMoves(p, () => true);
    for (let i = 0; i < 3; i++) moves.depart();
    moves.arrive();
    moves.reset();
    moves.depart();
    expect(p.play.mock.calls).toEqual([
      ['depart', { quick: false }],
      ['depart', { quick: false }],
      ['depart', { quick: true }],
      ['arrive', { quick: false }],
      ['depart', { quick: false }],
    ]);
  });

  it('never holds the game while a plain view is in use', () => {
    const p = player();
    const moves = cameraMoves(p, () => false);
    moves.depart();
    moves.over('dock');
    expect(moves.active).toBe(false);
    expect(p.play).not.toHaveBeenCalled();
    expect(p.cinematic).not.toHaveBeenCalled();
  });

  it('has an own camera for losses and the diner, not for a rest stop', () => {
    expect(endingCamera('finale', 'docked')).toBe('dock');
    expect(endingCamera('transit', 'docked')).toBeNull();
    expect(endingCamera('transit', 'exited')).toBeNull();
    expect(endingCamera('cruise', 'destroyed')).toBe('destroyed');
  });

  it('holds the simulation while a move plays, and a key press hurries it', async () => {
    const skip = vi.fn();
    const moves = { ...NO_MOVES, active: false, skip };
    const game = headlessGame({ moves });
    game.startRun(CONFIG);
    game.chooseLane(1);
    await Promise.resolve();
    moves.active = true;
    game.advance(0.1);
    expect([game.transitState!.t, skip.mock.calls.length]).toEqual([0, 0]);
    game.deps.input.devices.key('Space', true);
    game.advance(0.1);
    game.advance(0.1);
    expect([game.transitState!.t, skip.mock.calls.length]).toEqual([0, 1]);
    moves.active = false;
    game.advance(0.1);
    expect(game.transitState!.t).toBeGreaterThan(0);
  });
});

it('does not scold the player for braking at the diner', () => {
  const game = headlessGame();
  const { store } = game.deps;
  const crew = new Crew(store, makeRng(1));
  const say = vi.spyOn(crew, 'say').mockImplementation(() => {});
  const release = {
    type: 'tetherRelease',
    body: 0,
    dw: -1,
    w: 0.3,
    bearing: 0,
    forced: false,
    quality: 'bad',
  } as const;
  const { map, content } = { map: game.deps.content.map(CONFIG), content: game.deps.content };
  crew.events([release], content.system(map, map.nodes.length - 1));
  expect(say).not.toHaveBeenCalled();
  crew.events([release], content.system(map, 0));
  expect(say).toHaveBeenCalledOnce();
});
