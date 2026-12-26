/**
 * How he plays the scene at the sealed door, by the second. Times are those of the recordings, which run for 65 seconds.
 * `face` lies on top of the words' own mouth, `head` is in radians (bend is down), `eyes` go from -1 to 1 away from what
 * he looks at. See faces/talk.js.
 */
const SHOUT = { browLowerer: 1.4, noseWrinkler: 0.9, cheekRaiser: 0.6, nasolabialFurrow: 0.7 };

export const BEATS = [
  // He runs. He still believes he will reach her.
  { face: { browLowerer: 0.7, innerBrowRaiser: 0.5, upperLidRaiser: 0.35, nostrilDilator: 0.8 } },
  {
    at: 2.9,
    face: { innerBrowRaiser: 1, browLowerer: 0.4, lipCornerPuller: 0.28, upperLidRaiser: 0.45 },
    head: { bend: -0.05 },
  },
  {
    at: 4.6,
    face: { browLowerer: 0.95, innerBrowRaiser: 0.6, lidTightener: 0.25, nostrilDilator: 0.8 },
    head: { bend: 0.05 },
    nod: 0.06,
  },
  // The door is shut.
  {
    at: 5.62,
    face: {
      ...{ innerBrowRaiser: 1.2, outerBrowRaiser: 1, upperLidRaiser: 1.15, jawDrop: 0.3 },
      ...{ nostrilDilator: 0.9, lipStretcher: 0.25 },
    },
    head: { bend: -0.12 },
    ease: 0.12,
  },
  {
    at: 6.6,
    face: { innerBrowRaiser: 1.2, browLowerer: 0.9, upperLidRaiser: 0.8, lipStretcher: 0.35 },
    head: { twist: 0.06, bend: 0.06 },
    eyes: [0, -0.3],
    ease: 0.2,
  },
  {
    at: 7.45,
    face: { ...SHOUT, upperLidRaiser: 0.5, lipStretcher: 0.3 },
    head: { bend: 0.12, twist: -0.08 },
    eyes: [-0.3, -0.5],
    nod: 0.1,
    ease: 0.16,
  },
  {
    at: 8.4,
    face: { ...SHOUT, innerBrowRaiser: 0.8, upperLidRaiser: 0.4 },
    head: { bend: 0.2, twist: 0.12 },
    eyes: [0.5, -0.8],
    ease: 0.18,
  },
  {
    at: 9.28,
    face: { ...SHOUT, eyesClosed: 0.35, lidTightener: 0.7, lipStretcher: 0.5 },
    head: { bend: 0.24, lean: -0.08 },
    nod: 0.12,
    ease: 0.15,
  },
  {
    at: 10.35,
    face: {
      ...{ innerBrowRaiser: 1.4, browLowerer: 1.1, cheekRaiser: 0.6, upperLidRaiser: 0.4 },
      ...{ lipStretcher: 0.45, nasolabialFurrow: 0.6 },
    },
    head: { bend: -0.06, lean: 0.06 },
    ease: 0.18,
  },
  // Nothing left in him. His head sinks to the glass.
  {
    at: 11.2,
    face: {
      ...{ innerBrowRaiser: 1.2, browLowerer: 0.8, eyesClosed: 0.5, jawDrop: 0.1 },
      ...{ lipCornerDepressor: 0.4, nostrilDilator: 0.5 },
    },
    head: { bend: 0.3 },
    eyes: [0, -0.7],
    ease: 0.5,
  },
  // Her voice. The eyes come first, then the head.
  {
    at: 12.62,
    face: { innerBrowRaiser: 0.7, upperLidRaiser: 0.7, jawDrop: 0.06 },
    head: { bend: 0.26 },
    eyes: [0, 0.1],
    ease: 0.12,
  },
  {
    at: 13.2,
    face: { innerBrowRaiser: 1.35, outerBrowRaiser: 0.3, upperLidRaiser: 0.6, jawDrop: 0.12 },
    head: { bend: 0.02 },
    ease: 0.5,
  },
  {
    at: 14.3,
    face: {
      ...{ innerBrowRaiser: 1.4, browLowerer: 0.4, lipCornerPuller: 0.42, cheekRaiser: 0.4 },
      ...{ upperLidRaiser: 0.4, jawDrop: 0.07 },
    },
    head: { bend: 0.02, lean: 0.07 },
    ease: 0.5,
  },
  // He bargains, fast, looking for a way.
  {
    at: 15.25,
    face: { innerBrowRaiser: 1.1, outerBrowRaiser: 0.8, upperLidRaiser: 0.6 },
    head: { bend: 0.05 },
    nod: 0.09,
    ease: 0.2,
  },
  {
    at: 16.15,
    face: { browLowerer: 0.8, innerBrowRaiser: 0.8, upperLidRaiser: 0.4 },
    head: { twist: 0.26, bend: 0.04 },
    eyes: [0.8, -0.1],
    ease: 0.2,
  },
  {
    at: 16.95,
    blink: true,
    face: { innerBrowRaiser: 0.9, browLowerer: 0.9, upperLidRaiser: 0.5 },
    head: { bend: 0.03 },
    ease: 0.24,
  },
  {
    at: 17.5,
    face: { browLowerer: 1.2, noseWrinkler: 0.4, lidTightener: 0.3, upperLidRaiser: 0.4 },
    head: { bend: 0.12 },
    nod: 0.12,
    ease: 0.2,
  },
  // Something blows up far off.
  {
    at: 18.48,
    face: { eyesClosed: 0.55, browLowerer: 1.1, cheekRaiser: 0.6, lipStretcher: 0.5 },
    head: { bend: 0.14, twist: -0.1 },
    ease: 0.1,
  },
  {
    at: 18.8,
    face: { innerBrowRaiser: 1.1, upperLidRaiser: 0.9, browLowerer: 0.5 },
    head: { bend: -0.08, twist: -0.16 },
    eyes: [-0.5, 0.8],
    ease: 0.16,
  },
  // His voice breaks.
  {
    at: 19.2,
    face: { innerBrowRaiser: 1.45, browLowerer: 0.8, lipCornerDepressor: 0.4, chinRaiser: 0.35 },
    head: { bend: 0.06, lean: 0.1 },
    ease: 0.25,
  },
  {
    at: 20.0,
    face: {
      ...{ innerBrowRaiser: 1.5, browLowerer: 0.7, cheekRaiser: 0.45, lidTightener: 0.3 },
      ...{ lipCornerDepressor: 0.35 },
    },
    head: { bend: 0.09, lean: 0.14 },
    nod: 0.08,
    ease: 0.25,
  },
  // He listens. He knows what she is going to say, and shakes his head.
  {
    at: 21.2,
    face: { innerBrowRaiser: 1.3, browLowerer: 0.6, upperLidRaiser: 0.4, jawDrop: 0.05 },
    head: { bend: 0.03, lean: 0.06 },
    ease: 0.35,
  },
  {
    at: 22.5,
    face: { innerBrowRaiser: 1.3, browLowerer: 0.9, lipPressor: 0.4, chinRaiser: 0.45 },
    head: { twist: 0.12, bend: 0.04 },
    ease: 0.3,
  },
  {
    at: 22.95,
    face: { innerBrowRaiser: 1.3, browLowerer: 0.9, lipPressor: 0.5, chinRaiser: 0.55 },
    head: { twist: -0.12, bend: 0.05 },
    ease: 0.3,
  },
  {
    at: 23.4,
    face: { innerBrowRaiser: 1.2, browLowerer: 0.8, lipCornerDepressor: 0.4, chinRaiser: 0.4 },
    head: { twist: 0.05, bend: 0.03 },
    ease: 0.3,
  },
  {
    at: 24.35,
    face: { innerBrowRaiser: 0.5, upperLidRaiser: 0.7, jawDrop: 0.1 },
    head: { bend: -0.05 },
    ease: 0.18,
  },
  // Anger, because he is afraid.
  {
    at: 25.1,
    face: { browLowerer: 1.4, noseWrinkler: 0.8, upperLidRaiser: 0.7, nostrilDilator: 1 },
    head: { bend: 0.05 },
    ease: 0.35,
  },
  {
    at: 25.65,
    face: {
      ...{ ...SHOUT, browLowerer: 1.5, noseWrinkler: 1.2, upperLidRaiser: 0.7 },
      ...{ upperLipRaiser: 0.35, lowerLipDepressor: 0.25, nostrilDilator: 1 },
    },
    head: { bend: 0.16 },
    nod: 0.12,
    ease: 0.14,
  },
  {
    at: 27.1,
    face: {
      browLowerer: 1.3,
      innerBrowRaiser: 0.7,
      nostrilDilator: 1,
      lipPressor: 0.7,
      chinRaiser: 0.5,
    },
    head: { bend: 0.06 },
    ease: 0.25,
  },
  {
    at: 28.25,
    face: { innerBrowRaiser: 1.1, browLowerer: 0.7, lipCornerDepressor: 0.3, jawDrop: 0.05 },
    head: { lean: 0.08, bend: 0.02 },
    ease: 0.35,
  },
  // He understands.
  {
    at: 29.2,
    blink: true,
    face: {
      ...{ innerBrowRaiser: 1.45, browLowerer: 0.8, cheekRaiser: 0.4, lipCornerDepressor: 0.6 },
      ...{ chinRaiser: 0.5, lidTightener: 0.3 },
    },
    head: { lean: 0.1, bend: 0.06 },
    ease: 0.6,
  },
  {
    at: 30.6,
    face: {
      ...{ innerBrowRaiser: 1.5, browLowerer: 1, cheekRaiser: 0.6, lipCornerDepressor: 0.8 },
      ...{ chinRaiser: 0.8, lipPressor: 0.35, lidTightener: 0.4 },
    },
    head: { lean: 0.06, bend: 0.1 },
    ease: 0.6,
  },
  // The shaky breath.
  {
    at: 32.0,
    face: {
      innerBrowRaiser: 1.4,
      browLowerer: 1,
      eyesClosed: 0.95,
      cheekRaiser: 0.4,
      jawDrop: 0.08,
    },
    head: { bend: 0.18 },
    ease: 0.35,
  },
  {
    at: 33.4,
    face: { innerBrowRaiser: 1.2, browLowerer: 0.5, lidTightener: 0.3, lipPressor: 0.15 },
    head: { bend: 0.05, lean: 0.05 },
    ease: 0.4,
  },
  {
    at: 34.0,
    face: { innerBrowRaiser: 1.3, browLowerer: 0.4, lidTightener: 0.35, lipCornerPuller: 0.12 },
    head: { bend: 0.07, lean: 0.08 },
    ease: 0.3,
  },
  {
    at: 35.3,
    face: {
      ...{ innerBrowRaiser: 1.35, browLowerer: 0.5, lipCornerPuller: 0.3, chinRaiser: 0.45 },
      ...{ cheekRaiser: 0.4, lipPressor: 0.25 },
    },
    head: { bend: 0.03, lean: 0.08 },
    ease: 0.4,
  },
  // "Then live."
  {
    at: 36.55,
    face: {
      innerBrowRaiser: 1.45,
      browLowerer: 1.1,
      eyesClosed: 0.45,
      cheekRaiser: 0.6,
      chinRaiser: 0.7,
    },
    head: { bend: 0.12, lean: 0.04 },
    ease: 0.3,
  },
  {
    at: 37.6,
    face: { innerBrowRaiser: 1.4, browLowerer: 0.9, lipCornerDepressor: 0.7, chinRaiser: 0.7 },
    head: { bend: 0.04, twist: 0.1 },
    ease: 0.3,
  },
  {
    at: 38.35,
    face: {
      innerBrowRaiser: 1.4,
      browLowerer: 1,
      lipCornerDepressor: 0.6,
      jawDrop: 0.08,
      chinRaiser: 0.4,
    },
    head: { bend: 0.05, twist: -0.11 },
    ease: 0.25,
  },
  {
    at: 38.85,
    face: {
      innerBrowRaiser: 1.4,
      browLowerer: 1,
      lipCornerDepressor: 0.6,
      jawDrop: 0.08,
      chinRaiser: 0.4,
    },
    head: { bend: 0.05, twist: 0.08 },
    ease: 0.25,
  },
  {
    at: 39.55,
    face: { innerBrowRaiser: 1.2, outerBrowRaiser: 0.5, upperLidRaiser: 1, jawDrop: 0.14 },
    head: { bend: -0.05 },
    ease: 0.12,
  },
  // The blast.
  {
    at: 40.2,
    face: {
      ...{ eyesClosed: 1, browLowerer: 1.5, cheekRaiser: 1, lipStretcher: 1, noseWrinkler: 0.8 },
      ...{ upperLipRaiser: 0.4, lowerLipDepressor: 0.4 },
    },
    head: { bend: 0.25, twist: 0.38, lean: -0.1 },
    ease: 0.09,
  },
  {
    at: 41.0,
    face: {
      innerBrowRaiser: 1.3,
      upperLidRaiser: 1,
      browLowerer: 0.7,
      jawDrop: 0.14,
      lipStretcher: 0.3,
    },
    head: { bend: 0.02, twist: 0.04 },
    ease: 0.25,
  },
  {
    at: 41.5,
    face: {
      ...{ innerBrowRaiser: 1.5, browLowerer: 1.3, cheekRaiser: 0.9, lidTightener: 0.6 },
      ...{ lipStretcher: 0.6, lipCornerDepressor: 0.9, chinRaiser: 0.6, jawDrop: 0.14 },
    },
    head: { bend: 0.1 },
    ease: 0.18,
  },
  // One last look.
  {
    at: 42.3,
    face: {
      ...{ innerBrowRaiser: 1.45, browLowerer: 0.6, lipPressor: 0.4, chinRaiser: 0.6 },
      ...{ lipCornerDepressor: 0.4, cheekRaiser: 0.3 },
    },
    head: { lean: 0.07 },
    ease: 0.35,
  },
  // He runs, with her in his ear.
  {
    at: 43.6,
    face: {
      browLowerer: 1.2,
      innerBrowRaiser: 0.8,
      cheekRaiser: 0.5,
      lipStretcher: 0.5,
      nostrilDilator: 0.8,
    },
    head: { bend: 0.08 },
    ease: 0.4,
  },
  {
    at: 46.1,
    face: { innerBrowRaiser: 1.2, browLowerer: 1, cheekRaiser: 0.3, nostrilDilator: 0.8 },
    head: { bend: 0.03, twist: 0.3 },
    eyes: [0.9, 0],
    ease: 0.5,
  },
  // "Don't look back."
  {
    at: 47.15,
    face: {
      eyesClosed: 0.9,
      browLowerer: 1.5,
      innerBrowRaiser: 0.8,
      cheekRaiser: 0.9,
      lipStretcher: 0.8,
    },
    head: { bend: 0.12 },
    ease: 0.2,
  },
  {
    at: 47.8,
    face: { browLowerer: 1.3, noseWrinkler: 0.4, lipPressor: 0.2, nostrilDilator: 1 },
    head: { bend: 0.07 },
    ease: 0.3,
  },
  {
    at: 50.3,
    face: {
      innerBrowRaiser: 1.4,
      browLowerer: 0.9,
      cheekRaiser: 0.5,
      lipCornerDepressor: 0.6,
      chinRaiser: 0.4,
    },
    head: { bend: 0.05, lean: 0.05 },
    ease: 0.6,
  },
  {
    at: 51.7,
    face: { innerBrowRaiser: 1, browLowerer: 1, lipPressor: 0.4, nostrilDilator: 0.9 },
    head: { bend: 0.1 },
    nod: 0.12,
    ease: 0.3,
  },
  {
    at: 53.4,
    face: {
      innerBrowRaiser: 1.4,
      browLowerer: 1,
      cheekRaiser: 0.6,
      lipCornerDepressor: 0.7,
      chinRaiser: 0.5,
    },
    head: { bend: 0.04 },
    ease: 0.5,
  },
  // "I love you." He smiles through it.
  {
    at: 56.3,
    face: {
      innerBrowRaiser: 1.5,
      browLowerer: 0.5,
      lipCornerPuller: 0.6,
      cheekRaiser: 0.7,
      jawDrop: 0.08,
    },
    head: { bend: -0.04, lean: 0.07 },
    ease: 0.4,
  },
  {
    at: 58.3,
    face: { innerBrowRaiser: 1.3, lipCornerPuller: 0.35, upperLidRaiser: 0.3, cheekRaiser: 0.4 },
    head: { bend: -0.02, lean: 0.05 },
    ease: 0.4,
  },
  // The radio goes dead.
  {
    at: 59.1,
    face: { innerBrowRaiser: 0.9, outerBrowRaiser: 0.5, upperLidRaiser: 1.05, jawDrop: 0.08 },
    head: { bend: -0.03 },
    ease: 0.12,
  },
  {
    at: 60.1,
    face: {
      ...{ innerBrowRaiser: 1.5, browLowerer: 1.3, cheekRaiser: 0.9, lidTightener: 0.5 },
      ...{ lipStretcher: 0.8, lipCornerDepressor: 0.9, jawDrop: 0.2, chinRaiser: 0.3 },
    },
    head: { bend: 0.1, lean: -0.05 },
    ease: 0.6,
  },
  {
    at: 62.3,
    face: {
      browLowerer: 1.5,
      noseWrinkler: 0.7,
      lidTightener: 0.4,
      upperLidRaiser: 0.4,
      lipPressor: 0.5,
    },
    head: { bend: 0.14 },
    ease: 0.8,
  },
];

export const TEARS = [
  { what: 'well', at: 13.4, takes: 8, to: 0.45 },
  { what: 'well', at: 24, takes: 5 },
  // His right cheek is the lit one.
  { what: 'right', at: 29.4, takes: 4.2, to: 0.9 },
  { what: 'left', at: 34.6, takes: 4, to: 0.8 },
  { what: 'left', at: 41.6, takes: 4 },
  { what: 'right', at: 41.8, takes: 3 },
];
export const STRESS = {
  browLowerer: 0.25,
  noseWrinkler: 0.12,
  cheekRaiser: 0.15,
  innerBrowRaiser: 0.12,
};

/** What moves without his meaning it: when, how long, how much. The lips and chin shake, the throat swallows. */
export const TREMBLE = [
  [21.6, 3, 0.35],
  [28.6, 5.2, 0.8],
  [35, 4.6, 0.9],
  [41.4, 1.8, 1],
  [49.4, 5, 0.4],
  [59.6, 3, 0.8],
];
export const SWALLOW = [12.9, 23.7, 33.2, 37.2, 48.6];

/** His breath: when it goes in, when it is full, when it is out, how deep. Read off the recordings. */
export const BREATHS = [
  [0.8, 1.1, 1.5, 0.7],
  [1.5, 1.95, 2.3, 0.6],
  [2.3, 2.85, 4.3, 1],
  [4.3, 4.65, 5.6, 0.8],
  [5.62, 5.95, 6.8, 1.2],
  [7.2, 7.42, 8.1, 0.6],
  [8.2, 8.42, 9.1, 0.6],
  [9.1, 9.28, 10, 0.6],
  [10.1, 10.4, 11.2, 1],
  [11.3, 11.7, 12.3, 0.8],
  [12.5, 12.75, 13.9, 0.6],
  [14.7, 15.2, 16.4, 0.8],
  [16.5, 17.2, 18.5, 0.8],
  [18.6, 19.0, 19.5, 0.5],
  [19.5, 19.95, 21.2, 0.7],
  [21.6, 22.3, 23.4, 0.5],
  [24.4, 25.5, 27, 1.2],
  [27.1, 27.6, 28.3, 0.9],
  [28.5, 29.1, 30.1, 0.6],
  [31.85, 32.45, 33.4, 1],
  [33.5, 33.95, 35.4, 0.5],
  [35.6, 36.1, 37, 0.6],
  [37.3, 37.8, 38.8, 0.7],
  [39.4, 39.7, 40.4, 1],
  [41.3, 41.55, 42.1, 1.1],
  [42.2, 42.8, 43.5, 0.7],
];
