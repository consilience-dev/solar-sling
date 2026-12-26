/**
 * The test lines, and how he acts them. A beat starts on a word and lasts until the next beat. `face` lies on top of the
 * mouth's own movements, `head` is in radians (bend is down), `eyes` go from -1 to 1, `nod` dips the head on the word.
 * `stress` is what the face adds on every loud sound. `tears` starts on a word: the eyes fill, or one runs down a cheek.
 */
export const LINES = [
  {
    id: 'warn',
    name: 'The warning',
    text: 'Listen to me. The bridge is gone, and the fire is coming this way. We have about five minutes to get everyone off this ship. So move!',
    stress: { browLowerer: 0.35, noseWrinkler: 0.25, cheekRaiser: 0.2, nasolabialFurrow: 0.2 },
    beats: [
      {
        face: { browLowerer: 0.8, upperLidRaiser: 0.4, nostrilDilator: 0.6, noseWrinkler: 0.2 },
        head: { bend: 0.06 },
      },
      {
        on: 'listen',
        after: -0.1,
        face: { browLowerer: 1.1, upperLidRaiser: 0.75, nostrilDilator: 0.4, noseWrinkler: 0.3 },
        head: { bend: 0.14 },
        nod: 0.08,
      },
      {
        on: 'the',
        after: -0.15,
        blink: true,
        face: { innerBrowRaiser: 1.1, outerBrowRaiser: 0.6, browLowerer: 0.3, upperLidRaiser: 0.5 },
        head: { bend: -0.03, twist: 0.08 },
      },
      {
        on: 'gone',
        face: { innerBrowRaiser: 1.3, browLowerer: 0.8, lidTightener: 0.4, cheekRaiser: 0.4 },
        head: { bend: 0.13, twist: -0.08 },
        nod: 0.1,
      },
      {
        on: 'fire',
        face: {
          ...{ browLowerer: 0.5, outerBrowRaiser: 0.9, innerBrowRaiser: 0.9, upperLidRaiser: 1 },
          ...{ nostrilDilator: 0.6, lipStretcher: 0.2 },
        },
        head: { twist: 0.24, bend: 0 },
        eyes: [0.6, 0],
        ease: 0.24,
      },
      {
        on: 'way',
        after: 0.2,
        blink: true,
        face: { browLowerer: 1, upperLidRaiser: 0.5, nostrilDilator: 0.7, noseWrinkler: 0.3 },
        head: { bend: 0.09, twist: -0.05 },
      },
      {
        on: 'five',
        face: { outerBrowRaiser: 1.2, innerBrowRaiser: 1.1, upperLidRaiser: 0.9 },
        head: { bend: -0.02, lean: 0.06 },
        nod: 0.12,
        ease: 0.16,
      },
      {
        on: 'everyone',
        face: { browLowerer: 1.3, lidTightener: 0.55, noseWrinkler: 0.6, cheekRaiser: 0.5 },
        head: { bend: 0.12, twist: 0.07, lean: -0.05 },
        nod: 0.1,
        ease: 0.18,
      },
      {
        on: 'ship',
        after: 0.15,
        blink: true,
        face: { browLowerer: 1.1, upperLidRaiser: 0.6, nostrilDilator: 1, lipTightener: 0.3 },
        head: { bend: 0 },
      },
      {
        on: 'move',
        after: -0.05,
        face: {
          ...{ browLowerer: 1.5, noseWrinkler: 1.1, cheekRaiser: 0.8, lidTightener: 0.3 },
          ...{ upperLidRaiser: 0.5, nostrilDilator: 0.8, nasolabialFurrow: 0.8 },
          ...{ upperLipRaiser: 0.25, jawDrop: 0.15 },
        },
        head: { bend: 0.18 },
        nod: 0.14,
        ease: 0.12,
      },
      {
        on: 'move',
        after: 0.7,
        face: { browLowerer: 1.1, upperLidRaiser: 0.6, nostrilDilator: 0.7, lipPressor: 0.5 },
        head: { bend: 0.1 },
        ease: 0.35,
      },
    ],
  },
  {
    id: 'told',
    name: 'The regret',
    text: 'I told them this would happen. I told all of them. But nobody wants to hear it, until the walls start to burn.',
    stress: { innerBrowRaiser: 0.3, browLowerer: 0.2, cheekRaiser: 0.2, chinRaiser: 0.15 },
    tears: [
      { what: 'well', on: 'told', takes: 4.5 },
      { what: 'left', on: 'but', after: -0.4, takes: 5.5, to: 0.75 },
      { what: 'right', on: 'until', takes: 5, to: 0.4 },
    ],
    beats: [
      {
        face: { innerBrowRaiser: 0.9, browLowerer: 0.5, eyesClosed: 0.25, lipCornerDepressor: 0.3 },
        head: { bend: 0.16, twist: 0.1 },
        eyes: [0.2, -0.6],
      },
      {
        on: 'told',
        face: { innerBrowRaiser: 1.2, browLowerer: 0.7, lidTightener: 0.3, chinRaiser: 0.2 },
        head: { bend: 0.06, twist: 0.02 },
        nod: 0.06,
        ease: 0.4,
      },
      {
        on: 'happen',
        face: {
          ...{ innerBrowRaiser: 1.4, browLowerer: 0.9, cheekRaiser: 0.5, lidTightener: 0.4 },
          ...{ lipCornerDepressor: 0.4, chinRaiser: 0.3 },
        },
        head: { bend: 0.1, lean: 0.07 },
        nod: 0.08,
      },
      {
        on: 'i',
        blink: true,
        after: -0.15,
        face: { browLowerer: 1.1, lidTightener: 0.4, noseWrinkler: 0.3 },
        head: { bend: 0.05, twist: -0.08 },
      },
      {
        on: 'all',
        face: { browLowerer: 1.4, lidTightener: 0.6, noseWrinkler: 0.8, cheekRaiser: 0.6 },
        head: { bend: 0.12, twist: 0.08 },
        nod: 0.1,
        ease: 0.16,
      },
      {
        on: 'but',
        after: -0.1,
        blink: true,
        face: { outerBrowRaiser: 0.8, innerBrowRaiser: 1.2, upperLidRaiser: 0.3 },
        head: { bend: -0.04, twist: -0.12 },
      },
      {
        on: 'wants',
        face: { innerBrowRaiser: 0.9, browLowerer: 0.8, lidTightener: 0.5, dimpler: 0.3 },
        head: { bend: 0.04, twist: 0.12, lean: 0.06 },
      },
      {
        on: 'until',
        after: -0.1,
        face: { innerBrowRaiser: 1.4, browLowerer: 0.7, eyesClosed: 0.12, lipCornerDepressor: 0.3 },
        head: { bend: 0.05, twist: 0.2 },
        eyes: [0.6, -0.1],
        ease: 0.35,
      },
      {
        on: 'burn',
        face: {
          ...{ innerBrowRaiser: 1.4, browLowerer: 1.1, cheekRaiser: 0.8, lidTightener: 0.6 },
          ...{ lipCornerDepressor: 0.5, chinRaiser: 0.4, nasolabialFurrow: 0.4 },
        },
        head: { bend: 0.12, twist: 0.02 },
        nod: 0.07,
        ease: 0.3,
      },
    ],
  },
];
