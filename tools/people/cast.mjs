/** Who runs, where (metres) and at what point of the stride. Recipes are Human Lab's: what is not said is its default person. */
export const CAST = [
  {
    recipe: {
      name: 'First',
      scale: { height: 173 },
      hair: { style: 'curly', color: '#1c1614' },
      skin: { tone: 1.7 },
      clothes: { tee: '#3d5573' },
      eyes: { color: '#38220f', inner: '#4a2c14' },
    },
    ...{ x: 0.2, z: 0, turn: 0, phase: 0.45, speed: 330, mood: 'afraid', look: [-0.6, 1.55, 4] },
  },
  {
    // The example in Human Lab's README.
    recipe: {
      name: 'Night runner',
      sex: 'f',
      coef: { 0: -1, 1: 0.75, 20: -1.35 },
      scale: { height: 168, legs: 0.3 },
      skin: { tone: 2.4, freckles: 0.2 },
      eyes: { color: '#38220f', inner: '#4a2c14' },
      hair: { style: 'bun', color: '#1c1614' },
      clothes: { top: 'sports', bottom: 'leggings', feet: 'trainers', shoe: '#7a2f28' },
    },
    ...{
      x: -0.62,
      z: -3.6,
      turn: 0.1,
      phase: 0.65,
      speed: 330,
      mood: 'afraid',
      look: [-0.3, 1.5, 4],
    },
  },
  {
    recipe: { name: 'Default', clothes: { tee: '#8b9a8e' } },
    ...{ x: 0.45, z: -6.6, turn: -0.1, phase: 0.9, speed: 330, mood: 'afraid', look: [0, 1.5, 4] },
  },
];
