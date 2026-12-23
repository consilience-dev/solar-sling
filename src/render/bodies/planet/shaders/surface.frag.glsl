precision highp float;
precision highp int;

uniform mat3 uSpinFrame; // spinning planet frame -> world
uniform float uCloudTime;

#include <planet_light>
#include <planet_noise>
#include <planet_ring_density>
#include <planet_classes>
#include <relativity>

in vec3 vRest;
in vec3 vLocal;
in float vDoppler;
out vec4 outColor;

void main() {
  vec3 p = normalize(vLocal);
  pnDetail = uPixelRadius * clamp(1.3 * dot(uSpinFrame * p, plViewDir(vRest)), 0.12, 1.0);
  Surface s = pcSurface(p);

  vec3 n = uSpinFrame * p;
  vec3 slope = s.slope - dot(s.slope, p) * p;
  vec3 bumped = normalize(uSpinFrame * (p - slope));
  vec3 view = plViewDir(vRest);
  float facing = dot(n, view);

  vec3 color = s.albedo * 0.012 + plNightTint();
  float day = 0.0;
  for (int i = 0; i < 2; i++) {
    float ndl = dot(n, uLightDir[i]);
    float lit = plDay(ndl);
    float relief = 0.40 + 0.60 * clamp(dot(bumped, uLightDir[i]), 0.0, 1.0);
    // Slopes catch the low sun, so craters and ranges stand out along the terminator.
    relief *= 1.0 + 1.6 * clamp(dot(bumped, uLightDir[i]) - ndl, -0.4, 0.4);
    float shadow = prShadow(n, uLightDir[i]);
    vec3 sun = uLightColor[i];
    color += s.albedo * sun * lit * relief * shadow;

    float dusk = exp(-pow((ndl - 0.03) / 0.09, 2.0)) * uAtmosphere;
    color += s.albedo * sun * vec3(1.0, 0.34, 0.16) * 0.30 * dusk * shadow;

    vec3 halfway = normalize(uLightDir[i] + view);
    float glint = clamp(dot(normalize(mix(n, bumped, 0.35)), halfway), 0.0, 1.0);
    float spec = pow(glint, 260.0) * 1.5 + pow(glint, 30.0) * 0.16;
    color += sun * spec * s.gloss * lit * shadow;
    day = max(day, lit * min(max(sun.r, max(sun.g, sun.b)), 1.0));
  }

  color *= 0.62 + 0.38 * smoothstep(0.0, 0.55, facing); // limb darkening gives the ball its weight
#if PLANET_CLASS == 1
  color += s.emissive * smoothstep(0.0, 0.30, facing); // cracks turned edge-on would sparkle
#else
  color += s.emissive * (1.0 - smoothstep(0.0, 0.35, day));
#endif
  color += plRim(n, facing);
  outColor = vec4(uRelBeta > 0.0 ? relSurface(color, PL_LIGHT_K, vDoppler) : color, 1.0);
}
