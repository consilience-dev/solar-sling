import type { RegionId } from '@/contracts';
import type { CodexEntry } from './types';

type Body = Omit<CodexEntry, 'key'>;

/** One entry per galactic region, outermost first. */
export const REGION_CODEX: Record<RegionId, Body> = {
  localArm: {
    title: 'Local Arm',
    tagline: 'Home. Nice views, terrible takeaway.',
    body: 'The Sun lives in a modest strip of stars, gas and dust called the Local Arm or Orion Arm. It lies between two larger spiral arms and stretches for at least 10,000 light-years. Spiral arms are not solid spokes. They are crowded stretches where gas piles up and new stars light up, a bit like slow traffic on a motorway. The middle of the galaxy is about 27,000 light-years from here.',
    realExamples: [
      {
        name: 'Orion Nebula',
        note: 'The nearest region making massive stars, roughly 1,300 light-years from Earth.',
      },
      {
        name: 'Pleiades',
        note: 'A young star cluster about 440 light-years away, easy to see without a telescope.',
      },
    ],
    howItPlays: 'Quiet systems and forgiving routes. Build speed early, while mistakes are cheap.',
    licence: null,
  },
  sagittariusArm: {
    title: 'Sagittarius Arm',
    tagline: 'Pink clouds and newborn stars.',
    body: 'The next arm inward is full of stellar nurseries. Here, cold gas clouds collapse into new stars, and the hottest of them light up the leftovers. Glowing hydrogen gives these nebulae their deep red and pink colour in photographs. Many of the most famous nebulae in Earth’s sky belong to this arm. Dust hides much of the rest, so astronomers map it with infrared and radio telescopes.',
    realExamples: [
      {
        name: 'Eagle Nebula',
        note: 'Home of the Pillars of Creation, columns of gas and dust several light-years tall.',
      },
      {
        name: 'Lagoon Nebula',
        note: 'A star-forming cloud roughly 4,000 to 5,000 light-years from Earth, just visible to the naked eye.',
      },
    ],
    howItPlays:
      'More young, hot stars and planet nurseries. Dust clouds between systems start to matter.',
    licence: 'Real nebulae are so thin that you would hardly notice being inside one.',
  },
  scutumArm: {
    title: 'Scutum-Centaurus Arm',
    tagline: 'One of the big ones.',
    body: 'This long arm is thought to be one of the Milky Way’s two main spiral arms. It winds outward from near the end of the galaxy’s central bar. Where arm and bar meet, gas streams run into each other and set off intense bursts of star birth. Thick dust blocks nearly all of the visible light from there, so some of the galaxy’s richest young clusters stayed unknown until infrared surveys found them.',
    realExamples: [
      {
        name: 'W43',
        note: 'A huge star-forming complex about 18,000 light-years away, near the end of the bar.',
      },
      {
        name: 'RSGC1',
        note: 'A hidden young cluster with at least a dozen red supergiants, a very rare kind of star.',
      },
    ],
    howItPlays:
      'Giants, remnants and richer loot. This is where falling behind par begins to hurt.',
    licence: null,
  },
  normaArm: {
    title: 'Norma and 3-Kiloparsec Arms',
    tagline: 'The lane markings get strange.',
    body: 'Closer in, the spiral pattern tangles with the ends of the central bar. The bar turns like a giant paddle, and its gravity pushes gas out of neat circles. One arm of gas here is moving toward the Sun’s side of the galaxy at about 53 kilometres per second. It was spotted with radio telescopes in the 1950s. Its twin on the far side of the centre was not found until 2008.',
    realExamples: [
      {
        name: 'Near 3-kiloparsec Arm',
        note: 'Named for its distance from the centre, about 10,000 light-years.',
      },
      {
        name: 'Far 3-kiloparsec Arm',
        note: 'Its matching partner, moving away on the other side at a very similar speed.',
      },
    ],
    howItPlays: 'Compact stars turn up more often. Expect strong gains with sharp edges.',
    licence: null,
  },
  bulge: {
    title: 'Bar and Bulge',
    tagline: 'Old stars. Very old stars.',
    body: 'The middle of the Milky Way is a thick swarm of stars shaped like a peanut, crossed by a long bar. The bar reaches roughly 13,000 to 16,000 light-years out on each side of the centre. Most stars here are more than ten billion years old, over twice the age of the Sun, and shine yellow and orange. From inside, the night sky would be crowded with warm-coloured light in every direction.',
    realExamples: [
      {
        name: 'Baade’s Window',
        note: 'A gap in the dust that lets telescopes on Earth see through to the stars of the bulge.',
      },
      {
        name: 'Terzan 5',
        note: 'A dense cluster with stars of very different ages, possibly a leftover building block of the bulge.',
      },
    ],
    howItPlays:
      'Clusters, old giants and dead stars. Systems come thick and fast, and so do hazards.',
    licence: null,
  },
  cmz: {
    title: 'Central Molecular Zone',
    tagline: 'Thick fog. Smells faintly of raspberries.',
    body: 'The last thousand light-years or so before the centre hold tens of millions of Suns’ worth of dense gas. The clouds are warmer, denser and far more turbulent than those near the Sun. By rights they should be making stars at a furious rate. Instead they make at least ten times fewer than simple rules predict, and astronomers are still working out why.',
    realExamples: [
      {
        name: 'Sagittarius B2',
        note: 'A giant cloud about 390 light-years from the centre, rich in complex molecules.',
      },
      {
        name: 'The Brick',
        note: 'A dark cloud with over 100,000 Suns’ worth of gas and surprisingly few new stars.',
      },
      {
        name: 'Arches Cluster',
        note: 'One of the densest young star clusters in the galaxy, only a few million years old.',
      },
    ],
    howItPlays:
      'Dark clouds slow you down and dust heats you up. Thread the clear lanes and keep some fuel in hand.',
    licence: null,
  },
  nuclearCluster: {
    title: 'Nuclear Star Cluster',
    tagline: 'Everyone wants to live near the diner.',
    body: 'Around the central black hole sits the densest gathering of stars in the galaxy: about 25 million Suns’ worth within a few dozen light-years. Near the middle, stars are packed millions of times more tightly than around the Sun. Many are ancient, but some are hot, massive and only a few million years old. How such young stars formed beside a giant black hole, or got there in time, is still debated.',
    realExamples: [
      {
        name: 'IRS 16',
        note: 'A knot of bright, hot, massive stars within a few light-years of Sagittarius A*.',
      },
      {
        name: 'IRS 7',
        note: 'A red supergiant close to the centre, among the brightest stars there in infrared light.',
      },
    ],
    howItPlays:
      'The last system before the centre. Stars in every direction, and the final chance to stock up.',
    licence: 'The colours are ours. From Earth, dust hides this place completely in visible light.',
  },
  sgrA: {
    title: 'Sagittarius A*',
    tagline: 'You can smell the fryers from here.',
    body: 'The innermost light-year of the galaxy belongs to the black hole. Hot gas spirals round it in glowing streamers, and close in, dozens of stars race along tilted, stretched orbits in every direction. Several of them complete a lap in less than twenty years. Out near the Sun, by comparison, one trip around the galaxy takes more than 200 million years.',
    realExamples: [
      {
        name: 'G2',
        note: 'A dusty object that swung close to the black hole in 2014 and came out the other side.',
      },
      {
        name: 'S55',
        note: 'A star, also called S0-102, that goes around the black hole in about 12 to 13 years.',
      },
    ],
    howItPlays: 'The finale. Slow down, dock at the A★ Diner, and order.',
    licence: null,
  },
};
