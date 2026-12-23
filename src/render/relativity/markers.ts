import {
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
} from 'three';
import { aberrate } from '@/core/lorentz';
import type { RenderContext } from '../core/types';
import markerFrag from './marker.frag.glsl?raw';
import markerVert from './marker.vert.glsl?raw';
import { testCamera } from './testfield';
import { installRelativityLUTs, setRelativity } from './uniforms';

const TUNING = {
  count: 64,
  markerPx: 5,
  distance: 100,
  /** Markers are chosen to appear within this many degrees of straight ahead, inside the frame. */
  maxApparentDeg: 33,
  goldenAngle: 2.399963229728653,
};

export interface MarkerCheck {
  found: number;
  /** Largest distance in pixels between a marker on screen and its predicted position. */
  worstPx: number;
}

/** Rest directions that end up spread over the frame. Uses tan(a'/2) = k tan(a/2), not `aberrate`. */
function restDirections(beta: number): Vector3[] {
  const k = Math.sqrt((1 - beta) / (1 + beta));
  const maxHalf = (TUNING.maxApparentDeg * Math.PI) / 360;
  return Array.from({ length: TUNING.count }, (_, i) => {
    const seenHalf = maxHalf * Math.sqrt((i + 0.5) / TUNING.count);
    const rest = 2 * Math.atan(Math.tan(seenHalf) / k);
    const around = i * TUNING.goldenAngle;
    return new Vector3(
      Math.sin(rest) * Math.cos(around),
      Math.sin(rest) * Math.sin(around),
      -Math.cos(rest),
    );
  });
}

/**
 * Draws 64 points through `relWorldPosition`, reads the frame back, and compares where each one
 * landed with `core/lorentz.aberrate` projected by the same camera.
 */
export function checkMarkers(
  ctx: RenderContext,
  width: number,
  height: number,
  beta: number,
): MarkerCheck {
  const { renderer, shared } = ctx;
  const camera = testCamera(width, height, false);
  const observer = camera.position;
  installRelativityLUTs(shared);
  const velocity = { x: 0, y: 0, z: -beta };
  setRelativity(shared, velocity, observer, false);

  const rest = restDirections(beta);
  const geometry = new BufferGeometry();
  geometry.setFromPoints(rest.map((d) => d.clone().multiplyScalar(TUNING.distance).add(observer)));
  // Green carries the marker's number; red only keeps it bright enough to see.
  geometry.setAttribute(
    'aCode',
    new Float32BufferAttribute(
      rest.flatMap((_, i) => [1, (i + 1) / 255, 0.4]),
      3,
    ),
  );
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    defines: { MARKER_PX: TUNING.markerPx.toFixed(1) },
    uniforms: { ...shared },
    vertexShader: ctx.glsl(markerVert),
    fragmentShader: ctx.glsl(markerFrag),
    depthTest: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  renderer.setRenderTarget(null);
  renderer.render(new Scene().add(points), camera);

  const pixels = new Uint8Array(width * height * 4);
  const gl = renderer.getContext();
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const sums = rest.map(() => ({ x: 0, y: 0, n: 0 }));
  for (let p = 0; p < width * height; p++) {
    if (pixels[p * 4] === 0) continue;
    const sum = sums[pixels[p * 4 + 1]! - 1];
    if (!sum) continue;
    sum.x += (p % width) + 0.5;
    sum.y += Math.floor(p / width) + 0.5;
    sum.n++;
  }

  let worstPx = 0;
  let found = 0;
  const seen = new Vector3();
  rest.forEach((d, i) => {
    const { x, y, n } = sums[i]!;
    if (n === 0) return;
    found++;
    aberrate(d, velocity, seen);
    seen.multiplyScalar(TUNING.distance).add(observer).project(camera);
    const dx = x / n - ((seen.x + 1) / 2) * width;
    const dy = y / n - ((seen.y + 1) / 2) * height;
    worstPx = Math.max(worstPx, Math.sqrt(dx * dx + dy * dy));
  });
  return { found, worstPx };
}
