// Space bends where something enormous is about to stand: light from behind it goes round it, as behind moving water.
uniform sampler2D tLight, tDepth; uniform vec4 uBend; uniform float uAspect, uWet, uSince;
in vec2 vUv; out vec4 outColor;
float wave(vec2 p, float t) { return sin(p.x * 9.0 + 2.1 * sin(p.y * 7.0 + t)) * 0.5 + sin(p.y * 13.0 - t * 1.3 + 1.7 * sin(p.x * 11.0 - t * 0.7)) * 0.3 + sin((p.x + p.y) * 23.0 + t * 2.1) * 0.2; }
// More of the faint stars than the older film shows, so that one sees them being moved.
vec3 dice(vec2 c) { vec3 q = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec3 faint(vec2 p) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float cell = float[](0.016, 0.031, 0.074)[i]; vec2 g = p / cell + float(i) * 17.3, c = floor(g); vec3 h = dice(c + 40.0);
    vec2 q = (g - c - 0.5 - (h.xy - 0.5) * 0.7) * cell; float bright = float[](0.10, 0.28, 0.9)[i] * (0.3 + 1.6 * h.z * h.z * h.z);
    sum += bright * step(0.7, fract(h.z * 7.3)) * mix(vec3(1.0, 0.82, 0.66), vec3(0.72, 0.85, 1.0), fract(h.x * 5.1)) * exp(-dot(q, q) / (1.1e-6 * (1.0 + float(i))));
  }
  return sum;
}
void main() {
  vec3 own = textureLod(tLight, vUv, 0.0).rgb;
  vec2 k = vec2(uAspect, 1.0), p = (vUv - uBend.xy) * k; float r = length(p) + 1e-4, size = uBend.z;
  float z = textureLod(tDepth, vUv, 0.0).r; if (z < 0.998) { outColor = vec4(own, 1.0); return; }
  vec2 out1 = p / r; float near1 = exp(-pow(r / (size * 2.6), 2.0));
  // Light from straight behind is drawn out into arcs round it.
  vec2 to = p - out1 * size * size / (r + size * 0.18) * uBend.w * near1;
  // Ripples run out from it, and never as clean circles.
  float ring = r + 0.10 * size * wave(p / size * 0.35, uSince), run = sin((ring / size) * 11.0 - uSince * 9.0);
  to += (out1 * run * 0.16 + vec2(wave(p / size * 0.55, uSince), wave(p.yx / size * 0.55 + 3.0, uSince)) * 0.13) * size * uWet * near1;
  vec2 at = uBend.xy + to / k; vec2 inside = abs(at - 0.5); if (max(inside.x, inside.y) > 0.5) at = 1.0 - abs(1.0 - abs(at));
  if (textureLod(tDepth, at, 0.0).r < 0.998) { outColor = vec4(own, 1.0); return; }
  // What is drawn out into an arc is also brighter. Where the ship itself stands, no star shows.
  outColor = vec4(textureLod(tLight, at, 0.0).rgb + step(0.9999999, textureLod(tDepth, at, 0.0).r) * faint(to) * (1.7 + 5.0 * uBend.w * exp(-pow((r - size) / (0.4 * size), 2.0))), 1.0);
}
