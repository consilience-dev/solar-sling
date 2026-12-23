# 04 · Cruise spec (the 3D flight between systems)

Status: **settled** (v1.0). Types: `src/contracts/cruise.ts`. Numbers named `balance.*` come from `BalanceConfig.cruise` unless stated.

## 1. The experience

After leaving a system the camera swings from the top-down map to a chase view behind the saucer, and the sky becomes what the crew would really see at their speed: stars crowd toward the direction of travel, turn blue ahead and red behind (`05-relativity-spec.md`). A leg takes 35 to 60 seconds. The player:

1. **turns toward the destination** picked on the map, paying fuel for every degree (more at high speed);
2. **threads the mid-field**: skims hydrogen wisps for fuel, grabs drifting delivery pods, avoids dust and rogue bodies, and can dive through a rogue body's flyby ring for a small speed gain;
3. **flies the approach rings** in front of the destination; each ring passed improves the entry into the next system.

The leg is flown time-lapsed. Ship time and galaxy time for the leg are computed from its real length in light-years, so going faster really does shorten the trip for the crew, and that is what the snack supply measures.

## 2. Frame and start

* `+z` coreward, `+x` east (same as Transit `+x`), `+y` galactic north. The leg runs from `z = 0` to `z = leg.length`.
* Start at the origin with heading `n = (sin b, 0, cos b)`, `b` = previous exit bearing. The run logic clamps `|b|` to `balance.run.maxExitBearing` and charges a tow if it had to (`07-economy` §3).
* A destination reached by a map edge of bearing `bⱼ` sits at `x = length · tan(bⱼ)` (clamped to `±lateralSpreadCu`), `y` within ±200 cu, `z = length`. So leaving the last system on exactly an onward bearing needs no steering at all.

## 3. One tick (`step`), in this exact order

If `outcome` is set, return.

1. Clear `events`. `tick += 1`, `t += DT`. Reduce `invuln` by `DT`.
2. **Steering.** Clamp `(yaw, pitch)` to the unit disc, magnitude `m`. If `m > 0` and `res.fuel > 0`: `right = normalize((0,1,0) × n)`, `up = n × right`, `ω = steerRate · stats.steerRateMul / (1 + steerMassK · w)`, `n ← normalize(n + (yaw · right + pitch · up) · ω · DT)`. Keep `n.z ≥ 0.2` (project back if needed). `res.fuel −= m · steerFuelPerSecond · stats.fuelUseMul · DT`; emit `fuelEmpty` when it reaches 0.
3. **Boost** edge with `res.boost ≥ 1`: `w += stats.boostDw` (clamp `maxW`), spend one, emit `boost`.
4. **Move.** `v = C_CU · (speedFloor + (1 − speedFloor) · tanh w)`; `pos += n · v · DT`. Remember the previous position for crossing tests.
5. **Clocks and hunger.** Path length this tick in light-years: `dLy = v · DT · leg.legLy / leg.length`. `shipYears += dLy / sinh w`; `galaxyYears += dLy / tanh w`. `r = (dLy / sinh w) / leg.tauStarYears · stats.hungerMul`; `res.snacks −= r`; `rationsUsed += r`. Emit `snacksLow` when crossing the low threshold. If `res.snacks ≤ 0`: outcome `starved`, emit `death`.
6. **Hazards** (`d` = distance from the ship to the hazard centre):
   * `dust`: inside (`d < radius`): heat input `heatRate · √(cosh w) · stats.dustMul`.
   * `darkCloud`: inside: `w ← max(minW, w − dragK · DT)`.
   * `rogue`: contact (`d ≤ radius + SHIP_RADIUS_CU`): unless invulnerable or a bumper is spent, `res.hull −= damage` (cause `rogue`); `w ← max(minW, w · (1 − crashWLoss))`; push the ship out along the contact normal; `invuln = invulnSeconds`. **Flyby**: on the tick the ship crosses the plane `z = hazard.z`, with lateral distance `ρ` from the body's `(x, y)`: if `radius + SHIP_RADIUS_CU < ρ ≤ flybyRadius` and not yet granted: `c = 1 − (ρ − radius)/(flybyRadius − radius)`, `w += flybyDw · (0.4 + 0.6c)` (clamp), set the hazard flag, emit `flyby`. Closer is better and riskier.
   * `debris`: contact: as rogue without the push, half the speed loss, and the debris is consumed (flag).
   * Heat: `heat += input · DT`; with no input, cool by `heatCoolPerSecond · DT`. At `heat ≥ 1`: `res.hull −= 1` (cause `dust`), `heat = 0.5`.
7. **Pickups**: within `stats.pickupRadius · pickupRadiusScale + SHIP_RADIUS_CU`: collect as in Transit, emit `pickup`.
8. **Approach rings**: for every pending ring whose plane `z = ring.z` was crossed this tick: passed if the lateral distance at the crossing `≤ leg.ringRadius` (emit `ringPass`), else missed (emit `ringMiss`). Rings of every destination are tracked, so changing your mind late is allowed.
9. **Arrival** when `pos.z ≥ leg.length`: for each destination compute lateral miss `mⱼ`; choose the smallest `mⱼ / captureRadiusⱼ`. `arrivedNode`, `missDistance = mⱼ`. If `mⱼ ≤ captureRadiusⱼ`: `towed = false`, `entryQuality = ringsPassedⱼ / ringCount`. Otherwise `towed = true`, `entryQuality = 0`, and charge `min(balance.hunger.towRations, balance.hunger.missRationsPerRadius · (mⱼ/captureRadiusⱼ − 1)) · stats.hungerMul` rations. Outcome `arrived`, emit `arrive`. You always arrive somewhere; missing costs time, never the run.
10. If `res.hull ≤ 0` and no outcome: `destroyed`, emit `death`.

## 4. What entry quality buys (applied by the run logic)

* `entryQuality ≥ 0.6`: the player chooses the entry lane (port, centre, starboard) on a short pre-entry card that shows the full system map. Below that the lane is centre and the card shows silhouettes only.
* Each ring passed also returns 1 fuel (the beacons top you up), so a clean approach roughly pays for its steering.

## 5. Leg layout rules (for the leg generator, item G3)

* Zones by `z / length`: 0–0.15 departure (empty apart from scenery), 0.15–0.70 mid-field, 0.70–1.0 approach.
* Rings: `ringCount` rings per destination at `z/length = 0.72, 0.79, 0.86, 0.92, 0.97`, centred on the straight line from `(0.35 · xⱼ, 0.35 · yⱼ, 0.70 · length)`… that is, on the line from the origin to the destination, each displaced sideways by up to `0.8 · ringRadius · tier` in a smooth S so they need gentle steering.
* **Clean line guarantee**: for every destination the straight line from the origin to it has no damaging hazard within 40 cu (tier ≤ 0.5) and needs at most one dodge of ≤ 60 cu otherwise. A zero-skill pilot who leaves on the right bearing arrives unharmed.
* Mid-field density by tier and region: 6–14 hazards, 8–16 pickups (mostly fuel wisps, a few snack pods, rare scrap), 0–2 rogue bodies with flyby rings placed 80–200 cu off a clean line so the dive is a choice.
* Scenery (`backdrop.nebulae`): 3–7 nebulae per leg placed off-axis by at least their radius × 1.2 unless they are also hazards; kinds and palettes by region (emission in arms, dark clouds in the Scutum and Norma legs, remnants near the bulge).
* Galactic-centre legs (CMZ, nuclear cluster): `starDensity` → 1, more debris, shorter physical length.

## 6. Invariants (required tests in C1)

1. `|n| = 1` to 1e-12 and `n.z ≥ 0.2` always.
2. Zero input on a matching bearing arrives with `missDistance < 1 cu`, not towed, no damage, on generated-fixture legs.
3. `shipYears = legLy / sinh w` and `galaxyYears = legLy / tanh w` to 1e-6 relative for a straight, constant-`w` leg.
4. Rations used on that leg at par rapidity equal `legLy / sinh(w) / tauStarYears` to 1e-6.
5. Each hazard kind hits exactly once in a hand-built fixture and misses by one ship radius in its twin.
6. Ring crossing uses the interpolated position at the plane, not the end-of-tick position.
7. Flyby gain is granted once, scales with closeness, and never when contact occurred.
8. Fuel never goes negative; with zero fuel the heading cannot change.
9. Determinism hash test, `clone`/`copyInto` test, and ≥ 300,000 ticks/s with 40 hazards and 40 pickups.

## 7. Feel notes for the view and the app (C2, X1)

* Chase camera 14 cu behind and 5 cu above the saucer, looking along a smoothed heading, FOV 70° widening to 82° with β. The saucer banks with yaw. No free look in v1.
* The chosen destination has a bright reticle and a guide line; other destinations have dim reticles. Rings glow in the anchor cyan and chime in rising pitch as a streak builds.
* A small rest-frame navigation inset (top-down, 160 px) shows the leg without aberration: ship, destinations, hazards. It reassures players when the relativistic view gets strange.
* Controls: mouse position relative to screen centre or WASD/arrows or left stick = yaw and pitch (invert-Y option), Space or A button = boost. Touch: drag anywhere.
