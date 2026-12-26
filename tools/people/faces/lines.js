/**
 * The test lines, and how he acts them. A beat starts on a word and lasts until the next beat. `face` lies on top of the
 * mouth's own movements, `head` is in radians (bend is down), `eyes` go from -1 to 1, `nod` dips the head on the word.
 */
export const LINES = [
  {
    id: 'warn',
    name: 'The warning',
    text: 'Listen to me. The bridge is gone, and the fire is coming this way. We have about five minutes to get everyone off this ship. So move!',
    beats: [
      {
        face: { browLowerer: 0.35, upperLidRaiser: 0.25, nostrilDilator: 0.35 },
        head: { bend: 0.05 },
      },
      {
        on: 'listen',
        after: -0.1,
        face: { browLowerer: 0.45, upperLidRaiser: 0.5, nostrilDilator: 0.2 },
        head: { bend: 0.1 },
        nod: 0.05,
      },
      {
        on: 'the',
        after: -0.15,
        blink: true,
        face: { browLowerer: 0.4, innerBrowRaiser: 0.35, upperLidRaiser: 0.2 },
        head: { bend: 0.03, twist: 0.05 },
      },
      {
        on: 'gone',
        face: { browLowerer: 0.5, innerBrowRaiser: 0.6, lidTightener: 0.15 },
        head: { bend: 0.1, twist: -0.06 },
        nod: 0.07,
      },
      {
        on: 'fire',
        face: { browLowerer: 0.6, upperLidRaiser: 0.55, nostrilDilator: 0.3 },
        head: { twist: 0.2, bend: 0.03 },
        eyes: [0.55, 0],
        ease: 0.3,
      },
      {
        on: 'way',
        after: 0.2,
        blink: true,
        face: { browLowerer: 0.45, upperLidRaiser: 0.35, nostrilDilator: 0.4 },
        head: { bend: 0.06, twist: -0.03 },
      },
      {
        on: 'five',
        face: { outerBrowRaiser: 0.4, innerBrowRaiser: 0.4, upperLidRaiser: 0.5, browLowerer: 0.2 },
        head: { bend: 0.04, lean: 0.04 },
        nod: 0.08,
      },
      {
        on: 'everyone',
        face: { browLowerer: 0.7, lidTightener: 0.25, noseWrinkler: 0.12 },
        head: { bend: 0.08, twist: 0.05, lean: -0.03 },
        nod: 0.07,
      },
      {
        on: 'ship',
        after: 0.15,
        blink: true,
        face: { browLowerer: 0.7, upperLidRaiser: 0.35, nostrilDilator: 0.6 },
        head: { bend: 0.02 },
      },
      {
        on: 'move',
        after: -0.05,
        face: { browLowerer: 1, noseWrinkler: 0.35, upperLidRaiser: 0.5, nostrilDilator: 0.6 },
        head: { bend: 0.13 },
        nod: 0.1,
        ease: 0.14,
      },
      {
        on: 'move',
        after: 0.7,
        face: { browLowerer: 0.7, upperLidRaiser: 0.35, nostrilDilator: 0.4, lipPressor: 0.3 },
        head: { bend: 0.08 },
        ease: 0.35,
      },
    ],
  },
  {
    id: 'told',
    name: 'The regret',
    text: 'I told them this would happen. I told all of them. But nobody wants to hear it, until the walls start to burn.',
    beats: [
      {
        face: { innerBrowRaiser: 0.35, browLowerer: 0.3, eyesClosed: 0.18 },
        head: { bend: 0.12, twist: 0.08 },
        eyes: [0.2, -0.6],
      },
      {
        on: 'told',
        face: { innerBrowRaiser: 0.5, browLowerer: 0.35, eyesClosed: 0.1 },
        head: { bend: 0.06, twist: 0.02 },
        nod: 0.04,
        ease: 0.4,
      },
      {
        on: 'happen',
        face: { innerBrowRaiser: 0.6, browLowerer: 0.45, lipCornerDepressor: 0.15 },
        head: { bend: 0.08, lean: 0.05 },
        nod: 0.05,
      },
      {
        on: 'i',
        blink: true,
        after: -0.15,
        face: { browLowerer: 0.5, lidTightener: 0.2 },
        head: { bend: 0.04, twist: -0.06 },
      },
      {
        on: 'all',
        face: { browLowerer: 0.7, lidTightener: 0.3, noseWrinkler: 0.12 },
        head: { bend: 0.08, twist: 0.06 },
        nod: 0.07,
      },
      {
        on: 'but',
        after: -0.1,
        blink: true,
        face: { outerBrowRaiser: 0.35, innerBrowRaiser: 0.3 },
        head: { bend: 0, twist: -0.1 },
      },
      {
        on: 'wants',
        face: { browLowerer: 0.35, dimpler: 0.15, lidTightener: 0.25 },
        head: { bend: 0.03, twist: 0.1, lean: 0.04 },
      },
      {
        on: 'until',
        after: -0.1,
        face: { innerBrowRaiser: 0.6, browLowerer: 0.4, eyesClosed: 0.08 },
        head: { bend: 0.05, twist: 0.2 },
        eyes: [0.6, -0.1],
        ease: 0.35,
      },
      {
        on: 'burn',
        face: { innerBrowRaiser: 0.55, browLowerer: 0.6, lipCornerDepressor: 0.15 },
        head: { bend: 0.1, twist: 0.02 },
        nod: 0.05,
        ease: 0.3,
      },
    ],
  },
];
