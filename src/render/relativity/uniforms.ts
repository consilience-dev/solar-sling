import type { Vec3 } from '@/contracts/math';
import type { SharedUniforms } from '../core/types';
import { makeBlackbodyLUT } from '../luts/blackbody';
import { makeSpectrumLUT } from '../luts/spectrum';

const TUNING = {
  /** Highest speed the shader accepts; the game stops at about 0.995. */
  maxBeta: 0.9995,
  /** Slower than this is drawn as at rest. */
  minBeta: 1e-6,
  /** Brightness exponent scale. The compressed value keeps the picture inside display range. */
  beamExact: 1,
  beamCompressed: 0.6,
};

/** Creates the two lookup textures. `createRenderContext` calls it; three uploads them again after a lost context. */
export function installRelativityLUTs(shared: SharedUniforms): void {
  shared.uBlackbodyLUT.value?.dispose();
  shared.uSpectrumLUT.value?.dispose();
  shared.uBlackbodyLUT.value = makeBlackbodyLUT();
  shared.uSpectrumLUT.value = makeSpectrumLUT();
}

/** Sets the observer for this frame. `betaVecWorld` is the ship's velocity in world axes, c = 1. */
export function setRelativity(
  shared: SharedUniforms,
  betaVecWorld: Readonly<Vec3>,
  camPosWorld: Readonly<Vec3>,
  exactBeaming: boolean,
): void {
  const { x, y, z } = betaVecWorld;
  const speed = Math.sqrt(x * x + y * y + z * z);
  const beta = speed < TUNING.minBeta ? 0 : Math.min(speed, TUNING.maxBeta);
  if (beta > 0) shared.uRelBetaDir.value.set(x / speed, y / speed, z / speed);
  shared.uRelBeta.value = beta;
  shared.uRelGamma.value = 1 / Math.sqrt(1 - beta * beta);
  shared.uRelBeam.value = exactBeaming ? TUNING.beamExact : TUNING.beamCompressed;
  shared.uRelCamPos.value.set(camPosWorld.x, camPosWorld.y, camPosWorld.z);
}
