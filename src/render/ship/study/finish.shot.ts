import { Color, MeshPhysicalMaterial, type MeshPhysicalMaterialParameters } from 'three';
import { buildStudyShip, type Finish, wear } from './model';
import { shipShot, VIEWS } from './scene';

const mat = (p: MeshPhysicalMaterialParameters) => new MeshPhysicalMaterial(p);

const FINISHES: Record<string, () => Finish> = {
  // Show-car paint: warm cream and deep red under thick lacquer, with chrome.
  lacquer: () => {
    const coat = { clearcoat: 1, clearcoatRoughness: 0.03, metalness: 0 };
    return {
      hull: mat({ color: '#e8d5b0', roughness: 0.4, ...coat }),
      hull2: mat({ color: '#d8c094', roughness: 0.4, ...coat }),
      accent: mat({ color: '#a80f12', roughness: 0.35, ...coat, metalness: 0.35 }),
      belly: mat({ color: '#1b1e52', roughness: 0.35, ...coat, metalness: 0.4 }),
      trim: mat({ color: '#e9edf5', metalness: 1, roughness: 0.07 }),
      dark: mat({ color: '#0c0b14', roughness: 0.6 }),
      engine: mat({ color: '#a7a9b8', metalness: 1, roughness: 0.22 }),
      ink: '#5a0d10',
    };
  },
  // Polished metal that mirrors the sky.
  mirror: () => ({
    hull: mat({
      color: '#e6ebf5',
      metalness: 1,
      roughness: 0.9,
      roughnessMap: wear('m1', 0.09, 0.07, 160),
    }),
    hull2: mat({
      color: '#aeb8cc',
      metalness: 1,
      roughness: 0.9,
      roughnessMap: wear('m2', 0.26, 0.08, 120),
    }),
    accent: mat({
      color: '#ff7a1f',
      metalness: 1,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
    }),
    belly: mat({ color: '#8fa0c8', metalness: 1, roughness: 0.2 }),
    trim: mat({ color: '#f6f8ff', metalness: 1, roughness: 0.04 }),
    dark: mat({ color: '#0a0b12', roughness: 0.5, metalness: 0.5 }),
    engine: mat({ color: '#c08a5c', metalness: 1, roughness: 0.2 }),
    ink: '#141828',
  }),
  // What a real spacecraft is made of: white ceramic, black tiles, gold foil.
  ceramic: () => ({
    hull: mat({ color: '#e4e4e0', roughness: 1, roughnessMap: wear('c1', 0.52, 0.12, 220) }),
    hull2: mat({ color: '#2a2c33', roughness: 1, roughnessMap: wear('c2', 0.45, 0.1, 160) }),
    accent: mat({ color: '#ffb84a', metalness: 1, roughness: 0.24 }),
    belly: mat({ color: '#17181d', roughness: 0.7 }),
    trim: mat({ color: '#9ea3ad', metalness: 1, roughness: 0.32 }),
    dark: mat({ color: '#08080b', roughness: 0.8 }),
    engine: mat({ color: '#8a8078', metalness: 1, roughness: 0.34 }),
    ink: '#d4481c',
  }),
  // Midnight satin that turns teal and violet with the angle, lit from between its plates.
  pearl: () => {
    const film = {
      iridescence: 1,
      iridescenceIOR: 2.1,
      iridescenceThicknessRange: [520, 520] as [number, number],
    };
    return {
      hull: mat({
        color: '#7a7cc8',
        metalness: 0.9,
        roughness: 0.27,
        clearcoat: 0.8,
        clearcoatRoughness: 0.08,
        ...film,
      }),
      hull2: mat({
        color: '#44468c',
        metalness: 0.9,
        roughness: 0.34,
        clearcoat: 0.6,
        clearcoatRoughness: 0.15,
        ...film,
      }),
      accent: mat({
        color: '#101020',
        metalness: 0.6,
        roughness: 0.18,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
      }),
      belly: mat({ color: '#15152c', metalness: 0.8, roughness: 0.3, ...film }),
      trim: mat({ color: '#d9a87a', metalness: 1, roughness: 0.14 }),
      dark: mat({ color: '#05050a', roughness: 0.5 }),
      engine: mat({ color: '#6b6f8c', metalness: 1, roughness: 0.25 }),
      ink: '#ffd9a8',
      seam: new Color(0.1, 0.95, 1.25),
    };
  },
};

const shot = (finish: string, view: string, level = 0, back?: string) =>
  shipShot(
    `finish-${finish}-${view}${level ? `-lens${level}` : ''}`,
    () => buildStudyShip(FINISHES[finish]!()),
    VIEWS[view]!,
    level,
    back,
  );

export default Object.keys(FINISHES)
  .map((f) => shot(f, 'hero'))
  .concat([0, 1, 2].map((l) => shot('lacquer', 'chase', l, 'yellow-star')));
