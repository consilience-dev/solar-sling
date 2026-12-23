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

/** What the keel does to a ship at this moment. A stand-in until the model has one. */
const keeled =
  (open: number, speed = 300) =>
  (s: momentum.FlightState) => {
    const k = speed / Math.hypot(s.vx, s.vy, s.vz);
    const [vx, vy, vz] = [s.vx * k, s.vy * k, s.vz * k];
    const along = vx * s.nose[0] + vy * s.nose[1] + vz * s.nose[2];
    const slip = [vx, vy, vz].map((v, i) => v - s.nose[i]! * along);
    const size = Math.hypot(...slip);
    const push = Math.min(4 * size, 300) * open;
    const keel = slip.map((v) => (size > 0 ? (-v / size) * push : 0));
    Object.assign(s, { vx, vy, vz, keel, keelOpen: open });
  };

/** A line to an anchor on the right and a little above, held for so long. A stand-in until the model has the sling. */
const slung = (until: number) => (s: momentum.FlightState) => {
  const { x, y, z, nose, right, up } = s;
  const at = [x, y, z].map((v, i) => v + 104 * right[i]! + 40 * up[i]! + 45 * nose[i]!);
  // Once it is let go the ship flies on, and the knot stays.
  const sling = s.seconds < until ? { x: at[0], y: at[1], z: at[2], pull: 750 } : null;
  Object.assign(s, { sling });
};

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
      pose: (s) => Object.assign(s, { reverse: 1 }),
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
  // The keel: along the nose, holding against a slide to a wing and to the belly, and folded in the same slide.
  flight('keel-straight', { leg: empty, seconds: 1.4, pose: keeled(1) }),
  flight('keel-turn', {
    ...{ leg: empty, seconds: 1.4, pose: keeled(1) },
    hands: (t) => ({ yaw: 0.6 * tap(t, 1, 2), roll: 0.5 * tap(t, 0.8, 1) }),
  }),
  flight('keel-climb', {
    ...{ leg: empty, seconds: 1.4, pose: keeled(1) },
    hands: (t) => ({ pitch: 0.6 * tap(t, 1, 2) }),
  }),
  flight('keel-free', {
    ...{ leg: empty, seconds: 1.4, pose: keeled(1), camera: 'free' },
    hands: (t) => ({ yaw: 0.6 * tap(t, 1, 2) }),
  }),
  flight('keel-drift', {
    ...{ leg: empty, seconds: 1.4, pose: keeled(0) },
    hands: (t) => ({ yaw: 0.6 * tap(t, 1, 2), roll: 0.5 * tap(t, 0.8, 1) }),
  }),
  // The sling: its knot in the gas, the line and the quarter turn ahead, and the knot that is left behind.
  flight('sling', { leg: empty, seconds: 1.4, pose: slung(9) }),
  flight('sling-aside', { leg: empty, seconds: 1.4, pose: slung(9), look: [0.6, 0] }),
  flight('sling-let-go', { leg: empty, seconds: 1.4, pose: slung(1.2), look: [0.6, 0] }),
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
