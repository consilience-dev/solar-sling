precision highp float;
// Fireball and shock ring of the lost ship. Added to the picture.
uniform float uAge;
uniform float uGain;
in vec2 vP;
out vec4 outColor;

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.103));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  float r = length(vP);
  float front = 0.92 * (1.0 - exp(-2.2 * uAge));
  vec2 dir = vP / max(r, 1e-3);
  float torn = noise(dir * 3.0 + 7.0) * 0.6 + noise(dir * 9.0 + 2.0) * 0.4;
  // Brushed along the front: strokes that wander in and out of it and break off.
  float wander = noise(vP * 7.0 + 31.0) * 0.6 + noise(vP * 17.0) * 0.4;
  float stroke = noise(vec2(noise(dir * 5.0) * 4.0 + noise(dir * 2.0 + 5.0) * 6.0, (r + 0.05 * wander) * 55.0));
  float d = (r - front * (0.82 + 0.06 * torn + 0.12 * wander)) / (0.012 + 0.045 * front);
  // Sharp outside, trailing off inside.
  d *= d > 0.0 ? 2.5 : 0.7;
  float ring = exp(-d * d) * smoothstep(0.2, 0.75, torn * 0.6 + wander * 0.4) * (0.3 + 1.4 * smoothstep(0.3, 0.7, stroke)) * exp(-2.6 * uAge);
  float smoke = noise(vP * 5.0 / (0.3 + front) + 11.0) * 0.6 + noise(vP * 12.0 / (0.3 + front)) * 0.4;
  float ball = smoothstep(front * 0.75, 0.0, r) * smoothstep(0.25, 0.8, smoke) * exp(-1.6 * uAge);
  float core = exp(-r * r * 90.0) * exp(-5.0 * uAge);
  vec3 c = vec3(0.35, 0.75, 1.5) * ring * 2.2;
  c += mix(vec3(0.9, 0.16, 0.24), vec3(2.6, 1.1, 0.3), exp(-1.5 * uAge)) * ball * 2.0;
  c += vec3(9.0, 6.5, 4.0) * core;
  outColor = vec4(c * uGain * smoothstep(1.0, 0.92, r), 1.0);
}
