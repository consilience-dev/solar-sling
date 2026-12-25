import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { CruiseBackdrop, PaletteId, RegionId } from '@/contracts';
import { PALETTES } from '../../../core/palettes';
import { PostChain } from '../../../post/chain';
import { defaultPostParams } from '../../../post/params';
import { setRelativity } from '../../../relativity/uniforms';
import type { ShotContext } from '../../../shots/types';
import { type CruiseSky, createCruiseSky } from '../sky';

/** A leg's backdrop without its nebulae, which belong to another layer. */
export function backdrop(
  regionFrom: RegionId,
  regionTo: RegionId,
  radius: readonly [number, number],
  palettes: readonly [PaletteId, PaletteId],
  starDensity: number,
  seed: number,
  lateral: readonly [number, number] = [0, 0],
): CruiseBackdrop {
  return {
    regionFrom,
    regionTo,
    radiusLyFrom: radius[0],
    radiusLyTo: radius[1],
    lateralFrom: lateral[0],
    lateralTo: lateral[1],
    paletteFrom: palettes[0],
    paletteTo: palettes[1],
    starDensity,
    nebulae: [],
    seed,
  };
}

export const LEGS = {
  localArm: backdrop(
    'localArm',
    'sagittariusArm',
    [26_700, 24_600],
    ['indigo', 'crimson'],
    0.22,
    11,
  ),
  scutum: backdrop(
    'scutumArm',
    'normaArm',
    [18_000, 15_000],
    ['emerald', 'violet'],
    0.4,
    23,
    [0.4, 0.2],
  ),
  bulge: backdrop('bulge', 'bulge', [6000, 2500], ['amber', 'crimson'], 0.72, 37),
  nuclear: backdrop('cmz', 'nuclearCluster', [600, 10], ['rose', 'abyss'], 0.9, 41),
} satisfies Record<string, CruiseBackdrop>;

export interface Panel {
  sky: CruiseSky;
  leg: CruiseBackdrop;
  beta: number;
  progress?: number;
  /** Degrees from the direction of travel, to the right. */
  yaw?: number;
  position?: Vector3;
  /** Its colours are worked out at half size, as in the game. */
  isHalf?: boolean;
}

const FOV = { rest: 70, fast: 82 };

/** Draws panels side by side through the real post chain, each as a separate picture. */
export function drawPanels(shot: ShotContext, panels: readonly Panel[]): void {
  const { ctx, renderer, canvas, ui } = shot;
  const width = Math.floor(shot.width / panels.length);
  const { height } = shot;
  const sheet = document.createElement('canvas');
  sheet.width = shot.width;
  sheet.height = height;
  sheet.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const paper = sheet.getContext('2d')!;
  renderer.setSize(width, height, false);
  const chain = new PostChain(ctx);
  chain.setSize(width, height, width, height);
  panels.forEach((panel, i) => {
    const { sky, leg, beta, progress = 0, yaw = 0, position = new Vector3() } = panel;
    const scene = new Scene();
    scene.add(sky.object);
    const fov = FOV.rest + (FOV.fast - FOV.rest) * beta * beta;
    const camera = new PerspectiveCamera(fov, width / height, 0.5, 60_000);
    camera.position.copy(position);
    camera.rotation.y = (-yaw * Math.PI) / 180;
    camera.updateMatrixWorld();
    setRelativity(ctx.shared, new Vector3(0, 0, -beta), camera.position, false);
    // Only the `progress` matters here: the bake was finished before.
    sky.update({ dt: 0 }, progress);
    if (panel.isHalf) sky.prepare(camera);
    const params = defaultPostParams();
    params.autoExposure = 1;
    params.aberration = beta;
    params.lift = new Color().lerpColors(
      PALETTES[leg.paletteFrom][0]!,
      PALETTES[leg.paletteTo][0]!,
      progress,
    );
    chain.resetAdaptation();
    chain.render(scene, camera, params, 0);
    paper.drawImage(canvas, i * width, 0);
  });
  chain.dispose();
  ui.append(sheet);
}

/** Mean display brightness, 0..1, of the brightest square of `block` pixels on the canvas. */
export function brightestBlock({ renderer }: ShotContext, block: number): number {
  const gl = renderer.getContext();
  const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
  const pixels = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let worst = 0;
  for (let y0 = 0; y0 + block <= height; y0 += block) {
    for (let x0 = 0; x0 + block <= width; x0 += block) {
      let sum = 0;
      for (let y = y0; y < y0 + block; y++) {
        for (let x = x0; x < x0 + block; x++) {
          const i = (y * width + x) * 4;
          sum += 0.2126 * pixels[i]! + 0.7152 * pixels[i + 1]! + 0.0722 * pixels[i + 2]!;
        }
      }
      worst = Math.max(worst, sum / (255 * block * block));
    }
  }
  return worst;
}

export function makeSky(
  shot: ShotContext,
  leg: CruiseBackdrop,
  part: 'start' | 'all' = 'start',
): CruiseSky {
  const sky = createCruiseSky(leg, shot.ctx);
  sky.bakeNow(part);
  return sky;
}
