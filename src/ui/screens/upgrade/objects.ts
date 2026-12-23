/** The things on sale, as drawings for `paintObject`. All of them stand in a 60 by 60 box. */
import { box, oval, type Piece } from '../../paint/object';

/** Paint pots. One set for every object, so they look like they come from one kitchen. */
const C = {
  red: '#e8413c',
  orange: '#f5872b',
  yellow: '#ffc933',
  cream: '#fbe6bd',
  green: '#5fb648',
  teal: '#23a7a0',
  blue: '#3b82d9',
  ice: '#a5e3f2',
  violet: '#8a55c9',
  pink: '#f27ba5',
  brown: '#a5602f',
  toast: '#e0a052',
  steel: '#a9b4cc',
  iron: '#5d6484',
  ink: '#1b0d26',
  white: '#fffaf0',
};
const flat = { flat: true } as const;
const small = { depth: 0.5 } as const;
const line = (tube: number) => ({ flat: true, tube }) as const;
const tube = (width: number) => ({ tube: width }) as const;

/** A cratered little planet, the thing most of these gadgets are used on. */
const planet = (x: number, y: number, r: number, color: string): Piece[] => [
  [oval(x, y, r), color],
  [oval(x - r * 0.3, y - r * 0.2, r * 0.22, r * 0.17), '#00000038', flat],
  [oval(x + r * 0.3, y + r * 0.3, r * 0.27, r * 0.2), '#00000038', flat],
];
const flame = (x: number, y: number, s: number): Piece[] => [
  [
    `M${x} ${y - s}c${s * 0.2} ${s * 0.5} ${s * 0.8} ${s * 0.7} ${s * 0.7} ${s * 1.3}a${s * 0.7} ${s * 0.65} 0 0 1 ${-s * 1.4} 0c0 ${-s * 0.4} ${s * 0.25} ${-s * 0.5} ${s * 0.3} ${-s * 0.75}c${s * 0.2} ${s * 0.1} ${s * 0.2} ${s * 0.2} ${s * 0.3} ${s * 0.3}z`,
    C.orange,
  ],
  [oval(x, y + s * 0.45, s * 0.32, s * 0.36), '#ffe27a', flat],
];
const arrow = (x: number, y: number, s: number, turn = 0): string => {
  const at = (px: number, py: number) => {
    const [c, n] = [Math.cos(turn), Math.sin(turn)];
    return `${(x + s * (px * c - py * n)).toFixed(1)} ${(y + s * (px * n + py * c)).toFixed(1)}`;
  };
  return `M${at(-1, -0.35)}L${at(0, -0.35)}L${at(0, -0.9)}L${at(1, 0)}L${at(0, 0.9)}L${at(0, 0.35)}L${at(-1, 0.35)}z`;
};
const bolt = (x: number, y: number, s: number): string =>
  `M${x + s * 0.2} ${y - s}L${x - s * 0.6} ${y + s * 0.15}H${x - s * 0.05}L${x - s * 0.3} ${y + s}L${x + s * 0.65} ${y - s * 0.25}H${x + s * 0.1}L${x + s * 0.6} ${y - s}z`;
const flake = (x: number, y: number, r: number): string => {
  let d = '';
  for (let i = 0; i < 3; i++) {
    const [c, n] = [Math.cos((i * Math.PI) / 3) * r, Math.sin((i * Math.PI) / 3) * r];
    d += `M${(x - c).toFixed(1)} ${(y - n).toFixed(1)}L${(x + c).toFixed(1)} ${(y + n).toFixed(1)}`;
  }
  return d;
};
const face = (x: number, y: number, s: number): Piece[] => [
  [oval(x - s, y, s * 0.3, s * 0.42) + oval(x + s, y, s * 0.3, s * 0.42), C.ink, flat],
  [`M${x - s * 0.55} ${y + s * 0.6}q${s * 0.55} ${s * 0.7} ${s * 1.1} 0`, C.ink, line(s * 0.28)],
];

const OBJECTS: Record<string, readonly Piece[]> = {
  // Upgrades
  anchor: [
    ['M44 8L22 33', C.cream, tube(3)],
    ['M9 28C6 45 17 55 30 55S52 46 50 29l-8 4c0 9-5 13-12 13S17 41 17 31z', C.iron],
    ['M5 33l3-13 11 9zM55 33l-3-14-11 10z', C.steel],
    ['M26 20h9v30h-9z', C.iron],
    [oval(30.5, 13, 8), C.yellow],
    [oval(30.5, 13, 3), C.ink, flat],
  ],
  coolant: [
    [box(14, 14, 32, 41, 7), C.ice],
    ['M14 34q8-5 16 0t16 0v14a7 7 0 0 1-7 7H21a7 7 0 0 1-7-7z', C.blue],
    [box(20, 5, 20, 10, 3), C.red],
    [flake(30, 36, 11), C.white, line(3.6)],
    ['M20 21v8', C.white, line(3)],
  ],
  thrusters: [
    ...flame(17, 46, 11),
    ...flame(43, 46, 11),
    ['M8 13h18l3 24H5zM34 13h18l3 24H31z', C.steel],
    ['M7 25h20l1 6H6zM33 25h20l1 6H32z', C.red, small],
    [box(12, 5, 36, 11, 4), C.iron],
  ],
  efficiency: [
    ['M30 4C40 18 50 26 50 38a20 19 0 0 1-40 0C10 26 20 18 30 4z', C.teal],
    ['M17 36a13 13 0 0 0 8 13', C.white, line(3.4)],
    [arrow(33, 36, 10, Math.PI / 2), C.yellow, small],
  ],
  tank: [
    [box(11, 13, 38, 43, 9), C.blue],
    ['M11 27h38v15H11z', C.cream, small],
    [bolt(30, 34.5, 7), C.red, flat],
    [box(21, 4, 18, 10, 3), C.yellow],
    ['M18 19v3', C.white, line(3)],
  ],
  plating: [
    ['M30 4l23 7v17c0 15-9 23-23 29C16 51 7 43 7 28V11z', C.steel],
    ['M30 12l15 5v12c0 9-6 15-15 19-9-4-15-10-15-19V17z', C.pink],
    ['M30 38c-10-7-10-15-5-16q4 0 5 4 1-4 5-4c5 1 5 9-5 16z', C.cream, small],
    [oval(13, 16, 1.7) + oval(47, 16, 1.7) + oval(30, 52, 1.7), C.ink, flat],
  ],
  heatShield: [
    ['M15 44c-1-10-5-14-5-26a11 13 0 0 1 22-2l2 14 6-8c5-6 13-1 10 6-3 8-10 9-11 16z', C.red],
    [box(12, 43, 30, 13, 4), C.cream],
    ['M17 49.500h20', C.red, line(2.6)],
    ['M21 33c-7-5-7-11-3-12q2 0 3 3 1-3 3-3c4 1 4 7-3 12z', C.yellow, flat],
  ],
  scoop: [
    ['M34 34L51 52', C.toast, tube(7)],
    [oval(24, 18, 15, 14), C.pink],
    [oval(17, 12, 3.6, 2.4), C.white, flat],
    ['M6 20h36c0 13-8 20-18 20S6 33 6 20z', C.steel],
    ['M13 26c1 4 3 6 6 8', C.white, line(3)],
    ['M28 10l3-3M33 16l4-1M25 16l2 3', C.yellow, line(2.6)],
  ],
  pantry: [
    [box(8, 5, 44, 50, 4), C.brown],
    ['M13 10h34v17H13zM13 32h34v18H13z', '#4a2140', { depth: 0.3 }],
    [box(16, 14, 10, 13, 2), C.red, small],
    ['M29 27c-1-13 14-13 13 0z', C.toast, small],
    [box(16, 37, 12, 13, 3), C.yellow, small],
    [oval(37, 44, 6), C.green, small],
    ['M8 28.500h44', C.toast, tube(3)],
  ],
  hydroponics: [
    ['M30 42V20', C.green, tube(4)],
    ['M29 29C15 31 7 23 7 11c13-1 22 6 22 18z', C.green],
    ['M31 25C30 12 38 3 53 4c1 13-8 21-22 21z', '#86cf4b'],
    [oval(15, 34, 6) + oval(44, 32, 7), C.red, small],
    ['M9 42h42l-5 15H14z', C.orange],
    [box(6, 38, 48, 8, 3), C.toast],
  ],
  predictor: [
    ['M15 45h30l7 11H8z', C.brown],
    [oval(30, 27, 22), C.violet],
    ['M14 33c7 5 14 1 17-6s8-9 13-8', C.yellow, line(3.4)],
    ['M41 12l8 6-8 6z', C.yellow, flat],
    [oval(20, 17, 5, 3), C.white, flat],
  ],
  injector: [
    ['M20 22h20l6 11v18a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5V33z', C.red],
    [box(22, 14, 16, 9, 2), C.green],
    ['M27 14l1-10h4l1 10z', C.green, small],
    [box(14, 33, 32, 17, 1), C.cream, small],
    ...flame(30, 41, 6),
  ],
  deflector: [
    ['M8 18Q30 9 52 18L48 25Q30 18 12 25z', C.yellow],
    ['M30 14V52', C.toast, tube(4)],
    ['M6 27C6 10 17 4 30 4s24 6 24 23q-6-5-12 0-6-5-12 0-6-5-12 0-6-5-12 0z', C.teal],
    ['M22 26C20 13 25 6 30 4c5 2 10 9 8 22q-4-3-8 1-4-4-8-1z', C.cream],
    [oval(8, 43, 4.4) + oval(50, 45, 5.4), C.iron, small],
  ],
  // Perks
  secondBreakfast: [
    [oval(30, 32, 26, 24), C.blue],
    [oval(30, 31, 20, 18), C.cream, { depth: 0.4 }],
    [
      'M14 31c-2-7 5-11 10-9 4-5 14-4 15 1 7-1 10 6 6 10 2 6-5 11-10 8-4 5-13 3-14-2-5 0-8-4-7-8z',
      C.white,
      small,
    ],
    [oval(24, 30, 6), C.yellow, small],
    [oval(36, 33, 6), C.yellow, small],
  ],
  bumperCar: [
    ['M42 28V6', C.steel, tube(3)],
    ['M33 5h17', C.iron, tube(3)],
    ['M50 6l7 6-4 1 3 6', C.yellow, line(2.6)],
    ['M8 42c0-13 8-18 17-18 2 0 4 7 9 7s7-5 11-4c5 1 7 7 7 15z', C.red],
    [oval(26, 21, 6), C.green, small],
    [box(4, 38, 52, 14, 7), C.iron],
    [oval(48, 34, 3.4), C.yellow, small],
  ],
  magnetBoots: [
    ['M8 7h16v24a6 6 0 0 0 12 0V7h16v24a22 22 0 0 1-44 0z', C.red],
    ['M8 7h16v11H8zM36 7h16v11H36z', C.steel],
    ['M13 25v7a17 17 0 0 0 5 11', C.white, line(3)],
  ],
  coldFusion: [
    ['M8 20h36v21a13 13 0 0 1-13 13H21A13 13 0 0 1 8 41z', C.blue],
    ['M44 26c12-2 12 17-1 16', C.blue, tube(4)],
    [oval(26, 20, 18, 6), C.brown],
    [box(17, 10, 10, 10, 2), C.ice, small],
    [box(27, 13, 9, 9, 2), C.ice, small],
    [flake(26, 38, 8), C.white, line(3)],
  ],
  heatSink: [
    ['M19 29V15a10 10 0 0 1 20 0v3', C.steel, tube(6)],
    ['M39 24c4 5 3 8 0 8s-4-3 0-8z', C.ice, small],
    ['M7 34h46v7a14 14 0 0 1-14 14H21A14 14 0 0 1 7 41z', C.white],
    [box(3, 29, 54, 8, 4), C.ice],
    [oval(10, 24, 4), C.red, small],
  ],
  oneMoreLine: [
    ['M34 12L42 2', C.red, tube(3.5)],
    [box(14, 11, 32, 46, 6), C.green],
    [box(17, 7, 26, 7, 2), C.steel],
    [oval(30, 34, 13), C.yellow, small],
    ['M23 41C21 28 36 41 37 27', C.red, line(3.8)],
    ['M31 29l6-6 6 6z', C.red, flat],
    ['M19 17v5', C.white, line(3)],
  ],
  scanner: [
    ['M30 40V54M18 55h24', C.iron, tube(5)],
    ['M7 13C5 31 17 44 36 42z', C.steel],
    ['M7 13C16 9 38 28 36 42 24 44 5 27 7 13z', C.teal],
    ['M23 26L41 11', C.cream, tube(3)],
    [oval(43, 9, 5), C.red, small],
    ['M50 18a14 14 0 0 1-3 11M44 20a8 8 0 0 1-2 5', C.yellow, line(2.8)],
  ],
  leftovers: [
    ['M10 21h40l-5 35H15z', C.toast],
    ['M10 21l7-13 7 6 6-8 6 8 7-6 7 13z', C.cream],
    ...face(30, 36, 7),
  ],
  tipJar: [
    ['M17 14h26c7 6 8 9 8 17v17a8 8 0 0 1-8 8H17a8 8 0 0 1-8-8V31c0-8 1-11 8-17z', C.ice],
    [oval(20, 46, 7) + oval(38, 48, 7), C.yellow, small],
    [oval(30, 42, 8), C.yellow, small],
    [oval(41, 37, 6), C.orange, small],
    [box(14, 9, 32, 8, 3), C.red],
    [oval(30, 5, 5), C.yellow, small],
    ['M16 27v9', C.white, line(3.2)],
  ],
  gourmet: [
    ['M7 43a23 25 0 0 1 46 0z', C.steel],
    [box(3, 42, 54, 9, 4), C.yellow],
    [oval(30, 13, 5), C.yellow, small],
    ['M15 37a16 16 0 0 1 9-12', C.white, line(3.6)],
  ],
  tailwind: [
    ['M14 55V8', C.brown, tube(4)],
    ['M15 9l34 7v14l-34 7z', C.orange],
    ['M24 11l9 2v20l-9 2z', C.white, small],
    ['M42 14.600l7 1.400v14l-7 1.500z', C.white, small],
    ['M28 45h24M32 52h14', C.ice, tube(2.6)],
  ],
  haggler: [
    ['M32 5h22v22L28 54a5 5 0 0 1-7 0L6 38a5 5 0 0 1 0-7z', C.yellow],
    [oval(46, 13, 4), C.ink, flat],
    ['M18 40l17-15', C.red, line(4)],
    [oval(20, 28, 3.4) + oval(33, 38, 3.4), C.red, flat],
    ['M46 13c6-9 12-8 12-2', C.cream, line(2.4)],
  ],
  whipcrack: [
    ['M8 53l11-14', C.brown, tube(8)],
    ['M20 38C38 34 6 19 26 12c13-4 18 6 13 14', C.red, tube(4.5)],
    ['M44 24l4-8 2 8 8-2-6 6 6 5-8-1-2 8-4-7-7 2 5-6z', C.yellow, small],
  ],
  winchMotor: [
    [box(5, 40, 50, 14, 4), C.iron],
    ['M14 14h28v26H14z', C.toast],
    ['M21 14v26M28 14v26M35 14v26', C.brown, line(2.6)],
    [box(7, 8, 9, 38, 4), C.red],
    [box(40, 8, 9, 38, 4), C.red],
    ['M49 27h6V13', C.steel, tube(4)],
    [oval(55, 11, 4), C.yellow, small],
  ],
  flywheel: [
    [oval(30, 30, 26), C.orange],
    [oval(30, 30, 17), '#4a2140', { depth: 0.4 }],
    ['M30 14v32M16 22l28 16M44 22L16 38', C.yellow, tube(4)],
    [oval(30, 30, 7), C.red, small],
  ],
  afterburner: [
    ...flame(13, 46, 10),
    ['M16 27l-9 7 9 3zM33 44l-7 9-3-9z', C.red, small],
    ['M53 6c1 18-8 29-22 38L16 29C25 15 36 5 53 6z', C.cream],
    ['M53 6c0 6-1 11-3 16L37 9c5-2 10-3 16-3z', C.red],
    [oval(35, 25, 5.4), C.ice, small],
  ],
  chainLightning: [
    [oval(13, 44, 10), C.violet],
    [oval(47, 44, 10), C.teal],
    [oval(30, 13, 10), C.pink],
    [bolt(30, 35, 17), C.yellow],
  ],
  ricochetPlating: [
    ['M2 57a34 24 0 0 1 56 0z', C.violet],
    [oval(18, 51, 4, 2) + oval(40, 52, 5, 2), '#00000038', flat],
    ['M7 7l16 25', C.ice, tube(4)],
    ['M23 39l-9-1 7-4-3-7 7 3 4-7 3 7 8-1-5 6 5 5-9-1z', C.yellow, small],
    [arrow(43, 18, 15, -0.95), C.red, small],
  ],
  solarSail: [
    ['M14 41h34l-6 12H20z', C.brown],
    ['M31 42V5', C.toast, tube(3.5)],
    ['M34 5c19 5 24 20 17 32H34z', C.orange],
    ['M34 17c13 1 18 5 19 10l-1 5H34z', C.cream, small],
    ['M28 11v26H11C13 25 18 16 28 11z', C.yellow],
    [oval(9, 9, 6), C.yellow, small],
    ['M4 57q6-5 12 0t12 0 12 0 14-1', C.ice, tube(2.6)],
  ],
  gravitySurfer: [
    ...planet(24, 48, 13, C.violet),
    ['M30 18l-3 12M27 29l-6 7M28 29l9 3M31 19l-10 5M31 19l11-1', C.green, tube(4)],
    ['M3 34c18 7 38-1 52-20 4 13-14 31-46 28-4-1-6-4-6-8z', C.yellow],
    ['M15 38c13 0 25-6 34-15', C.red, line(3.4)],
    [oval(32, 11, 9, 8), C.green, small],
    [oval(29, 10, 2.8) + oval(36, 10, 2.8), C.white, flat],
    [oval(30, 10.5, 1.3) + oval(37, 10.5, 1.3), C.ink, flat],
  ],
  longLine: [
    ['M42 32h16v10', C.yellow, tube(5)],
    ['M52 46h10v5H52z', C.red, small],
    [box(5, 9, 41, 41, 11), C.red],
    [oval(26, 29, 12), C.cream, small],
    [arrow(26, 29, 9), C.ink, flat],
    ['M12 20v-1a4 4 0 0 1 4-4', C.white, line(3)],
  ],
  coldLine: [
    [oval(30, 27, 23), C.ice],
    [oval(30, 27, 13), '#2b3f86', { depth: 0.4 }],
    [oval(30, 27, 18), C.blue, line(2.6)],
    ['M12 40h9l-4 14zM22 45h10l-5 14zM34 43h11l-6 13z', C.white, small],
    [flake(30, 26, 9), C.white, line(3.2)],
  ],
  cometTail: [
    ['M46 12L3 27l14 3L4 43l16-2-6 14 38-26z', C.orange],
    ['M44 16L15 34l12-1-5 9 24-14z', C.yellow, flat],
    ...planet(43, 20, 13, C.teal),
  ],
  doubleDodge: [
    [arrow(20, 38, 17), C.teal],
    [arrow(40, 21, 17), C.yellow],
  ],
  wreckingBall: [
    ['M54 3L38 19', C.steel, tube(5)],
    [oval(27, 32, 20), C.iron],
    [oval(19, 24, 6, 4), C.steel, flat],
    [box(33, 12, 10, 8, 2), C.steel, small],
    ['M44 41l11-3 2 11-9 4zM5 48l7-2 3 9-9 2z', C.brown, small],
  ],
  secondHelping: [
    [oval(18, 25, 10), C.toast, small],
    [oval(41, 25, 10), C.toast, small],
    [oval(30, 18, 11), C.brown, small],
    ['M4 32c8-9 15 3 26-2s18 7 26 2l-3 7H7z', C.red, small],
    ['M4 33h52c0 14-10 23-26 23S4 47 4 33z', C.yellow],
    ['M43 3h7v6h6v7h-6v6h-7v-6h-6V9h6z', C.green, small],
    ['M12 40c2 5 5 8 9 10', C.white, line(3)],
  ],
  // Supplies
  repair: [
    ['M8 39L39 8a9 9 0 0 1 13 13L21 52A9 9 0 0 1 8 39z', C.toast],
    ['M21 26l13 13 10-10-13-13z', C.cream, small],
    [oval(33, 23, 1.6) + oval(27, 29, 1.6) + oval(38, 28, 1.6) + oval(32, 34, 1.6), C.brown, flat],
    [oval(15, 39, 1.5) + oval(21, 45, 1.5) + oval(45, 15, 1.5), C.brown, flat],
  ],
  refuel: [
    ['M39 34h6v13a4 4 0 0 0 9 0V24l-8-9', C.iron, tube(4)],
    [box(7, 6, 32, 49, 5), C.red],
    [box(13, 12, 20, 13, 2), C.cream, small],
    ['M16 21l10-6', C.ink, line(2.6)],
    ['M23 30c5 7 8 9 8 13a8 7 0 0 1-16 0c0-4 3-6 8-13z', C.yellow, small],
    [box(3, 52, 40, 6, 2), C.iron],
  ],
  rations: [
    ['M20 20C18 3 42 3 40 20', C.steel, line(3)],
    ['M9 20h42l-6 36H15z', C.white],
    ['M9 20l9-8 12 8 12-8 9 8z', C.cream],
    ['M20 42c0-13 20-13 20 0z', C.red, small],
    ['M19 46h22', C.red, line(3.6)],
  ],
  tip: [
    [oval(25, 48, 20, 8), C.orange],
    [oval(27, 41, 20, 8), C.yellow],
    [oval(24, 34, 20, 8), C.yellow],
    ['M41 5l11 6v13l-11 6-11-6V11z', C.steel],
    [oval(41, 17.5, 4.5), C.ink, flat],
  ],
};

export const objectFor = (id: string): readonly Piece[] | undefined => OBJECTS[id];

/** The patch of paint behind an object: a flat colour that the object stands out from. */
const SWATCH: Record<string, string> = {
  [C.red]: '#2f8f94',
  [C.orange]: '#4a5cc0',
  [C.yellow]: '#7a4fb8',
  [C.cream]: '#d2577f',
  [C.green]: '#e39a34',
  [C.teal]: '#e88a4a',
  [C.blue]: '#eab13a',
  [C.ice]: '#d9534e',
  [C.violet]: '#e6ad3c',
  [C.pink]: '#2f8f94',
  [C.brown]: '#4aa39a',
  [C.toast]: '#4f6fc4',
  [C.steel]: '#e08b3e',
  [C.iron]: '#e3a53a',
  [C.white]: '#4a8fc8',
};
const PLAIN = '#5b62b5';

/** The first piece names the paint. */
export const swatchOf = (id: string): string => SWATCH[OBJECTS[id]?.[0]?.[1] ?? ''] ?? PLAIN;
