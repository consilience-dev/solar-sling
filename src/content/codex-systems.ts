import type { ArchetypeId } from '@/contracts';
import type { CodexEntry } from './types';

type Body = Omit<CodexEntry, 'key'>;

/** One entry per kind of star system. Facts were checked against published sources in December 2026. */
export const SYSTEM_CODEX: Record<ArchetypeId, Body> = {
  sunlike: {
    title: 'Sun-like Star',
    tagline: 'Steady, sensible, good parking.',
    body: 'Yellow and orange dwarf stars burn hydrogen calmly for billions of years. The Sun is about 4.6 billion years old and roughly halfway through its life. Their planets come in many arrangements. Our own system keeps small rocky worlds close in and giants far out, but many others pack several planets closer to the star than Mercury is to the Sun. That long, quiet lifetime is why astronomers looking for life pay these stars so much attention.',
    realExamples: [
      {
        name: 'Kepler-90',
        note: 'Eight known planets, as many as the Sun has, all orbiting within about one Earth-Sun distance.',
      },
      {
        name: 'HD 219134',
        note: 'An orange dwarf only about 21 light-years from Earth, with several known planets.',
      },
    ],
    howItPlays:
      'The star sits still, so it only turns you. The planets give the speed. Gas giants top up your fuel.',
    licence: 'Planets here orbit far faster than real ones, so that their motion matters to you.',
  },
  redDwarf: {
    title: 'Red Dwarf',
    tagline: 'Small star, short temper.',
    body: 'Red dwarfs are the most common stars in the galaxy: about three in every four. They are small, cool and dim, and they burn fuel so slowly that none has ever had time to die of old age. Planets often huddle very close, with years that last only days. Many red dwarfs are also moody. Tangled magnetic fields snap and throw out flares that can briefly outshine the star’s normal light and batter anything nearby.',
    realExamples: [
      {
        name: 'TRAPPIST-1',
        note: 'Seven Earth-sized planets, all closer to their star than Mercury is to the Sun, about 40 light-years away.',
      },
      {
        name: 'Proxima Centauri',
        note: 'The nearest star to the Sun, about 4.2 light-years away, and a frequent flarer.',
      },
      {
        name: 'Barnard’s Star',
        note: 'Four planets smaller than Earth, confirmed in 2025, each with a year shorter than a week.',
      },
    ],
    howItPlays:
      'Small, fast planets packed close: chain quick swings for scrap and snacks. When a flare warning shows, leave that slice of sky.',
    licence: 'Real flares spread out over minutes to hours. Ours are neat arcs you can dodge.',
  },
  hotJupiter: {
    title: 'Hot Jupiter',
    tagline: 'A giant planet with no sense of personal space.',
    body: 'A hot Jupiter is a gas giant that circles its star in just a few days. Such planets probably formed farther out and moved in later. One face is thought to point at the star permanently, so it roasts at a thousand degrees or more while winds carry heat round to the night side. They were among the first planets found around other stars, because a heavy planet in a tight orbit is easy to detect. They are actually rare: about one Sun-like star in a hundred has one.',
    realExamples: [
      {
        name: '51 Pegasi b',
        note: 'Found in 1995, the first planet known around a Sun-like star. Its year lasts 4.2 days.',
      },
      {
        name: 'WASP-12 b',
        note: 'Its orbit is measurably shrinking: its one-day year gets about 29 milliseconds shorter every year.',
      },
      {
        name: 'HD 209458 b',
        note: 'The first planet seen crossing the face of its star, in 1999.',
      },
    ],
    howItPlays:
      'One swing around the giant is worth several ordinary ones, and it is full of fuel. It also sits in the star’s heat.',
    licence: null,
  },
  brownDwarf: {
    title: 'Brown Dwarf',
    tagline: 'Tried to be a star. Settled for warm.',
    body: 'Brown dwarfs sit between planets and stars, at roughly 13 to 80 times the mass of Jupiter. They are too light to keep ordinary hydrogen fusion going, so after a warm youth they cool and fade for ever. Despite the extra mass they are all about as wide as Jupiter. Their skies have weather: on the warmer ones, clouds of hot mineral grains drift past and change the brightness within hours.',
    realExamples: [
      {
        name: 'Luhman 16',
        note: 'A pair of cloudy brown dwarfs about 6.5 light-years away, among the Sun’s nearest neighbours.',
      },
      {
        name: 'WISE 0855−0714',
        note: 'The coldest brown dwarf known, chillier than an average day on Earth, about 7 light-years away.',
      },
    ],
    howItPlays:
      'A rest stop. Little speed to gain and almost no danger, with snacks to pick up from its icy moons.',
    licence: 'We brightened it. To human eyes a real one would be a dull, dark ember.',
  },
  binary: {
    title: 'Binary Star',
    tagline: 'Two suns, twice the leverage.',
    body: 'Many stars come in pairs. Nearly half of all Sun-like stars have at least one stellar companion. Two stars in a close pair circle their shared centre of mass like dancers holding hands. Planets can orbit just one of the stars, or go around both at once. A planet that circles both must keep a respectful distance, because the changing pull of the pair would throw a closer one out.',
    realExamples: [
      {
        name: 'Kepler-16 b',
        note: 'A Saturn-sized planet that circles both of its stars every 229 days.',
      },
      {
        name: 'Kepler-47',
        note: 'The first star pair found with more than one planet around it. Three are known.',
      },
      {
        name: 'TOI-1338',
        note: 'The second pair found with several planets. Its outer planet takes about 215 days to go round.',
      },
    ],
    howItPlays:
      'These stars move, so swinging around one gives real speed. A figure of eight through the middle is the expert route.',
    licence: 'Real pairs circle each other in hours to centuries, never seconds.',
  },
  triple: {
    title: 'Triple Star',
    tagline: 'Two is company. Three is a navigation exam.',
    body: 'Three stars rarely share space as equals. That arrangement is unstable, and sooner or later one star gets thrown out. The triples that last are arranged in layers: a close pair, with a third star circling both from much farther away. Seen from far off, the pair pulls almost like a single star, and everyone gets along. About one Sun-like star in ten belongs to a system of three or more.',
    realExamples: [
      {
        name: 'Alpha Centauri',
        note: 'The nearest star system: two Sun-like stars and the red dwarf Proxima, just over 4 light-years away.',
      },
      {
        name: 'LTT 1445',
        note: 'Three red dwarfs about 22 light-years away. Rocky planets circle one of them.',
      },
    ],
    howItPlays:
      'Two arenas in one. Work the close pair, then make the long hop to the third star and its planets.',
    licence: 'The outer star sits much closer to the pair than is usual in reality.',
  },
  redGiant: {
    title: 'Red Giant',
    tagline: 'An old star that let its belt out.',
    body: 'When a star like the Sun runs out of hydrogen in its core, its outer layers swell enormously and cool to orange-red. The Sun will do this in about five billion years and will probably swallow Mercury and Venus. Giants hold their outer gas loosely, so it streams away as a slow, heavy wind. Some also pulse, swelling and shrinking over months. The stripped-off gas later helps build new stars and planets.',
    realExamples: [
      {
        name: 'Mira',
        note: 'Pulses about every 332 days and trails a tail of cast-off gas about 13 light-years long.',
      },
      {
        name: 'Betelgeuse',
        note: 'A red supergiant so big that, in the Sun’s place, it would reach past the orbit of Mars.',
      },
      {
        name: 'Arcturus',
        note: 'An orange giant about 37 light-years away and about 25 times as wide as the Sun.',
      },
    ],
    howItPlays:
      'Not much speed here, but it is generous with fuel and snacks. If the star pulses, move with its rhythm.',
    licence: 'Real pulsations take months or years. Here they take seconds.',
  },
  blueGiant: {
    title: 'Blue Giant',
    tagline: 'Lives fast. Dies loudly. Tans everyone.',
    body: 'The most massive stars are blue-hot and shine with the light of many thousands of Suns, or even millions. They pay for it by burning out in only a few million years. Their light is so fierce that it blows the star’s own surface into space as a wind moving at thousands of kilometres per second. In the late Wolf-Rayet stage that wind has stripped off the outer layers. Most of these stars are expected to end as supernovae, neutron stars or black holes.',
    realExamples: [
      {
        name: 'Wolf-Rayet 140',
        note: 'Two massive stars whose winds collide every eight years or so. Webb saw at least 17 nested shells of dust.',
      },
      {
        name: 'R136a1',
        note: 'One of the most massive stars known, at roughly 200 times the mass of the Sun, in a neighbouring galaxy.',
      },
    ],
    howItPlays:
      'Its light refills boost charges and exotic matter drifts in its wind, but everything near it cooks the hull. Quick in, quick out.',
    licence: null,
  },
  whiteDwarf: {
    title: 'White Dwarf',
    tagline: 'A star’s mass in a planet’s luggage.',
    body: 'A white dwarf is the bare core left when a star like the Sun has shed its outer layers. It packs about half a Sun or more into a ball the size of Earth, so one teaspoon would weigh tonnes. Nothing burns inside. It simply cools for billions of years. Some white dwarfs are surrounded by dusty rings, the crumbs of asteroids and planets that strayed too close and were torn apart by gravity.',
    realExamples: [
      {
        name: 'Sirius B',
        note: 'Companion of the brightest star in Earth’s night sky. About the Sun’s mass, smaller than Earth.',
      },
      {
        name: 'WD 1856+534 b',
        note: 'A giant planet that survived its star’s death and now circles the remains every 1.4 days.',
      },
      {
        name: 'WD 1145+017',
        note: 'Crumbling rocky bodies pass in front of this star about every 4.5 hours, trailing dust.',
      },
    ],
    howItPlays:
      'A tiny centre you can swing around very tightly. The belt of rubble is good for scrap and bad for sloppy flying.',
    licence: null,
  },
  protoDisk: {
    title: 'Planet Nursery',
    tagline: 'Some assembly required.',
    body: 'Young stars are born wrapped in a flat, turning disk of gas and dust. Inside it, grains stick together into pebbles, pebbles gather into boulders, and some of those grow into planets. A growing planet can sweep a dark gap in the disk, like a finger dragged through flour. The whole kitchen closes early: most disks are gone within a few million years, so gas giants must form quickly.',
    realExamples: [
      {
        name: 'HL Tauri',
        note: 'In 2014 the ALMA telescope revealed bright rings and dark gaps in its disk, about 450 light-years away.',
      },
      {
        name: 'PDS 70',
        note: 'Two young giant planets have been photographed inside the gap in its disk, about 370 light-years away.',
      },
    ],
    howItPlays: 'The disk slows you down but fills your tank. The clear gaps are the racing lines.',
    licence: 'Real disks are thinner than air. Ours is thick enough to feel.',
  },
  supernovaRemnant: {
    title: 'Supernova Remnant',
    tagline: 'It was like this when we got here.',
    body: 'When a massive star’s core collapses, the rest of the star is hurled outward at thousands of kilometres per second. The glowing wreckage keeps spreading for many thousands of years. It carries oxygen, silicon, iron and other elements made by the star, which end up in later stars, planets and lunches. In the middle there may be a neutron star or a black hole. Shock waves at the edge heat gas to millions of degrees.',
    realExamples: [
      {
        name: 'Crab Nebula',
        note: 'Wreckage of a supernova recorded on Earth in 1054. A pulsar at its centre spins 30 times a second.',
      },
      {
        name: 'Cassiopeia A',
        note: 'About 11,000 light-years away. Its light first reached Earth around 350 years ago.',
      },
      {
        name: 'Supernova 1987A',
        note: 'In 2024 the Webb telescope reported strong evidence for a neutron star hidden in its wreckage.',
      },
    ],
    howItPlays:
      'Time your crossing. Ride the shell outward for a kick, or meet it head-on and lose speed. The fragments are worth collecting.',
    licence:
      'A real shell would take days or weeks to sweep through a planetary system. Ours does it in seconds.',
  },
  pulsar: {
    title: 'Pulsar',
    tagline: 'The galaxy’s most aggressive lighthouse.',
    body: 'A pulsar is a spinning neutron star: more mass than the Sun, squeezed into a ball about 20 kilometres wide. Its powerful magnetic field channels radiation into beams. As the star turns, the beams sweep round like a lighthouse lamp, and distant telescopes see a pulse each time one goes by. The timing is so regular that some pulsars rival atomic clocks. The first planets ever confirmed outside the Solar System were found around one.',
    realExamples: [
      {
        name: 'PSR B1257+12',
        note: 'Three planets orbit this pulsar. The first two were announced in 1992, before any around a Sun-like star.',
      },
      {
        name: 'PSR J1748−2446ad',
        note: 'The fastest-spinning pulsar known, turning about 716 times every second.',
      },
      {
        name: 'SGR J1745−2900',
        note: 'A magnetar, a neutron star with an extreme magnetic field, only about a third of a light-year from Sagittarius A*.',
      },
    ],
    howItPlays:
      'The beams are a turning gate: get hit and you are stunned and dropped. Swing the same way the star spins for free speed.',
    licence:
      'The beams are slowed down and laid flat in your plane so you can see them coming. Real spin cannot tow a ship like this.',
  },
  blackHole: {
    title: 'Black Hole',
    tagline: 'All-you-can-eat. It is the one eating.',
    body: 'When the heaviest stars die, the core can collapse so far that not even light escapes from inside a boundary called the event horizon. For a black hole of ten Suns, that boundary is only about 60 kilometres across. From a distance its gravity is no stronger than that of a star with the same mass, so it does not roam around sucking things in. The trouble starts close by. A lone black hole gives off almost no light, so we notice it by how it bends light or moves other stars.',
    realExamples: [
      {
        name: 'OGLE-2011-BLG-0462',
        note: 'A lone black hole of about 7 Suns, found when its gravity bent the light of a star behind it.',
      },
      {
        name: 'Gaia BH3',
        note: 'About 33 times the Sun’s mass and roughly 2,000 light-years away, given away by a wobbling companion star.',
      },
    ],
    howItPlays:
      'The closer you swing, turning with its spin, the more you gain and the faster your anchor line shrinks. Let go in time.',
    licence:
      'A spinning black hole really does drag space around with it, but using that as a tow rope is our idea.',
  },
  xrayBinary: {
    title: 'X-ray Binary',
    tagline: 'One star. One very messy eater.',
    body: 'Here a black hole or neutron star pulls gas off a companion star. The gas swirls down through a disk, and friction heats the inner part to millions of degrees, so it shines in X-rays. Some of these systems also fire narrow jets of matter out along the spin axis at a good fraction of the speed of light. Systems with such jets are called microquasars, because they look like small versions of the giant black holes in distant galaxies.',
    realExamples: [
      {
        name: 'Cygnus X-1',
        note: 'The first object widely accepted as a black hole: about 21 Suns, roughly 7,200 light-years away.',
      },
      {
        name: 'SS 433',
        note: 'Its jets move at about 26% of light speed and swing round in a cone every 162 days.',
      },
    ],
    howItPlays:
      'The dense one both moves and spins, so gains stack up. The jets are an express lane, if your hull can take the heat.',
    licence:
      'Real jets shoot out above and below the disk. Ours lie flat in your plane so you can ride them.',
  },
  binaryBlackHole: {
    title: 'Binary Black Hole',
    tagline: 'Two holes, one very wobbly dance floor.',
    body: 'Two black holes in a close orbit stir up gravitational waves, which are ripples in space itself. The waves carry away energy, so the pair spirals together, slowly at first and then in a rush, until they merge into one. In the last fraction of a second they can put out more power than all the stars in the visible universe combined, yet none of it as light. Detectors on Earth have picked up well over a hundred such mergers.',
    realExamples: [
      {
        name: 'GW150914',
        note: 'The first gravitational waves ever detected, in 2015: black holes of about 36 and 29 Suns merging.',
      },
      {
        name: 'GW231123',
        note: 'Black holes of roughly 100 and 140 Suns, the heaviest merging pair known when it was announced in 2025.',
      },
    ],
    howItPlays:
      'The biggest gains in the game and the least room for error: two moving horizons, and ripples that nudge your path.',
    licence:
      'Real gravitational waves are invisible and would stretch a ship by a tiny amount. We made them glow and push.',
  },
  cluster: {
    title: 'Star Cluster',
    tagline: 'Rush hour, with more fusion.',
    body: 'Some stars live in crowds. Young open clusters are loose and drift apart in time. A globular cluster is a ball of hundreds of thousands to millions of stars, mostly more than ten billion years old and bound together by their own gravity. In the crowded centre, stars are many times closer together than they are near the Sun. From a planet there, the night sky would never be truly dark. Close passes between stars are common enough to swap partners and fling stars out.',
    realExamples: [
      {
        name: 'Omega Centauri',
        note: 'About 10 million stars, 17,000 light-years away. Fast stars at its centre hint at a hidden black hole.',
      },
      {
        name: '47 Tucanae',
        note: 'Hundreds of thousands of stars in a ball about 120 light-years across.',
      },
      {
        name: 'Pleiades',
        note: 'A young open cluster about 440 light-years away, visible from Earth without a telescope.',
      },
    ],
    howItPlays:
      'Pinball. Many small gains and free turns, with heat on every side and plenty of light to refill your boost.',
    licence:
      'Ours is packed far too tightly. Even in a real cluster core, stars are far apart compared with their size.',
  },
  outpost: {
    title: 'Snack Kiosk',
    tagline: 'Hot food. Cold fuel. No refunds.',
    body: 'Little kiosks drift along the main routes, selling rations, repairs and parts of uncertain origin. No kiosk has been observed by astronomers so far. The ingredients have. Space is surprisingly well stocked with the simple carbon chemistry that food is made of: sugars, alcohols and amino acids turn up in comets, asteroids and clouds between the stars. Nobody has yet found any of it cooked properly.',
    realExamples: [
      {
        name: 'Comet Lovejoy',
        note: 'In 2015, near its busiest, it gave off about as much alcohol as 500 bottles of wine every second.',
      },
      {
        name: 'Asteroid Bennu',
        note: 'Samples brought to Earth in 2023 held 14 of the 20 amino acids that Earth life uses in proteins.',
      },
    ],
    howItPlays:
      'Anchor to the kiosk, or stay in its docking ring, until the clamp locks on. Then shop. There is no speed to gain here.',
    licence: 'The kiosk is made up. The comet is not.',
  },
  sgrA: {
    title: 'The Centre of the Galaxy',
    tagline: 'Last exit before the event horizon. Table for three.',
    body: 'Everything in the Milky Way turns around this place. Sagittarius A* is a black hole of about 4.3 million Suns, circled by a swarm of stars on tight, stretched orbits. Following those stars for decades is how astronomers proved what it is. For its size it is a light eater: only a trickle of gas falls in, so it glows faintly. The diner keeps a safe orbit, well outside the last stable one.',
    realExamples: [
      {
        name: 'S2',
        note: 'Rounds the black hole about every 16 years, reaching roughly 7,700 km/s, about 2.6% of light speed.',
      },
      {
        name: 'Event Horizon Telescope image',
        note: 'Released in 2022: a glowing ring of hot gas around the dark shadow of the black hole.',
      },
    ],
    howItPlays:
      'Swing against the black hole’s spin to brake, use the stars to correct your path, then anchor to the diner. Miss, and you loop round again.',
    licence: 'The real neighbourhood is much more spread out, and has no known parking.',
  },
};
