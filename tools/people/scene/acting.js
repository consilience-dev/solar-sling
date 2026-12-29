/**
 * How he plays the scene at the sealed door, by the second. Times are seconds of the sound, which runs for 67.5.
 * `face` lies on top of the words' own mouth, `head` is in radians (bend is down), `eyes` go from -1 to 1 away from what
 * he looks at. See faces/talk.js.
 */
const SHOUT = {
  ...{ browLowerer: 0.9, innerBrowRaiser: 1, noseWrinkler: 0.4, cheekRaiser: 0.6 },
  nasolabialFurrow: 0.6,
};

/** The whole way back: serious, holding it together, still crying. Everything there stays close to this. */
const RUNS = {
  face: {
    ...{ browLowerer: 0.75, innerBrowRaiser: 1, cheekRaiser: 0.3, lidTightener: 0.35 },
    ...{ lipCornerDepressor: 0.4, chinRaiser: 0.2, lipPressor: 0.12, nostrilDilator: 0.7 },
  },
  head: { bend: 0.04 },
};
/** What he holds on to from when he understands: brows together and up in the middle, the corners of his mouth down. */
const GRIEVES = {
  ...{ innerBrowRaiser: 1.45, browLowerer: 1, cheekRaiser: 0.5, lidTightener: 0.3 },
  ...{ lipCornerDepressor: 0.75, chinRaiser: 0.45 },
};
/** He sees what is going to happen to her: the grief, with his mouth open and his cheeks drawn up. */
const DREADS = {
  ...{ innerBrowRaiser: 1.45, browLowerer: 0.9, cheekRaiser: 0.65, lidTightener: 0.25 },
  ...{ nasolabialFurrow: 0.4, lipStretcher: 0.4, lipCornerDepressor: 0.65, jawDrop: 0.2 },
};
/** Pain that he cannot keep off his face. */
const HURTS = {
  ...{ browLowerer: 1.4, innerBrowRaiser: 1.4, cheekRaiser: 1, lidTightener: 0.7 },
  ...{ noseWrinkler: 0.35, nasolabialFurrow: 0.8, upperLipRaiser: 0.2, lipStretcher: 0.5 },
  ...{ lipCornerDepressor: 0.85, chinRaiser: 0.6, nostrilDilator: 0.6 },
};
/** He cries out loud while he runs: brows up in the middle, cheeks up, the corners of an open mouth pulled out and down. */
const SOBS = {
  ...{ browLowerer: 0.9, innerBrowRaiser: 1.5, cheekRaiser: 0.95, lidTightener: 0.5 },
  ...{ nasolabialFurrow: 0.7, noseWrinkler: 0.3, lipStretcher: 0.55, lipCornerDepressor: 0.75 },
  ...{ lowerLipDepressor: 0.35, chinRaiser: 0.45, nostrilDilator: 0.9 },
};
/** Desperate about the door, never angry with her: his brows go up in the middle and together. */
const PLEADS = {
  ...{ innerBrowRaiser: 1.5, outerBrowRaiser: 0.2, browLowerer: 0.45, upperLidRaiser: 0.7 },
  ...{ cheekRaiser: 0.35, lipStretcher: 0.35, lipCornerDepressor: 0.3 },
};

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
    face: { ...SHOUT, innerBrowRaiser: 1.2, upperLidRaiser: 0.4 },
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
  // "Hey, look at me." The eyes come first, then the head. Seeing her in there only makes it worse.
  {
    at: 12.62,
    face: { ...DREADS, jawDrop: 0.12, cheekRaiser: 0.35 },
    head: { bend: 0.26 },
    eyes: [0, 0.1],
    ease: 0.2,
  },
  { at: 13.2, face: DREADS, head: { bend: 0.03, lean: 0.03 }, ease: 0.5 },
  {
    at: 14.3,
    face: { ...DREADS, browLowerer: 1.05, lipCornerDepressor: 0.8, chinRaiser: 0.35 },
    head: { bend: 0.05, lean: 0.07 },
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
    face: { ...PLEADS, browLowerer: 0.7 },
    head: { bend: 0.1 },
    nod: 0.12,
    ease: 0.2,
  },
  // Something blows up far off.
  {
    at: 18.48,
    face: { eyesClosed: 0.3, browLowerer: 0.8, cheekRaiser: 0.45, lipStretcher: 0.4 },
    head: { bend: 0.1, twist: -0.06 },
    ease: 0.2,
  },
  {
    at: 18.8,
    face: { innerBrowRaiser: 1.1, upperLidRaiser: 0.65, browLowerer: 0.5 },
    head: { bend: -0.03, twist: -0.13 },
    eyes: [-0.4, 0.6],
    ease: 0.45,
  },
  // His voice breaks. The mouth stays a little open: pulled down for two seconds it looked like sulking.
  {
    at: 19.2,
    face: { innerBrowRaiser: 1.45, browLowerer: 0.8, lipStretcher: 0.12, jawDrop: 0.08 },
    head: { bend: 0.06, lean: 0.1 },
    ease: 0.25,
  },
  // He looks away for a word and his lips part,
  {
    at: 19.75,
    face: { innerBrowRaiser: 1.2, browLowerer: 0.95, lidTightener: 0.35, jawDrop: 0.09 },
    head: { bend: 0.09, twist: 0.05, lean: 0.1 },
    eyes: [0.4, -0.5],
    ease: 0.3,
  },
  // but it does not come. Back to her, and he swallows it.
  {
    at: 20.35,
    face: {
      ...{ innerBrowRaiser: 1.5, browLowerer: 0.7, cheekRaiser: 0.45, lidTightener: 0.25 },
      ...{ lipPressor: 0.35, lipCornerDepressor: 0.12 },
    },
    head: { bend: 0.05, lean: 0.14 },
    nod: 0.08,
    ease: 0.3,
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
    face: { innerBrowRaiser: 1.3, browLowerer: 0.9, lipPressor: 0.4, chinRaiser: 0.25 },
    head: { twist: 0.12, bend: 0.04 },
    ease: 0.3,
  },
  // His eyes go down, he swallows,
  {
    at: 22.95,
    face: { innerBrowRaiser: 1.35, browLowerer: 0.9, lipPressor: 0.45, eyesClosed: 0.25 },
    head: { twist: -0.1, bend: 0.1 },
    eyes: [0.1, -0.7],
    ease: 0.3,
  },
  // and come back to her, wet and without hope.
  {
    at: 23.55,
    face: { innerBrowRaiser: 1.45, browLowerer: 0.55, lidTightener: 0.25, jawDrop: 0.06 },
    head: { twist: 0.03, bend: 0.02, lean: 0.05 },
    ease: 0.35,
  },
  {
    at: 24.35,
    face: { innerBrowRaiser: 0.5, upperLidRaiser: 0.7, jawDrop: 0.1 },
    head: { bend: -0.05 },
    ease: 0.18,
  },
  // Everything in him says no to it.
  { at: 25.1, face: { ...PLEADS, jawDrop: 0.08 }, head: { bend: -0.02 }, ease: 0.3 },
  {
    at: 25.65,
    face: { ...PLEADS, cheekRaiser: 0.55, nasolabialFurrow: 0.4, lowerLipDepressor: 0.2 },
    head: { bend: 0.1, lean: 0.05 },
    nod: 0.1,
    ease: 0.16,
  },
  {
    at: 27.1,
    face: { ...PLEADS, chinRaiser: 0.5, lipCornerDepressor: 0.6, upperLidRaiser: 0.45 },
    head: { bend: 0.05, lean: 0.06 },
    ease: 0.3,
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
  // "I love you": for that long his face opens and is warm.
  {
    at: 32.8,
    face: {
      ...{ innerBrowRaiser: 1.1, browLowerer: 0.2, cheekRaiser: 0.55, lidTightener: 0.25 },
      ...{ lipCornerPuller: 0.42, jawDrop: 0.04 },
    },
    head: { bend: 0.02, lean: 0.06 },
    ease: 0.55,
  },
  // He waits, quite still.
  {
    at: 34.7,
    face: {
      ...{ innerBrowRaiser: 1.25, browLowerer: 0.25, cheekRaiser: 0.3, upperLidRaiser: 0.12 },
      ...{ lipCornerPuller: 0.12, jawDrop: 0.05 },
    },
    head: { bend: -0.01, lean: 0.09 },
    ease: 0.5,
  },
  // "Then live." It hits his eyes and takes his breath,
  {
    at: 36.55,
    face: {
      ...{ innerBrowRaiser: 1.5, browLowerer: 0.95, lidTightener: 0.55, eyesClosed: 0.25 },
      ...{ cheekRaiser: 0.4, jawDrop: 0.1 },
    },
    head: { bend: 0.05, lean: 0.07 },
    ease: 0.25,
  },
  // and only then his mouth.
  {
    at: 37.2,
    face: {
      ...{ innerBrowRaiser: 1.5, browLowerer: 1, lidTightener: 0.45, eyesClosed: 0.3 },
      ...{ cheekRaiser: 0.55, lipPressor: 0.3, chinRaiser: 0.45, lipCornerDepressor: 0.25 },
    },
    head: { bend: 0.12, lean: 0.04 },
    ease: 0.4,
  },
  {
    at: 37.9,
    face: { innerBrowRaiser: 1.4, browLowerer: 0.9, lipCornerDepressor: 0.4, chinRaiser: 0.5 },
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
  // "Go." He looks for a way out of it, and there is none.
  {
    at: 38.85,
    face: { ...GRIEVES, lipPressor: 0.3 },
    head: { bend: 0.07, twist: 0.05 },
    eyes: [0.25, -0.5],
    ease: 0.25,
  },
  // "Run." He knows that he has to, and it hurts: his whole face pulls together, and he goes with it.
  {
    at: 39.35,
    face: { ...HURTS, eyesClosed: 0.3 },
    head: { bend: 0.12, twist: -0.03 },
    ease: 0.35,
  },
  { at: 39.75, face: { ...HURTS, eyesClosed: 0.75 }, head: { bend: 0.17 }, ease: 0.16 },
  { at: 40.05, face: HURTS, head: { bend: 0.08 }, ease: 0.2 },
  { at: 41.7, ...RUNS, ease: 0.7 },
  // The blast, behind him.
  {
    at: 44.5,
    face: { ...RUNS.face, eyesClosed: 1, browLowerer: 1.4, cheekRaiser: 1, lipStretcher: 0.9 },
    head: { bend: 0.16, lean: -0.08 },
    ease: 0.08,
  },
  { at: 45.3, ...RUNS, face: { ...RUNS.face, upperLidRaiser: 0.5 }, ease: 0.25 },
  { at: 46.4, ...RUNS, ease: 0.8 },
  // "You're going to be okay", and later "I love you": hardly more than his brows and a breath.
  { at: 52.6, ...RUNS, face: { ...RUNS.face, innerBrowRaiser: 1.25, chinRaiser: 0.35 }, ease: 1.2 },
  { at: 56.2, ...RUNS, ease: 1.2 },
  { at: 58.8, ...RUNS, face: { ...RUNS.face, innerBrowRaiser: 1.3, chinRaiser: 0.45 }, ease: 1 },
  // The radio goes dead, and he breaks: he sobs and gasps for air, and runs on.
  {
    at: 61.45,
    face: { ...RUNS.face, innerBrowRaiser: 1.45, upperLidRaiser: 0.6, lipPressor: 0 },
    head: { bend: -0.02 },
    ease: 0.25,
  },
  { at: 62, face: SOBS, head: { bend: 0.1, lean: 0.05 }, ease: 0.3 },
  { at: 62.9, face: { ...SOBS, eyesClosed: 0.6 }, head: { bend: 0.14, lean: -0.04 }, ease: 0.2 },
  { at: 63.5, face: SOBS, head: { bend: 0.03, lean: 0.03 }, ease: 0.3 },
  { at: 64.85, face: { ...SOBS, eyesClosed: 0.5 }, head: { bend: 0.12, lean: -0.05 }, ease: 0.2 },
  { at: 65.6, face: { ...SOBS, cheekRaiser: 0.6 }, head: { bend: 0.03 }, ease: 0.5 },
];

export const TEARS = [
  { what: 'well', at: 13.4, takes: 8, to: 0.45 },
  { what: 'well', at: 24, takes: 5 },
  // His right cheek is the lit one. One runs, stops, runs on, and the next finds its own way.
  { what: 'right', at: 29.4, takes: 5.5 },
  { what: 'left', at: 33.2, takes: 7 },
  { what: 'right', at: 36.7, takes: 5 },
  { what: 'left', at: 40.6, takes: 4 },
  { what: 'right', at: 42.6, takes: 5 },
  { what: 'left', at: 47.2, takes: 6.5 },
  { what: 'right', at: 50.4, takes: 7 },
  { what: 'left', at: 55.8, takes: 5 },
  { what: 'right', at: 59.2, takes: 6 },
  { what: 'left', at: 62.6, takes: 6 },
];
export const STRESS = {
  browLowerer: 0.1,
  noseWrinkler: 0.04,
  cheekRaiser: 0.15,
  innerBrowRaiser: 0.25,
};

/** What moves without his meaning it: when, how long, how much. The lips and chin shake, the throat swallows. */
export const TREMBLE = [
  [21.6, 3, 0.35],
  [28.6, 5.2, 0.8],
  [35, 4.6, 0.9],
  [39.3, 3.2, 0.9],
  [51.9, 5, 0.35],
  [58.4, 3, 0.5],
  [61.6, 4.6, 1],
];
/** From, to: his eyes stay open here, however far they move. */
export const AWAKE = [
  [18.4, 19.5],
  [34.5, 36.4],
];
export const SWALLOW = [12.9, 20.75, 23.25, 33.2, 35.6, 37.2, 51.1];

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
  [40.2, 40.5, 41, 1.1],
];
