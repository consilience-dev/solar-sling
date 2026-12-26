import {
  Color,
  CustomBlending,
  GLSL3,
  Mesh,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  type Texture,
  Vector2,
} from 'three';
import type { RenderContext } from '../core/types';
import fragment from './recorded-fire.glsl?raw';
import vertex from './recorded-fire.vert.glsl?raw';

const TUNING = {
  /** Colour laid over the fire. The tonemap pales bright light, so it starts out deeper than life. */
  glow: [1.6, 0.78, 0.27] as const,
  /** The last smoke thins away over this many frames, so that the film never ends with a jump. */
  fadeFrames: 14,
  /** Sharpness of the film seen at a slant or from afar. */
  anisotropy: 4,
};

/** What `tools/fire/pack.py` writes next to the sheets. */
export interface FilmFacts {
  columns: number;
  frames: number;
  fps: number;
  flowRange: number;
  /** Mean linear light of each frame, for a lamp in the scene. */
  light: number[][];
}
export interface FilmSheets {
  fire: Texture;
  smoke: Texture;
  flow: Texture;
}

/** The light of a film at any moment, between frames too. Returns `out`. */
export function filmLight(film: FilmFacts, frame: number, out: Color): Color {
  const at = Math.min(Math.max(frame, 0), film.frames - 1);
  const a = film.light[Math.floor(at)]!;
  const b = film.light[Math.min(Math.floor(at) + 1, film.frames - 1)]!;
  const mix = (i: number) => a[i]! + (b[i]! - a[i]!) * (at % 1);
  return out.setRGB(mix(0), mix(1), mix(2));
}

/** A fire that was simulated once and is played back: three sheets of frames on one card. */
export class RecordedFire {
  readonly object: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(
    ctx: RenderContext,
    readonly film: FilmFacts,
    sheets: FilmSheets,
    size: number,
  ) {
    for (const sheet of Object.values(sheets) as Texture[]) {
      sheet.colorSpace = NoColorSpace;
      sheet.flipY = false;
      sheet.anisotropy = TUNING.anisotropy;
    }
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: {
        tFire: { value: sheets.fire },
        tSmoke: { value: sheets.smoke },
        tFlow: { value: sheets.flow },
        uGrid: { value: new Vector2(film.columns, film.frames / film.columns) },
        uFrames: { value: film.frames },
        uFrame: { value: 0 },
        uShare: { value: 1 },
        uFlowRange: { value: film.flowRange },
        uGlow: { value: new Color(...TUNING.glow) },
        uKey: { value: new Color() },
        uAround: { value: new Color() },
        uSize: { value: size },
      },
      vertexShader: vertex,
      fragmentShader: ctx.glsl(fragment),
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    this.object = new Mesh(new PlaneGeometry(1, 1), material);
    this.object.frustumCulled = false;
  }

  /** `frame` can lie between two frames. Before the first and after the last there is nothing to see. */
  show(frame: number): void {
    const left = this.film.frames - 1 - frame;
    this.object.visible = frame >= 0 && left > 0;
    const { uFrame, uShare } = this.object.material.uniforms;
    uFrame!.value = Math.max(0, frame);
    uShare!.value = Math.min(1, Math.max(0, left / TUNING.fadeFrames));
  }

  /** Light of the place on the smoke: from the key side, and from all round. */
  lit(key: Color, around: Color): void {
    this.object.material.uniforms.uKey!.value.copy(key);
    this.object.material.uniforms.uAround!.value.copy(around);
  }

  dispose(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
  }
}
