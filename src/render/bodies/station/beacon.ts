import { BoxGeometry, TorusGeometry } from 'three';
import type { Glow, StationModel } from './model';
import { type Look, Mat, type P3, Parts, Rig } from './parts';

const COLORS = {
  cream: '#f6e2c8',
  coral: '#e2574c',
  steel: '#c9c4de',
  plum: '#4a1c52',
  panel: '#2f4fa8',
  lamp: '#ffe0a8',
};
const TUNING = { segments: 28, legs: 3, lampHeight: 0.78, beamLength: 1.7 };

/** Navigation buoy: a striped float, a tripod, a turning lamp and two little solar wings. */
export function buildBeacon(): StationModel {
  const parts = new Parts();
  const glows: Glow[] = [];
  const n = TUNING.segments;
  const chrome: Look = { mat: Mat.Chrome, color: COLORS.steel, outline: true };
  parts.lathe(
    [
      [0, -0.85],
      [0.05, -0.83],
      [0.08, -0.7],
      [0.16, -0.62],
      [0.2, -0.45],
      [0.34, -0.32],
    ],
    n,
    chrome,
  );
  parts.lathe(
    [
      [0.32, -0.34],
      [0.45, -0.31],
      [0.54, -0.23],
      [0.57, -0.13],
      [0.54, -0.03],
      [0.45, 0.05],
      [0.32, 0.08],
    ],
    n * 2,
    { mat: Mat.Stripes, rig: Rig.Ring, color: COLORS.coral, repeat: [8, 1], outline: true },
  );
  parts.lathe(
    [
      [0.33, 0.07],
      [0.26, 0.14],
      [0.2, 0.17],
      [0, 0.18],
    ],
    n,
    chrome,
  );
  for (let i = 0; i < TUNING.legs; i++) {
    const a = ((i + 0.5) / TUNING.legs) * Math.PI * 2;
    parts.bar(
      [Math.sin(a) * 0.24, 0.12, Math.cos(a) * 0.24],
      [Math.sin(a) * 0.12, 0.6, Math.cos(a) * 0.12],
      0.03,
      chrome,
      7,
    );
  }
  parts.lathe(
    [
      [0.1, 0.57],
      [0.21, 0.59],
      [0.22, 0.63],
      [0.14, 0.65],
    ],
    20,
    { mat: Mat.Paint, color: COLORS.cream, spill: 0.8, outline: true },
  );
  const lamp: P3 = [0, TUNING.lampHeight, 0];
  parts.ball(lamp, 0.155, { mat: Mat.Lamp, rig: Rig.Rotor, color: COLORS.lamp, outline: true }, 16);
  parts.add(
    new TorusGeometry(0.17, 0.018, 6, 20),
    { ...chrome, rig: Rig.Rotor, outline: false },
    { at: lamp },
  );
  parts.lathe(
    [
      [0.17, 0.92],
      [0.12, 0.98],
      [0, 1.02],
    ],
    20,
    { mat: Mat.Paint, color: COLORS.coral, outline: true },
  );
  for (const side of [-1, 1]) {
    parts.bar([side * 0.5, -0.13, 0], [side * 0.64, -0.13, 0], 0.03, chrome, 6);
    parts.add(
      new BoxGeometry(0.34, 0.03, 0.4),
      { mat: Mat.Panels, color: COLORS.panel, repeat: [3, 3], outline: true },
      { at: [side * 0.81, -0.13, 0], turn: [0.25, 0, 0] },
    );
    glows.push({
      kind: 'beam',
      at: lamp,
      toward: [side, 0, 0],
      size: 0.4,
      length: TUNING.beamLength,
      color: '#ffdca0',
      strength: 0.8,
      rig: Rig.Rotor,
    });
  }
  glows.push({
    kind: 'halo',
    at: lamp,
    size: 0.55,
    color: COLORS.lamp,
    strength: 0.7,
    rig: Rig.Body,
  });
  return {
    parts,
    glows,
    lift: [0.55, 0.2],
    shift: -0.04,
    signAt: [0, 0, 0],
    rotorAt: [0, 0],
    ringRate: 0.05,
    rotorRate: 0.3,
    sway: 0,
    lamp: { at: [0, TUNING.lampHeight, 0.2], onSign: false, color: COLORS.lamp, reach: 0.4 },
  };
}
