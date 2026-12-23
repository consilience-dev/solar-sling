export interface Launch {
  readonly window: number;
  document?: string;
  launchDate: number;
}
export const f = (l: Launch) => l.window + Math.PI * Math.imul(2, 3) + Math.max(Math.trunc(1.5), Math.sign(l.launchDate));
export const make = (): Launch => ({ window: 1, launchDate: 2 });
export const MathLike = 1;
