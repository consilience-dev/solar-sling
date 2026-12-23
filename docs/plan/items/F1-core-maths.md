# F1 · Core maths: deterministic math, PRNG, vectors, Lorentz helpers

**Milestone** M0 · **Size** S–M · **Risk** high (everything depends on it; planner reviews the maths) · **Depends on** F0 push A · **Blocks** T1, C1, G1, G2, B1 (they compile against the F0 stubs meanwhile)

Read first: `plan/05-relativity-spec.md` §2–§3, `src/contracts/core-api.ts`, `src/contracts/math.ts`, `plan/02-tech-architecture.md` §5.

## Goal

Replace the F0 stubs in `src/core/` with real, tested, deterministic implementations that match `core-api.ts` exactly.

## Write-set

`src/core/**` only.

## Requirements

1. **`dmath.ts`** implementing `DMathApi` as named exports and a default object. Only `+ − × ÷`, `Math.sqrt`, `Math.abs`, `Math.floor`, `Math.round`, `Math.min/max`, comparisons and typed-array bit tricks are allowed inside. No native `Math.sin/cos/tan/atan2/asin/acos/exp/log/pow/sinh/cosh/tanh/asinh/atanh/hypot`.
   * Suggested methods: range reduction to [−π/4, π/4] with a split-constant π plus minimax polynomials for sin/cos; `exp` by `2^k · e^r` with `r` in [−ln2/2, ln2/2] and a degree-12 polynomial, scaling by exact powers of two built with multiplication; `log` by mantissa/exponent split through a `Float64Array`/`Uint32Array` view and an `atanh` series; `atan2` by argument reduction and a polynomial; hyperbolics from `exp` with small-argument series to avoid cancellation; `pow(x, y) = exp(y · log x)` with integer-`y` fast path by repeated squaring.
   * Accuracy: absolute error ≤ 1e-12 (relative for `exp`, `sinh`, `cosh`, `pow`) against native `Math` over: trig on [−1e4, 1e4], `exp` on [−40, 40], `log` on [1e-12, 1e12], hyperbolics on [−12, 12], `atanh` on (−0.999999, 0.999999). Tests sample at least 20,000 points per function with a fixed seed plus edge cases (0, ±tiny, exact multiples of π/2).
   * Determinism is the point: add a test that hashes 5,000 outputs per function and compares to a committed constant, so any engine difference is caught in CI and in the browser e2e run.
2. **`prng.ts`** implementing `PrngApi` and `Rng`: `sfc32` state seeded through `splitmix32`; `derive` and `fork` mix labels with FNV-1a then `splitmix32`; `normal` uses Box–Muller with `dmath`. Tests: fixed-seed golden sequences, uniformity (chi-square on 100k samples), `fork` independence, `weighted` frequencies, `int` bounds inclusive.
3. **`vec.ts`**: allocation-free Vec2/Vec3 helpers with `out` parameters (`add, sub, scale, dot, cross2, len, norm, rot2, lerp, dist`), plus `v2(x,y)`, `v3(x,y,z)` constructors.
4. **`lorentz.ts`** implementing `LorentzApi` per the spec. Guard rails: clamp frame velocities to |u| ≤ 0.999999; object velocities may go up to 1 − 1e-12 so the add/subtract round trip holds; return the input for |u| < 1e-12; never return NaN.
   Tests (all required):
   * round trip `subVel(u, addVel(u, v′)) = v′` to 1e-10 for 10,000 random pairs with |u|, |v′| < 0.999;
   * result speed always < 1;
   * gamma composition identity in the spec;
   * collinear case reduces to rapidity addition `tanh(a + b)`;
   * `slingGain` properties listed in spec §3 (five bullet points) to 1e-9, and agreement with an explicit engage-rotate-release computed through `subVel`/`addVel` for 1,000 random cases;
   * aberration numbers from spec §5 (5.73°, 59.56°, D = 19.97), `unaberrate(aberrate(d)) = d`, and `doppler` equality between the rest-frame and apparent-frame formulas.
5. **`units.ts` helpers** in `src/core/units.ts`: `bearingToVec(b, out)`, `vecToBearing(x, y)`, `shipYears(legLy, w)`, `galaxyYears(legLy, w)`, `formatBeta(beta)` returning strings such as `0.9950 c` (four decimals until 0.9999, then more nines as needed).
6. Performance: `addVel` + `subVel` pair ≥ 5 M calls/s; `dmath.sin` ≥ 20 M calls/s on the container. Include a tiny benchmark test that prints the numbers (not asserted in CI beyond 5× below target).
7. `src/core/index.ts` barrel exporting everything.

## Acceptance

All tests above pass under `npm run verify`; boundary checker passes with the native-math ban active for `src/core` except inside test files (tests may use native `Math` as the reference).

## Out of scope

Anything outside `src/core`. GLSL versions of these formulas belong to R2.
