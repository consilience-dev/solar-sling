/**
 * Sheets of paper that have been at work: printed with lines, tables and drawings, folded once and opened again, creased by
 * hands, with a stain or a boot on some. Nothing on them can be read. One picture holds all pages, each page a column.
 */
const TUNING = {
  /** Dots of one page, and how many kinds of page there are. */
  page: [512, 724],
  /** Kinds of page: rows of text (share of the height from, to), a table, a drawing, the ink, and the marks on it. */
  kinds: [
    { text: [0.2, 0.92], fold: 0.5, ring: [0.74, 0.8] },
    { text: [0.18, 0.44], table: [0.48, 0.9], fold: 0.34 },
    { text: [0.72, 0.92], plan: [0.17, 0.68], fold: 0.5 },
    { text: [0.16, 0.36], table: [0.4, 0.62], boot: [0.42, 0.66], fold: 0.66 },
  ],
  paper: ['#d9d4c6', '#cfcabc', '#d4d2c9', '#c9c2b0'],
  ink: 'rgba(24,26,32,',
  /** Sizes of sheets (cm): a page, half of it, and a slip. */
  sizes: [
    [14.8, 21],
    [10.5, 14.8],
    [14.8, 21],
    [9.4, 17.5],
  ],
  /** Squares of a sheet, how deep its folds and its creases are (cm). */
  net: [10, 14],
  fold: 0.85,
  crease: 0.42,
};
export const KINDS = TUNING.kinds.length;
export const sizeOf = (i) => TUNING.sizes[i % TUNING.sizes.length];
const chance = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The picture of all pages. */
export function pages({ THREE }) {
  const [W, H] = TUNING.page;
  const c = document.createElement('canvas');
  c.width = W * KINDS;
  c.height = H;
  const g = c.getContext('2d');
  TUNING.kinds.forEach((kind, n) => {
    let at = 0;
    const roll = () => chance(n * 977 + at++, 3);
    const ink = (much) => `${TUNING.ink}${much})`;
    g.save();
    g.beginPath();
    g.rect(W * n, 0, W, H);
    g.clip();
    g.translate(W * n, 0);
    g.fillStyle = TUNING.paper[n];
    g.fillRect(0, 0, W, H);
    // Uneven, as paper is that has been in many hands: darker towards its rim.
    for (let i = 0; i < 60; i++) {
      const [x, y, r] = [roll() * W, roll() * H, 40 + 120 * roll()];
      const s = g.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, `rgba(${i % 2 ? '90,70,40' : '255,250,238'},0.06)`);
      s.addColorStop(1, 'rgba(128,110,80,0)');
      g.fillStyle = s;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    const [left, right] = [W * 0.1, W * 0.9];
    /** One word as a hand's breadth of small strokes: it has the rhythm of print and says nothing. */
    const word = (x, y, long, high, much) => {
      g.fillStyle = ink(much);
      for (let a = x; a < x + long - 2; a += high * 0.62) {
        const tall = roll() < 0.24 ? 1.4 : 1;
        g.fillRect(a, y - high * tall, high * 0.17, high * tall);
        if (roll() < 0.7) g.fillRect(a, y - high * (roll() < 0.5 ? 1 : 0.14), high * 0.42, 1.6);
        if (roll() < 0.5) g.fillRect(a + high * 0.36, y - high, high * 0.15, high);
      }
    };
    const row = (y, from, to, high, much) => {
      for (let x = from; x < to - high * 2; ) {
        const long = Math.min(to - x, high * (1.6 + 5 * roll()));
        word(x, y, long, high, much);
        x += long + high * 0.75;
      }
    };
    // Its head: a bar, a title, and a small box with a number.
    g.fillStyle = ink(0.86);
    g.fillRect(left, H * 0.055, W * 0.13, H * 0.035);
    row(H * 0.083, W * 0.27, W * 0.66, 15, 0.92);
    g.strokeStyle = ink(0.7);
    g.lineWidth = 2;
    g.strokeRect(W * 0.72, H * 0.05, W * 0.18, H * 0.045);
    word(W * 0.74, H * 0.083, W * 0.13, 10, 0.8);
    g.fillRect(left, H * 0.115, right - left, 3);
    {
      const [a, b] = kind.text;
      for (let y = a * H; y < b * H; y += 15.5) {
        if (roll() < 0.13) continue;
        row(
          y,
          left + (roll() < 0.2 ? 22 : 0),
          left + (right - left) * (roll() < 0.22 ? 0.35 + 0.4 * roll() : 1),
          7,
          0.78,
        );
      }
    }
    if (kind.table) {
      const [a, b] = [kind.table[0] * H, kind.table[1] * H];
      const rows = Math.round((b - a) / 20);
      g.fillStyle = ink(0.16);
      g.fillRect(left, a, right - left, 20);
      for (let r = 0; r <= rows; r++) {
        g.fillStyle = ink(0.55);
        g.fillRect(left, a + r * 20, right - left, r < 2 || r === rows ? 2 : 1);
        for (let q = 0; r < rows && q < 4; q++)
          if (roll() < 0.86)
            word(
              left + 7 + (q * (right - left)) / 4,
              a + r * 20 + 14.5,
              26 + 54 * roll(),
              7.5,
              0.8,
            );
      }
      for (let q = 0; q <= 4; q++) {
        g.fillStyle = ink(0.45);
        g.fillRect(left + (q * (right - left - 1)) / 4, a, 1.2, b - a);
      }
    }
    if (kind.plan) {
      // A drawing of a part of the ship: ribs, a shaft, and lines that lead to notes.
      const [a, b] = [kind.plan[0] * H, kind.plan[1] * H];
      const mid = [W * 0.48, (a + b) / 2];
      g.strokeStyle = ink(0.75);
      g.lineWidth = 2;
      g.strokeRect(left, a, right - left, b - a);
      for (const [r, w] of [
        [128, 2.6],
        [112, 1.2],
        [58, 2],
        [22, 2.6],
      ]) {
        g.lineWidth = w;
        g.beginPath();
        for (let q = 0; q <= 8; q++) {
          const s = (q / 8) * 6.2832 + 0.39;
          g.lineTo(mid[0] + r * Math.cos(s) * 1.12, mid[1] + r * Math.sin(s));
        }
        g.stroke();
      }
      for (let q = 0; q < 8; q++) {
        const s = (q / 8) * 6.2832 + 0.39;
        g.lineWidth = 1.3;
        g.beginPath();
        g.moveTo(mid[0] + 24 * Math.cos(s), mid[1] + 22 * Math.sin(s));
        g.lineTo(mid[0] + 143 * Math.cos(s), mid[1] + 128 * Math.sin(s));
        g.stroke();
        const [x, y] = [mid[0] + 175 * Math.cos(s + 0.3), mid[1] + 160 * Math.sin(s + 0.3)];
        word(x - 16, y, 34, 7, 0.8);
      }
    }
    if (kind.ring) {
      g.strokeStyle = 'rgba(92,52,20,0.34)';
      for (const [r, w] of [
        [52, 5],
        [49, 2],
      ]) {
        g.lineWidth = w;
        g.beginPath();
        g.arc(kind.ring[0] * W, kind.ring[1] * H, r, 0.5, 5.9);
        g.stroke();
      }
    }
    if (kind.boot) {
      // The sole of a boot that went over it.
      g.save();
      g.translate(kind.boot[0] * W, kind.boot[1] * H);
      g.rotate(0.42);
      for (let q = -8; q < 9; q++)
        for (const side of [-1, 1]) {
          const wide = 62 - 0.3 * q * q - (q > 2 ? 9 : 0);
          g.fillStyle = `rgba(36,30,26,${0.16 + 0.3 * roll()})`;
          g.fillRect(side > 0 ? 4 : -wide - 4, q * 21, wide, 12);
        }
      g.restore();
    }
    // Where it was folded the print is rubbed off and dirt sits in the line.
    for (const [x, y, w, h] of [
      [0, kind.fold * H, W, 0],
      [W * 0.5, 0, 0, H],
    ]) {
      g.fillStyle = 'rgba(236,230,214,0.5)';
      g.fillRect(x - (w ? 0 : 3), y - (h ? 0 : 3), w || 6, h || 6);
      g.fillStyle = 'rgba(70,56,40,0.42)';
      g.fillRect(x, y, w || 1.5, h || 1.5);
    }
    for (let i = 0; i < 9; i++) {
      // Creases.
      let [x, y] = [roll() * W, roll() * H];
      const way = roll() * 6.28;
      g.strokeStyle = `rgba(72,60,46,${0.14 + 0.2 * roll()})`;
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(x, y);
      for (let q = 0; q < 6; q++) {
        x += Math.cos(way + roll() - 0.5) * 34;
        y += Math.sin(way + roll() - 0.5) * 34;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    g.restore();
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Sheet `i`, upright: its print faces z. It carries `page`, its place in the picture of all pages. */
export function sheet({ THREE }, i, size = sizeOf(i)) {
  const [w, h] = size;
  const kind = i % KINDS;
  const g = new THREE.PlaneGeometry(w, h, ...TUNING.net);
  const [at, uv] = [g.attributes.position, g.attributes.uv];
  const page = new Float32Array(at.count * 2);
  const c = (n) => chance(i + 41, n);
  const { fold } = TUNING.kinds[kind];
  // Creases run through it at any angle: the paper is a little higher on one side of each and falls off again.
  const lines = [0, 1, 2, 3].map((n) => ({
    way: c(n) * 3.14,
    off: (c(n + 7) - 0.5) * h * 0.6,
    high: TUNING.crease * (c(n + 11) < 0.5 ? -1 : 1) * (0.4 + c(n + 17)),
  }));
  for (let j = 0; j < at.count; j++) {
    const [x, y] = [at.getX(j), at.getY(j)];
    const [u, v] = [uv.getX(j), uv.getY(j)];
    page.set([(kind + 0.004 + 0.992 * u) / KINDS, v], j * 2);
    let z =
      TUNING.fold *
      (Math.max(0, 1 - Math.abs(1 - v - fold) * 4) + Math.max(0, 1 - Math.abs(u - 0.5) * 3) * 0.55);
    for (const l of lines) {
      const off = Math.abs(x * Math.cos(l.way) + y * Math.sin(l.way) - l.off);
      z += l.high * Math.max(0, 1 - off / 3.4);
    }
    at.setZ(j, z);
  }
  g.setAttribute('page', new THREE.BufferAttribute(page, 2));
  g.computeVertexNormals();
  return g;
}
