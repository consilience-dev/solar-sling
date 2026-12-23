in vec3 vWorld;
in vec2 vShade; // rock, facet
flat in vec2 vRadial;
uniform vec3 uSunColor;
uniform vec3 uTint;
uniform vec3 uNight;
out vec4 outColor;

#include <common>

void main() {
  // One normal per triangle: chunky facets.
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 toSun = normalize(vec3(-vRadial, 0.55));
  float d = dot(n, toSun);
  float day = smoothstep(-0.1, 0.35, d) * (0.45 + 0.55 * saturate1(d));
  // Every facet gets its own shade, like chipped stone.
  vec3 tint = uTint * mix(0.75, 1.35, vShade.x) * mix(0.6, 1.45, vShade.y);
  vec3 c = tint * uSunColor * day * 1.7 + tint * uNight;
  c += uSunColor * 0.8 * pow(1.0 - saturate1(n.z), 2.5) * smoothstep(-0.2, 0.6, d);
  outColor = vec4(c, 1.0);
}
