// The small stones and the dust of the rings of rubble round some of the big rocks.
#include <common>
#include <noise>
uniform vec4 uSun; // the way to the light, or with w = 1 its place
uniform vec3 uSunColor;
in vec3 vWorld;
in vec3 vSmooth;
in vec3 vLocal;
in vec4 vBody;
out vec4 outColor;

#ifdef SHEET
void main() {
  // The dust between the stones, in thin lanes.
  float r = length(vLocal);
  float t = (r - FROM) / (TO - FROM);
  float lanes = 0.35 + 0.65 * valueNoise(vec3(t * 17.0, 2.0, 5.0)) * step(0.12, abs(t - 0.62));
  float clumps = 0.6 + 0.8 * fbm(vLocal * 5.0, 3);
  float light = lanes * clumps * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.8, t);
  outColor = vec4(vec3(0.62, 0.42, 0.34) * 0.16 * light, 1.0);
}
#else
void main() {
  // Flat broken faces, in the colours of `celestial/rocks`.
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, vSmooth) < 0.0) n = -n;
  vec3 c = mix(vec3(0.05, 0.036, 0.026), vec3(0.32, 0.24, 0.18), fbm(vLocal * 40.0, 3));
  vec3 way = uSun.xyz - vWorld * uSun.w;
  float key = max(dot(n, normalize(way)), 0.0);
  outColor = vec4(c * (vec3(0.06, 0.06, 0.12) + uSunColor * key), 1.0);
}
#endif
