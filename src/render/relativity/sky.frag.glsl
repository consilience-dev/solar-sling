#include <relativity>
#include <field-hash>
uniform vec3 uAhead;
uniform vec3 uGalaxyPole;
in vec3 vRay;
out vec4 outColor;

float valueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(fieldHash(i), fieldHash(i + e.yxx), f.x),
                 mix(fieldHash(i + e.xyx), fieldHash(i + e.yyx), f.x), f.y),
             mix(mix(fieldHash(i + e.xxy), fieldHash(i + e.yxy), f.x),
                 mix(fieldHash(i + e.xyy), fieldHash(i + e.yyy), f.x), f.y), f.z);
}

float fbm(vec3 p) {
  float sum = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += amp * valueNoise(p);
    p = p.yzx * 2.03 + 7.1;
    amp *= 0.5;
  }
  return sum;
}

// Painted gas around `axis`: x = hydrogen, y = oxygen.
vec2 nebula(vec3 d, vec3 axis, float seed) {
  float edge = 1.0 - smoothstep(NEBULA_COS_OUTER, NEBULA_COS_INNER, dot(d, axis));
  vec3 p = d * 3.2 + seed;
  vec3 warp = vec3(fbm(p), fbm(p + 5.2), fbm(p + 9.7)) - 0.48;
  float body = fbm(p + 2.6 * warp);
  float ribbon = 1.0 - abs(2.0 * fbm(p * 1.4 + 3.4 * warp + 3.0) - 0.96);
  float cloud = smoothstep(0.34 + 0.3 * edge, 0.75 + 0.3 * edge, body) * (1.0 - edge);
  // Oxygen glows in the hot hollows, hydrogen on the ribbons around them.
  float hot = smoothstep(0.36, 0.62, fbm(p * 0.7 + 1.6 * warp.zxy + 20.0));
  float knots = pow(ribbon, 5.0);
  return cloud * vec2((0.3 + 1.6 * knots) * (1.0 - 0.85 * hot), (0.45 + 0.9 * knots) * hot);
}

void main() {
  vec3 seen = normalize(vRay);
  vec3 d = relUnaberrate(seen);
  float D = relDopplerApparent(seen);

  // Unresolved starlight: a band with a ragged dust lane.
  float height = dot(d, uGalaxyPole) + 0.10 * (fbm(d * 4.0) - 0.48);
  float dust = smoothstep(0.42, 0.62, fbm(d * vec3(5.0, 9.0, 5.0) + 11.0)) * exp(-height * height * 160.0);
  float glow = GLOW_LEVEL * (0.03 + exp(-height * height * 26.0) * (1.0 - 0.8 * dust));
  vec3 color = glow * relBlackbody(GLOW_TEMP_K, D);

  vec2 gas = nebula(d, uAhead, 0.0) + nebula(d, -uAhead, 31.7);
  color += gas.x * (H_ALPHA * relLine(656.3, D) + PASCHEN_ALPHA * relLine(1875.0, D) + LYMAN_ALPHA * relLine(121.6, D));
  color += gas.y * O_III * relLine(500.7, D);

  // The display's darkest value, not light from the scene, so it does not shift.
  outColor = vec4(color + FLOOR_COLOR, 1.0);
}
