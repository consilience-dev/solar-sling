# 03 · Transit spec (the 2D slingshot stage)

Status: **settled** (v1.0). Types: `src/contracts/system.ts`, `transit.ts`, `events.ts`, `balance.ts`. Maths: `05-relativity-spec.md` §2–§3. All numbers named `balance.*` come from `BalanceConfig`; `stats.*` from `ShipStats`.

> ## Playtest 1 amendments (v1.5, contracts v7, 23 Dec 06:40 UTC)
> PG's first playtest asked for a faster, more intense slingshot that spins up, and for collecting to be a mini-game. These rules **replace** the older text where they differ. Summary for all owners: `items/FB1-playtest-1-rework.md`.
>
> **§4 order.** Unchanged, with these additions inside the tether step and the pickup step.
>
> **§6.2 engage.** The anchor search **skips a body whose sweep is used up** and takes the next body in range. On a fresh engage (a different body from `sweepBody`): `visitMinR = tRadius`. On a re-grab of the same body: keep `tSweep` and `visitMinR`. On every engage: `windUp = 0`.
>
> **§6.3 while tethered, after spin coupling and decay, each tick:**
> 1. *Reel.* `rate = (transit.reelAuto + transit.reelK · clamp(input.reel ?? 0, −1, 1)) · stats.reelMul` (may be negative: line is let out). `rNew = clamp(tRadius · (1 − rate · DT), anchor.minRadius, ringRadius · stats.anchorRingMul)`.
> 2. *Wind-up.* If `rNew < visitMinR`: `gain = transit.windK · stats.windMul · ln(min(tRadius, visitMinR) / rNew)`; `tWRel += gain`; if that passes `run.maxW`, clamp it and call the cut-off part `clipped`; `windUp += gain` (the whole gain, clipped part included, so a kept share of it still counts for the medal at release); `visitMinR = rNew`.
> 3. `tRadius = rNew`. Letting line out never removes speed.
> 4. **§11 docking.** While tethered to the dock body there is no reel and no wind-up: the radius stays where it was grabbed (G7's finding: a hands-off docking grab would wind past the docking speed limit during the hold). Angular speed `ω = C_SU · tanh(tWRel) / tRadius`.
>
> A hold from the ring with no reel input reaches the minimum radius in about 3 to 4 s, about when the sweep limit is reached. Holding longer always adds speed until the minimum radius; the price is a faster spin (a harder release) and, near stars, heat.
>
> **§6.4 release (wind-up is paid by release quality).** (a) Grade the release exactly as written below but on the *un-wound* swing, that is with body-frame rapidity `tWRel − windUp`; this gives `quality`. (b) `kept = windUp · transit.windKeep[quality]` (`[perfect, good, ok, bad]` = `[1, 0.6, 0.3, 0]`); a **forced** release at the sweep limit keeps nothing and also stuns for `0.3 s`. (c) Compute the exit velocity with body-frame rapidity `tWRel − windUp + kept`. The event's `dw` is the real change. So a long hold is a bet: the spin gets faster, the release gets harder, and a botched or late release throws the stored speed away.
>
> **Medal measure.** `g = max(0, wLabBeforeClamp − tWIn) + (wind-up cut off by the clamp during this hold × the same keep share)`, where `tWIn` is the lab rapidity at this engage. `bodyBest[b] = max(bodyBest[b], g)` for the released body `b`, and `dwEarned = Σ bodyBest`. So each body counts once, by its best swing: swinging back and forth between two bodies cannot farm a medal, and a system has a ceiling.
>
> **§10 pickups.** Combo: a pickup collected while `comboTimer > 0` extends the chain (`combo += 1`), otherwise `combo = 1`; `comboTimer = transit.comboWindow`; amount × `min(transit.comboMax, 1 + transit.comboStep · (combo − 1))`; the `pickup` event carries `combo`; `TransitResult.bestCombo` is the longest chain. The timer counts down in sim time; at zero `combo = 0`. Scoop bands: while tethered inside a band the rate is × `(1 + ω / transit.scoopSpinRef)`.
>
> **§12 hunger.** `hunger.starveMode`: `'off'` no ration drain and no starving (the default on every difficulty); `'hull'` at zero snacks lose one hull and set `snacks = hunger.starveRefill`; `'death'` as written below.
>
> **§14 new required tests.** Wind-up equals `windK · ln(r0 / r)` to 1e-9; re-grabbing or letting out and reeling in again never winds twice; the hash covers `visitMinR, windUp, combo, comboTimer, dwEarned, bodyBest`; `dwEarned` never decreases and equals `Σ bodyBest`; alternating between two bodies for 200 swings raises `dwEarned` no further after each body's best swing; a forced release keeps no wind-up.
>
> **§15 feel.** The clock runs at `run.paceTransit × γ^run.paceGammaExp` sim-seconds per real second, capped at `run.paceMax` (app only). Reel input: W/S or up/down, wheel, right stick Y, vertical drag on touch. The view shows spin as power (shortening bright beam, wrap trail, speed lines, push-in), `windUp` beside the release gain, combo pops, and a medal bar from `dwEarned` against `medals.* × dwPar × (SystemSpec.boostFactor ?? 1)`.

## 1. The experience

The saucer crosses a star system on its orbital plane, seen from above. The player has **one main button**: hold to throw a gravity anchor at the nearest body in range and swing around it on a circle; let go to fly off along the tangent. Leaving a body *in the direction it is moving* adds its speed to yours; leaving against its motion takes speed away. Everything else (a little steering that costs fuel, a few boost charges) is seasoning. A stage lasts 30 to 90 seconds and offers three to eight worthwhile swings. Crashing costs hull and speed; a black hole's horizon ends the run.

The view is the system's rest-frame map: bodies move at their orbital speeds, the ship moves at `β·C_SU` and can never exceed `C_SU`, the on-screen speed of light. Because β saturates, stages get faster as the run goes on but level off at a speed a human can still play.

## 2. Frame, entry, exit

* Origin = barycentre. `+y` = coreward. Stage is the disc `|pos| < spec.radius`.
* Entry through lane `L`: `x = lane.offset`, `y = −√(R² − x²) + 2`, velocity straight `+y` with rapidity `entry.w`. Bearing 0.
* The stage ends when the free-flying ship reaches `|pos| ≥ R` (outcome `exited`, `exitBearing` = direction of travel), docks (`docked`), loses its last hull pip (`destroyed`), runs out of snacks (`starved`) or crosses a horizon (`swallowed`).
* `spec.exitBearings` mark where onward routes lie on the rim. They do not constrain the exit; the Cruise charges fuel for whatever turn is needed afterwards (`04-cruise-spec.md` §2).

## 3. Bodies on rails

Body state is a pure function of `(spec, body, t)`:

* Mean anomaly `M = meanAnomaly0 + 2π t / period`. Solve `E − e sin E = M` with exactly 6 Newton iterations from `E₀ = M + e sin M`. True anomaly `ν = 2 atan2(√(1+e) sin(E/2), √(1−e) cos(E/2))`. For `e = 0`, `ν = M`.
* `r = a (1 − e²) / (1 + e cos ν)`, direction angle `θ = argPeri + dir · ν`. Position relative to the parent: `r (cos θ, sin θ)`.
* Relative velocity in su/s: `k = 2π a / (period √(1 − e²))`, radial `k e sin ν`, transverse `dir · k (1 + e cos ν)`; vector = radial · `(cos θ, sin θ)` + transverse · `(−sin θ, cos θ)`.
* Absolute position and velocity add the parent's (Galilean sum down the hierarchy). Velocity in β units = su/s ÷ `C_SU`, magnitude clamped to 0.9.
* `orbit = null`: the body sits at its parent's position with its parent's velocity (or at the origin, at rest).
* Pulsation: `radius(t) = radius · (1 + amplitude · sin(2π t / period + phase0))`. The same factor scales that body's anchor `minRadius` and heat zone inner edge.

## 4. One tick (`step`), in this exact order

`DT = 1/120 s`. If `outcome` is set, return.

1. Clear `events`. `tick += 1`, `t += DT`. Reduce `cooldown`, `invuln`, `stun` by `DT` (floor 0).
2. Input edges: `pressed = anchor ∧ ¬anchorWasDown`. If `¬anchor`: `anchorArmed = false`.
3. **If Free:**
   1. Engage attempt (§6.2) when `stun = 0 ∧ cooldown = 0 ∧ (pressed ∨ (anchor ∧ anchorArmed))`. If `pressed` and no engagement happens this tick for any reason (cooldown, stun, or nothing in range): `anchorArmed = true`, so a held press is remembered. If engaged: a boost edge on this same tick fires at once as a tethered boost (§7); then skip to step 5.
   2. Boost edge with `res.boost ≥ 1`: §7.
   3. Fields: sum acceleration `a` (§5.1).
   4. Steering (§5.2).
   5. `p += a · DT`; clamp `|p|` to `[sinh(balance.run.minW), sinh(balance.run.maxW)]`.
   6. `β = p / √(1 + |p|²)`; `pos += C_SU · β · DT`. Update `w = asinh|p|`, `bearing = atan2(p.x, p.y)`.
4. **If Tethered:**
   1. Release (§6.4) when `¬anchor`, or forced when `tSweep ≥ stats.maxTetherAngle` (also emit `tetherOverheat`) or `stun > 0`. After a release the ship does not move this tick, but a boost edge on this same tick fires at once as a free boost (§7): letting go and boosting together is one move.
   2. Otherwise advance the tether (§6.3) and handle a boost edge (§7).
5. Collisions with bodies (§8.1), then hazards (§9), then heat (§8.2). **If `res.hull ≤ 0` now: outcome `destroyed`, emit `death {cause:'hull'}`, and go to step 9** (destruction wins over docking and over leaving on the same tick, so no ship ever carries 0 hull out of a system). Then pickups and scoop (§10), docking (§11).
6. Clocks and hunger (§12). If `res.snacks ≤ 0`: outcome `starved`, emit `death {cause:'starved'}`.
7. If Free and `|pos| ≥ R`: outcome `exited`, emit `exit`.
8. (Moved into step 5 in v1.2.)
9. `anchorWasDown = anchor`, `boostWasDown = boost`.

## 5. Free flight

### 5.1 Fields (acceleration in proper-velocity units per second)

For each `FieldSpec`, with `r⃗ = pos − bodyPos`, `d = |r⃗|`, `r̂ = r⃗/d`, `ψ = atan2(r⃗.y, r⃗.x)`:

| kind | contribution |
|---|---|
| `gravity` | `−mu · r̂ / (d² + soft²)` if `d ≤ maxRadius` |
| `wind` | `+strength · (1 − d/radius) · r̂` if `d < radius` |
| `drag` | applied multiplicatively after the sum: `p ← p · (1 − k · DT)` if `inner ≤ d ≤ outer` |
| `gwave` | `amplitude · cos(2(ψ − omega·t) + 2π d / wavelength) · r̂` if `d ≤ radius` |

### 5.2 Steering

If `steer ≠ 0`, `stun = 0` and `res.fuel > 0`: rotate `p` by angle `−steer · ω · DT` (positive steer turns clockwise, i.e. toward `+x` when flying `+y`), with `ω = balance.transit.steerRate · stats.steerRateMul / (1 + balance.transit.steerMassK · w)`. Fuel: `res.fuel −= |steer| · balance.transit.steerFuelPerSecond · stats.fuelUseMul · DT`. Emit `fuelEmpty` on the tick fuel reaches 0. Steering never changes speed. Faster ships turn more slowly and so pay more fuel per degree: momentum is real.

## 6. The tether

### 6.1 Eligibility

A body is eligible when it has an `anchor` and `anchor.minRadius · pulse ≤ d ≤ anchor.ringRadius · stats.anchorRingMul`. Among eligible bodies choose the smallest `d / (ringRadius · anchorRingMul)`; ties go to the lower id.

Two ways to engage, both important for feel:

* **Tap-in**: press while inside a ring. Engages immediately at the current distance. Skilled players press at closest approach for a tight, fast swing.
* **Pre-hold**: hold the button before reaching a ring. Engages automatically on crossing the ring edge at the widest, slowest radius. This is the beginner's safe default.

### 6.2 Engage

With body state `(b, u)` at time `t`: `β_ship = p/√(1+|p|²)`, `β_rel = subVel(u, β_ship)`.

* `tDir = sign(r⃗ × β_rel)` (z component; `+1` if `|cross| < 1e-9 · d`).
* `tWRel = clamp(atanh|β_rel|, 0.02, maxW)`. All relative speed becomes tangential, exactly as in One More Line.
* `tRadius = d`, `tAngle = atan2(r⃗.y, r⃗.x)`, `tSweep = (id = sweepBody) ? tSweep : 0`, `sweepBody = −1`, `tWIn = w`, `tBody = id`, `mode = Tethered`, `tethers += 1`, `anchorArmed = false`. Emit `tetherEngage`.

**The sweep limit is per visit, not per grab.** After a release `tSweep` keeps its value and `sweepBody` remembers the body. Each Free tick, if `sweepBody ≥ 0` and the ship is farther from that body than its anchor ring (ring radius × `stats.anchorRingMul`), `sweepBody = −1`. Grabbing the same body again before leaving its ring continues the old sweep count, so letting go and grabbing again cannot extend a swing or farm a spin zone. An engage attempt on `sweepBody` with `tSweep ≥ stats.maxTetherAngle − 0.05` fails as if nothing were in range. (Found by the solver's builder.)

### 6.3 Advance

1. Spin coupling (body has `spin`, `tRadius < zoneRadius`): `tWRel += spin.sense · tDir · spin.rate · f · DT`, `f = (zoneRadius − tRadius)/(zoneRadius − minRadius)` clamped 0..1. Clamp `tWRel` to `[0.02, maxW]`. Swinging with the spin gains speed; against it sheds speed (this is how the finale brakes).
2. Decay (body has `decay`, `tRadius < iscoRadius`): `tRadius −= decay.rate · g · DT`, `g = (iscoRadius − tRadius)/(iscoRadius − minRadius)` clamped 0..1. Nothing stops the shrink: holding on too long near a black hole ends at the horizon (collision check).
3. `ω = C_SU · tanh(tWRel) / tRadius`; `tAngle += tDir · ω · DT`; `tSweep += ω · DT`.
4. `pos = b(t) + tRadius · (cos tAngle, sin tAngle)`.
5. Refresh the virtual release state so HUD and bots can read it: `β = addVel(u, tanh(tWRel) · t̂)`, `t̂ = tDir · (−sin tAngle, cos tAngle)`; set `p`, `w`, `bearing` from it.

Position uses a plain circle around the moving body (Galilean), velocity bookkeeping is exactly relativistic. The mismatch is far below what a player can see and keeps circles perfectly round.

### 6.4 Release

Set `p`, `w` (clamped to `maxW`), `bearing` from the virtual release state. `dw = w − tWIn`. `bestSling = max(bestSling, dw)`; if `dw > 0`, `dwGained += dw`. `cooldown = balance.transit.tetherCooldown`; `sweepBody = tBody`; `mode = Free`.

Quality: `wBest = tWRel + atanh|u|` (clamped). `f = (w − tWIn)/(wBest − tWIn)` when `wBest > tWIn + 1e-6`, otherwise 1 if `dw ≥ 0` else 0. `perfect` if `f ≥ qualityPerfect`, `good` if `≥ qualityGood`, `ok` if `≥ qualityOk`, else `bad`; any `dw < 0` is `bad`. Emit `tetherRelease {dw, w, bearing, forced, quality}`.

### 6.5 Why a swing gains speed (for tests, tutorial and UI)

Exactly the formula in `05-relativity-spec.md` §3 with `α_out` = angle between the release tangent and `u`. Consequences that shape every level:

* A body at rest (a lone star at the barycentre) gives **no** speed, only a free change of direction.
* Arrive across or against a body's motion and leave along it. On a counter-clockwise system, bodies east of the star move coreward (good to leave from), bodies west of it move rimward (good to meet head-on and leave sideways).
* The best single swing is head-on in, along out: `+2φ`. A typical good swing gains about `φ`.
* Inner planets orbit faster (Kepler), so the big gains sit close to the star's heat.

`releasePreview` returns `w`, `dw`, `bearing` of releasing now and `wBest`, `bearingBest` (the bearing of `u`).

## 7. Boost charges

On a boost edge with `res.boost ≥ 1`: `res.boost −= 1`.
* Free: add `stats.boostDw` to the rapidity, direction unchanged.
* Tethered: `tWRel += stats.boostDw · M`, `M = min(stats.oberthCap, 1 + balance.transit.oberthK · c)`, `c = (ring − tRadius)/(ring − minRadius)` clamped 0..1 with `ring = ringRadius · anchorRingMul`. Firing deep in the well is worth up to double (the Oberth effect).
Emit `boost {dw, oberth: M}` (`M = 1` when free).

## 8. Damage

### 8.1 Collisions

For every body with `collide ≠ 'none'`: contact when `d ≤ radius(t) + SHIP_RADIUS_SU`.

* `horizon`: outcome `swallowed`, emit `death {cause:'horizon'}`. Invulnerability does not help.
* `bounce` / `burn`: if tethered, force a release first (emit `tetherRelease` with `forced: true`). Reflect relative to the body's **surface**: the surface velocity is `u_s = addVel(u, (max(0, Ṙ(t))/C_SU) · n̂)` with `n̂ = r̂` and `Ṙ` the rate of change of a pulsating radius (0 otherwise; only a swelling surface counts, a shrinking one is treated as still). `v = subVel(u_s, β_ship)`; if `v·n̂ < 0`, `v ← v − 2(v·n̂)n̂`; `β_ship = addVel(u_s, v)`. (Without the surface term a swelling star hits a grazing ship again every tick.) Then `w ← max(minW, w · (1 − balance.transit.crashWLoss))` (direction kept) and `pos = b + n̂ · (radius + SHIP_RADIUS_SU + 0.05)`. Emit `collision`.
  If `invuln = 0`: if `bumpersLeft > 0` spend one and emit `bumper`; otherwise `res.hull −= body.damage`, `damageTaken += body.damage`, emit `damage` (cause `star` for star, brownDwarf, whiteDwarf, neutronStar; `planet` for planet, moon; `asteroid` for asteroid). `burn` also sets `heat = max(heat, 0.8)`. Then `invuln = balance.transit.invulnSeconds`.

### 8.2 Heat

Each tick, sum heat input: for each body with a `heat` zone and `d < zone.radius`: `zone.rate · clamp((zone.radius − d)/(zone.radius − radius(t)), 0, 1)`; plus jets and shells (§9). `heat += input · stats.heatMul · DT`. With no input this tick: `heat = max(0, heat − balance.transit.heatCoolPerSecond · DT)`. Emit `heatWarning` when crossing 0.5 and 0.8 upward. At `heat ≥ 1`: `res.hull −= 1` (cause `heat`), `heat = 0.5`, `invuln = max(invuln, 0.5)`.

## 9. Hazards

`ψ` = polar angle of the ship around the hazard's body, `d` = distance.

* **beam**: beam `i` points at `phase0 + angVel · t + i · 2π/count`. Hit when `innerRadius ≤ d ≤ length` and `|wrapPi(ψ − angle_i)| ≤ halfWidth + SHIP_RADIUS_SU/d`. If `invuln = 0`: hull damage (cause `beam`), `stun = stunSeconds` (which forces a tether release next tick and blocks anchor and steering), `invuln = invulnSeconds`, emit `stun`.
* **flare**: for each event emit `flareWarn` on the tick `t` crosses `t0 − warn`. Front radius `rf = radius(t) + speed · (t − t0)` for `t ≥ t0` while `rf ≤ range`. Hit when `|d − rf| ≤ thickness/2 + SHIP_RADIUS_SU` and `|wrapPi(ψ − angle)| ≤ halfWidth`. One hit per event; damage as for beams without the stun (cause `flare`).
* **belt**: rock angle `angle0 + dir · angVelRef · (rRef/r)^1.5 · t`. Contact with a live rock at `≤ rock.radius + SHIP_RADIUS_SU`: the rock is destroyed (`rockGone`), `w ← max(minW, w · (1 − crashWLoss/2))`, hull damage unless invulnerable or a bumper is spent (cause `asteroid`), `invuln` set. No reflection: the saucer ploughs through.
* **shell**: front `rs = speed · (t − t0)`, active while `0 < rs < maxRadius`. While `|d − rs| ≤ thickness/2`: heat input `shell.heat`; and once (`hazardFlag`) add `kick · r̂` to `p`, emit `shellHit`. Riding a shell outward is a boost; meeting it head-on is a brake.
* **jet**: inside the wedge (`innerRadius ≤ d ≤ length`, `|wrapPi(ψ − angle)| ≤ halfWidth`) and Free: `p += dwPerSecond · √(1+|p|²) · DT · (cos angle, sin angle)`; heat input `heatRate`.

## 10. Pickups and scooping

* Pickup position: `bodyPos(t) + r · (cos, sin)(angle0 + angVel · t)` (origin when `body = −1`). Collected when within `stats.pickupRadius + SHIP_RADIUS_SU`. Add to `res` clamped to capacity (`fuel ≤ maxFuel`, `snacks ≤ maxSnacks`, `boost ≤ maxBoost`, `hull ≤ maxHull`; scrap and exotic unbounded). `collected[kind]` counts what was actually added. Emit `pickup`.
* Scoop band: while `inner ≤ d ≤ outer` add `rate · stats.scoopRateMul · DT` of the resource (clamped). Emit one `scoop` event per 0.25 s with the amount gained in that window. Gas giants give fuel, icy bodies snacks, rocky and ringed bodies scrap, stars boost charge at a heat cost, compact objects exotic matter.

## 11. Docking

If `spec.dock` exists: inside when `d ≤ dock.radius` of the dock body **or** tethered to it; relative speed `|subVel(u, β_ship)|` (or `tanh tWRel` when tethered to it) must be `≤ dock.maxRelBeta`. While both hold, `dockTimer += DT` and emit `dockProgress` every 0.1 s; otherwise `dockTimer = 0`. At `dockTimer ≥ holdSeconds`: mode `Docked`, outcome `docked`, emit `docked`. Outposts set `maxRelBeta = 1` (the kiosk's clamp matches speeds for you); the finale sets a real limit.

## 12. Clocks and hunger

`γ = cosh w`. `properSeconds += DT/γ`. `r = balance.hunger.transitRationsPerSecond · stats.hungerMul · DT / γ`; `res.snacks −= r`; `rationsUsed += r`. Emit `snacksLow` when crossing `balance.hunger.lowThreshold` downward. (`stats.hungerMul` already includes the difficulty multiplier.)

## 13. Prediction

`predict(s, seconds, strideTicks, out)`: integrate free flight from the current state (from the virtual release state if tethered) with zero input, applying fields and stopping at the first body contact or the rim. Hazards, pickups and heat are ignored. Must not allocate.

## 14. Invariants (each is a required test in T1)

1. Speed never reaches `C_SU`: `|β| < 1` after every tick for 10⁶ random-input ticks across all archetype fixtures.
2. A tether around a body at rest leaves `w` unchanged for any hold duration (to 1e-9).
3. A release reproduces `slingGain` (F1) for the engage and release angles actually used (to 1e-9).
4. Tethered distance to the body equals `tRadius` (to 1e-9) every tick, absent decay.
5. Pre-hold engages within one tick's travel of the ring edge; tap-in engages at the current distance.
6. Zero input from every certified pass-through lane exits without damage (fixtures).
7. Determinism: same spec, entry and input tape give the same `hash` after 20,000 ticks, twice in one process and against a committed golden value.
8. `clone` then diverging inputs does not affect the original; `copyInto` restores exactly.
9. Resources never exceed capacity or go below zero; `collected` matches the deltas.
10. Each hazard kind: a hand-built fixture where the ship is hit exactly once at a known tick, and one where it passes safely by one ship radius.
11. Horizon: tether decay inside the ISCO reaches the horizon and yields `swallowed`.
12. Performance: ≥ 300,000 ticks/s on a 12-body system with one belt of 60 rocks.

## 15. Feel notes for the view and the app (T2, X1)

* Camera: top-down orthographic, `+y` up, no rotation. Centre = ship + look-ahead of 0.30 × view height along the velocity, smoothed (critically damped, 0.25 s). View height in su = `lerp(110, 190, β)`, widened so the tethered body's whole ring is visible. A one-finger-width margin keeps the ship off the HUD.
* While tethered show: the tether beam, the release arrow (green to red by `dw`), the predicted path, the number `dw`, a heat arc for `tSweep/maxTetherAngle`, and a marker on the circle at `bearingBest`.
* Orbit paths are drawn faintly with chevrons showing direction; bodies whose motion currently points within 60° of coreward get a subtle green tick. Exit bearings are shown as gates on the rim.
* Hit-stop of 60 ms and a shake on damage; a soft time-stretch (80% speed for 0.3 s) on a `perfect` release. Both are done by the app's accumulator, never inside the sim.
* Assist setting "Game speed" 70–100% scales the accumulator.
* Default input: Space, left mouse or touch-hold = anchor; A/D or ←/→ = steer; W, ↑ or Shift = boost. Gamepad: A = anchor, left stick = steer, X or right trigger = boost.
* **The saucer is drawn larger than it is.** In the Transit view the ship is drawn at no less than 3% of the viewport height (about 32 px at 1080p), whatever the zoom; physics uses `SHIP_RADIUS_SU` unchanged. A thin ring at the true collision radius appears when the ship is within three radii of anything that can hurt it, so near misses read honestly. (Visual reviewer's finding.)
