/** Words only this screen uses. Everything else comes from `@/content`. */
export const TEXT = {
  title: 'Arriving at',
  lanes: { port: 'Left lane', centre: 'Centre lane', starboard: 'Right lane' },
  waysOut: 'ways out',
  /** `{keys}` is the player's own binding. */
  first: 'Hold {keys} near a world to swing round it. Let go to fly off.',
  firstTouch: 'Hold a finger down near a world to swing round it. Let go to fly off.',
  finale: 'Slow down and hold on to the diner until the ring fills. That is where the food is.',
  hot: 'Into the star',
  risky: 'This way leads straight into the star. Swing or steer aside before you get there.',
  swept: 'Into the rays',
  rays: 'Straight on, this way meets a beam or a flare. Swing round a world to dodge it.',
  other: 'Everything on this chart keeps moving once we cross the rim.',
} as const;
