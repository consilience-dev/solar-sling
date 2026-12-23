# Plan changelog

| Time (UTC) | Change |
|---|---|
| 05:20 | v1.0 of 02-tech-architecture, 11-process, F0 brief. |
| 05:35 | Contracts complete (13 files). |
| 05:58 | 05-relativity-spec §5: rest-frame 170° at β = 0.995 appears at 59.56° (was 60.0°). §3: "along in, along out = 0" holds for w_in ≥ φ. F1 guard rails: only frame velocities clamp at 0.999999. (Reported by the F1 builder.) |
| 06:05 | Contracts v1.1 (additive): `TransitOutcome` and `CruiseOutcome` gain `'starved'`; `TransitState` gains `rockGone` and `hazardFlag`; `DEFAULT_BALANCE.run.maxExitBearing` = 1.35. |
| 06:08 | 05-relativity-spec §4: added `relSurface(rgb, lightTempK, D)` for lit surfaces (R2 builder's proposal, accepted); `relShiftRGB` is for self-luminous colours only. §5 β = 0.9 row corrected (Paschen-α ahead, Hα ring at about 42°). Contract comment: planet ring radii are multiples of the planet radius; black-hole disk radii are in su. |
| 06:50 | 02-tech-architecture §3: `gen` and `bots` may import `content` (pure data), so generators can use the name helpers. The boundary checker table must be updated to match. 07 §4 lists the canonical 12 perk ids; content text follows them. |
| 07:00 | **Contracts v2 and 04-cruise-spec v1.1 (PG's request: car-football-style mastery in the 3D part).** Cruise gains dodge (free sideways dash with cooldown and reset rule), flow (clean-flying state), demolition, clean rings, boost-pad style fuel layout, target cam. `CruiseInput.dodge?`, new `CruiseState` fields (dodge*, ramTimer, flow*, cleanRings, demolished), new events (`dodge`, `dodgeReset`, `demolish`, `flowStart`, `flowEnd`; `ringPass` gains `clean`), new `balance.cruise` fields, optional `HudModel.flow/dodgeReady`, `AudioParams.flow`. Affects C1, C2, G3, A1, U1, X1, B1 (Cruise policy). |
| 07:02 (clock corrected: real time 05:50 UTC; earlier stamps in this file run about 70 minutes fast) | Contracts v2 also include CCR E1-1 (accepted): `perfects`, `pickupCount` on Transit state/result; `usedPerks` on RunState; `pickupCount, cleanRings, demolished, bestFlow` on the Cruise side; three new `balance.score` fields. 05 §4: pickup icons and hazard edges are unshifted navigation aids; nebula line set extended into the infrared and ultraviolet so the sky stays colourful at all speeds. 07 §3: finale overshoot = one tow and retry. 07 §6: ace margin excludes the current snack level. |
