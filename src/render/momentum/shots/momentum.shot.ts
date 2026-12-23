import { momentum } from '@/sim';
import { flight, tap } from './fly';

export default [
  flight('start', { seconds: 1 }),
  // Turns the nose up and to the side, then burns.
  flight('thrust', {
    seconds: 2.4,
    hands: (t) => ({ yaw: tap(t, 0.9, 1.1), pitch: tap(t, 0, 0.2), thrust: t > 1.2 }),
  }),
  flight('ship-cam', {
    ...{ seconds: 2, camera: 'ship' },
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
  // Turning while the engine burns bends the trail.
  flight('trail', { seconds: 1.7, hands: (t) => ({ yaw: 0.35 * tap(t, 0.8, 1.7), thrust: true }) }),
  // Rolled over: the belly shows its ring.
  flight('belly', { seconds: 1.4, hands: (t) => ({ roll: tap(t, 0, 0.62) }) }),
  // The next gate and its name line up behind the ship, and leave it free.
  flight('covered', {
    seconds: 4,
    hands: (t) => ({ engine: 'drive', dirX: -tap(t, 0.8, 1.3), dirY: tap(t, 0.8, 1.7) }),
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
