import { makeRng } from '@/core/prng';
import type { CrossingMoment } from '@/render/crossing';
import type { CrossingPicture } from './view';

/** A plain picture of a crossing on a 2D canvas, for a browser without WebGL 2. */
const TUNING = {
  stars: 1400,
  seed: 7,
  /** Half the height of the picture, as a tangent. */
  fov: 0.75,
  /** The stick held right over looks this far round and up, rad. */
  look: [Math.PI, 1.2],
  /** The Big Bang's afterglow: the level it lights at, is white at, and is brightest at. */
  glow: { from: 10, white: 11, peak: 13.5, fade: 0.05 },
  /** The next star, as wide as the Sun, is drawn from this many times its own distance of the Sun. */
  starAu: 0.00465,
  auPerLy: 63_241,
  pixelRatio: 1.5,
};

export function openSketch(host: HTMLElement): CrossingPicture {
  const canvas = document.createElement('canvas');
  host.append(canvas);
  const pen = canvas.getContext('2d')!;
  const random = makeRng(TUNING.seed);
  const stars = Array.from({ length: TUNING.stars }, () => ({
    angle: Math.acos(2 * random.float() - 1),
    round: 2 * Math.PI * random.float(),
    size: 0.5 + 1.6 * random.float() ** 4,
  }));

  /** Where a direction lands on the canvas: `angle` from dead ahead, `round` about it. Null behind the camera. */
  const place = (angle: number, round: number, yaw: number, pitch: number) => {
    const x = Math.sin(angle) * Math.cos(round);
    const y = Math.sin(angle) * Math.sin(round);
    const z = Math.cos(angle);
    const side = x * Math.cos(yaw) - z * Math.sin(yaw);
    const deep = x * Math.sin(yaw) + z * Math.cos(yaw);
    const up = y * Math.cos(pitch) - deep * Math.sin(pitch);
    const far = y * Math.sin(pitch) + deep * Math.cos(pitch);
    if (far < 0.05) return null;
    const scale = canvas.height / 2 / TUNING.fov / far;
    return [canvas.width / 2 + side * scale, canvas.height / 2 - up * scale] as const;
  };
  const dot = (at: readonly [number, number], radius: number, colour: string, alpha: number) => {
    pen.globalAlpha = Math.min(1, alpha);
    pen.fillStyle = colour;
    pen.beginPath();
    pen.arc(at[0], at[1], radius, 0, 2 * Math.PI);
    pen.fill();
  };

  function drawShip(m: Readonly<CrossingMoment>): void {
    const unit = canvas.height / 40;
    const turned = Math.min(1, Math.max(0, m.seconds - m.total / 2 + 0.5));
    const isLit = m.seconds >= 0 && m.seconds < m.total && (turned === 0 || turned === 1);
    const isBurning = isLit && (m.seconds < m.burn || m.seconds > m.total - m.burn);
    pen.save();
    pen.translate(canvas.width / 2, canvas.height * 0.72);
    pen.rotate(turned * Math.PI);
    if (isBurning) {
      const plume = pen.createLinearGradient(0, unit, 0, unit * 7);
      plume.addColorStop(0, '#ffe2a8');
      plume.addColorStop(1, 'transparent');
      pen.fillStyle = plume;
      pen.fillRect(-unit * 0.4, unit, unit * 0.8, unit * 6);
    }
    pen.fillStyle = '#c9cfe6';
    pen.beginPath();
    pen.moveTo(0, -unit * 1.6);
    pen.lineTo(unit * 1.8, unit);
    pen.lineTo(-unit * 1.8, unit);
    pen.fill();
    pen.restore();
  }

  const resize = () => {
    const ratio = Math.min(devicePixelRatio || 1, TUNING.pixelRatio);
    canvas.width = Math.max(1, Math.round(host.clientWidth * ratio));
    canvas.height = Math.max(1, Math.round(host.clientHeight * ratio));
  };
  resize();
  return {
    load: () => Promise.resolve(),
    restart() {},
    // It draws the next star straight ahead whatever the mark.
    // The sketch has only the bare eye's view.
    setLook() {},
    setShip: () => Promise.resolve(),
    arriveAt() {},
    resize,
    update(m, look) {
      const yaw = look[0] * TUNING.look[0]!;
      const pitch = -look[1] * TUNING.look[1]!;
      const shift = 2 ** m.level;
      const unit = canvas.height / 720;
      pen.globalAlpha = 1;
      pen.fillStyle = '#05030d';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      for (const star of stars) {
        const seen = 2 * Math.atan(Math.tan(star.angle / 2) / shift);
        // How many times the star's light is shifted toward blue, in doublings.
        const blue = Math.log2(
          (shift + 1 / shift + (shift - 1 / shift) * Math.cos(star.angle)) / 2,
        );
        const alpha = blue < 0 ? 1 + blue / 2 : 2 ** Math.min(0, 3 - blue);
        const at = alpha > 0.02 && place(seen, star.round, yaw, pitch);
        if (at)
          dot(
            at,
            star.size * unit,
            blue > 0.7 ? '#bcd0ff' : blue < -0.4 ? '#ffb08a' : '#f4f2ff',
            alpha,
          );
      }
      const ahead = place(0, 0, yaw, pitch);
      const { glow } = TUNING;
      if (ahead && m.level > glow.from) {
        const rise = Math.min(1, (m.level - glow.from) / (glow.peak - glow.from));
        const light = rise * Math.max(0.25, 1 - Math.max(0, m.level - glow.peak) * glow.fade);
        const colour = m.level < glow.white ? '#ff7a4a' : '#eef3ff';
        for (const [wide, alpha] of [
          [60, 0.08],
          [24, 0.2],
          [5, 1],
        ] as const)
          dot(ahead, wide * light * unit, colour, alpha);
      }
      if (ahead) {
        const au = Math.max(1e-9, m.leftLy * TUNING.auPerLy);
        const star = Math.min(90, (TUNING.starAu / (au + TUNING.starAu * 5)) * 900);
        if (m.seconds > m.total / 2 && star > 0.3) dot(ahead, star * unit, '#e4edff', 1);
      }
      pen.globalAlpha = 1;
      if (Math.abs(look[0]) + Math.abs(look[1]) < 0.05) drawShip(m);
    },
  };
}
