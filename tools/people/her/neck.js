/**
 * When her neck bends, Human Lab corrects its folds with small shifts, and they reach up to her chin and cheeks: there they
 * end in a hard edge, which shows as a groove across the cheek. Here they fade before they come to the jaw. Nothing in
 * Human Lab's own files changes.
 */
export const TUNING = {
  /** The edge of the jaw on Human Lab's plain head, from the chin to below the ear: [z, y] (cm). */
  jaw: [
    [12.7, 150.9],
    [10.1, 151.25],
    [9.1, 151.55],
    [7.9, 151.95],
    [6.05, 153.05],
    [5.2, 154.2],
    [4.75, 155.25],
    [3.9, 156.6],
  ],
  /** From so far under the edge the shifts begin, and from so far they are whole (cm). */
  fade: [0.3, 2.8],
};

/** What is left of the shifts at a place of the plain head. */
export function share(y, z, { jaw, fade } = TUNING) {
  let i = 0;
  while (i < jaw.length - 2 && z < jaw[i + 1][0]) i++;
  const [a, b] = [jaw[i], jaw[i + 1]];
  const f = Math.min(1, Math.max(0, (a[0] - z) / (a[0] - b[0])));
  const under = a[1] + (b[1] - a[1]) * f - y;
  const t = Math.min(1, Math.max(0, (under - fade[0]) / (fade[1] - fade[0])));
  return t * t * (3 - 2 * t);
}

/** Call once, before the first picture. */
export function neck({ head }) {
  const { d } = head;
  // The numbers belong to every head on the page, so hers are a copy.
  const own = Int16Array.from(d.co_d);
  for (let k = 0; k < d.co_i.length; k++) {
    const v = d.co_i[k] * 3;
    const s = share(d.pos[v + 1], d.pos[v + 2]);
    for (let j = 0; j < 3; j++) own[k * 3 + j] = Math.round(own[k * 3 + j] * s);
  }
  head.d = { ...d, co_d: own };
}
