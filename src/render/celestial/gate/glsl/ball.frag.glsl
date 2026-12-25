// Starlight that is kept in a ball: a sun behind dark glass that grows as it fills.
#include <relativity>
uniform float uTime;
uniform float uOpen;
uniform float uCharge;
uniform vec3 uState;
uniform vec3 uStar;
uniform sampler2D uMap; // threads, cloud, veins, specks
in vec3 vP;
in vec3 vN;
in vec3 vE;
in float vShift;
out vec4 outColor;

void main() {
  vec3 n = normalize(vN);
  vec3 e = normalize(vE);
  float faces = abs(dot(n, e));
  // How far from the middle the look goes by, 0 to 1, and which way.
  float by = sqrt(max(1.0 - faces * faces, 0.0));
  vec2 way = normalize(n.xy - e.xy * dot(n, e) + 1e-5);
  vec2 at = way * by;
  float a = atan(way.y, way.x) / 6.2831853;
  float a2 = fract(a);
  a = fwidth(a) <= fwidth(a2) + 1e-5 ? a : a2;

  // A small sun in the middle, which grows with the light that is caught.
  float size = mix(0.13, 0.52, uCharge);
  float px = fwidth(by);
  float limb = smoothstep(size + px, size - px, by);
  float high = sqrt(max(1.0 - by * by / (size * size), 0.0));
  // It bulges toward the eye, so its grain is drawn together at the edge.
  vec2 on = at / size * (0.62 + 0.38 * (1.0 - high));
  vec4 slow = texture(uMap, on * 0.30 + uTime * vec2(0.012, 0.004));
  vec4 fine = texture(uMap, on * 0.85 + 0.16 * slow.rg - uTime * vec2(0.010, -0.006));
  vec4 thread = texture(uMap, on * 2.0 + 0.35 * slow.gb + uTime * 0.006);
  float fire = fine.b * fine.b * 0.7 + pow(thread.b, 3.0) * (0.35 + slow.g);
  vec3 hot = mix(vec3(1.0, 0.16, 0.04), vec3(1.0, 0.33, 0.065), uCharge);
  // Deep red between threads of gold. Pale all over, it would look like a moon.
  vec3 sun = mix(vec3(0.50, 0.060, 0.008), vec3(1.0, 0.24, 0.03), slow.g) * (0.45 + 0.35 * high)
    + vec3(1.0, 0.50, 0.12) * fire * 1.6 + hot * pow(1.0 - high, 3.0);

  // Threads of its light reach to the glass, where they end in a bright mesh.
  vec4 threads = texture(uMap, vec2(a * 3.0 + 0.012 * uTime, by * 0.55 - uTime * 0.05));
  float out_ = max(by - size, 0.0);
  float glow = exp(-out_ * 7.0) * (0.22 + 0.45 * uCharge);
  float corona = pow(threads.r, 3.0) * exp(-out_ * 2.6) * (0.5 + 1.3 * uCharge);
  vec3 c = mix(hot * (glow * 0.28 + corona + 1.6 * exp(-out_ * 22.0) * (0.25 + threads.g) * uCharge), sun, limb);

  vec3 p = normalize(vP);
  vec4 glass = texture(uMap, p.xy * 0.55 + vec2(0.0, uTime * 0.012));
  float rim = pow(1.0 - faces, 3.0);
  c += mix(uState, uStar, 0.6 * uCharge) * (rim * 0.5 + 0.55 * pow(glass.b, 6.0) * (1.0 - limb));
  c += vec3(0.004, 0.006, 0.014);

  // As the way opens, the glass goes first. The sun moves off to be the next star: the film goes on with it.
  float gone = smoothstep(0.25, 0.7, uOpen);
  float solid = mix(0.55 + 0.35 * rim, 1.0, limb);
  if (uRelBeta > 0.0) c = relSurface(c, 5800.0, vShift);
  outColor = vec4(c, solid) * (1.0 - gone);
}
