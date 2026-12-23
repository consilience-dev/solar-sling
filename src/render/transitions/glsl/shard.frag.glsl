precision highp float;
#include <ship-common>
uniform vec3 uKey; // direction to the light, world axes
in vec3 vWorld;
in vec3 vNormal;
in float vWarm;
in float vHot;
in float vRim;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = shipViewDir(vWorld);
  if (dot(n, v) < 0.0) n = -n;
  // The hull's own colours: indigo metal, copper trim.
  vec3 base = mix(vec3(0.42, 0.42, 0.68), vec3(0.85, 0.3, 0.08), step(0.72, vWarm));
  float d = dot(n, uKey);
  float lit = 0.62 * smoothstep(0.1, 0.22, d) + 0.38 * smoothstep(0.6, 0.72, d);
  vec3 c = base * (vec3(0.15, 0.11, 0.36) + vec3(1.2, 1.0, 0.85) * lit);
  c += vec3(0.22, 0.46, 1.15) * smoothstep(0.55, 0.9, 1.0 - dot(n, v)) * 0.7;
  // Torn edges glow and cool down.
  c += mix(vec3(1.4, 0.12, 0.01), vec3(6.0, 2.6, 0.7), vHot) * vHot * (0.35 + 0.65 * fract(vWarm * 7.0)) * mix(0.06, 1.8, pow(vRim, 4.0));
  outColor = vec4(c, 1.0);
}
