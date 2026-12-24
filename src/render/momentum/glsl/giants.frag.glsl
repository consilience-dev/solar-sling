// The big bodies to find the way by. Each kind has its own shape, and its own colours after that.
#include <common>
#include <noise>
uniform float uTime;
uniform vec4 uSun; // the way to the light, or with w = 1 its place
uniform vec3 uSunColor;
in vec3 vWorld;
in vec3 vSmooth;
in vec3 vLocal;
in vec4 vBody;
out vec4 outColor;

const vec3 VIOLET = vec3(0.36, 0.3, 0.72);

// A bowl with a raised lip in some cells of a grid, 0 on the flat.
float craters(vec3 p) {
  vec3 cell = floor(p);
  float h = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 at = cell + vec3(i & 1, (i >> 1) & 1, i >> 2);
    float pick = hash31(at);
    float r = distance(p, at) / (0.25 + 0.4 * pick);
    if (r < 1.3) h += smoothstep(1.3, 1.0, r) * 0.35 - smoothstep(1.0, 0.45, r) * 0.95;
  }
  return h;
}

// Height of the ground in shares of the body's size.
float ground(vec3 p, float scale) {
  return 0.022 * craters(p * scale) + 0.09 * fbm(p * 5.0, 3);
}

#ifdef SHEET
void main() {
  // The dust between the stones, in thin lanes.
  float r = length(vLocal.xz);
  float t = (r - FROM) / (TO - FROM);
  float lanes = 0.35 + 0.65 * valueNoise(vec3(t * 17.0, 2.0, 5.0)) * step(0.12, abs(t - 0.62));
  float clumps = 0.6 + 0.8 * fbm(vec3(vLocal.xz * 5.0, 1.0), 3);
  float light = lanes * clumps * smoothstep(0.0, 0.08, t) * smoothstep(1.0, 0.8, t);
  outColor = vec4(vec3(0.62, 0.42, 0.34) * 0.42 * light, 1.0);
}
#else
void main() {
  vec3 toEye = cameraPosition - vWorld;
  float away = length(toEye);
  vec3 eye = toEye / away;
  // Facets like those of the small rocks, softened so that a body looks as big as it is.
  vec3 facet = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(facet, vSmooth) < 0.0) facet = -facet;
  vec3 n = normalize(mix(vSmooth, facet, 0.55));
  float size = vBody.w;
  float px = length(fwidth(vLocal));
  float worn = fbm(vLocal * 5.0, 5);
  float pits = valueNoise(vLocal * 17.0);
  // Close by there is a finer grain, which tells how near the ground is.
  float fine = mix(0.5, fbm(vWorld * 0.16, 4), smoothstep(0.03, 0.004, px));
  float scale = vBody.z > 1.5 ? 5.0 : 3.6;
  float bowls = craters(vLocal * scale);
  // Leans the normal by the slope of the ground. Far away the slopes are too small to be seen one by one.
  float e = max(0.012, px);
  float here = ground(vLocal, scale);
  vec3 slope = vec3(
    ground(vLocal + vec3(e, 0.0, 0.0), scale),
    ground(vLocal + vec3(0.0, e, 0.0), scale),
    ground(vLocal + vec3(0.0, 0.0, e), scale)
  ) - here;
  slope /= e;
  n = normalize(n - (slope - n * dot(slope, n)) * smoothstep(0.05, 0.015, px));
  float cracks = pow(ridgedFbm(vLocal * 2.3, 4), 8.0);
  vec3 c;
  vec3 glow = vec3(0.0);
  if (vBody.z < 0.5) {
    // Layers across it, from end to end.
    float layer = vBody.x * 3.2 + 0.9 * (worn - 0.5);
    float band = smoothstep(0.2, 0.26, abs(fract(layer) - 0.5) + 0.06 * (pits - 0.5));
    c = mix(vec3(0.09, 0.27, 0.32), vec3(0.72, 0.6, 0.42), band);
    c *= 0.75 + 0.5 * valueNoise(vec3(layer * 9.0, 3.0, 1.0));
  } else if (vBody.z < 1.5) {
    // Dark outside, and still hot where it broke.
    c = mix(vec3(0.12, 0.12, 0.19), vec3(0.3, 0.26, 0.38), worn);
    float hot = vBody.y;
    float veins = max(smoothstep(0.5, 0.85, hot + 0.9 * (worn - 0.5)), min(1.0, cracks * 3.0) * smoothstep(0.02, 0.4, hot));
    glow = mix(vec3(1.0, 0.1, 0.32), vec3(1.0, 0.62, 0.3), veins) * veins * (1.7 + 0.3 * sin(uTime * 0.9 + 6.0 * worn));
  } else {
    // Pale and cratered, with a rusty belt under its ring.
    c = mix(vec3(0.5, 0.42, 0.44), vec3(0.66, 0.62, 0.6), worn) * (1.0 + 0.25 * bowls);
    c = mix(c, vec3(0.42, 0.16, 0.1), 0.8 * smoothstep(0.24, 0.1, abs(vBody.x) + 0.12 * (worn - 0.5)));
  }
  c *= (0.65 + 0.7 * worn) * (0.72 + 0.56 * fine) * (1.0 - 0.45 * cracks);

  vec3 way = uSun.xyz - vWorld * uSun.w;
  float key = smoothstep(0.0, 0.85, dot(n, normalize(way)));
  float fill = saturate1(dot(n, normalize(vec3(0.6, -0.4, -0.5))));
  float rim = pow(1.0 - saturate1(dot(vSmooth, eye)), 3.0);
  vec3 light = c * (vec3(0.05, 0.05, 0.1) + uSunColor * key + 0.32 * VIOLET * fill);
  light += rim * (0.06 + 0.5 * key) * vec3(0.4, 0.6, 1.0) * 0.6;
  // The heat of the split shines on the ground round it.
  light += c * vec3(2.4, 0.5, 0.45) * vBody.y * vBody.y;
  outColor = vec4(light + glow, 1.0);
}
#endif
