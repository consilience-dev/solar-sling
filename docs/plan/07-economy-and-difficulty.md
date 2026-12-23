# 07 · Economy and the difficulty equation

Status: **settled** (v1.0) for structure and formulas; the numbers in `DEFAULT_BALANCE` are starting values that item B2 tunes against the targets in §7.

PG's requirement: *reaching the centre must always be a challenge, must depend strongly on skill, and must never be impossible if you play it right.* This document turns that sentence into formulas, a guarantee, and tests.

## 1. The four resources and what each one is for

| Resource | Role | Lost by | Gained by |
|---|---|---|---|
| **Speed** (rapidity `w`) | The currency of progress. Shortens every remaining leg for the crew. | Crashes, drag clouds, braking releases | Slingshots, boost charges, flybys, jets, spin zones |
| **Snacks** (rations) | The clock. One ration = the ship time of one disk leg flown at par speed. Zero = run over. | Ship time (`distance / sinh w`), tows | Icy bodies, delivery pods, outposts |
| **Fuel** | Control. Steering in both modes. Zero fuel never ends the run, it removes choices. | Steering | Gas giants, hydrogen wisps, approach rings |
| **Hull** | The mistake buffer. Zero = run over. | Collisions, beams, flares, heat | Hull pickups, repairs |

Plus two currencies for upgrades (scrap, exotic matter) and boost charges (stored bursts of speed, worth up to double when fired deep in a gravity well).

"A game of resources, your dealt hand on the random map" = which systems the map offers and what they are rich in. "Success due to how well you use those mechanically" = how much of each system's speed and loot the player actually extracts.

## 2. The hunger equation

Let layers be `k = 0 … K` (`K` = Sgr A*), `K = diskLayers + 2`. Par rapidity on arrival at layer `k`:

```
w_par(k) = startW + (endParW − startW) · k / K
```

Leg `k` joins layer `k` to `k+1`. Disk legs (`k < diskLayers`) are sized so that each costs **exactly one ration at par**:

```
legLy(k) = τ* · sinh( w_par(k+1) )          τ* = (startRadiusLy − cmzRadiusLy) / Σ_{k<diskLayers} sinh( w_par(k+1) )
```

The two core legs have fixed physical lengths (`cmzRadiusLy − nscRadiusLy`, then `nscRadiusLy`) and cost almost nothing; the last stages are about survival, not time.

With the defaults (`startW 0.3`, `endParW 3.0`, `diskLayers 9`, start 26,700 ly): `τ* ≈ 1,090 years`, legs grow from 624 ly to 6,650 ly, systems sit at about 26.7k, 26.1k, 25.1k, 23.8k, 22.0k, 19.6k, 16.5k, 12.4k, 7.3k ly from the centre, then the CMZ at 600 ly, the nuclear cluster at 10 ly, and Sgr A*. Par ship time for the whole run is about 9,900 years; galaxy time is always more than 26,700 years.

**Cost of a leg actually flown at rapidity `w`** (integrated along the path, `04-cruise-spec` §3):

```
rations(k) = hungerMul · legLy(k) / ( τ* · sinh w )  =  hungerMul · sinh( w_par(k+1) ) / sinh w
```

For `w ≳ 1.5` this is `≈ hungerMul · e^{δ}` with `δ = w_par(k+1) − w` the **rapidity deficit**. So:

* on par: 1 ration per leg;
* 0.3 behind par: 1.35 rations; 0.7 behind: 2.0 rations; 1.0 behind: 2.7 rations;
* 0.3 ahead: 0.74 rations.

Falling behind is punished exponentially and catching up is rewarded exponentially. That single property is what makes skill matter all the way to the end.

Transit adds `transitRationsPerSecond · hungerMul / γ` per second (dawdling costs a little early, nothing late). Tows cost up to `towRations`.

**Run survives iff** `snacks > 0` at all times, i.e. for every `k`:

```
start + Σ_{j≤k} income(j)  −  Σ_{j≤k} [ sinh(w_par(j+1)) / sinh(w_j) + transit(j) + tows(j) ] · hungerMul  >  0        (capacity-clamped)
```

## 3. Fuel, hull and tows

* Steering rate `ω = steerRate · steerRateMul / (1 + steerMassK · w)` in both modes; fuel per radian = `steerFuelPerSecond · fuelUseMul / ω`, so it grows linearly with rapidity. With defaults a 30° course change in Cruise costs about 10 fuel at `w = 1` and 18 at `w = 3`.
* Exit bearing beyond `maxExitBearing`, or arriving outside every capture radius, triggers a **tow**: the heading is corrected for free in fuel but costs rations. No fuel therefore never strands the ship; it converts bad flying into hunger.
* Leaving the finale without docking (an overshoot) charges one tow and re-enters the Sgr A* stage, for as long as the snacks last.
* Hull: collisions cost `body.damage` pips and `crashWLoss` of rapidity; heat overflow costs 1 pip. A black-hole horizon is the only instant loss and is always telegraphed (shadow, decay spiral, sound).

## 4. Upgrades and perks (implemented in `src/sim/run`, item E1)

Per level (3 levels each; costs in `BalanceConfig.upgrades`):

| Upgrade | Effect per level |
|---|---|
| anchor | `anchorRingMul += 0.15` |
| coolant | `maxTetherAngle += π/2` |
| thrusters | `steerRateMul += 0.2` |
| efficiency | `fuelUseMul −= 0.15` |
| tank | `maxFuel += 25` (and +25 fuel on purchase) |
| plating | `maxHull += 1` (and +1 hull on purchase) |
| heatShield | `heatMul −= 0.2` |
| scoop | `pickupRadius × (1 + 0.35·level)`, `scoopRateMul += 0.35` |
| pantry | `maxSnacks += 1.5` |
| hydroponics | `hungerMul −= 0.08` |
| predictor | `predictorSeconds += 0.75` |
| injector | `boostDw += 0.04`, `oberthCap += 0.25` |
| deflector | `dustMul −= 0.2` |

Perks (one-off, cost 1 exotic unless noted): `secondBreakfast` (+2 rations now, +1 capacity), `bumperCar` (first collision in each stage is free: `bumpers = 1`), `magnetBoots` (pickup radius +50%), `coldFusion` (`fuelUseMul −0.2`), `heatSink` (`heatMul −0.25`), `oneMoreLine` (+1 boost capacity and a charge now), `scanner` (always choose the entry lane and see the full map), `leftovers` (once per run, hitting 0 rations restores 1), `tipJar` (+15 scrap after a flawless stage), `gourmet` (snack pickups +25%), `tailwind` (+0.02 rapidity on every system entry), `haggler` (upgrade costs −20%).

Offers: after every ordinary system the player picks one of three cards or skips: (1) an affordable upgrade if one exists, (2) a random upgrade or, 20% of the time, a perk, (3) a supply: repair 1 hull (20 scrap), refuel 30 (15 scrap), or 1 ration (25 scrap); if nothing is affordable card 3 is a free tip of 10 scrap. Outposts show five upgrades and all supplies and allow several purchases.

**The fairness guarantee in §6 is computed for a ship with no upgrades.** Upgrades only ever make the run easier and are the player's way to shape a build.

## 5. What makes a system fair: the certificate

Every generated system is certified by the solver before the player can reach it (`Certificate`, item B1), for the entry rapidity range it can be reached with and a base ship:

1. **Ace plan**: a zero-damage plan exiting within 0.3 rad of an onward bearing with gain `≥ aceFactor · dwPar · boostFactor` (default 1.6× par).
2. **Simple plan**: a plan of at most two swings that still succeeds when every press and release is off by `±simpleJitterMs` (80 ms), with gain `≥ simpleFactor · dwPar · boostFactor` (0.6× par).
3. **Pass-through**: at least one entry lane on which doing nothing at all crosses the system unharmed.

A system that fails is regenerated from the next derived seed (up to 20 tries), then replaced by the archetype's hand-checked fallback layout. So every stage has a floor a beginner can reach, a par a good player reaches, and headroom an expert can exploit.

## 6. "Never impossible": the lifeline rule

At every system entry the run logic computes the **ace margin**: the smallest snack level that would occur on the rest of the trip if, from now on, the ship gained the certified ace amount in each remaining system on the best route, collected par snack income, and paid the leg costs of §2:

```
w_{j+1} = min(maxW, w_j + aceGain_j)        s_{j+1} = min(cap, s_j + parSnackIncome) − hungerMul · ( legLy(j) / (τ* sinh w_{j+1}) + transit_j )
aceMargin = min_j s_j
```

(`aceGain_j` is the certificate's value when known, else `aceFactor · dwPar_j · boostFactor`. The minimum runs over the levels after each remaining leg; the current level is not counted, because the next stage can refill it.)

If `aceMargin < lifelineMargin` after considering every candidate of the next layer, the map **converts one candidate into a lifeline** sized to restore the margin:

* a high-boost system suited to the region (a tight binary, a pulsar, a binary black hole) with `boostFactor` raised just enough, or
* when speed alone cannot fix it before the next leg, a snack kiosk that hands out emergency rations.

Two more rules close the gap between "a safe route existed" and "the crew took another one" (found by the G1 builder's simulation):

* **The house doggy bag.** On docking at any kiosk (`outpost`), if the crew holds less than `hungerMul · legCost(cheapest onward leg at the current speed) + lifelineMargin`, the kiosk tops them up to that amount for free. The top-up may exceed the ration capacity; the excess is simply not refilled once eaten. No customer of the A★ chain leaves to starve.
* **Doomed routes are closed.** For each candidate `c` of the next layer the run logic runs a one-stop ace lookahead: arrive at `c` (pay the leg at the current speed), gain the ace amount there, collect par snack income (and the doggy bag if `c` is a kiosk), then pay the cheapest onward leg. If the ace would be below zero at any point, `c` is **closed**: the map shows it crossed out with Moxa's note ("even a perfect sling there leaves us starving"), and it cannot be chosen. The lifeline rule guarantees that at least one candidate is open, kiosks are always open, and the finale is always open.

The base map for a seed is the same for everyone; lifelines appear only for a player who needs one, and are marked on the map. Together with §5 this gives the guarantee, by induction over the layers: **at every system entry there is a sequence of inputs that wins the run from there.** Hull is covered because ace and pass-through plans take no damage; fuel because tows replace it.

The guarantee is tested, not assumed (item B2):

* **Ace test**: the ace bot wins 100% of 1,000 seeds on every difficulty with no upgrades.
* **Rescue test**: take 500 runs by the "average" bot that end in failure; at every system entry in those runs, hand control to the ace bot. It must win ≥ 99% of the time from each of those states. Any state it cannot save is a bug in the generator, the certificate or the lifeline rule.

## 7. "Always a challenge": targets

Simulated players (`SkillProfile`) differ in timing error on press and release, blunder rate, greed and Cruise skill. Target win rates on Main Course, Full Course, no meta-progression:

| Profile | Timing σ | Target win rate |
|---|---|---|
| ace (solver) | 0 ms | 100% |
| expert | 25 ms | 90–98% |
| good | 45 ms | 50–70% |
| average | 75 ms | 10–25% |
| novice | 120 ms | under 3% |

Appetizer shifts each band up by roughly one row; Extra Spicy down by one row. Three structural effects keep strong players honest without rubber-banding:

1. **Speed raises the tempo.** On-screen speed is `β · C_SU`; a fast ship has less time per decision, but the speed of light caps it at a humanly playable level.
2. **Speed makes steering expensive.** Fuel per degree grows with rapidity.
3. **Speed makes the finale harder.** Everything gained must be shed against Sgr A*'s spin to dock at the diner.

First check of the starting numbers with a simplified model (`plan/reference/economy_first_check.py`: per-system gain and snack income as noisy multiples of par): par play arrives with 3.1 rations left; 90% of par gain arrives with 1.6; 80% starves on leg 7; win rates ace 100%, expert 99.8%, good 69%, average 4%, novice 0%. The shape is right; "average" is below its band, so B2 should first try `start.snacks 5 → 5.5` and `parSnackIncome`-driving pickup amounts before touching the par curve.

## 8. Tuning procedure (item B2)

1. `npm run balance` plays N seeded runs per profile headless with the real sims and generators, and writes `out/balance/report.md`: win rate per profile with a 95% interval, cause of loss, the layer of loss, rations left, rapidity versus par per layer, fuel and hull curves, tows, time per stage.
2. Only `BalanceConfig` values and generator tables change. Allowed levers, in order of preference: snack income (pickup amounts), start snacks, `crashWLoss`, steering costs, `aceFactor`/`simpleFactor`, body speed tables, then the par curve.
3. Every balance PR attaches the before and after report and states which target moved.
4. After each of PG's playtests the planner converts the feedback into a target change here first, then B2 retunes.

## 9. Score (for daily runs and replay value)

`score = perDw · Σ gains + perPickup · pickups + perfectSling · perfects + flawlessStage · (stages without damage) + beatPar · (stages leaving above par) + cleanRing · clean rings + demolish · debris smashed + perFlowSecond · best flow seconds per leg + winBonus + perRationLeft · rations left`. A daily run uses the date as the seed; results are stored locally in v1.
