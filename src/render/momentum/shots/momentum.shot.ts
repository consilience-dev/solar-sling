import { momentum } from '@/sim';
import { flight, tap } from './fly';

const straight = momentum.makeLeg(3);
const facings: momentum.Dir[] = [
  [0.7, 0, 0.714],
  [0, 0.8, 0.6],
  [-0.6, -0.5, 0.624],
];
const turned = {
  ...straight,
  gates: straight.gates.map((g, i) => ({ ...g, normal: facings[i % 3]! })),
};

/** Nothing to take, so that only the ship itself is lit. */
const empty = { ...momentum.makeLeg(3), wisps: [], orbs: [] };

/** The stick over to one side from the start, at full thrust: the ship carves a circle on its keel. */
const carve = (t: number) => ({ yaw: tap(t, 0, 9), thrust: true });
const fast = { leg: empty, seconds: 1.6, speed: 300 };
/** A small rock beside the way, where a dodge to the right meets it. */
const beside = (radius: number) => ({
  ...empty,
  rocks: [{ ...{ x: 26, y: 0, z: 200, radius }, ...{ vx: 0, vy: 0, vz: 0 } }],
});

export default [
  flight('start', { seconds: 1 }),
  // Turns the nose up and to the side, then burns.
  flight('thrust', {
    seconds: 2.4,
    hands: (t) => ({ yaw: tap(t, 0.9, 1.1), pitch: tap(t, 0, 0.2), thrust: t > 1.2 }),
  }),
  flight('free-cam', {
    ...{ seconds: 2, camera: 'free' },
    hands: (t) => ({ roll: tap(t, 0, 0.25), yaw: tap(t, 0, 0.15), thrust: t > 1.2 }),
  }),
  // The nose points back at the camera while the ship coasts on, low on fuel.
  flight('backward', { seconds: 2.2, fuel: 12, hands: (t) => ({ yaw: tap(t, 0, 0.75) }) }),
  flight('boost', {
    after: { type: 'boost', seconds: 0.08 },
    hands: (t) => ({ yaw: tap(t, 0, 0.12), pitch: tap(t, 0, 0.12), boost: t > 1.1 }),
  }),
  // The gravity drive has no front: the hull leans, and an arrow shows the push.
  flight('drive', {
    seconds: 1.5,
    hands: (t) => ({ engine: 'drive', dirX: t > 0.8 ? -0.8 : 0, dirY: t > 0.8 ? 0.6 : 0 }),
  }),
  // The jet goes left, so the ship was thrown right.
  flight('dodge', {
    after: { type: 'dodge', seconds: 0.08 },
    hands: (t) => ({ dodge: t > 1, yaw: tap(t, 1, 1.1), pitch: 0.3 * tap(t, 1, 1.1) }),
  }),
  // The line that the step leaves, when the jets are out.
  flight('dodge-step', {
    after: { type: 'dodge', seconds: 0.27 },
    hands: (t) => ({ dodge: t > 1, yaw: tap(t, 1, 1.1) }),
  }),
  // The reverse thruster, from behind and from ahead of the ship.
  ...(
    [
      [0, 0],
      [0.6, 0.8],
    ] as [number, number][]
  ).map((look, i) =>
    flight(`reverse-${i}`, {
      ...{ leg: empty, seconds: 1.4, look },
      hands: (t) => ({ reverse: tap(t, 0.8, 2) }),
    }),
  ),
  // Turning while the engine burns bends the trail.
  flight('trail', { seconds: 1.7, hands: (t) => ({ yaw: 0.35 * tap(t, 0.8, 1.7), thrust: true }) }),
  // Rolled over: the belly shows its ring.
  flight('belly', { seconds: 1.4, hands: (t) => ({ roll: tap(t, 0, 0.62) }) }),
  // The next gate and its name line up behind the ship, and leave it free.
  flight('covered', {
    seconds: 4,
    hands: (t) => ({ engine: 'drive', dirX: -tap(t, 0.8, 1.3), dirY: tap(t, 0.8, 1.7) }),
  }),
  // The locked ring was missed: the camera looks back at it, and the ship is seen from the front.
  flight('look-back', { seconds: 9, lock: 0 }),
  // Flies back to it. The rings face another way than along the leg.
  flight('turned-ring', {
    ...{ seconds: 6, lock: 0, leg: turned },
    pose: (s) => {
      Object.assign(s, { vx: 90, vy: -20, vz: 130, nose: [0.6, 0, 0.8], right: [0.8, 0, -0.6] });
    },
  }),
  flight('stick-right', { seconds: 2, look: [1, 0] }),
  flight('stick-back', { seconds: 2, look: [0, 1] }),
  // A chain of rings that is running out.
  flight('chain', {
    after: { type: 'gate', seconds: 0.5 },
    pilot: momentum.carefulPilot(),
    pose: (s) => Object.assign(s, { chain: 2, chainLeft: 3 - 2 * (s.seconds % 1) }),
  }),
  // No rings: nothing may point at the destination, which is out of reach.
  flight('no-rings', {
    seconds: 2,
    leg: {
      ...momentum.makeLeg(3),
      ...{ gates: [], wisps: [], orbs: [] },
      destination: { ...{ x: 0, y: 0, z: 1e6, radius: 100 }, name: 'Nowhere' },
    },
    hands: (t) => ({ thrust: t > 0.5, yaw: tap(t, 0.2, 0.7) }),
  }),
  // Half way through a stall: no direction is held.
  flight('stall', {
    after: { type: 'stall', seconds: 0.3 },
    hands: (t) => ({ dodge: t > 1, yaw: tap(t, 0.2, 0.4) }),
  }),
  // The bent light of both, at its strongest and later on.
  flight('haze-stall', {
    after: { type: 'stall', seconds: 0.12 },
    hands: (t) => ({ dodge: t > 1, yaw: tap(t, 0.2, 0.4) }),
  }),
  flight('haze-dodge', {
    after: { type: 'dodge', seconds: 0.07 },
    hands: (t) => ({ dodge: t > 1, yaw: tap(t, 1, 1.1) }),
  }),
  // The hoops that the ship turns against: in each kind of turn, and as they catch it after the stick is let go.
  ...(['yaw', 'pitch', 'roll'] as const).flatMap((axis) => [
    flight(`turn-${axis}`, { leg: empty, seconds: 1.4, hands: (t) => ({ [axis]: tap(t, 1, 2) }) }),
    flight(`turn-${axis}-caught`, {
      leg: empty,
      seconds: 1.62,
      hands: (t) => ({ [axis]: tap(t, 1, 1.4) }),
    }),
  ]),
  // The keel: along the nose, holding against a slide to a wing and to the belly, and folded for a drift.
  flight('keel-straight', { ...fast }),
  flight('keel-turn', { ...fast, hands: carve }),
  flight('keel-climb', { ...fast, hands: (t) => ({ pitch: tap(t, 0, 9), thrust: true }) }),
  flight('keel-free', { ...fast, camera: 'free', hands: carve }),
  flight('keel-drift', { ...fast, hands: (t) => ({ yaw: 0.5 * tap(t, 1.2, 1.6), drift: true }) }),
  // The sling: held from the ring camera, with the view turned to its knot, just let go, and so fast that it pays out.
  flight('sling', { ...fast, seconds: 1.2, hands: (t) => ({ sling: t > 1 }) }),
  flight('sling-free', { ...fast, seconds: 1.4, camera: 'free', hands: (t) => ({ sling: t > 1 }) }),
  flight('sling-aside', {
    ...{ ...fast, seconds: 1.2, look: [0.7, 0] },
    hands: (t) => ({ sling: t > 1 }),
  }),
  flight('sling-let-go', {
    ...{ ...fast, seconds: 1.5, look: [0.7, 0] },
    hands: (t) => ({ sling: tap(t, 1, 1.3) > 0 }),
  }),
  flight('sling-pays-out', {
    ...{ ...fast, seconds: 1.35, speed: 550, look: [0.7, 0] },
    hands: (t) => ({ sling: t > 1 }),
  }),
  // From the pilot's seat, a little too fast for the line, and far too fast: it has just parted.
  flight('sling-pays', {
    ...{ ...fast, seconds: 1.2, speed: 400, hands: (t) => ({ sling: t > 1 }) },
  }),
  ...[0.05, 0.2].flatMap((seconds, i) => [
    flight(`sling-parts-${i}`, {
      ...{ ...fast, speed: 600, after: { type: 'slingEnd', seconds } },
      hands: (t) => ({ sling: t > 1 }),
    }),
    flight(`sling-parts-aside-${i}`, {
      ...{ ...fast, speed: 600, look: [0.7, 0], after: { type: 'slingEnd', seconds } },
      hands: (t) => ({ sling: t > 1 }),
    }),
  ]),
  // A small rock bursts on the shell of a dodge.
  flight('break', {
    ...{ leg: beside(14), after: { type: 'break', seconds: 0.12 } },
    hands: (t) => ({ dodge: t > 1, yaw: tap(t, 1, 1.1) }),
  }),
  // Half way round: the roof is under the ship.
  flight('dodge-roll', {
    after: { type: 'dodge', seconds: 0.13 },
    hands: (t) => ({ dodge: t > 1, yaw: tap(t, 1, 1.1) }),
  }),
  flight('coast', { seconds: 1.4, hands: (t) => ({ yaw: tap(t, 0, 0.3) }) }),
  flight('trail-boost', {
    after: { type: 'boost', seconds: 0.4 },
    hands: (t) => ({
      yaw: tap(t, 0, 0.25),
      pitch: tap(t, 0, 0.12),
      boost: t > 1.1,
      thrust: t > 0.8,
    }),
  }),
  flight('field', { seconds: 9, pilot: momentum.carefulPilot() }),
  flight('fast', { seconds: 9, w: 2.4, pilot: momentum.carefulPilot() }),
  // The rock on the ship's path has its red outline.
  flight('threat', {
    pilot: momentum.straightPilot(),
    after: { type: 'hit', seconds: -0.8 },
  }),
  flight('hit', { pilot: momentum.straightPilot(), after: { type: 'hit', seconds: 0.12 } }),
  flight('gate', { pilot: momentum.carefulPilot(), after: { type: 'gate', seconds: 0.1 } }),
];
