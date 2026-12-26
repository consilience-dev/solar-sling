import { describe, expect, it } from 'vitest';
import { makeBowl } from '@/gen/momentum';
import { momentum } from '@/sim';
import { flyAhead, spotIn } from '@/sim/map';
import { Ahead } from './approach';
import { climbOf, grooveOf } from './groove';
import { isSkimming, isToSteady, type Lap, lapOf } from './laps';
import { HeldAhead, loopOf } from './loop';

const DT = 1 / 120;
const leg = makeBowl('furnace');
const w = leg.whirlpool;
const TUNING = {
  ...{ ...momentum.FLIGHT_TUNING, keelBite: 0, startFuel: 100, startCharges: 0 },
  ...loopOf(['loop'])!,
};
type Hands = Partial<momentum.FlightInput>;

/** The page's own way in, by the flight lead's hands: caught at about 2.6 s with a bounce of some 16 cu. */
function flown(until: number, held: (s: momentum.Flight, sees: Sees) => Hands) {
  const s = momentum.createFlight(leg, 0.8, { ...TUNING });
  const [ahead, look] = [new HeldAhead(), new Ahead()];
  const laps: { t: number; lap: Lap }[] = [];
  let last: Lap | null = null;
  while (s.seconds < until && s.outcome === null) {
    const t = s.seconds;
    ahead.update(s, DT, climbOf(s));
    look.update(s, null, DT);
    if (ahead.lap && ahead.lap !== last) laps.push({ t, lap: ahead.lap });
    last = ahead.lap;
    const sign = grooveOf(s, look.wayOf(s), true, { invertPitch: false }, null, ahead.lap);
    const way: Hands = { thrust: t >= 1.9, sling: t >= 2.3, pitch: t >= 1.9 && t < 2.05 ? 1 : 0 };
    const hands = { ...way, ...(s.hold ? held(s, { sign, lap: ahead.lap }) : {}) };
    momentum.stepFlight(s, { ...momentum.idle(), ...hands }, DT);
  }
  return { s, laps };
}
interface Sees {
  sign: ReturnType<typeof grooveOf>;
  lap: Lap | null;
}
/** A hand that follows the arrow on the page while that is there to steady the ship, a sixth of a second late. */
const follows = () => {
  const seen: Hands[] = [];
  return (_: momentum.Flight, { sign }: Sees): Hands => {
    const isShown = sign?.steadies && sign.stick;
    seen.push(isShown ? { pitch: -sign.stick!.up, yaw: sign.stick!.right } : {});
    return seen.length > 20 ? seen.shift()! : {};
  };
};
const between = (laps: { t: number; lap: Lap }[], from: number, to: number): Lap[] =>
  laps.filter(({ t }) => t > from && t < to).map(({ lap }) => lap);

describe('a lap round a fed star', () => {
  const { laps, s } = flown(7, () => ({}));

  it('sees the first pass clear the rim, and tells early that the second will not', () => {
    expect(s.hold).not.toBeNull();
    const first = between(laps, 2.8, 3.4);
    const second = between(laps, 5.9, 6.6);
    expect(first.length).toBeGreaterThan(4);
    expect(second.length).toBeGreaterThan(4);
    expect(first.every(({ clears }) => clears === true)).toBe(true);
    expect(second.every(({ clears }) => clears === false)).toBe(true);
    // Too far from the gate there is nothing to say yet.
    expect(between(laps, 4.4, 5.4).every(({ clears }) => clears === null)).toBe(true);
  });

  it('teaches steadying where there is time for it, and not in the half turn to the gate', () => {
    expect(between(laps, 2.8, 3.4).some(isToSteady)).toBe(false);
    expect(between(laps, 4, 5.4).every(isToSteady)).toBe(true);
    expect(isToSteady({ swing: 5, gateIn: null, clears: null })).toBe(false);
  });

  it('is steadied by a hand that follows the arrow, and then clears the rim on the second pass', () => {
    const steadied = flown(6.6, follows());
    expect(between(laps, 5.4, 5.9)[0]!.swing).toBeGreaterThan(14);
    expect(between(steadied.laps, 5.4, 5.9)[0]!.swing).toBeLessThan(9);
    expect(between(steadied.laps, 5.9, 6.4).every(({ clears }) => clears === true)).toBe(true);
    expect(Math.abs(spotIn(w, steadied.s).high)).toBeLessThan(9);
  });

  it('holds still once it is steady, and is told to lift only just before the gate comes ahead', () => {
    // Steadied as soon as that is said: half a second of stick against the swing, and then nothing.
    const signs: { t: number; sign: NonNullable<Sees['sign']>; lap: Lap }[] = [];
    flown(6.7, (s, { sign, lap }) => {
      const t = s.seconds;
      if (sign && lap) signs.push({ t, sign, lap });
      return t >= 4.7 && t < 5.2 ? climbOf(s) : {};
    });
    const calm = signs.filter(({ t, sign }) => t > 5.2 && sign.waits === 'steady');
    expect(calm.length).toBeGreaterThan(30);
    expect(calm.every(({ sign }) => sign.stick === null)).toBe(true);
    // An arrow that is not there to steady the ship is there to lift it, and stands only close before the gate.
    const lifts = signs.filter(({ sign }) => sign.stick && !sign.steadies && !sign.isMissed);
    expect(lifts.length).toBeGreaterThan(10);
    expect(lifts.every(({ lap }) => lap.gateIn !== null && lap.gateIn <= 0.6)).toBe(true);
  });

  /** Held with the stick let go until then, and flown out from there with the engine. */
  const after = (until: number, lift = 0) => {
    const { s: out } = flown(until, (s) => (s.seconds >= until - lift ? climbOf(s) : {}));
    return { s: out, way: [...flyAhead(out, 3, { thrust: true })] };
  };

  it('does not call the rim clear where the ship would skim the gas behind it', () => {
    // On the third lap the swing alone carries it over the rim, and the top of the whirlpool then stops it.
    const third = after(10);
    const rim = third.way.map((p) => spotIn(w, p)).find(({ wide }) => wide > w.rim)!;
    expect(rim.high).toBeGreaterThan(20);
    expect(isSkimming(third.s, third.way)).toBe(true);
    const look = { places: third.way, since: 0 };
    expect(grooveOf(third.s, look, false, { invertPitch: false })!.isClear).toBe(false);
    const lifted = after(10, 0.3);
    expect(isSkimming(lifted.s, lifted.way)).toBe(false);
    const free = { places: lifted.way, since: 0 };
    expect(grooveOf(lifted.s, free, false, { invertPitch: false })!.isClear).toBe(true);
  });

  it('knows that the first pass at the wider bowl clears its rim', () => {
    const bowl = makeBowl('bowl');
    const s = momentum.createFlight(bowl, 0.8, { ...TUNING });
    const told: (boolean | null)[] = [];
    while (s.seconds < 3.5) {
      const t = s.seconds;
      const way: Hands = { thrust: t >= 1.9, sling: t >= 2.4, pitch: t >= 1.9 && t < 2.05 ? 1 : 0 };
      momentum.stepFlight(s, { ...momentum.idle(), ...way }, DT);
      if (t < 3 || !s.hold) continue;
      const places = [...flyAhead(s, 2.6, { sling: true, thrust: true })];
      told.push(lapOf(s, places, climbOf(s))!.clears);
    }
    expect(told.length).toBeGreaterThan(50);
    expect(told.every((clears) => clears === true)).toBe(true);
  });
});
