# 01 · Game design overview (working title: Solar Sling)

v1.0. This is the short version of the whole game. The numbered specs hold the exact rules.

> **Playtest 1 update (23 Dec).** After PG's first playtest the game changed in five ways; the specs carry amendment blocks and `items/FB1-playtest-1-rework.md` has the whole picture. (1) Nothing slowly runs out: hunger is off, food heals the hull. (2) Each system awards a bronze, silver or gold medal for speed earned; medals are stars; stars decide your table at the diner. (3) The tether reels in and winds up speed while held; pickups sit on arcs you sweep by steering the reel, with combos. (4) Flight is open space with landmarks and hazard fields, smooth to steer. (5) The clock runs faster the faster you go. Guiding rule, in PG's player's words: *difficulty comes from mechanical skill and taking risks to get better rewards.* Where "Resources" and "The loop" below mention rationing, read this instead.

## The pitch
Three aliens in a flying saucer called *The Doggy Bag* have heard that the best fast food in the galaxy is served at the **A★ Diner**, in orbit around Sagittarius A*, the black hole at the centre of the Milky Way. It is 26,000 light-years away and they have a small pantry. The only way to get there before the snacks run out is to go very, very fast, and the only way to go that fast is to steal speed from the stars and planets on the way: grab a moving world with the ship's gravity anchor, swing around it, and let go at the right moment.

## Pillars
1. **One perfect move.** Hold to grab, let go to fly. Timing the release is the whole skill, and it is deep: when you let go decides how fast you leave and in which direction.
2. **The hand you are dealt.** Every run crosses a different, randomly generated slice of the galaxy made of real kinds of star systems. Reading the map and choosing a route is the strategy; resources are the stakes.
3. **Real space, really fast.** The systems are modelled on things astronomers have actually found, and what the sky does near light speed (stars crowding ahead, colours shifting, time slowing for the crew) is computed from the real formulas, not faked.
4. **Always hard, never unfair.** A tuned equation ties hunger to speed so every run is tight, and a solver proves before you arrive that every stage and every run can still be won by flying well.
5. **A living space painting.** Every frame should look like the inspiration paintings in motion, in both the 2D and the 3D parts, which are the same 3D world seen by two cameras.

## The loop
1. **Map**: pick the next system from up to four candidates. Each shows how much speed it offers, how dangerous it is, and what it is rich in.
2. **Flight (3D)**: fly the leg between systems from behind the saucer. Thread the approach rings for a good entry, route past fuel like boost pads, dodge debris or smash it, dive past rogue planets for a little speed, keep a clean line to enter flow. The leg is time-lapsed: the faster the ship, the less the crew eats.
3. **Slingshot (2D, top-down)**: cross the system. Grab planets, moons and stars and swing off them, scoop fuel from gas giants, avoid flares, beams, belts and horizons, and leave near the bearing of the next destination.
4. **Upgrade**: choose one of three cards (or shop at a kiosk).
5. Repeat for about a dozen systems, speeding up from 0.3c to 0.995c, then the **finale**: arrive at Sgr A* far too fast and use everything backwards to slow down and dock at the diner.

A full run takes 12 to 20 minutes. Difficulties: Appetizer, Main Course, Extra Spicy. Lengths: Snack run (shorter) and Full Course. A daily run shares one seed per day.

## Resources
Fuel (steering and thrusters), snacks (the clock), hull (mistakes), boost charges (a kick, strongest when used deep in a swing), scrap and exotic matter (currency for upgrades and perks). Full rules: `07-economy-and-difficulty.md`.

## The two views
* **Slingshot**: `03-transit-spec.md`. In the spirit of one-button tether games, but with moving bodies, exact relativistic velocity addition, and a dozen system types that each change the rules a little.
* **Flight**: `04-cruise-spec.md`. Chase-camera flying with a few moves inspired by car-football games that PG loves (boost pads, a free dodge that resets when you do something stylish, a flow state), kept as seasoning, not the main dish.
* The camera swoops between them without a cut (`items/P1`), so the flat chart is revealed as a real place.

## The crew
**Zib** flies and is overconfident. **Moxa** navigates and does the maths out loud. **Blorp** is hungry and narrates the snack supply. They comment on what happens, teach the game in their own voices, and react to the real astronomy in the codex, which fills in as new kinds of systems are visited.

## What is real and what is licence
Real: the direction rule of a gravity assist, the Oberth effect, Kepler's law for orbital speeds, relativistic velocity addition, time dilation, aberration, Doppler shift and beaming, the kinds of systems and their named examples, the structure of the galaxy on the way in. Licence, stated in the codex: orbital speeds are exaggerated so planets matter at these speeds, the gravity anchor is alien technology, jets lie in the orbital plane, gravitational ripples are strong enough to feel, and the beaming is softened by default for comfort (an "exact" setting exists).

## Glossary
* **Rapidity (w)**: the speed measure the game adds up; `β = tanh w`. 0.3 is 0.29c, 3.0 is 0.995c.
* **Par**: the rapidity the trip is designed around at each layer. At par, each leg costs one ration.
* **Ration**: one unit of snacks, about 1,090 years of ship time.
* **su / cu**: length units of the slingshot view and the flight view.
* **Certificate**: the solver's proof that a system is fair. **Lifeline**: the map's guarantee that a winning route always exists.
