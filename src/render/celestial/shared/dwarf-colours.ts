import { Color, MathUtils } from 'three';

/**
 * White dwarfs differ in heat more than in anything else, and a pilot has to see at a glance which of two gives more
 * light. So the coolest here is calm and golden, and the hottest hard and blue. The true ones are all nearly white.
 */
const TUNING = {
  fromK: 17_000,
  toK: 26_000,
  face: { calm: new Color(1, 0.64, 0.25), fierce: new Color(0.82, 0.93, 1) },
  edge: { calm: new Color(1, 0.36, 0.08), fierce: new Color(0.2, 0.42, 1) },
};

/** 0 for a calm white dwarf, 1 for one at its hottest. */
export const fierceness = (kelvin: number): number =>
  MathUtils.smoothstep(kelvin, TUNING.fromK, TUNING.toK);

/** Of its bright middle and of its edge. */
export function dwarfColours(kelvin: number): { face: Color; edge: Color } {
  const f = fierceness(kelvin);
  const { face, edge } = TUNING;
  return {
    face: face.calm.clone().lerp(face.fierce, f),
    edge: edge.calm.clone().lerp(edge.fierce, f),
  };
}
