import type { CodexEntry, ConceptKey } from './types';

type Body = Omit<CodexEntry, 'key'>;

/** Physics and places that are neither a kind of system nor a region. */
export const CONCEPT_CODEX: Record<ConceptKey, Body> = {
  'relativity-aberration': {
    title: 'Aberration: the Crowded Sky',
    tagline: 'Go fast enough and the stars gather to watch.',
    body: 'Run through falling rain and the drops seem to come from ahead. Light does something similar. The faster you go, the more the whole sky slides toward the point you are heading for. At half the speed of light, a star that was directly beside you appears only 60 degrees from straight ahead. At 99.5% of light speed, even stars that are nearly behind you have swung round into the forward view.',
    realExamples: [
      {
        name: 'James Bradley, 1729',
        note: 'Explained why the star Gamma Draconis shifts by about 20 arcseconds over a year: Earth is moving.',
      },
    ],
    howItPlays:
      'Between systems, stars crowd ahead as you speed up. A tighter bunch of stars means a faster ship.',
    licence: null,
  },
  'relativity-doppler': {
    title: 'Doppler Shift: Blue Ahead, Red Behind',
    tagline: 'The universe changes colour depending on how late you are.',
    body: 'An approaching siren sounds higher and a departing one lower. Light shifts too. Sources ahead of you look bluer and brighter, and sources behind look redder and dimmer. At 99.5% of light speed, light from dead ahead arrives with 20 times its normal frequency. Visible starlight moves into the ultraviolet and beyond, while infrared glows you could never see before slide into view.',
    realExamples: [
      {
        name: 'Andromeda Galaxy',
        note: 'Its light is slightly blueshifted, because it is approaching us at about 300 km/s.',
      },
      {
        name: '51 Pegasi',
        note: 'A tiny back-and-forth Doppler shift in this star’s light gave away its planet in 1995.',
      },
    ],
    howItPlays:
      'Colours ahead turn blue and those behind turn red. Some nebulae only become visible at high speed.',
    licence:
      'Brightness changes are toned down so the view stays readable. Turn on Exact physics in Settings for the real thing.',
  },
  'relativity-time': {
    title: 'Time Dilation: the Slow Clock',
    tagline: 'Fly faster. Age slower.',
    body: 'A moving clock runs slow compared with the clocks it flies past. At 90% of light speed the ship’s clock runs about 2.3 times slower than the galaxy’s. At 99.5% it is about 10 times. To the crew nothing feels strange. From their seats, it is the road ahead that has become shorter. Either way, a faster ship arrives with fewer years on its own clock and fewer meals eaten.',
    realExamples: [
      {
        name: 'Muons',
        note: 'These particles, made high in the air, should mostly decay on the way down. Fast ones reach the ground.',
      },
      {
        name: 'GPS satellites',
        note: 'Speed and weaker gravity together make their clocks gain about 38 microseconds a day, so they are corrected.',
      },
    ],
    howItPlays:
      'The bill at the end shows both clocks: how much the crew aged, and how many years went by at home. More speed pulls them apart.',
    licence: null,
  },
  slingshot: {
    title: 'The Slingshot',
    tagline: 'Borrow a planet’s speed. It will not miss it.',
    body: 'Swing past a planet and, from the planet’s point of view, you leave as fast as you arrived. Only your direction has changed. But the planet is moving, so for everyone else your speed has changed too. Turn toward the planet’s direction of travel and you gain. Turn against it and you lose. The planet pays the bill with a change in its own speed far too small to measure.',
    realExamples: [
      {
        name: 'Mariner 10',
        note: 'The first spacecraft to use one planet to reach another, passing Venus to get to Mercury in 1974.',
      },
      {
        name: 'Voyager 2',
        note: 'Used Jupiter, Saturn and Uranus in turn to reach Neptune. It is still the only visitor to the last two.',
      },
      {
        name: 'Parker Solar Probe',
        note: 'Used seven Venus flybys to lose orbital speed and drop closer to the Sun.',
      },
    ],
    howItPlays:
      'Hold to anchor, swing round, and release while heading the way the body is moving. A star sitting still only turns you.',
    licence:
      'Gravity alone cannot turn a ship this fast so sharply. The anchor beam does the turning, and planets move faster than they should.',
  },
  'sgr-a-star': {
    title: 'Sagittarius A*',
    tagline: 'Say it “A-star”. It likes that.',
    body: 'The black hole at the centre of the Milky Way has about 4.3 million times the mass of the Sun, yet its event horizon is only about 25 million kilometres across, or 18 Suns side by side. It would fit easily inside the orbit of Mercury. It lies about 27,000 light-years from Earth. Compared with the monsters in some other galaxies, it is small and eats very little, which is good news for the neighbours.',
    realExamples: [
      {
        name: 'First image, 2022',
        note: 'Eight radio observatories acted as one Earth-sized telescope to picture its shadow.',
      },
      {
        name: 'S2 in 2018',
        note: 'As this star passed closest, its light was stretched by gravity, matching Einstein’s prediction.',
      },
      {
        name: 'Nobel Prize, 2020',
        note: 'Reinhard Genzel and Andrea Ghez shared in the physics prize for showing what sits there.',
      },
    ],
    howItPlays: 'The end of the road. The horizon is not on the menu, so do not try it.',
    licence: null,
  },
  'the-diner': {
    title: 'The A★ Diner',
    tagline: 'Billions and billions served.',
    body: 'The best fast food in the Milky Way, in orbit around the biggest black hole in it. Time runs slightly slower down here than it does back home, so the fries stay fresh a little longer by outside clocks. The kitchen is proud of its local ingredients. Clouds nearby really do contain alcohols and the molecule that helps give raspberries their flavour. The queue is long, but it is moving.',
    realExamples: [
      {
        name: 'Sagittarius B2',
        note: 'Contains ethyl formate, which helps give raspberries their flavour and smells a little like rum.',
      },
      {
        name: 'IRAS 16293−2422',
        note: 'A simple sugar, glycolaldehyde, was found in the gas around this young Sun-like star system.',
      },
    ],
    howItPlays:
      'Your destination. Dock gently and the run is won. Snacks left over count toward your score.',
    licence:
      'The diner is fictional, as far as anyone has checked. The raspberry molecule is real.',
  },
};
