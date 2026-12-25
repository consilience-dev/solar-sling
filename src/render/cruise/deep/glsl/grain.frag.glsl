// Fine threads that repeat: two smooth numbers that push things about, and the threads.
uniform float uSize;
out vec4 outColor;
#include <deepvolume>
float tile(vec3 p, int many) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < many; i++) {
    float v = max(1.0 - abs(grad(p).w) * 1.9, 0.0);
    v *= v * w; w = clamp(v * 1.7, 0.0, 1.0);
    s += a * v; p = vec3(p.xy * 2.0, p.z + 5.3); a *= 0.55;
  }
  return s;
}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec3 p = vec3(uv * float(CELLS), 0.5);
  vec3 b = vec3(0.25 * grad(p + 3.0).xy, 0.0);
  outColor = vec4(0.5 + 0.7 * grad(vec3(p.xy, 2.5)).w, 0.5 + 0.7 * grad(vec3(p.xy, 6.5)).w, tile(p + b, 5) * 0.8, 1.0);
}
