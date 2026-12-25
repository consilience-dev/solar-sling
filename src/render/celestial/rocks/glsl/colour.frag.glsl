// What the colour of a rock needs to know: ridges, dust in hollows, broken edges and stains.
#include <rock-shape>
uniform int uFace;
uniform float uInner;
uniform float uRim;
uniform vec4 uYoung[YOUNG]; // young craters of ground: the way, and how wide; 0 for none

out vec4 outColor;
void main() {
  vec3 p = faceWay(uFace, (gl_FragCoord.xy - uRim) / uInner * 2.0 - 1.0);
  Rock rock = rockAt(p, 0.0);
  // Pale dust that young craters threw out: a blanket round each, and rays that thin out far away.
  float rays = 0.0;
  for (int i = 0; i < YOUNG; i++) {
    vec4 hole = uYoung[i];
    if (hole.w <= 0.0) break;
    vec3 off = p - hole.xyz;
    float d = length(off) / hole.w;
    if (d > 13.0) continue;
    vec3 way = normalize(off - hole.xyz * dot(off, hole.xyz) + 1e-5);
    // Noise of the way alone, so that it lies in streaks.
    float streak = 0.6 * lumps(way * 4.3 + hole.w * 700.0) + 0.4 * lumps(way * 11.0 + off * 9.0 / hole.w * 0.12);
    float ray = smoothstep(0.02, 0.34, streak) * exp(-d * 0.27) * smoothstep(13.0, 8.0, d);
    rays = max(rays, max(ray, 0.9 * exp(-d * d * 0.35)));
  }
  float stain = 0.5 + 0.3 * lumps(p * 2.3 * rock.r) + 0.2 * lumps(p * 7.0 * rock.r);
  if (uYoung[0].w > 0.0) {
    // Ground: wide patches of darker and paler dust, with soft ragged edges.
    float wide = 0.7 * lumps(p * 3.1 + 3.0) + 0.8 * lumps(p * 8.3) + 0.5 * lumps(p * 21.0) + 0.25 * lumps(p * 53.0);
    stain = mix(0.1, 0.66, smoothstep(-0.36, 0.36, wide)) + 0.08 * lumps(p * 120.0);
    stain = mix(stain, 1.0, 0.85 * rays);
  }
  outColor = vec4(clamp(0.5 + rock.ridge * 16.0 / uRough, 0.0, 1.0), rock.hollow, exp(-rock.edge * 26.0), stain);
}
