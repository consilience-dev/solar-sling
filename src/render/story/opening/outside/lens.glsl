// A wide-screen lens: what stands nearer or farther than its focus goes soft, by true optics, in discs a little taller than wide.
uniform sampler2D tLight, tDepth; uniform vec2 uRange, uTexel; uniform float uFocus, uOpen, uMost, uOval;
in vec2 vUv; out vec4 outColor;
const int TAPS = 72;
float farOf(vec2 p) { float z = textureLod(tDepth, p, 0.0).r; return z >= 1.0 ? 1e6 : uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x)); }
// How wide a point at a distance spreads, in pixels. Below zero: before the focus.
float spread(float far) { return clamp(uOpen * (1.0 / uFocus - 1.0 / far), -uMost, uMost); }
void main() {
  vec3 own = textureLod(tLight, vUv, 0.0).rgb; float far = farOf(vUv), mine = spread(far);
  // What is near and soft spreads over its sharp surroundings, so the search is as wide as the widest spread nearby.
  float reach = abs(mine);
  for (int i = 0; i < 16; i++) { float a = float(i) * 0.3927, r = (i % 2 == 0 ? 0.45 : 0.95) * uMost; float s = spread(farOf(vUv + vec2(cos(a), sin(a)) * r * uTexel)); if (s < 0.0) reach = max(reach, min(uMost, -s)); }
  if (reach < 0.7) { outColor = vec4(own, 1.0); return; }
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 sum = own; float all = 1.0;
  for (int i = 1; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * reach, a = float(i) * 2.3999632 + turn; vec2 p = vUv + vec2(cos(a) * uOval, sin(a)) * r * uTexel;
    float there = farOf(p), s = spread(there);
    // Something behind never spreads over what is sharp before it.
    if (there > far * 1.02) s = min(abs(s), abs(mine)); s = abs(s);
    float w = smoothstep(r - 1.0, r + 1.0, s + 0.5) / max(1.0, s * s * 0.06);
    sum += min(textureLod(tLight, p, 0.0).rgb, vec3(60.0)) * w; all += w;
  }
  outColor = vec4(sum / all, 1.0);
}
