import { Color, type Group, type Material, Mesh, TorusGeometry, type Vector3 } from 'three';
import { type Form, metal, type Paint, Yard } from './hull';
import { glow, wear } from './model';

/** Round 2 of the look: four shapes for the ship. None has wings or one big engine, and each carries a captive star. */

const gold = () => metal({ color: '#f0b45a', roughness: 0.16 });
const black = () => metal({ color: '#0a0b14', roughness: 0.4, clearcoat: 0 });
const upper = (n: Vector3) => n.y > 0.35 && n.z < 0.35;

/** 1: a saucer drawn out to a prow, in polished silver over deep blue. */
function saucer(): Group {
  const y = new Yard();
  const f: Form = {
    outline: [
      [0, -1.5],
      [0.3, -1.22],
      [0.68, -0.72],
      [0.92, -0.12],
      [0.88, 0.42],
      [0.6, 0.8],
      [0.28, 0.93],
      [0, 0.95],
    ],
    cabin: { wide: 0.4, long: 0.5, at: -0.22, glass: 0.34 },
    high: 0.17,
    deep: 0.17,
    full: [1.5, 2.6],
  };
  const c: Paint = {
    hull: metal({ color: '#dfe6f2', roughness: 0.9, roughnessMap: wear('s1', 0.1, 0.06, 90) }),
    second: metal({ color: '#153a9c', roughness: 0.16 }),
    accent: gold(),
    belly: metal({ color: '#22335f', roughness: 0.25 }),
    trim: metal({ color: '#f6f8ff', roughness: 0.05 }),
    dark: black(),
    power: '#4aa8ff',
  };
  const s = y.hull(f, c, [0.05, 0.12, 0.17, 0.58, 0.63, 0.975], [6, 72, 12, 96, 16], (row, i) =>
    row === 0
      ? c.accent
      : row === 1 || row === 3
        ? c.dark
        : row === 2
          ? c.hull
          : i % 8 === 0
            ? c.hull
            : c.second,
  );
  y.band(s.rim, c.trim);
  y.nose(f, s, c.accent);
  y.cabin(f, c, 0.86);
  y.star([0, 0.17, 0.55], 0.17, c.accent, c.trim, upper);
  for (const k of [-1, 1]) y.engine(k * 0.36, 0.03, 0.96, 0.095, c, `saucer${k}`);
  y.arc([-0.26, 0.03, 0.99], [0.26, 0.03, 0.99], c.power, 'saucer');
  return y.ship;
}

/** 2: a slim drop of dark metal that floats inside two rings of gold. */
function ring(): Group {
  const y = new Yard();
  const f: Form = {
    outline: [
      [0, -1.4],
      [0.2, -1.12],
      [0.4, -0.62],
      [0.48, -0.1],
      [0.44, 0.45],
      [0.3, 0.86],
      [0.14, 0.98],
      [0, 1.0],
    ],
    cabin: { wide: 0.31, long: 0.47, at: -0.32, glass: 0.31 },
    high: 0.19,
    deep: 0.2,
    full: [1.6, 3.2],
  };
  const c: Paint = {
    hull: metal({ color: '#8e97ad', roughness: 0.14 }),
    second: metal({ color: '#2b3040', roughness: 0.18 }),
    accent: gold(),
    belly: metal({ color: '#20242f', roughness: 0.25 }),
    trim: gold(),
    dark: black(),
    power: '#52c4ff',
  };
  const s = y.hull(f, c, [0.05, 0.15, 0.21, 0.66, 0.72, 0.975], [6, 20, 10, 30, 12], (row, i) =>
    row === 0
      ? c.second
      : row === 1
        ? c.accent
        : row === 3
          ? c.dark
          : row === 2 && i % 5 === 0
            ? c.second
            : c.hull,
  );
  y.band(s.rim, c.trim, 0.02);
  y.nose(f, s, c.accent);
  y.cabin(f, c, 0.7);
  y.star([0, 0.19, 0.5], 0.15, c.accent, c.trim, upper);
  const round = (r: number, thick: number, tilt: number, z: number, m: Material) => {
    const t = new Mesh(new TorusGeometry(r, thick, 28, 220), m);
    t.rotation.x = tilt;
    t.position.set(0, 0.04, z);
    t.castShadow = t.receiveShadow = true;
    y.ship.add(t);
  };
  round(0.98, 0.038, 0, 0.18, c.accent);
  round(0.98, 0.0055, 0, 0.2175, glow(c.power, 3.2));
  round(0.945, 0.004, 0, 0.195, glow(c.power, 2.4));
  round(0.84, 0.02, 0.34, 0.18, c.hull);
  // Clamps on the ring, closer together on top, so that up is easy to tell.
  for (const a of [0.35, 0.8, 1.2, 1.94, 2.34, 2.79, 4.0, 4.71, 5.42]) {
    const cuff = new Mesh(new TorusGeometry(0.05, 0.016, 14, 40), c.second);
    cuff.position.set(0.98 * Math.cos(a), 0.04 + 0.98 * Math.sin(a), 0.18);
    cuff.rotation.set(Math.PI / 2, a, 0, 'ZXY');
    y.ship.add(cuff);
  }
  for (const k of [-1, 1]) {
    y.arc([k * 0.46, 0.02, 0.15], [k * 0.95, 0.1, 0.18], c.power, `ring${k}`, 0.3);
    y.engine(k * 0.2, 0.02, 1.0, 0.09, c, `ring-e${k}`);
  }
  y.arc([-0.11, 0.02, 1.03], [0.11, 0.02, 1.03], c.power, 'ring');
  return y.ship;
}

/** 3: a broad arrowhead whose skin turns from teal to violet, lit from between its plates. */
function arrow(): Group {
  const y = new Yard();
  const f: Form = {
    outline: [
      [0, -1.55],
      [0.22, -1.12],
      [0.52, -0.5],
      [0.88, 0.12],
      [1.12, 0.62],
      [1.06, 0.84],
      [0.72, 0.76],
      [0.4, 0.74],
      [0, 0.82],
    ],
    cabin: { wide: 0.32, long: 0.48, at: -0.34, glass: 0.3 },
    high: 0.17,
    deep: 0.12,
    full: [1.3, 2.0],
  };
  const film = { iridescence: 1, iridescenceIOR: 2.1 };
  const c: Paint = {
    hull: metal({
      ...{ color: '#2f1fb8', roughness: 0.2, clearcoat: 0.5, ...film },
      iridescenceThicknessMinimum: 430,
      iridescenceThicknessMaximum: 430,
    }),
    second: metal({ color: '#15162c', roughness: 0.14 }),
    accent: metal({ color: '#e0a070', roughness: 0.14 }),
    belly: metal({ color: '#1a1a38', roughness: 0.25 }),
    trim: metal({ color: '#e0a070', roughness: 0.1 }),
    dark: black(),
    power: '#6f7bff',
    seam: new Color(0.1, 0.9, 2.2),
  };
  const s = y.hull(f, c, [0.05, 0.14, 0.19, 0.55, 0.6, 0.982], [6, 24, 12, 36, 16], (row, i) =>
    row === 0 || row === 1 || row === 3 || (row === 2 && i % 6 === 0) ? c.second : c.hull,
  );
  y.band(s.rim, c.trim, 0.02);
  y.nose(f, s, c.accent);
  y.cabin(f, c, 0.72);
  y.star([0, 0.15, 0.44], 0.15, c.accent, c.second, upper);
  for (const k of [-1, 1]) y.engine(k * 0.32, 0.03, 0.86, 0.095, c, `arrow${k}`);
  y.arc([-0.22, 0.03, 0.89], [0.22, 0.03, 0.89], c.power, 'arrow');
  return y.ship;
}

/** 4: a comet of mirror and copper. Its whole tail is the caged star, and the engines sit on either side. */
function comet(): Group {
  const y = new Yard();
  const f: Form = {
    outline: [
      [0, -1.35],
      [0.3, -1.18],
      [0.52, -0.75],
      [0.58, -0.25],
      [0.52, 0.2],
      [0.34, 0.5],
      [0.16, 0.58],
      [0, 0.6],
    ],
    cabin: { wide: 0.38, long: 0.5, at: -0.5, glass: 0.34 },
    high: 0.2,
    deep: 0.26,
    full: [2.0, 2.4],
  };
  const c: Paint = {
    hull: metal({ color: '#cfd8ea', roughness: 0.06 }),
    second: metal({ color: '#d0764a', roughness: 0.14 }),
    accent: metal({ color: '#d0764a', roughness: 0.14 }),
    belly: metal({ color: '#5a4a58', roughness: 0.2 }),
    trim: metal({ color: '#f0a878', roughness: 0.08 }),
    dark: black(),
    power: '#58b8ff',
  };
  const s = y.hull(f, c, [0.05, 0.13, 0.19, 0.72, 0.77, 0.975], [6, 60, 8, 72, 10], (row, i) =>
    row === 1 ? c.dark : row === 0 || row === 3 || (row === 4 && i === 0) ? c.second : c.hull,
  );
  y.band(s.rim, c.trim, 0.02);
  y.nose(f, s, c.accent);
  y.cabin(f, c, 0.84);
  y.star([0, 0.04, 0.78], 0.33, c.accent, c.hull, (n) => n.z < 0.15 || n.y < -0.45);
  for (const k of [-1, 1]) y.engine(k * 0.5, 0, 0.62, 0.1, c, `comet${k}`, 0.55);
  return y.ship;
}

export const SHAPES: Record<string, () => Group> = { saucer, ring, arrow, comet };
