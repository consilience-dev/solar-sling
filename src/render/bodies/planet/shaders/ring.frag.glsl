precision highp float;
precision highp int;

uniform vec3 uRingTint;
uniform float uHideBehind; // 1 when the planet itself is drawn without depth

#include <planet_light>
#include <planet_noise>
#include <planet_ring_density>
#include <relativity>

in vec3 vRest;
in vec3 vLocal;
in float vDoppler;
out vec4 outColor;

void main() {
  vec3 q = (vRest - uCenter) / uRadius;
  float r = length(q);
  float depth = prDepth(r);
  vec3 view = plViewDir(vRest);
  float tilt = abs(dot(view, uAxis));
  float alpha = 1.0 - exp(-depth / max(tilt, 0.12));

  float toward = dot(q, view);
  float miss = length(q - toward * view);
  float hidden = toward < 0.0 ? 1.0 - smoothstep(1.0 - 1.0 / max(uPixelRadius, 2.0), 1.0, miss) : 0.0;
  alpha *= 1.0 - uHideBehind * hidden;

  float u = (r - uRing.x) / (uRing.y - uRing.x);
  float grain = prNoise(u * 13.0 + 5.0);
  vec3 tint = mix(uRingTint * vec3(0.62, 0.50, 0.52), uRingTint * 1.12, smoothstep(0.15, 0.85, 0.55 * grain + 0.45 * min(depth, 1.0)));

  vec3 color = tint * 0.02 + plNightTint();
  for (int i = 0; i < 2; i++) {
    float along = dot(q, uLightDir[i]);
    float across = length(q - along * uLightDir[i]);
    float shadow = along < 0.0 ? smoothstep(0.965, 1.035, across) : 1.0;
    float height = dot(uLightDir[i], uAxis);
    // Lit face reflects, far face only lets light through where the ring is thin.
    float sameSide = smoothstep(-0.05, 0.05, height * dot(view, uAxis));
    float through = 0.30 + 0.45 * exp(-1.2 * depth);
    float face = mix(through, 0.55 + 0.45 * sqrt(abs(height)), sameSide);
    float forward = pow(clamp(-dot(view, uLightDir[i]), 0.0, 1.0), 6.0);
    color += tint * uLightColor[i] * shadow * (face + 0.9 * forward) * 0.85;
  }
  color = uRelBeta > 0.0 ? relShiftRGB(color, vDoppler) : color;
  outColor = vec4(color * alpha, alpha);
}
