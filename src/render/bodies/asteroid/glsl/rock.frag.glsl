#include <noise>
#include <relativity>
#include <small-body-light>
uniform vec3 uTint;
in vec3 vRest;
in vec3 vSmooth;
in vec3 vObj;
#ifdef BURST
flat in vec3 vTint;
#endif
flat in vec4 vRock;
out vec4 outColor;

const float SUN_K = 5800.0;

void main() {
  vec3 v = bodyViewDir(vRest);
  // Facets come straight from the triangles, softened toward the smooth normal.
  vec3 facet = normalize(cross(dFdx(vRest), dFdy(vRest)) + 1e-12);
  facet *= dot(facet, v) < 0.0 ? -1.0 : 1.0;
  vec3 n = normalize(mix(facet, normalize(vSmooth), SMOOTH));
  float ndv = clamp(dot(n, v), 0.0, 1.0);

  vec3 q = vObj + vRock.w;
  float footprint = length(fwidth(vObj));
  float fine = 1.0 - smoothstep(0.03, 0.12, footprint);
  float patches = snoise(q * 1.6);
  float grain = fine > 0.0 ? fbm(q * 7.0, 3) - 0.5 : 0.0;

  #ifdef BURST
  vec3 tint = vTint;
#else
  vec3 tint = uTint;
#endif
  vec3 base = tint * vRock.y;
  // Cool mineral patches against warm stone, so no rock is one flat colour.
  base = mix(base, base * vec3(0.66, 0.68, 0.95), smoothstep(-0.1, 0.6, patches) * 0.6);
  base *= mix(vec3(1.0), vec3(1.2, 0.96, 0.78), vRock.z);
  base *= 1.0 + grain * 0.7 * fine;
  // Bright flecks of ore, sharp enough to sparkle on the big rocks.
  float fleck = fine > 0.0 ? smoothstep(0.62, 0.75, snoise(q * 11.0)) : 0.0;
  base = mix(base, tint * 1.5 + 0.1, fleck * 0.4 * fine);

  // Hollows collect shade: the shape is normalised, so distance from the centre is height.
  float height = length(vObj);
  float hollow = mix(0.62, 1.0, smoothstep(0.58, 0.88, height));

  vec3 c = base * (SHADE * 1.5 + bodyLight(n, vRest, 0.02, 0.6, 0.22) * 1.35) * hollow;
  c += (base * 0.7 + 0.12) * bodyRim(n, vRest, ndv, 0.45) * 1.1;
  c += vec3(0.04, 0.035, 0.11) * pow(1.0 - ndv, 2.5);
  outColor = vec4(relSurface(c, SUN_K, relDoppler(normalize(vRest - uRelCamPos))), 1.0);
}
