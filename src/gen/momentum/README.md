# src/gen/momentum

The course of the momentum flight prototype. `makeCourse(seed, density)` returns the leg type of `src/sim/momentum`. It is pure: the same seed and density give the same course.

From start to end: a line of fuel wisps ahead, speed gate 1 a little to one side, the first belt, gate 2 on the other side, the second belt with wisps along the way through, gate 3, a doorway of big rocks, and the destination gate on the axis.

- A **belt** is a layer of big rocks across the whole corridor, so that every line a ship can be on crosses it. One rock lies across the straight line to the destination. The way from gate to gate leads through a **tight gap** with a boost orb in it. Two **wide gaps** lie farther out.
- **Crossers** are small rocks that drift through the gaps, timed for when ships come by.
- **Strays** fill the space between the belts, thicker toward the middle, so that a ship that slides off its line still meets something. `TUNING.strays.count` is the main dial for how often a casual pilot is hit.
- The **speed gates** get tighter: 70, 55 and 45 cu. A tap of thrust seconds before a gate moves the ship tens of cu there, so the first one is a gift: a ship that only coasts still passes through it.
- Right behind each gate there is nothing for 300 cu, and the way from gate to gate stays clear a little before and behind it.
- `density` (0.5 to 2) scales the number of rocks. Gates, wisps and orbs do not move.

The targets, checked over 100 seeds in `course.test.ts` with the pilots of `src/sim/momentum`: at density 1 the casual pilot is hit on about half of the flights and the straight one on at least four of five. The careful pilot is never hit, at any density.

## The ring map

`makeRingMap(seed, { density, isGentle, hasHairpin })` is the course for flight in true 3D, where a ship can stop, turn and go back. Six rings, 70 down to 45 cu, on a winding line, and the gate at the end. It follows section 4 of `FB3-playtest-2-rework.md`.

- **It runs every way.** The line has a hairpin of more than 120° and a climb or dive steeper than 45°, and along no axis does every ring lie further than the one before. A gentle map, for the first flight of a run, turns by 60° at most. With `hasHairpin: false` it keeps the climb and turns by less than a right angle at every ring, so that nobody has to stop.
- **The landmark** is one big thing in the middle to find the way by. It is solid, so it is also the rock at `landmark.rock`.
- `par` is in seconds and `lineLength` in cu. `bounds` are the edges of the space, 550 cu outside the rings.
- **The line** is flown by an unhurried pilot while the map is made. Wisps lie on it, standing rocks keep off it, more so just after a ring, and layouts it cannot fly are thrown away. Each ring faces halfway between its way in and its way out.
- **Belts** of big rocks stand across every stretch after the first, open only where the line goes through.
- **Rocks that move do it on repeating paths**, so that their timing can be read: swingers cross the line to and fro, moons circle a ring just outside its opening, and big wanderers pass through the line on wide circles.
- **Scattered** rocks fill the rest of the volume. They show the pilot how it moves, whichever way that is.
- No rock ever covers a ring, and the way to the first one is always free.

`rings.flight.test.ts` flies it. At density 1 the pilot who reacts late and never dodges is hit in about half the flights, the careful one takes every ring unhurt at every density, and a ship that nobody touches is safe for its first five seconds. `scattered`, `belt`, `swingers` and `wanderers` in `TUNING` are the dials. Wisps lie all along the line, because a pilot who corrects a lot runs dry with fewer.

`makeFirstMap(seed)` is the map for somebody who has never flown: the gentle one, full of mist (`leg.mist`), with a par of its own because mist slows every ship. One or two rings with `isBonus` stand after the six in `gates`, each in a hole in the mist beside the line, clear of rocks. A pilot with stick and thrust alone, half a second late, has to arrive with half the rings in four of five flights, and the test holds it to nine of ten.

## The corner

`makeCorner()` is a track: fixed, without a seed, and the same every time, with an `id` and a `version` for ghosts. Raise `version` with any change to it. It is short, to test whether a map with weather is worth learning. Every number is in `TUNING` of `corner.ts`, seen from the star.

- **The river** carries the ship to the star, slowly and with a hard grip, so that a pilot who only points and pushes stays below 200 cu/s.
- **The whirlpool** turns it round the far side. Its gas creeps inward only as far as **the shelf**, about 300 cu out, where a ship that nobody touches goes round for ever. Inside the shelf the gas runs faster than an orbit and creeps outward, so a pilot has to push toward the star to stay there, and is quicker for it. One who coasts is back on the shelf within 4 seconds.
- **The star** pulls, is solid, and throws a ship that touches it out to the shelf.
- **The plume**, a slow stream, starts past ring 4 and leads to the gate.
- One boost orb lies 60 cu above the star, and one stone just over the gas, to pass belly first.

`corner.flight.test.ts` holds it to its measures: the first-timer and the late pilot who coasts arrive, the first-timer also after drifting for any time from 8 to 43 seconds, a drifting ship ends on the shelf unhurt, the inner lane is more than 1.5 s faster than the shelf, and pilots of different skill are more than 10% apart.

## The glide map

`makeGlideMap()` is a small fixed map, like the corner with an `id` and a `version`, to try gliding on hulls belly first (`leg.surfaces`). A long slab lies under the way from ring 1 to ring 2. A flat wall on the left leads into a hollow that bends a quarter to the right on a radius of 300 cu. A roof hangs over the way from ring 3 to the gate, to be glided on the ship's back. The straight way through the rings stays out of reach of the ship's field, so nobody has to glide.

`glide.flight.test.ts` holds it to that, and flies a scripted glider from end to end at 160 to 250 cu/s: every surface, every ring, no hit.

## The row

`makeRow(ROWS.slant)` and `makeRow(ROWS.square)` are practice pieces: a straight row of five pickups, met from the side, 150 cu off at 60 degrees or 300 cu off at 90. A ship that only coasts takes the first one and crosses the row there. `rowPilot('dodge')` turns its drift onto the row with one dodge, `rowPilot('stall')` with one stall. Recorded with `ghosts.FlightRecorder`, either is a ghost to watch. `row.flight.test.ts` says how often each takes the whole row and what it costs.

## The flank

`makeFlankMap()` is a small fixed map with an `id` and a `version`: a flight by hand past one giant planet, 2,500 cu in radius, whose middle lies outside the course. The planet has no pull. It is a rock with a `shove`, so it stays solid and throws a ship that hits it back out. Three rings run slantwise along its side, and the middle one stands 60 cu over the ground.

- **`TUNING.out`** says which side of the planet the way goes over. It is the side in the sun: on the other one the ground is black.
- **Thin air** (`leg.mist`, a tube) follows the way through the rings, a little farther from the planet. Without it, pilots who have never flown do not arrive in open space. It holds them to a speed that they can handle.
- **Close over the ground** between the rings the air is clear and the wisps lie there. Whoever dives under the thin air is faster, and flies nearest to the thing that hurts.

`flank.flight.test.ts` holds it to that: first-timers arrive within twice par in at least four of five flights, a careful pilot takes every ring unhurt, and one who flies low needs less than two thirds of the careful pilot's time.

## Courses for a ship with a keel

A keel makes the ship's path follow its nose, so the engine pays. Every map maker but `makeCourse` takes `hasKeel` (`TrackOptions`), and the map is then made for that ship:

- **Par** is the time of the pilot who uses the engine (`momentum.enginePilot`) and a quarter more.
- **The mist of the first map** and **the river of the corner** are thinner. Thick gas holds every ship to one speed. Without a keel, thin mist loses a pilot who has never flown, so leave the option off for that ship.

Rings, rocks and pickups are the same either way. `keel.flight.test.ts` holds the maps to it: the engine pilot beats the one who never speeds up by at least 15%. The flank is the exception. Its gas holds the ship too, and the fast way there is below it.

## The first three courses

`makeLadderMap(1 | 2 | 3, { density, hasKeel })` gives them. The first is the first map. The second has the same rings and the third has a climb and sharper turns, but no hairpin. The mist gets thinner from one to the next with a keel (drag 0.45, 0.36, 0.33). A ship without one has mist on the first only (0.8), so that the others are as they always were for it.

`ladder.flight.test.ts` holds them to the floor, with a keel on all three and without one on the first: a first-timer arrives in at least 8 of 9 flights, with 1.5 hits on average at most. With a keel the engine still has to pay by 15%, and the mist has to hold the ship to four fifths of the fair speed of the slowest corner.

On the third course, for a ship with a keel, one standing rock is moved 42 cu aside. A pilot who never lets go of the engine swings wide there and met it on every flight.

## The Lighthouse: the first open system

`makeLighthouse()` has no rings. It is a start, a white dwarf at its true size and weight (1 cu is 25 km) and a gate that
stays shut until the ship has gathered enough of the star's light. That is `charge` 1. More goes on counting, for the
crossing to the next star. The light falls with the square of distance, and nothing comes in behind a rock or for three
seconds after a hit. The star is `gates[0]`, with `light`, so it counts as taken once the ship is charged.

- **The gate stands square to the way in**, a thousand cu from the light, on the side that the whirlpool turns to. A sling
  round the star throws the ship at it. Whoever flies straight at it stays too far from the star and finds it shut.
- **The start is in clear space.** `arrival` is where a ship may come out of a crossing: on any side of the star, 650 cu from
  the line through its middle. A ship that nobody flies then goes past the star and through the gate, from every side. The
  computer's own place, where the course begins, is nearer, at 380 cu, because the road takes the ship there.
- **The road** begins ahead of that: gas that goes round behind the star and to the gate. Its first part holds less than the
  engine pushes, so it takes a ship that drifts and lets one that flies go through. A ship that does nothing after its first
  push is carried through the open gate in 17 to 27 s. Whoever follows the buoys with the trigger held takes 17 s.
- **The ways of somebody who knows it** are in clear space. Over and under the star take 10 s with stick and thrust alone.
  In front of it with the sling takes 7 to 9 s.
- **The ghosts of the Legend, the Ace and the Pilot** show one move: round the back of the star, nose to the gate's side, on
  the engine and the sling, never braking. The Legend passes 30 cu from the star, on a line of keys that a hand can press,
  the Ace 115 cu, the Pilot 250. The Cadet flies the safe road along the buoys.
- **The quick way is not the bright way.** The quickest pass brings just the light that the gate asks for. More of it, for a
  shorter crossing, costs a lower or a slower pass.
- **Nobody is lost behind the gate.** A wide flat ring of gas there drifts in to the harbour, and the harbour drifts back to
  the gate. A ship that misses by 1,500 cu is through the gate within 14 s, with no key held.
- The ship is meant to arrive without boosts (`startCharges: 0`). The tests and the route report fly it so.
- **`guide`** has the places for the buoys of the ship's computer: safe, and never the quickest.
- **`giants`** are a few very large rocks to find the way by, made of solid balls (`giants.ts`). There are no small ones.
- A hit costs speed and light and never the flight (`isSafe`).

## The Pair: over both stars, and round on the sling

`makePair()` is the second open system: two white dwarfs that go round each other in 321 s, as HM Cancri does, from
`bodies.whiteDwarfPair()`. The large one is dim, the small one far brighter, and gas falls from the first to the second.

- **The trigger alone never meets a star.** The ship arrives high on the left of the large star, already on the line: straight
  on it passes 250 cu or more over both. Whoever holds nothing else flies out behind, and the gas there brings the ship back.
- **The gate is beside the small star, as high as the ship, and it is entered heading back.** So the way is a burn, a flip to the right over
  the small star, a second on the sling, and the gate ahead. It opens a second before a hand gets there.
- **A lean to the large star pays.** The gate is on its side, so the way close by it is shorter and has more light: about a
  second at the gate with the same swing. A touch costs three seconds or more. By light alone it could not pay: with the
  gate on the other side a pass 150 cu from the star gave five points of charge and took longer than it saved.
- **The safe road goes over the race line, not along it.** It is strong enough to turn a drifting ship, so where it lay on the
  race line it also turned a racer too far. A drifting ship is through the gate in 28 s, at its first pass, and `par` is a little less than that.
- **`mouth`** is a funnel: three streams that run together before the gate. It gathers a ship that comes out of the swing up to
  300 cu and 40° off. It ends short of the gate, since a slow ship came to rest where it met the gas from behind.
- **The choice is how close.** Lower over the small star takes about a second longer to the gate and brings 1.5 times the light
  or more, which makes the voyage after it shorter by more than that.
- **Both stars pull truly** (`pulls`), without fading, wherever it is more than 0.1 cu/s².
- **Both stars shine** (`lamps`), and both move. The gas, the gate and the big rocks stand still.
- **`gates[0]`** marks the small star where it is 5 s into the flight. Its `lamp` says which of `lamps` it is, for a camera
  or a mark that follows it.
- **`arrival.sides`** offers the sides from which a drifting ship touches nothing: 115 to 165 degrees. The large star is drawn
  as a drop that stands out of the ball a ship hits, so all lanes keep clear of the drop.
- **The falling gas is the danger.** A ship that lies in it with the engine off falls onto the small star within ten
  seconds. Turning aside with the engine on gets it out.
- **The ghosts** (`pairLines()`) have one line each, here and in a race, made for the ship's clock over the system and the
  crossing after it. Each is within a sixth of the next, and they differ by how close to the small star they turn on
  the sling: the Legend 60 cu, the Ace 250, the Pilot 600. None brakes. Each follows a line of keys that still arrives with any
  one key a little off, and the tests fly those too. The Cadet flies along the buoys.
- **`makePair({ hasTrueGas: true })`** slows all gas to what it could truly do there: a stream to 1.41 times the speed of an
  orbit, the loop round the small star to an orbit's, and what falls onto that star to 155 cu/s at its face. It is for the test
  pages. The race does not use it, the crew is not drawn for it, and a run on it is another course's.
- `system` is what the view draws the stars from. There is no `landmark`.

## The straight

`makeStraight(density)` is the second course: six wide rings on one long bend of 8,000 cu, with no mist and no rock within 160 cu of the way. A ship that holds the engine down from start to finish reaches 600 cu/s and takes every ring, if its pilot looks two or three wisps ahead. `straight.test.ts` flies that pilot from 15 places, and a slow and late one.

## Free flight

`makeOpenSpace(density)` is ring map 1 without its rings, for trying moves. Two giants and a flat hull of 1,100 by 260 cu stand near the start.

## Giants

Every ring map has four giants (`leg.giants`), rocks of 100 to 400 cu to find the way by. Each is long, split, or ringed by rubble. They keep 300 cu off the way, and none stands straight behind a ring as seen from the one before. In return, half of the small rocks far from the way are gone.

## The lessons

`makeLessons()` gives nine lessons for somebody who has never flown, one move each, eleven flights in all. Every flight has a small map of its own with a fixed start, its words and its hints. Nothing on them can wreck a ship. `LESSONS_VERSION` goes up with any change to a map.

- **Words** are twelve at most. A name in braces, one of `HANDS`, is where the page shows the key or button.
- **What each asks for** is in the task: how long a try lasts, what ends it, and the move without which arriving does not count. The rules are in `src/sim/modes/lessons`.
- **The marks have no numbers here.** The test pilots fly for them on the spot, so a change to the ship or to a map cannot leave an old time behind.
- **The star** of the lessons with light and gas is the Lighthouse's, with its pull. The gas and the light are their own.

`lessons.test.ts` holds each flight to a pilot who shows it without a hit and to one who reacts half a second late, is up to 0.15 s off with each move, and still has to pass 9 times of 10. Hands off, no flight may pass.
