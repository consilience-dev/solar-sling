precision highp float;
uniform sampler2D tA;
uniform sampler2D tB;
uniform vec2 uTexelA;
uniform vec2 uTexelB;
uniform float uBloom;
in vec2 vUv;
out vec4 outColor;

vec3 a(vec2 o) { return texture(tA, vUv + o * uTexelA).rgb; }
vec3 b(vec2 o) { return texture(tB, vUv + o * uTexelB).rgb; }

vec3 down13() {
  return a(vec2(0)) * 0.125 +
         (a(vec2(-2, 2)) + a(vec2(2, 2)) + a(vec2(-2, -2)) + a(vec2(2, -2))) * 0.03125 +
         (a(vec2(0, 2)) + a(vec2(-2, 0)) + a(vec2(2, 0)) + a(vec2(0, -2))) * 0.0625 +
         (a(vec2(-1, 1)) + a(vec2(1, 1)) + a(vec2(-1, -1)) + a(vec2(1, -1))) * 0.125;
}

vec3 tent9() {
  return (b(vec2(0)) * 4.0 + (b(vec2(1, 0)) + b(vec2(-1, 0)) + b(vec2(0, 1)) + b(vec2(0, -1))) * 2.0 +
          b(vec2(1, 1)) + b(vec2(-1, 1)) + b(vec2(1, -1)) + b(vec2(-1, -1))) / 16.0;
}

// AgX base curve (Troy Sobotka's transform, Benjamin Wrensch's polynomial fit).
vec3 filmic(vec3 c) {
  c = mat3(0.842479, 0.0423283, 0.0423756, 0.0784336, 0.878469, 0.0784336, 0.0792237, 0.0791661, 0.879142) * c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = c * c, x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  c = pow(max(c, 0.0), vec3(1.08));
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.35);
  c = mat3(1.19688, -0.0528969, -0.0529716, -0.0980209, 1.1519, -0.0980434, -0.0990297, -0.0989612, 1.15107) * c;
  return clamp(c, 0.0, 1.0); // already display-encoded
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
#if defined(PREFILTER)
  vec3 c = min(down13(), vec3(40.0));
  float m = max(c.r, max(c.g, c.b));
  float knee = clamp(m - 0.5, 0.0, 1.0);
  outColor = vec4(c * max(m - 1.0, 0.5 * knee * knee) / max(m, 1e-4), 1.0);
#elif defined(DOWN)
  outColor = vec4(down13(), 1.0);
#elif defined(UP)
  outColor = vec4(a(vec2(0)) + tent9(), 1.0);
#else
  vec3 c = filmic(a(vec2(0)) + uBloom * b(vec2(0)));
  float n = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 71.7) - 1.0;
  outColor = vec4(c + n / 255.0, 1.0);
#endif
}
