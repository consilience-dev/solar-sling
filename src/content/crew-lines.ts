import type { ArchetypeId, RegionId } from '@/contracts';
import type { BarkTrigger, CrewLine, Speaker } from './types';

/**
 * Everything the crew says. Zib is the pilot, Moxa the navigator, Blorp the hungry one.
 * Line ids come from the position in each list, so add new lines at the end.
 */
type Line = readonly [who: 'Z' | 'M' | 'B', text: string];

const SPEAKER: Record<Line[0], Speaker> = { Z: 'pilot', M: 'navigator', B: 'hungry' };

/** Lines that fit any system and region. */
export const COMMON_LINES: Record<BarkTrigger, readonly Line[]> = {
  runStart: [
    ['Z', 'Seatbelts on. Next stop, the middle of everything.'],
    ['M', 'About twenty-six thousand light-years to go. I packed a book.'],
    ['B', 'I had breakfast twice, to be safe. I am no longer safe.'],
    ['Z', 'The Doggy Bag is fuelled, polished and almost entirely legal.'],
    ['M', 'Course set for the A-star Diner. Please do not improve it.'],
    ['B', 'I can already smell the fries. That may be the wiring.'],
    ['M', 'The faster we go, the less we eat. This is physics, not a diet.'],
    ['B', 'We have snacks! Everybody remember this moment.'],
    ['Z', 'Who needs a warp drive when you have planets and no fear?'],
  ],
  firstTether: [
    ['Z', 'Anchor’s on. Now we swing.'],
    ['M', 'Let go when we are moving the same way as the planet.'],
    ['B', 'Round and round. Good thing my stomach is empty.'],
    ['Z', 'Hello, planet. We are borrowing some of your speed.'],
    ['M', 'Green arrow means gain. Red arrow means Zib is driving.'],
    ['B', 'Is the planet edible? Asking for the crew.'],
    ['M', 'Tether holding. It will overheat, so do not get sentimental.'],
    ['Z', 'Feel that pull? That is free speed, my friends.'],
  ],
  perfectSling: [
    ['Z', 'Oh, that was beautiful. Did everyone see that?'],
    ['M', 'Within one percent of optimal. I am almost impressed.'],
    ['B', 'So smooth I did not spill a crumb!'],
    ['Z', 'They should name that orbit after me.'],
    ['M', 'Textbook. I will be adding it to the textbook.'],
    ['B', 'That is one whole sandwich closer!'],
    ['Z', 'Tight, clean, gorgeous. The orbit was good too.'],
    ['M', 'The planet slowed down slightly. It will never know.'],
    ['B', 'Do that again! Do that every time!'],
  ],
  badSling: [
    ['Z', 'I meant to do that.'],
    ['M', 'We gave the planet some of our speed. How generous.'],
    ['B', 'We are slower. Slower means hungrier. I have done the maths.'],
    ['Z', 'That one was a practice swing.'],
    ['M', 'We released facing the wrong way. In the sense of physics.'],
    ['B', 'My stomach says that was the wrong direction.'],
    ['M', 'Negative gain. I will write “scenic route” in the log.'],
    ['Z', 'Nobody tell the planet it won.'],
  ],
  damage: [
    ['Z', 'It is only a scratch. A deep, structural scratch.'],
    ['M', 'Hull integrity is down. So is my confidence.'],
    ['B', 'The snack cupboard is fine! Everyone, the cupboard is fine!'],
    ['Z', 'That rock came out of nowhere! And orbited there for ages!'],
    ['M', 'We hit something. I would prefer that we did not.'],
    ['B', 'Something fell off. Was it food? Please say it was not food.'],
    ['Z', 'She has had worse. Not today, but she has had worse.'],
    ['M', 'For reference, the ship goes around the objects.'],
  ],
  heat: [
    ['M', 'Hull temperature is rising. That was not a compliment.'],
    ['Z', 'A bit toasty. Finding us some shade.'],
    ['B', 'It is hot enough in here to melt cheese. Do we have cheese?'],
    ['M', 'We are absorbing more starlight than I would recommend.'],
    ['Z', 'If the paint bubbles, it adds texture.'],
    ['B', 'I am being slow-roasted. I smell delicious. Help.'],
    ['M', 'Moving away from the hot thing would help.'],
    ['Z', 'Warm hull, cool pilot. Backing off now.'],
  ],
  lowSnacks: [
    ['B', 'We are down to the crumbs. I have named them.'],
    ['M', 'Rations low. More speed would mean fewer meals.'],
    ['Z', 'Then we fly faster. I was going to anyway.'],
    ['B', 'I licked a wrapper. It was not even our wrapper.'],
    ['M', 'At this rate we run out before we arrive. Please adjust the rate.'],
    ['B', 'Is anyone else’s stomach talking? Mine is making threats.'],
    ['Z', 'Nobody panic. Blorp, put the seat cushion down.'],
    ['B', 'This is not a drill. The good biscuits are gone.'],
    ['M', 'The snack chart has reached its least interesting end.'],
  ],
  lowFuel: [
    ['M', 'Fuel is low. Steer less and plan more.'],
    ['Z', 'Real pilots coast. That is what I will be saying, anyway.'],
    ['B', 'Can the ship run on soup? We do not have soup. Just asking.'],
    ['M', 'Gravity is free. I suggest we use that.'],
    ['Z', 'Running on fumes and charm. Mostly charm.'],
    ['B', 'The ship is hungry too. I feel so close to it.'],
    ['M', 'A few more nudges and we are a very stylish asteroid.'],
    ['Z', 'Tank is nearly dry. Swing first, steer later.'],
  ],
  boost: [
    ['Z', 'Hold on to something!'],
    ['M', 'Boosting. It works best close to something heavy.'],
    ['B', 'My lunch just moved to the back of the ship!'],
    ['Z', 'That is the good stuff.'],
    ['M', 'Rapidity up. So is my pulse. I have three.'],
    ['B', 'Faster! The fries are getting cold!'],
    ['Z', 'Kick it, old saucer!'],
    ['M', 'One charge spent. I trust it was worth it.'],
  ],
  systemEnter: [
    ['Z', 'New system. Let me see what it can throw at us.'],
    ['M', 'Mapping orbits. Please hold your collisions until I finish.'],
    ['B', 'Scanning for snacks. Scanning. Still scanning.'],
    ['Z', 'Pick a body, any body. We are going round it.'],
    ['M', 'Entry is good. Exits are marked. Everything between is up to Zib.'],
    ['B', 'Do they have a gift shop? A gift shop with food?'],
    ['Z', 'Nice place. We will be out in under a minute.'],
    ['M', 'Plot the exit first. Then the swing. Then regret nothing.'],
    ['B', 'Eyes open for anything floating and sandwich-shaped.'],
    ['Z', 'Keep it tight, keep it quick, keep the paint on.'],
    ['M', 'Everything here is moving. Try to move with it.'],
    ['B', 'If we find rations, I call the big one.'],
  ],
  systemExit: [
    ['Z', 'And we are out. Smooth as a waxed comet.'],
    ['M', 'Exit confirmed. Heading is acceptable.'],
    ['B', 'Goodbye, system. You had very few sandwiches.'],
    ['Z', 'In and out before the dust settled.'],
    ['M', 'One fewer system between us and the menu.'],
    ['B', 'Are we there yet? I am going to keep asking.'],
    ['Z', 'Thanks for the lift, whoever you were.'],
    ['M', 'Logged, charted and behind us. My favourite kind of system.'],
  ],
  cruiseStart: [
    ['Z', 'Open space. Let her run.'],
    ['M', 'Next stop is some light-years ahead. Line up with the rings.'],
    ['B', 'This is the long bit. The long bit is when I get hungry.'],
    ['Z', 'Nothing out here but us and the odd rogue planet.'],
    ['M', 'Our clock and the galaxy’s no longer agree. Trust ours for lunch.'],
    ['B', 'Snack break! No? Snack glance? Just let me look at them.'],
    ['Z', 'Eyes ahead. That is where all the stars are going.'],
    ['M', 'The dust is thin. At this speed, thin is relative.'],
    ['B', 'Wake me if we pass anything with a crust.'],
  ],
  speed090: [
    ['M', 'Nine tenths of light speed. Our clock runs 2.3 times slow.'],
    ['Z', 'Point nine! Look at those stars bunch up.'],
    ['B', 'We are ageing slower, so lunch lasts longer. I love science.'],
    ['M', 'The stars ahead are turning blue. They are not upset. We are fast.'],
    ['Z', 'Ninety percent of light speed. The other ten is for show-offs. Like me.'],
    ['B', 'Everything ahead went blue. Is it blueberry? Tell me it is blueberry.'],
    ['M', '0.9 c. From here, each extra bit of speed costs more.'],
    ['Z', 'Now we are getting somewhere. Quickly.'],
  ],
  speed099: [
    ['M', '0.99 c. Seven galaxy years pass for each one of ours.'],
    ['Z', 'Point nine nine! I would wave at light, but it is still winning.'],
    ['B', 'At this speed one sandwich lasts seven years. Out there, anyway.'],
    ['M', 'Most of the sky is now in front of us. Do not be alarmed.'],
    ['Z', 'Light is still faster. I am not taking it personally.'],
    ['B', 'I can see behind us by looking forward. My eyes are full.'],
    ['M', 'We will never reach 1.0. We are simply being annoying about it.'],
    ['Z', 'This is what the saucer was built for. The warranty disagrees.'],
  ],
  ringStreak: [
    ['Z', 'Threading them like beads!'],
    ['M', 'Every ring so far. Approach is excellent.'],
    ['B', 'Rings! Like onion rings! Do not stop!'],
    ['Z', 'Another one. I could do this asleep. I have.'],
    ['M', 'Right down the centre line. Who are you and where is Zib?'],
    ['B', 'I am counting them as courses. That was the soup.'],
    ['M', 'Keep this up and we choose how we arrive.'],
    ['Z', 'Bullseye. And bullseye. And, yes, bullseye.'],
  ],
  towed: [
    ['M', 'We are off course. A tow is on its way. It charges in snacks.'],
    ['Z', 'I was testing the tow service. It is very good.'],
    ['B', 'They took the crackers! The nice crackers!'],
    ['M', 'Being towed. I will be looking out of the other side.'],
    ['Z', 'Nobody at the diner needs to hear about this.'],
    ['B', 'That tow cost us a meal. I will remember its face.'],
    ['M', 'For next time: the exits are the glowing ones.'],
    ['Z', 'The tow pilot waved. I did not wave back.'],
  ],
  upgrade: [
    ['Z', 'Bolt it on. We will read the manual later.'],
    ['M', 'A sensible improvement. I am as surprised as you are.'],
    ['B', 'Does it toast? Everything should toast.'],
    ['Z', 'She purrs! She has never purred before. Is that all right?'],
    ['M', 'Installed. Only two parts left over this time.'],
    ['B', 'New part smell! Almost like food smell!'],
    ['Z', 'Now that is a proper saucer.'],
    ['M', 'Efficiency is up. Noise is also up. A fair trade.'],
  ],
  outpost: [
    ['B', 'A kiosk! Turn in! TURN IN!'],
    ['M', 'Stay in the docking ring. The clamp does the rest. Do not honk.'],
    ['Z', 'Easing in. I can park. I choose not to, usually.'],
    ['B', 'I will have one of everything, and then the menu.'],
    ['M', 'We have a budget. Blorp, look at me. We have a budget.'],
    ['Z', 'Top up, patch up, back on the road.'],
    ['B', 'The sign says fresh! It does not say when!'],
    ['M', 'The coffee is older than some stars. Avoid the coffee.'],
  ],
  finaleStart: [
    ['Z', 'There it is. The middle of the galaxy. Try to look casual.'],
    ['M', 'Four million Suns of black hole, and one car park.'],
    ['B', 'I can see the sign! It is glowing! I am glowing!'],
    ['Z', 'All that speed, and now I have to brake? Fine.'],
    ['M', 'Slow down, dock gently and stay out of the black hole. In any order.'],
    ['B', 'I have been practising my order for thousands of years.'],
    ['Z', 'Last dance. Make it a neat one.'],
    ['M', 'Swing against its spin to slow down. The queue will wait.'],
  ],
  win: [
    ['B', 'Table for three! We have never been so ready!'],
    ['Z', 'Parked it in one. Nobody look at the bumper.'],
    ['M', 'We have arrived. Total detours: all of them.'],
    ['B', 'It is even better than the smell. I am crying. Pass the sauce.'],
    ['Z', 'Best pilot in the galaxy, best burger in the galaxy. It fits.'],
    ['M', 'I checked the bill twice. It is worth it.'],
    ['B', 'One of everything, please. And then the same again.'],
    ['Z', 'So. Who is up for dessert in Andromeda?'],
    ['M', 'The menu has changed since we left. Naturally.'],
  ],
  starved: [
    ['B', 'The cupboard is empty. I checked it with my whole head.'],
    ['M', 'We are out of rations. Calling for a pizza-shaped rescue.'],
    ['Z', 'We were so close. Relatively.'],
    ['B', 'Tell the diner I loved it, even though we never met.'],
    ['M', 'Next time, more speed. The numbers were quite clear.'],
    ['Z', 'We will get there. After a nap and a very large lunch.'],
    ['B', 'I am too hungry to finish this sent'],
    ['M', 'Emergency hibernation it is. Set the alarm for lunch.'],
  ],
  destroyed: [
    ['Z', 'Everyone in the escape pod! Yes, it is the salad bowl!'],
    ['M', 'The ship is now several ships.'],
    ['B', 'I saved the snacks! I did not save the ship!'],
    ['Z', 'She was a good saucer. She will be again, with glue.'],
    ['M', 'All crew safe. The paintwork did not make it.'],
    ['B', 'Is this pod edible? I am only asking early.'],
    ['Z', 'In my defence, that planet was enormous.'],
    ['M', 'I am filing this under “learning experiences”. It is a big folder.'],
  ],
  swallowed: [
    ['M', 'We have crossed the horizon. All routes now lead down.'],
    ['Z', 'All right. That was a bit too tight.'],
    ['B', 'Something out here is even hungrier than me.'],
    ['M', 'From outside we never quite fall in. Small comfort.'],
    ['Z', 'On the bright side, nobody can see this parking.'],
    ['B', 'I am being stretched like cheese on a pizza. Mmm. Pizza.'],
    ['M', 'The tether was spiralling in. That was the hint.'],
    ['Z', 'New rule: we do not orbit the dark ones that close.'],
  ],
};

/** Extra lines for entering each kind of system. */
export const ARCHETYPE_LINES: Record<ArchetypeId, readonly Line[]> = {
  sunlike: [
    ['M', 'A calm yellow star. Statistically, nothing should go wrong.'],
    ['Z', 'Nice, normal star. Perfect for showing off.'],
    ['B', 'Looks like an egg yolk. A lovely, runny egg yolk.'],
  ],
  redDwarf: [
    ['M', 'Red dwarf. Small, common and prone to flares.'],
    ['Z', 'Tiny star, tight orbits. My kind of place.'],
    ['B', 'It is the colour of tomato soup. I need a moment.'],
  ],
  hotJupiter: [
    ['M', 'A gas giant with a year of a few days. Efficient.'],
    ['Z', 'Look at that giant go! We are hitching a ride.'],
    ['B', 'That planet is being cooked. What time does it finish?'],
  ],
  brownDwarf: [
    ['M', 'Brown dwarf. Too heavy for a planet, too light for a star.'],
    ['Z', 'Somebody left the lights off in here.'],
    ['B', 'Brown, round and warm in the middle. Is it a bun?'],
  ],
  binary: [
    ['M', 'Two stars. That doubles the options and the arguments.'],
    ['Z', 'Two suns! Off one, round the other, home for tea.'],
    ['B', 'Two scoops! Somebody up there understands me.'],
  ],
  triple: [
    ['M', 'Three stars. I will need a bigger pencil.'],
    ['Z', 'Three suns and no bad angles.'],
    ['B', 'One star each! I am eating mine last.'],
  ],
  redGiant: [
    ['M', 'Red giant. It is breathing. Do not be close when it breathes in.'],
    ['Z', 'That is a lot of star. Going the long way round.'],
    ['B', 'It ate its own planets. I am not judging.'],
  ],
  blueGiant: [
    ['M', 'Blue giant. The wind alone could strip our paint.'],
    ['Z', 'Big, blue and blowing a gale. Surf’s up.'],
    ['B', 'I need sun cream. And something with cream in it.'],
  ],
  whiteDwarf: [
    ['M', 'White dwarf. The mass of a star in the size of a planet.'],
    ['Z', 'Small target. We can get in lovely and close.'],
    ['B', 'It looks like a mint. A very, very heavy mint.'],
  ],
  protoDisk: [
    ['M', 'Planets under construction. Mind the gravel.'],
    ['Z', 'Thick as gravy in there. Quick in, quick out.'],
    ['B', 'Did you say gravy?'],
  ],
  supernovaRemnant: [
    ['M', 'A star exploded here. We are late, thankfully.'],
    ['Z', 'Shock wave coming through. Let us catch it.'],
    ['B', 'Somebody left the oven on.'],
  ],
  pulsar: [
    ['M', 'Pulsar. Count the beams, then cross behind one.'],
    ['Z', 'It is a lighthouse that shoots at you. Brilliant.'],
    ['B', 'It spins like a salad. I do not even like salad. I miss salad.'],
  ],
  blackHole: [
    ['M', 'Black hole. The edge is not negotiable.'],
    ['Z', 'Closer is faster. Too close is forever.'],
    ['B', 'Finally, someone with my appetite.'],
  ],
  xrayBinary: [
    ['M', 'One of them is eating the other. X-rays confirm poor manners.'],
    ['Z', 'See that jet? That is our on-ramp.'],
    ['B', 'It is slurping a whole star. Through a disk. Respect.'],
  ],
  binaryBlackHole: [
    ['M', 'Two black holes. Space itself is wobbling. Take notes.'],
    ['Z', 'Two black holes. This is either genius or our last idea.'],
    ['B', 'The ripples are making my tummy ripple.'],
  ],
  cluster: [
    ['M', 'A star cluster. I have run out of labels.'],
    ['Z', 'Stars everywhere! Star to star to star. Let’s go.'],
    ['B', 'It is like sprinkles. Hot, enormous sprinkles.'],
  ],
  outpost: [
    ['B', 'Kiosk ahead! I repeat, KIOSK AHEAD!'],
    ['M', 'A snack kiosk. Aim for the ring before Blorp jumps out.'],
    ['Z', 'Pit stop. Everybody look respectable.'],
  ],
  sgrA: [
    ['M', 'Sagittarius A-star. Everything we passed was orbiting this.'],
    ['Z', 'The big one. No sudden moves. From it, I mean.'],
    ['B', 'I smell onions. Real onions. We made it.'],
  ],
};

/** Extra lines for setting off through each region. */
export const REGION_LINES: Record<RegionId, readonly Line[]> = {
  localArm: [
    ['M', 'Still the Local Arm. We can practically see our house.'],
    ['B', 'I miss home. Home had a fridge.'],
  ],
  sagittariusArm: [
    ['Z', 'Sagittarius Arm. Mind the baby stars.'],
    ['B', 'Pink clouds. So fluffy. So sugary. So not sugar.'],
  ],
  scutumArm: [
    ['M', 'Scutum-Centaurus Arm. A major arm. There is a toll of dust.'],
    ['Z', 'Big arm, big stars, big swings.'],
  ],
  normaArm: [
    ['M', 'The spiral pattern gets untidy here. I have complained.'],
    ['Z', 'The bar is close. Not that kind of bar, Blorp.'],
  ],
  bulge: [
    ['M', 'We are in the bulge. Average age: ten billion. Be polite.'],
    ['B', 'The bulge. Finally, a region named after my goals.'],
  ],
  cmz: [
    ['M', 'Dense gas ahead. It contains alcohol. None of it is for us.'],
    ['B', 'The clouds taste of raspberry! A bit! If you ignore the poison!'],
  ],
  nuclearCluster: [
    ['Z', 'So many stars I need sunglasses on all my eyes.'],
    ['M', 'Millions of times more crowded than home. Elbows in.'],
  ],
  sgrA: [
    ['B', 'So close. I am using my outdoor stomach voice.'],
    ['Z', 'One black hole, one diner, zero reasons to stop now.'],
  ],
};

function build(
  trigger: BarkTrigger,
  lines: readonly Line[],
  only: Pick<CrewLine, 'archetype' | 'region'> = {},
): CrewLine[] {
  const scope = only.archetype ?? only.region;
  const prefix = scope ? `${trigger}.${scope}` : trigger;
  return lines.map(([who, text], i) => ({
    id: `${prefix}.${i + 1}`,
    speaker: SPEAKER[who],
    trigger,
    ...only,
    text,
  }));
}

const entries = <K extends string, V>(record: Record<K, V>) => Object.entries(record) as [K, V][];

export const CREW_LINES: readonly CrewLine[] = [
  ...entries(COMMON_LINES).flatMap(([trigger, lines]) => build(trigger, lines)),
  ...entries(ARCHETYPE_LINES).flatMap(([archetype, lines]) =>
    build('systemEnter', lines, { archetype }),
  ),
  ...entries(REGION_LINES).flatMap(([region, lines]) => build('cruiseStart', lines, { region })),
];
