import { MeshStandardMaterial } from 'three';
import worn from './worn.glsl?raw';

/** The frame of a window: half the width and height of its pane, how round it is, and where its three steps end. */
export interface Frame {
  pane: readonly [number, number, number];
  steps: readonly number[];
  /** How much smaller than it was built it stands in the scene. */
  small: number;
}
/** Hulls are seen from further off than a window's frame, so that all wear on them is this much larger. */
const TUNING = { large: 0.32, panel: [3.4, 4.6], seam: 0.045 } as const;

/**
 * Metal with years of wear on it. The steps of a window's frame are known to it: their edges are rubbed bare and dirt
 * sits in their corners. Without a frame it is a hull in metres, laid with panels, unless it `hasPlates` of its own:
 * then each has its tone in its corners' colour, and its place in metres in `uv`. `old` is how much of this shows.
 */
export function wornMetal(
  p: { color: string; metalness: number; roughness: number },
  old: number,
  frame?: Frame,
  hasPlates = false,
) {
  const m = new MeshStandardMaterial(p);
  const n = (x: number) => x.toFixed(4);
  m.customProgramCacheKey = () => `worn ${old} ${frame ? 'frame' : hasPlates ? 'plates' : 'hull'}`;
  m.vertexColors = hasPlates;
  // Where a place is, flat on the frame, or on the side of the hull that it belongs to.
  const place = frame
    ? `vec3 P = vOld; float away = paneFar(P.xy, vec3(${frame.pane.map(n).join(', ')})), level = smoothstep(0.6, 0.95, abs(vSide.z));
        vec3 rim = abs(vec3(away) - vec3(${frame.steps.map(n).join(', ')})); float edge = min(min(rim.y, rim.z), rim.x);
        float corner = smoothstep(0.022, 0.0, min(abs(away - ${n(frame.steps[0]!)} + 0.006), abs(away - ${n(frame.steps[1]!)} + 0.006)) - 0.012 * wf(P * 11.0 + 3.0, 5)), laid = 1.0;`
    : `vec3 A = abs(vSide); vec2 flat1 = A.y > 0.6 ? vOld.xz : A.x > A.z ? vOld.zy : vOld.xy; vec3 P = vec3(flat1, dot(floor(A * 1.6), vec3(3.0, 7.0, 11.0))) * ${n(TUNING.large)};
        float row = floor(flat1.y / ${n(TUNING.panel[1])}), across = flat1.x / ${n(TUNING.panel[0])};
        vec2 in1 = vec2(fract(across) * ${n(TUNING.panel[0])}, fract(flat1.y / ${n(TUNING.panel[1])}) * ${n(TUNING.panel[1])}); float gap = ${hasPlates ? '9.0' : `min(min(in1.x, in1.y), min(${n(TUNING.panel[0])} - in1.x, ${n(TUNING.panel[1])} - in1.y))`};
        float seam1 = smoothstep(${n(TUNING.seam)}, ${n(TUNING.seam * 0.4)}, gap), laid = ${hasPlates ? '1.0' : '(1.0 - 0.8 * seam1) * (0.8 + 0.36 * w1(vec3(floor(across), row, 5.0)))'};
        float level = 1.0, edge = 0.05 * smoothstep(0.0, 0.10, gap) + 0.004, corner = 0.8 * smoothstep(0.16, 0.0, gap);`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOld; varying vec3 vSide;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vOld = ${frame ? `(modelMatrix * vec4(position, 1.0)).xyz / ${n(frame.small)}` : hasPlates ? 'vec3(uv, 0.0)' : 'position'}; vSide = ${hasPlates ? 'vec3(0.0, 0.0, 1.0)' : 'normal'};`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vOld; varying vec3 vSide;\n${worn}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        const float old = ${n(old)}; ${place}
        float big = wf(P * 2.3, 4), mid = wf(P * 11.0 + 3.0, 5), fine = wf(P * 75.0, 4), cuts = scratches(P) * old * level;
        // The raised edge of each step is rubbed bare, in places far in.
        float chips = smoothstep(0.715, 0.76, wf(P * 21.0 + 9.0, 5) + 0.16 * smoothstep(0.05, 0.0, edge) + 0.10 * (big - 0.5));
        float bare = old * max(chips, smoothstep(0.008, 0.002, edge + 0.026 * (mid - 0.29)) * mix(0.35, 1.0, level));
        // Dirt gathers where one step meets the wall of the next, and runs down from there.
        float runs = smoothstep(0.52, 0.8, wn(vec3(P.x * 46.0, P.y * 2.2, 2.0)) * 0.75 + 0.45 * big) * step(P.y, 0.75);
        float dirt = old * clamp(0.9 * corner + 0.5 * runs + 0.8 * smoothstep(0.45, 0.68, big + 0.35 * (mid - 0.45)), 0.0, 1.0);
        diffuseColor.rgb *= (${frame ? '0.55 + 0.95 * mid' : '0.88 + 0.24 * mid'}) * laid;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.25, 0.248, 0.245) * (0.6 + 0.8 * fine), bare);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.036, 0.030, 0.025) * (0.6 + 0.8 * mid), dirt * (1.0 - 0.55 * bare));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.49, 0.48), cuts * 0.26);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(mix(roughnessFactor + ${frame ? '0.5' : '0.22'} * (mid - 0.45), 0.36 + 0.25 * fine, max(bare, 0.5 * cuts)) + 0.35 * dirt, 0.18, 1.0);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.85, max(bare, 0.4 * cuts)) * (1.0 - 0.8 * dirt);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Dents, grain, the step where paint has come off, and the scratches.
        float rise = (${frame ? '0.0050' : '0.0012'} * mid + 0.0007 * fine - 0.0010 * bare) * old * ${n(frame ? frame.small : 0.3)};
        vec3 dx1 = dFdx(-vViewPosition), dy1 = dFdy(-vViewPosition), r1 = cross(dy1, normal), r2 = cross(normal, dx1); float det1 = dot(dx1, r1);
        vec3 slope = sign(det1) * (dFdx(rise) * r1 + dFdy(rise) * r2); normal = normalize(abs(det1) * normal - slope);`,
      );
  };
  return m;
}
