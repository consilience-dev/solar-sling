import { describe, expect, it } from 'vitest';
import { REGION_IDS } from '@/contracts/galaxy';
import {
  ARRANGEMENTS,
  BEATS_PER_BAR,
  composeBar,
  degreeToMidi,
  intensity,
  LAYER_IDS,
  layerGain,
  MOODS,
  type MusicMode,
  type SongKey,
} from './compose';

const MODES = Object.keys(ARRANGEMENTS) as MusicMode[];
const songs: SongKey[] = MODES.flatMap((mode) =>
  REGION_IDS.map((region) => ({ mode, region, seed: 7 })),
);
const bars = (song: SongKey, n: number) => Array.from({ length: n }, (_, b) => composeBar(song, b));

describe('compose', () => {
  it('is deterministic for a seed, and seeds differ', () => {
    const song: SongKey = { mode: 'cruise', region: 'bulge', seed: 1 };
    expect(bars(song, 16)).toEqual(bars(song, 16));
    expect(bars(song, 16)).not.toEqual(bars({ ...song, seed: 2 }, 16));
  });

  it('only ever plays notes of the region scale, in a comfortable range', () => {
    for (const song of songs) {
      const mood = MOODS[song.region];
      const inScale = new Set(mood.scale.map((s) => (s + mood.root) % 12));
      for (const note of bars(song, 32).flat()) {
        for (const midi of [...note.midi, ...(note.slides ?? []).map((s) => s.midi)]) {
          expect(inScale, `${song.mode} ${song.region} ${note.layer}`).toContain(midi % 12);
          expect(midi).toBeGreaterThanOrEqual(28);
          expect(midi).toBeLessThanOrEqual(98);
        }
      }
    }
  });

  it('keeps every note inside its bar or phrase, with slides in order', () => {
    for (const song of songs)
      for (const note of bars(song, 16).flat()) {
        expect(note.beat).toBeGreaterThanOrEqual(0);
        expect(note.beat).toBeLessThan(BEATS_PER_BAR);
        expect(note.beats).toBeGreaterThan(0);
        let last = note.beat;
        for (const s of note.slides ?? []) {
          expect(s.beat).toBeGreaterThan(last);
          last = s.beat;
        }
      }
  });

  it('has no diminished or augmented chord in any progression', () => {
    for (const region of REGION_IDS) {
      const mood = MOODS[region];
      for (const chords of Object.values(mood.progressions))
        for (const root of chords)
          expect(degreeToMidi(mood, root + 4) - degreeToMidi(mood, root), region).toBe(7);
    }
  });

  it('brings layers in as speed and danger rise', () => {
    const heard = (w: number, danger: number) => {
      const level = intensity('transit', w, danger);
      return LAYER_IDS.filter((l) => layerGain(l, level) > 0.5);
    };
    expect(heard(0, 0)).not.toContain('perc');
    expect(heard(2.8, 0.5)).toEqual([...LAYER_IDS]);
    expect(intensity('transit', 9, 9)).toBe(1);
    expect(intensity('map', 3, 1)).toBe(intensity('map', 0, 0));
  });
});
