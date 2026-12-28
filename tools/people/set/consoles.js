/** What the screens in the walls of the hallway show: four walls of work, drawn once. Fine lines, small letters, notes. */
const TUNING = {
  size: [512, 440],
  /** So many dots of the picture to one of the numbers below: the letters stay as small as they are given. */
  fine: 1.5,
  walls: 4,
  ink: { line: '#86aebb', text: '#c4d2d4', good: '#7ba98a', warn: '#d39a54', low: '#3c5560' },
  back: '#0a1015',
  /** Where the screens of each wall sit (dots), and what each shows. */
  layout: [
    [
      ['table', 14, 20, 290, 214],
      ['curve', 322, 20, 176, 122],
      ['number', 322, 158, 176, 76],
      ['bars', 14, 254, 190, 164],
      ['curve', 222, 254, 276, 104],
      ['off', 222, 374, 128, 44],
    ],
    [
      ['curve', 14, 20, 212, 130],
      ['plan', 242, 20, 256, 236],
      ['table', 14, 168, 212, 250],
      ['number', 242, 274, 120, 144],
      ['bars', 378, 274, 120, 144],
    ],
    [
      ['number', 14, 20, 150, 86],
      ['number', 180, 20, 150, 86],
      ['off', 346, 20, 152, 86],
      ['curve', 14, 124, 484, 128],
      ['table', 14, 270, 316, 148],
      ['plan', 346, 270, 152, 148],
    ],
    [
      ['plan', 14, 20, 200, 300],
      ['table', 230, 20, 268, 180],
      ['bars', 230, 218, 128, 200],
      ['curve', 374, 218, 124, 92],
      ['number', 374, 326, 124, 92],
      ['off', 14, 338, 200, 80],
    ],
  ],
  words: [
    'Air',
    'Water',
    'Heat',
    'Load',
    'Seal',
    'Pump',
    'Feed',
    'Line',
    'Coil',
    'Return',
    'Deck',
    'Vent',
  ],
};

/** Returns a texture with the walls beside one another. */
export function consoles(THREE) {
  const [w, h] = TUNING.size;
  const c = document.createElement('canvas');
  const { fine } = TUNING;
  [c.width, c.height] = [w * TUNING.walls * fine, h * fine];
  const g = c.getContext('2d');
  let seed = 11;
  const any = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const { ink } = TUNING;
  const font = (px, much = 400) => {
    g.font = `${much} ${px}px "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
  };
  const word = () => TUNING.words[Math.floor(any() * TUNING.words.length)];
  const draws = {
    off() {},
    table(x, y, wide, high) {
      font(13, 600);
      g.fillStyle = ink.text;
      g.fillText(`${word()} ${1 + Math.floor(any() * 9)}`, x + 10, y + 19);
      font(10.5);
      for (let r = y + 38; r < y + high - 6; r += 14) {
        g.fillStyle = ink.low;
        g.fillRect(x + 8, r + 4, wide - 16, 0.7);
        g.fillStyle = ink.line;
        g.fillText(`${word()} ${Math.floor(any() * 40)}`, x + 10, r);
        g.fillStyle = ink.text;
        g.fillText((any() * 100).toFixed(1), x + wide * 0.46, r);
        g.fillText((any() * 9).toFixed(2), x + wide * 0.66, r);
        g.fillStyle = any() < 0.12 ? ink.warn : ink.good;
        g.fillRect(x + wide - 24, r - 7, 11, 7);
      }
    },
    curve(x, y, wide, high) {
      g.strokeStyle = ink.low;
      g.lineWidth = 0.7;
      g.beginPath();
      for (let i = 1; i < 8; i++) {
        g.moveTo(x + (wide * i) / 8, y + 22);
        g.lineTo(x + (wide * i) / 8, y + high - 12);
      }
      for (let i = 0; i < 5; i++) {
        const l = y + 24 + ((high - 38) * i) / 4;
        g.moveTo(x + 8, l);
        g.lineTo(x + wide - 8, l);
      }
      g.stroke();
      font(10.5);
      g.fillStyle = ink.text;
      g.fillText(word(), x + 9, y + 15);
      for (const [colour, much] of [
        [ink.line, 0.3],
        [ink.warn, 0.16],
      ]) {
        const [a, b, d] = [any() * 6, any() * 6, 0.35 + any() * 0.3];
        g.strokeStyle = colour;
        g.lineWidth = 1.5;
        g.beginPath();
        for (let i = 0; i <= wide - 18; i += 2) {
          const q = i / wide;
          const v =
            d +
            much * (0.6 * Math.sin(q * 9 + a) + 0.3 * Math.sin(q * 27 + b) + 0.2 * (any() - 0.5));
          g.lineTo(x + 9 + i, y + 26 + (high - 42) * Math.min(1, Math.max(0, v)));
        }
        g.stroke();
      }
    },
    number(x, y, wide, high) {
      font(10.5);
      g.fillStyle = ink.line;
      g.fillText(word(), x + 9, y + 16);
      font(Math.min(34, high * 0.4), 300);
      g.fillStyle = ink.text;
      g.fillText((any() * 99).toFixed(1), x + 9, y + 20 + high * 0.38);
      g.fillStyle = ink.low;
      g.fillRect(x + 9, y + high - 14, wide - 18, 4);
      g.fillStyle = ink.good;
      g.fillRect(x + 9, y + high - 14, (wide - 18) * (0.3 + 0.6 * any()), 4);
    },
    bars(x, y, wide, high) {
      font(10.5);
      g.fillStyle = ink.text;
      g.fillText(word(), x + 9, y + 15);
      const n = Math.floor((wide - 18) / 11);
      for (let i = 0; i < n; i++) {
        const v = 0.25 + 0.65 * any();
        g.fillStyle = v > 0.82 ? ink.warn : ink.line;
        g.fillRect(x + 9 + i * 11, y + high - 10 - (high - 36) * v, 6, (high - 36) * v);
      }
    },
    /** A piece of the ship from above. */
    plan(x, y, wide, high) {
      g.strokeStyle = ink.line;
      g.lineWidth = 1.2;
      const [m, u] = [x + wide / 2, wide * 0.2];
      g.beginPath();
      g.moveTo(m, y + 14);
      g.lineTo(m + u, y + high * 0.24);
      g.lineTo(m + u, y + high * 0.82);
      g.lineTo(m + u * 0.6, y + high - 12);
      g.lineTo(m - u * 0.6, y + high - 12);
      g.lineTo(m - u, y + high * 0.82);
      g.lineTo(m - u, y + high * 0.24);
      g.closePath();
      g.stroke();
      g.strokeStyle = ink.low;
      for (let i = 0; i < 9; i++) {
        const l = y + high * (0.27 + 0.062 * i);
        g.strokeRect(m - u * 0.86, l, u * 0.8, high * 0.045);
        g.strokeRect(m + u * 0.06, l, u * 0.8, high * 0.045);
        if (any() < 0.3) {
          g.fillStyle = any() < 0.3 ? ink.warn : ink.good;
          g.fillRect(m + (any() < 0.5 ? -u * 0.8 : u * 0.12), l + 2, u * 0.68, high * 0.045 - 4);
        }
      }
      font(9);
      g.fillStyle = ink.text;
      for (let i = 0; i < 5; i++) g.fillText(word(), x + 8, y + high * (0.3 + 0.13 * i));
    },
  };
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, h);
  TUNING.layout.forEach((wall, n) => {
    for (const one of wall) {
      const kind = one[0];
      const [x, y, wide, high] = one.slice(1).map((v) => v * fine);
      g.save();
      g.beginPath();
      g.roundRect(n * w * fine + x, y, wide, high, 5);
      g.fillStyle = kind === 'off' ? '#030405' : TUNING.back;
      g.fill();
      g.clip();
      draws[kind](n * w * fine + x, y, wide, high);
      g.restore();
    }
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.wrapS = THREE.RepeatWrapping;
  return map;
}
