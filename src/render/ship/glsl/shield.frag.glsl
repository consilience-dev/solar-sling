precision highp float;
#include <ship-common>
uniform float uTime;
uniform float uShield; // 0..1 steady, above 1 on the hit itself
in vec2 vUv;
out vec4 outColor;

float hexEdge(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 cell = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - cell.xy * s, p - (cell.zw + 0.5) * s);
  vec2 g = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw;
  g = abs(g);
  return 0.5 - max(dot(g, s * 0.5), g.x);
}

void main() {
  float r2 = dot(vUv, vUv);
  float r = sqrt(r2);
  if (r > 1.0) discard;
  vec3 n = vec3(vUv, sqrt(max(1.0 - r2, 0.0)));
  float fres = pow(1.0 - n.z, 2.2);
  float soft = 1.0 - smoothstep(0.965, 1.0, r);
  // Hexes wrapped on the sphere: stretch the plane coordinate by the angle from the centre.
  vec2 p = vUv / max(r, 1e-3) * asin(min(r, 1.0)) * 3.6;
  float aa = fwidth(p.y) * 1.2;
  float cells = 1.0 - smoothstep(0.02, 0.05 + aa, hexEdge(p + vec2(0.0, uTime * 0.12)));
  float wave = 0.5 + 0.5 * sin(r * 9.0 - uTime * 11.0);
  float sheen = shipFbm(vec3(vUv * 2.0, uTime * 0.5));
  vec3 tint = mix(vec3(0.3, 0.42, 1.5), vec3(1.25, 0.4, 1.3), smoothstep(0.3, 0.7, sheen + vUv.y * 0.25));
  vec3 c = tint * (fres * 1.5 + 0.035);
  c += tint * cells * (0.08 + 0.5 * fres + 0.16 * wave);
  c += vec3(1.3, 1.4, 1.8) * smoothstep(0.86, 0.965, r) * 0.75;
  vec2 g = vUv - vec2(-0.42, 0.56);
  c += vec3(0.8, 0.85, 1.0) * (1.0 - smoothstep(0.02, 0.16, length(g * mat2(0.8, 0.6, -0.6, 0.8) * vec2(0.55, 1.5)))) * 0.6;
  outColor = vec4(c * uShield * soft, clamp((fres * 0.5 + 0.04) * uShield * soft, 0.0, 0.7));
}
