precision highp float;
#include <ship-common>
uniform vec2 uSize;
uniform vec3 uPal[5];
uniform float uSeed;
uniform float uGain;
uniform vec3 uGlow; // centre xy (0..1), strength
out vec4 outColor;

float ridged(vec3 p) {
  return 1.0 - abs(shipFbm(p) * 2.0 - 1.0);
}

vec3 starLayer(vec2 p, float cells, float rare, float size) {
  vec2 g = p * cells;
  vec2 id = floor(g);
  vec3 h = vec3(id, uSeed + cells);
  float pick = shipHash(h);
  if (pick < rare) return vec3(0.0);
  vec2 at = vec2(shipHash(h + 3.1), shipHash(h + 5.7)) * 0.7 + 0.15;
  vec2 d = (fract(g) - at) / size;
  float r = length(d);
  float warm = shipHash(h + 9.3);
  vec3 tint = warm < 0.55 ? vec3(0.65, 0.8, 1.3) : (warm < 0.8 ? vec3(1.2, 1.0, 0.8) : vec3(1.3, 0.65, 0.4));
  float big = step(0.999, pick + 0.001 * step(0.9, shipHash(h + 1.7)) * step(size, 0.05));
  float glint = (exp(-abs(d.x) * 5.0) * exp(-abs(d.y) * 0.5) + exp(-abs(d.y) * 5.0) * exp(-abs(d.x) * 0.5)) * big;
  return tint * (exp(-r * r * 2.0) * 2.2 + glint) * (0.35 + 0.65 * shipHash(h + 2.2));
}

void main() {
  vec2 p = gl_FragCoord.xy / uSize.y;
  vec3 q = vec3(p * 1.7, uSeed);
  vec2 warp = vec2(shipFbm(q + 1.3), shipFbm(q + 8.1)) - 0.5;
  vec3 f = vec3(p * 1.5 + warp * 1.9, uSeed * 1.7);
  float cloud = smoothstep(0.34, 0.8, shipFbm(f * 1.25));
  float ribbon = pow(ridged(f * vec3(2.1, 3.1, 1.0) + 4.0), 5.0);
  float other = smoothstep(0.42, 0.78, shipFbm(f * 1.1 + 21.0));
  vec3 c = mix(uPal[0], uPal[1], 0.35 + 0.65 * cloud);
  c = mix(c, uPal[2] * 0.8, cloud * cloud * 0.8);
  c *= 0.75 + 0.5 * shipFbm(vec3(p * 7.0 + warp * 9.0, uSeed));
  c += uPal[3] * pow(ribbon, 0.7) * cloud * 0.22;
  c += uPal[4] * vec3(0.9, 0.35, 0.3) * other * cloud * cloud * 0.4;
  c += uPal[4] * pow(cloud * ribbon, 2.0) * 0.8;
  float dark = smoothstep(0.5, 0.75, shipFbm(f * 1.8 + 40.0));
  c *= 1.0 - dark * 0.55;
  c += starLayer(p, 46.0, 0.8, 0.055) * 0.45;
  c += starLayer(p + 3.3, 19.0, 0.86, 0.045) * 0.9;
  c += starLayer(p + 7.7, 6.0, 0.86, 0.03) * 1.5;
  c *= uGain;
  float g = distance(p, uGlow.xy * vec2(uSize.x / uSize.y, 1.0));
  c += vec3(1.0, 0.8, 0.5) * uGlow.z * (exp(-g * g * 7.0) + 0.3 * exp(-g * 2.0));
  c += (shipHash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 700.0;
  outColor = vec4(max(c, 0.0), 1.0);
}
