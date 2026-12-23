// Under about 20 pixels: one camera-facing quad with an analytic sphere, soft edge, bands and rim.
precision highp float;
precision highp int;

uniform mat3 uSpinFrame;
uniform vec3 uSeed;

#include <planet_light>
#include <planet_noise>
#include <relativity>

in vec2 vDisc;
in float vDoppler;
out vec4 outColor;

void main() {
  pnDetail = uPixelRadius;
  float b = length(vDisc);
  float cover = clamp((1.0 - b) * uPixelRadius + 0.5, 0.0, 1.0);
  vec2 xy = vDisc / max(b, 1.0);
  vec3 eye = vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.0)));
  vec3 n = transpose(mat3(viewMatrix)) * eye;
  vec3 p = transpose(uSpinFrame) * n;

#if PLANET_CLASS >= 6
  float tone = 0.5 + 0.9 * pnNoise(vec3(uSeed.xy * 5.0, p.z * (PLANET_CLASS == 6 ? 4.6 : 2.5) + uSeed.z)).x;
#else
  float tone = 0.5 + 0.8 * pnNoise((p + uSeed) * 1.6).x;
#endif
  // Match the average look of the full surface, so the switch does not change a planet's colour.
#if PLANET_CLASS == 1
  tone = 0.15 + 0.5 * tone;
#elif PLANET_CLASS == 3
  tone = 0.15 + 0.45 * tone + 0.35 * smoothstep(0.62, 0.9, tone);
#elif PLANET_CLASS == 4
  tone = tone < 0.52 ? 0.10 + 0.25 * tone : mix(0.42, 0.95, smoothstep(0.56, 0.72, tone));
#elif PLANET_CLASS == 5
  tone = 0.44 + 0.42 * tone;
#endif
  tone = clamp(tone, 0.0, 1.0);
  vec3 albedo = tone < 0.5 ? mix(uPalette[0], uPalette[1], tone * 2.0)
                           : mix(uPalette[1], uPalette[2], tone * 2.0 - 1.0);

  vec3 color = albedo * 0.012 + plNightTint();
  vec3 air = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float ndl = dot(n, uLightDir[i]);
    color += albedo * uLightColor[i] * plDay(ndl) * (0.4 + 0.6 * max(ndl, 0.0));
    air += uLightColor[i] * smoothstep(-0.3, 0.7, ndl);
  }
#if PLANET_CLASS == 1
  color += mix(uPalette[1], uPalette[2], 0.35) * 0.75 * smoothstep(0.30, 0.60, tone);
#endif
  color += plRim(n, eye.z);
  float glow = 0.5 * exp(-max(b - 1.0, 0.0) / 0.09) * uAtmosphere * (1.0 - smoothstep(1.2, 1.5, b));
  vec3 seen = color * cover + uAirColor * air * glow * (1.0 - cover);
  outColor = vec4(uRelBeta > 0.0 ? relSurface(seen, PL_LIGHT_K, vDoppler) : seen, cover);
}
