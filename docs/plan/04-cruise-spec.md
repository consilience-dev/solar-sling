# 04 · Cruise spec (the 3D flight between systems)

Status: **settled** (v1.0). Types: `src/contracts/cruise.ts`. Numbers named `balance.*` come from `BalanceConfig.cruise` unless stated.

> ## Playtest 1 amendments (v1.2, contracts v7, 23 Dec 06:40 UTC)
> PG's first playtest: flight "feels janky" and "like going down a hallway instead of flying through a galaxy", and should be harder. These rules **replace** the older text where they differ. Summary: `items/FB1-playtest-1-rework.md` section D.
>
> **§3 steering (step 2).** `R = steerRate · stats.steerRateMul / (1 + steerMassK · w)`; `yawCmd = input.yaw · R`, `pitchCmd = input.pitch · R`; `state.yawRate += (yawCmd − state.yawRate) · (1 − exp(−DT / steerResponse))`, same for pitch; rotate the heading by the eased rates. **Steering costs no fuel** (`steerFuelPerSecond = 0`). Flow's steer magnitude is `hypot(yawRate, pitchRate) / R`. Values: `steerRate 0.9`, `steerMassK 0.3`, `steerResponse 0.12`.
>
> **§3 moving hazards.** `debris` and `rogue` may carry `vx, vy, vz` (cu/s): position at sim time t is `start + v · t`, used for collisions, demolitions and flybys.
>
> **§3 hunger.** `hunger.starveMode` as in 03 §12; default `'off'`.
>
> **§5 layout (replaces the corridor rules).** `lateralSpreadCu = 2600`. Each leg has **3 to 5 landmarks** (`LegSpec.landmarks`): a nebula to fly through, an asteroid field with drifting rocks, a rogue planet with moons and a flyby ring, a wreck or buoy with prizes behind moving debris, a core-region glimpse; spread over the whole width and height. Every destination's direct route passes through or beside one or two; the others are detours worth taking. The "level line is always clear" promise is **withdrawn** (`validateLeg` drops `cleanLine`). New promise: every hazard field has a gap at least `2.5 × dodgeDistance` wide (`landmark.gap`, also marked with wisps), and C1's autopilot, which steers for gaps and dodges, crosses every leg unharmed. Hazards 20 to 45 per leg, about a third moving from tier 0.3 up. Rings: `ringCount = 3` per destination, radius 50, the last one `LegSpec.lastRingRadius` (about 36). Blooms, snack pods and boost charges sit inside fields. Flyby gains 0.05 to 0.12 each; the per-leg limit is removed.
>
> **Clean rings.** `cleanRings` counts only the rings of the chosen destination (at most `ringCount`); the last ring uses `LegSpec.lastRingRadius` when present.
>
> **§6 invariants.** Add: eased steering converges to the commanded rate within 1% after `5 × steerResponse`; a moving hazard is tested at its moved position; the autopilot is unharmed on 200 generated legs.
>
> **§7 feel.** The clock runs at `run.paceCruise × γ^run.paceCruiseGammaExp`, capped at `run.paceMax` (app only). Chase camera with weight: 0.18 s positional lag, banking up to 35°, field of view 70° to 95° with speed and boost, a kick on dodge; near-field streaks and motes; landmarks readable from far away; R10 sky and R11 nebulae mounted.

## 1. The experience

After leaving a system the camera swings from the top-down map to a chase view behind the saucer, and the sky becomes what the crew would really see at their speed: stars crowd toward the direction of travel, turn blue ahead and red behind (`05-relativity-spec.md`). A leg takes 35 to 60 seconds. The player:

1. **turns toward the destination** picked on the map, paying fuel for every degree (more at high speed);
2. **threads the mid-field**: skims hydrogen wisps for fuel, grabs drifting delivery pods, avoids dust and rogue bodies, and can dive through a rogue body's flyby ring for a small speed gain;
3. **flies the approach rings** in front of the destination; each ring passed improves the entry into the next system.

On top of that simple base sits a small set of **mastery moves inspired by car-football aerial play** (PG's request: inspire, not dominate). A beginner can ignore all of them and still arrive; a skilled pilot uses them to arrive rich:

* **Fuel works like boost pads.** Small wisps (+3) sit along the good lines; big blooms (+25) sit off them. Planning a path between pads is a skill of its own.
* **Dodge.** A free sideways dash in any direction with a short cooldown. It moves the ship without turning it, so it costs no fuel. Threading a ring, grazing a flyby or smashing debris resets the cooldown at once, so good pilots chain dodges instead of burning fuel.
* **Flow.** Fly clean (almost no steering, no hits) for a moment and the saucer enters flow: the trail turns white-gold, the pickup magnet widens and the trip costs 10% fewer snacks. Dodges do not break flow; heavy steering and hits do. A ring passed dead-centre drops you straight into flow.
* **Demolition.** Dodge into a piece of debris and you smash it for scrap instead of taking damage.
* **Target cam.** A toggle between looking where you are going and keeping the destination centred.

The leg is flown time-lapsed. Ship time and galaxy time for the leg are computed from its real length in light-years, so going faster really does shorten the trip for the crew, and that is what the snack supply measures.

## 2. Frame and start

* `+z` coreward, `+x` east (same as Transit `+x`), `+y` galactic north. The leg runs from `z = 0` to `z = leg.length`.
* Start at the origin with heading `n = (sin b, 0, cos b)`, `b` = previous exit bearing. The run logic clamps `|b|` to `balance.run.maxExitBearing` and charges a tow if it had to (`07-economy` §3).
* A destination reached by a map edge of bearing `bⱼ` sits at `x = length · tan(bⱼ)` (clamped to `±lateralSpreadCu`), `y` within `±(destYBase + destYTier · tier)` cu (40 cu on the first legs, up to 200 near the core), `z = length`. So leaving the last system on exactly an onward bearing arrives without any steering (the capture radius is larger than the height offset), but the approach rings sit on the true line to the destination, so a good entry needs the pilot to climb or dive: the third dimension is where the flying skill goes. The untouched path `x = z · tan(bⱼ), y = 0` is called the **level line**; the straight line from the origin to the destination is the **true line**.

## 3. One tick (`step`), in this exact order

If `outcome` is set, return.

1. Clear `events`. `tick += 1`, `t += DT`. Reduce `invuln` by `DT`.
2. **Steering.** Clamp `(yaw, pitch)` to the unit disc, magnitude `m`. If `m > 0` and `res.fuel > 0`: `right = normalize((0,1,0) × n)`, `up = n × right`, `ω = steerRate · stats.steerRateMul / (1 + steerMassK · w)`, `n ← normalize(n + (yaw · right + pitch · up) · ω · DT)`. Keep `n.z ≥ 0.2` (project back if needed). `res.fuel −= m · steerFuelPerSecond · stats.fuelUseMul · DT`; emit `fuelEmpty` when it reaches 0.
3. **Boost** edge with `res.boost ≥ 1`: `w += stats.boostDw` (clamp `maxW`), spend one, emit `boost`.
3a. **Dodge and flow.** Reduce `dodgeCooldown`, `dodgeTimer`, `ramTimer` by `DT` (floor 0).
   * Dodge edge (`dodge ∧ ¬dodgeWasDown`) with `dodgeCooldown = 0` and stick magnitude `m ≥ 0.3`: dash direction `d̂ = normalize(yaw · right + pitch · up)`, then its backward part is dropped (`d̂.z ← max(0, d̂.z)`, no rescaling, so a dash never moves the ship back along the leg), stored in `dodgeX/Y/Z`; `dodgeTimer = dodgeSeconds`; `dodgeCooldown = dodgeCooldown` (balance); `ramTimer = dodgeRamSeconds`; emit `dodge`.
   * While `dodgeTimer > 0`: `pos += d̂ · (dodgeDistance / dodgeSeconds) · DT`. The heading does not change and no fuel is used.
   * Flow: if `m ≤ flowSteerLimit` then `flowTimer += DT`; if `m ≥ flowBreakSteer` has held for more than `flowBreakGrace` seconds without a break (ticks during a dash never count, and a dash resets this count), or the ship took damage on the previous tick, then (emit `flowEnd {seconds}` if `flowActive`) `flowTimer = 0`. In between, the timer holds. `flowActive = flowTimer ≥ flowDelay`; emit `flowStart` when it becomes true; track `bestFlow`.
   * **Reset rule**: whenever a ring is passed, a flyby is granted or debris is smashed, set `dodgeCooldown = 0` and emit `dodgeReset`.
4. **Move.** `v = C_CU · (speedFloor + (1 − speedFloor) · tanh w)`; `pos += n · v · DT`. Remember the previous position for crossing tests.
5. **Clocks and hunger.** Path length this tick in light-years: `dLy = v · DT · leg.legLy / leg.length`. `shipYears += dLy / sinh w`; `galaxyYears += dLy / tanh w`. `r = (dLy / sinh w) / leg.tauStarYears · stats.hungerMul` (times `flowHungerMul` while `flowActive`); `res.snacks −= r`; `rationsUsed += r`. Emit `snacksLow` when crossing the low threshold. If `res.snacks ≤ 0`: outcome `starved`, emit `death`.
6. **Hazards** (`d` = distance from the ship to the hazard centre):
   * `dust`: inside (`d < radius`): heat input `heatRate · √(cosh w) · stats.dustMul`.
   * `darkCloud`: inside: `w ← max(minW, w − dragK · DT)`.
   * `rogue`: contact (`d ≤ radius + SHIP_RADIUS_CU`): unless invulnerable or a bumper is spent, `res.hull −= damage` (cause `rogue`); `w ← max(minW, w · (1 − crashWLoss))`; push the ship out along the contact normal; `invuln = invulnSeconds`. **Flyby**: on the tick the ship crosses the plane `z = hazard.z`, with lateral distance `ρ` from the body's `(x, y)`: if `radius + SHIP_RADIUS_CU < ρ ≤ flybyRadius` and not yet granted: `c = 1 − (ρ − radius)/(flybyRadius − radius)`, `w += flybyDw · (0.4 + 0.6c)` (clamp), set the hazard flag, emit `flyby`. Closer is better and riskier.
   * `debris`: contact: as rogue without the push, half the speed loss, and the debris is consumed (flag). **Demolition**: if `ramTimer > 0` at contact, there is no damage and no speed loss; add `demolishScrap` scrap, `demolished += 1`, emit `demolish`, apply the reset rule.
   * Heat: `heat += input · DT`; with no input, cool by `heatCoolPerSecond · DT`. At `heat ≥ 1`: `res.hull −= 1` (cause `dust`), `heat = 0.5`.
7. **Pickups**: within `stats.pickupRadius · pickupRadiusScale + SHIP_RADIUS_CU` (radius times `flowPickupMul` while `flowActive`): collect as in Transit, emit `pickup`.
8. **Approach rings**: for every pending ring whose plane `z = ring.z` was crossed this tick: passed if the lateral distance `ρ` at the crossing `≤ leg.ringRadius`, else missed (emit `ringMiss`). A pass is **clean** when `ρ ≤ cleanRingFraction · ringRadius`: add `cleanRingFuel` fuel, `cleanRings += 1`, and set `flowTimer = max(flowTimer, flowDelay)`; otherwise add `ringFuel`. Emit `ringPass {clean}` and apply the reset rule. Rings of every destination are tracked, so changing your mind late is allowed.
9. **Arrival** when `pos.z ≥ leg.length`: for each destination compute lateral miss `mⱼ`; choose the smallest `mⱼ / captureRadiusⱼ`. `arrivedNode`, `missDistance = mⱼ`. If `mⱼ ≤ captureRadiusⱼ`: `towed = false`, `entryQuality = ringsPassedⱼ / ringCount`. Otherwise `towed = true`, `entryQuality = 0`, and charge `min(balance.hunger.towRations, balance.hunger.missRationsPerRadius · (mⱼ/captureRadiusⱼ − 1)) · stats.hungerMul` rations. Outcome `arrived`, emit `arrive`. You always arrive somewhere; missing costs time, never the run.
10. If `res.hull ≤ 0` and no outcome: `destroyed`, emit `death`.

## 4. What entry quality buys (applied by the run logic)

* `entryQuality ≥ 0.6`: the player chooses the entry lane (port, centre, starboard) on a short pre-entry card that shows the full system map. Below that the player gets the system's **default lane** and the card shows silhouettes only. The default lane is the first certified pass-through lane (`certificate.passThroughLanes[0]`), so a poor approach is never thrown at a star; when no certificate exists yet it is the centre lane. The home system is the one exception: it always uses its scripted centre lane, and its certificate is computed from that lane. The certificate's ace and simple lines are computed from the default lane.
* Each ring passed returns fuel inside the Cruise sim (§3 step 8), more for a clean pass, so a good approach pays for its steering.

## 5. Leg layout rules (for the leg generator, item G3)

* Zones by `z / length`: 0–0.15 departure (empty apart from scenery), 0.15–0.70 mid-field, 0.70–1.0 approach.
* Rings: `ringCount` rings per destination at `z/length = 0.72, 0.79, 0.86, 0.92, 0.97`, centred on the straight line from the origin to the destination, each displaced sideways by up to `0.8 · ringRadius · tier` along a smooth S-curve so they need gentle steering.
* **Clean line guarantee**: for every destination, both the true line and the level line (§2) have no damaging hazard within 40 cu (tier ≤ 0.5); above that tier the true line may need at most one dodge of ≤ 60 cu, and the level line stays clear. A zero-skill pilot who leaves on the right bearing arrives unharmed. `validateLeg` checks both lines.
* Rogue bodies have radius 30 to `rogueMaxRadius` (120 cu) and cost at most 2 hull per contact episode.
* Mid-field density by tier and region: 6–14 hazards, 0–2 rogue bodies with flyby rings placed 80–200 cu off a clean line so the dive is a choice; flyby gains are 0.03–0.10 rapidity each and at most 0.12 per leg.
* **Pads**: fuel comes as small wisps (`padWispFuel`, +2) in chains of 4–7 spaced about 120 cu apart, and 2–3 big blooms (`padBloomFuel`, +15) per leg. One chain lies along each destination's true line in the mid-field (so it needs a little climbing or diving to collect in full), and one or two more link the lines so that changing destination is rewarded. Blooms sit 150–350 cu off the lines, often behind a hazard or beside a flyby, at about one dodge or one short turn away. A few snack pods (+0.15 rations) and scrap sit one dodge (60–80 cu) off a pad chain. Debris clusters of 3–5 pieces are spaced one dodge apart so a chain of demolitions is possible. Budget per leg: about 70 fuel on offer in total; the level line collects none, a pilot who follows one true line about 10, a good route 30 to 40. The balance item tunes the two amounts.
* Scenery (`backdrop.nebulae`): 3–7 nebulae per leg placed off-axis by at least their radius × 1.2 unless they are also hazards; kinds and palettes by region (emission in arms, dark clouds in the Scutum and Norma legs, remnants near the bulge).
* Galactic-centre legs (CMZ, nuclear cluster): `starDensity` → 1, more debris, shorter physical length.

## 6. Invariants (required tests in C1)

1. `|n| = 1` to 1e-12 and `n.z ≥ 0.2` always.
2. Zero input on a matching bearing arrives not towed and with no damage on generated-fixture legs, with `missDistance ≤ |y_dest| + 1 cu` (so under 1 cu when the destination is level).
3. `shipYears = legLy / sinh w` and `galaxyYears = legLy / tanh w` to 1e-6 relative for a straight, constant-`w` leg.
4. Rations used on that leg at par rapidity equal `legLy / sinh(w) / tauStarYears` to 1e-6.
5. Each hazard kind hits exactly once in a hand-built fixture and misses by one ship radius in its twin.
6. Ring crossing uses the interpolated position at the plane, not the end-of-tick position.
7. Flyby gain is granted once, scales with closeness, and never when contact occurred.
8. Fuel never goes negative; with zero fuel the heading cannot change.
9. Determinism hash test, `clone`/`copyInto` test, and ≥ 300,000 ticks/s with 40 hazards and 40 pickups.
10. Dodge: covers exactly `dodgeDistance` sideways in `dodgeSeconds` (less when its backward part was dropped), leaves the heading and fuel unchanged, obeys the cooldown, and is ignored below stick magnitude 0.3. The reset rule fires on ring pass, flyby and demolition. Demolition only inside the ram window.
11. Flow: starts after `flowDelay` of clean flying, holds between the two steer thresholds, ends on heavy steering held longer than `flowBreakGrace` or on damage, (`flowEnd.seconds` and `bestFlow` count from the moment flow became active, not the build-up), is entered at once by a clean ring, is not broken by a dodge, and scales rations and pickup radius while active.

## 7. Feel notes for the view and the app (C2, X1)

* Chase camera 14 cu behind and 5 cu above the saucer, looking along a smoothed heading, FOV 70° widening to 82° with β. The saucer banks with yaw. No free look in v1.
* **Players steer by the navigation layer** (true positions, unaberrated, reserved colours; `05-relativity-spec` §4), while the sky and large bodies show the physically honest view. Every object that can help or hurt has a marker on that layer.
* The chosen destination has a bright reticle and a guide line; other destinations have dim reticles. Rings glow in the anchor cyan and chime in rising pitch as a streak builds.
* A small rest-frame navigation inset (top-down, 160 px) shows the leg without aberration: ship, destinations, hazards. It reassures players when the relativistic view gets strange.
* Controls: mouse position relative to screen centre or WASD/arrows or left stick = yaw and pitch (invert-Y option); Space or A button = boost; **Shift, right mouse or B/RB = dodge** in the held direction; **C or Y = target cam toggle**. Touch: drag anywhere, double-tap a side to dodge.
* Dodge feel: the saucer does a quick barrel flip in the dash direction with a short FOV punch and a ring of light; the cooldown shows as a small arc under the ship that snaps full with a chime on a reset. Flow feel: trail turns white-gold, a soft wind-rush layer fades in, and rings and pads chain into rising notes.
* Target cam: the camera keeps the chosen destination on the vertical centre line while the saucer moves on screen (aberration still follows the velocity). Default is velocity cam.
