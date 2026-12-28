// A black crust, broken into plates. Light comes only out of the cracks, until it charges: then the crust melts away.
in vec3 vRock; in vec3 vFacing; in vec3 vWorld; uniform float uT, uCharge; uniform vec3 uSun; out vec4 outColor;
vec3 seed3(vec3 p) { return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }
// How far it is to the nearest border between two plates, and which plate this is.
vec2 plate(vec3 p) {
  vec3 at = floor(p), f = fract(p), near = vec3(0.0); float best = 9.0, id = 0.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(i, j, k), r = g + seed3(at + g) - f; float d = dot(r, r);
    if (d < best) { best = d; near = r; id = seed3(at + g + 9.0).x; }
  }
  float edge = 9.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(i, j, k), r = g + seed3(at + g) - f, off = r - near;
    if (dot(off, off) > 1e-4) edge = min(edge, dot(0.5 * (near + r), normalize(off)));
  }
  return vec2(edge, id);
}
void main() {
  float power = clamp(0.45 + 1.3 * uCharge, 0.0, 1.8), mu = clamp(vFacing.x, 0.0, 1.0);
  vec3 q = vRock * 1.9; q += 0.34 * vec3(n1(q * 2.1 + 1.0), n1(q * 2.1 + 5.0), n1(q * 2.1 + 9.0)) + 0.10 * vec3(n1(q * 7.0), n1(q * 7.0 + 4.0), n1(q * 7.0 + 8.0));
  vec2 big = plate(q), small = plate(q * 2.7 + 4.0); float pix = max(length(fwidth(q)), 1e-4);
  // Some cracks gape, some have closed. Heat wanders below them.
  float open = smoothstep(-0.32, 0.55, n1(q * 0.9 + vec3(0.0, uT * 0.05, 0.0))), hot = smoothstep(0.35, 1.0, power);
  float w1 = 0.007 + 0.026 * open * open + 0.35 * hot, w2 = 0.003 + 0.014 * open * open + 0.25 * hot;
  float c1 = (1.0 - smoothstep(w1 * 0.4, w1 + pix, big.x)) * min(1.0, 2.0 * w1 / pix) * (0.05 + 0.95 * open);
  float c2 = (1.0 - smoothstep(w2 * 0.3, w2 + pix * 2.7, small.x)) * min(1.0, 2.0 * w2 / (pix * 2.7)) * smoothstep(0.45, 1.0, open) * 0.45;
  float crack = max(c1, c2), spill = exp(-big.x / (0.05 + 0.10 * open)) * open * open;
  // Seen from the side a crack hides its own light.
  float deep = smoothstep(0.12, 0.95, mu);
  vec3 red = mix(vec3(1.0, 0.030, 0.005), vec3(1.0, 0.085, 0.013), smoothstep(0.3, 1.0, crack * open));
  vec3 c = red * (8.0 * sqrt(power)) * (crack + 0.018 * spill) * deep;
  float rough = n1(q * 9.0) * 0.6 + n1(q * 21.0) * 0.4, bank = smoothstep(0.0, 0.10, big.x);
  float sun = max(0.0, dot(normalize(vWorld), uSun) + 0.35 * rough);
  c += vec3(0.082, 0.070, 0.070) * (0.36 + 0.8 * sun) * (0.25 + 0.75 * mu) * (0.45 + 0.55 * big.y) * (0.75 + 0.5 * rough) * (0.35 + 0.65 * bank) * (1.0 - hot);
  c += vec3(16.0, 4.6, 1.7) * hot * power * (0.75 + 0.25 * mu) * (1.0 + 0.07 * sin(uT * 31.0));
  outColor = vec4(c, 1.0);
}
