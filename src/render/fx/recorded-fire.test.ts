import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { type FilmFacts, filmLight } from './recorded-fire';

const film: FilmFacts = {
  columns: 2,
  frames: 2,
  fps: 24,
  flowRange: 0.06,
  light: [
    [0, 0, 0],
    [1, 0.5, 0.25],
  ],
};

describe('the light of a film', () => {
  it('goes smoothly from frame to frame', () => {
    expect(filmLight(film, 0.5, new Color()).toArray()).toEqual([0.5, 0.25, 0.125]);
  });
  it('holds the ends', () => {
    expect(filmLight(film, -3, new Color()).toArray()).toEqual([0, 0, 0]);
    expect(filmLight(film, 9, new Color()).toArray()).toEqual([1, 0.5, 0.25]);
  });
});
