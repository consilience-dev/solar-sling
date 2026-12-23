precision highp float;
#include <ship-common>
uniform vec4 uLightDir[4];
uniform vec3 uLightColor[4];
uniform float uHot;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vObj;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = shipViewDir(vWorld);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  float edge = 1.0 - ndv;
  vec3 glass = mix(vec3(0.1, 0.42, 0.55), vec3(0.5, 0.75, 1.2), smoothstep(0.55, 0.95, edge));
  float alpha = 0.07 + 0.62 * smoothstep(0.45, 1.0, edge);
  vec3 c = glass * alpha;
  // Hand-painted highlights fixed to the view: a curved window up-left and a small companion below it.
  vec3 nv = mat3(viewMatrix) * n;
  vec2 p = nv.xy;
  float a = atan(p.y, p.x);
  float r = length(p);
  float aa = fwidth(r) + 0.01;
  float swoosh = smoothstep(0.7 - aa, 0.7 + aa, r) * (1.0 - smoothstep(0.83 - aa, 0.83 + aa, r));
  float upper = smoothstep(1.78, 1.86, a) * (1.0 - smoothstep(2.6, 2.68, a));
  float lower = smoothstep(2.76, 2.82, a) * (1.0 - smoothstep(2.94, 3.0, a));
  float shine = swoosh * max(upper, lower) * 0.62;
  for (int i = 0; i < 4; i++) {
    float s = dot(n, normalize(uLightDir[i].xyz + v));
    shine += smoothstep(0.9975, 0.999, s) * uLightDir[i].w * 1.2;
  }
  c += vec3(0.95, 1.0, 1.1) * shine;
  alpha = min(1.0, alpha + shine * 0.7);
  c += vec3(1.4, 0.35, 0.08) * uHot * uHot * edge * 0.7;
  outColor = vec4(c, alpha);
}
