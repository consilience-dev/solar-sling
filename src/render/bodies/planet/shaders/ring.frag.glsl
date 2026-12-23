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
  // Pixels per planet radius measured across the ringlets: high at the sides, low where they foreshorten.
  pnDetail = 1.5 / max(fwidth(r), 1e-5);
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
  float width = uRing.y - uRing.x;
  float groove = 0.5 * mix(0.5, prNoise(u * 47.0 + 60.0), pnResolved(47.0 / width)) +
                 0.5 * mix(0.5, prNoise(u * 150.0 + 30.0), pnResolved(150.0 / width));
  // Dusty tones pick up the planet's own colours; dense ringlets are bright and icy.
  vec3 dust = mix(uRingTint, uPalette[1], 0.45) * vec3(0.42, 0.36, 0.40);
  float icy = 0.32 * grain + 0.62 * (groove - 0.12) + 0.35 * min(depth * 0.6, 1.0);
  vec3 tint = mix(dust, uRingTint, smoothstep(0.22, 0.78, icy));
  tint *= mix(vec3(0.62, 0.50, 0.62), vec3(1.08), smoothstep(0.0, 0.45, u)) * (0.55 + 0.75 * icy);

  vec3 color = tint * 0.01 + plNightTint();
  for (int i = 0; i < 2; i++) {
    float along = dot(q, uLightDir[i]);
    float across = length(q - along * uLightDir[i]);
    float shadow = along < 0.0 ? smoothstep(-1.0, 1.0, (across - 1.0) / (0.025 - 0.02 * along)) : 1.0;
    float height = dot(uLightDir[i], uAxis);
    // Lit face reflects, far face only lets light through where the ring is thin.
    float sameSide = smoothstep(-0.05, 0.05, height * dot(view, uAxis));
    float through = 0.30 + 0.45 * exp(-1.2 * depth);
    float face = mix(through, 0.55 + 0.45 * sqrt(abs(height)), sameSide);
    float forward = pow(clamp(-dot(view, uLightDir[i]), 0.0, 1.0), 6.0);
    color += tint * uLightColor[i] * shadow * (face + 0.9 * forward) * 0.72;
  }
  color = uRelBeta > 0.0 ? relSurface(color, PL_LIGHT_K, vDoppler) : color;
  outColor = vec4(color * alpha, alpha);
}
