precision highp float;
precision highp int;

// Pass 3: turns the height fields into lit, coloured cloud.
uniform vec2 uExtent;
uniform vec3 uPal[5];
uniform vec3 uAcc[5];
uniform vec4 uOffsets[2];
uniform vec4 uSpine;
uniform vec3 uKnots[3];
uniform vec2 uLight;
uniform float uNebula;
uniform float uStars;
uniform vec4 uGalaxy;    // position.xy, radius, angle
uniform vec4 uRemnant;   // position.xy, radius, unused
uniform vec4 uBand;      // direction.xy, offset, unused
uniform vec4 uLane;      // direction.xy, offset, unused
uniform float uFeatures[5]; // dustLane, galaxyBand, distantCluster, remnantWisps, coreGlow
uniform sampler2D tWarp;
uniform sampler2D tMask;
uniform sampler2D tHeight;

in vec2 vUv;
out vec4 outColor;

#include <backdropNoise>
#include <backdropPalette>

float bodyAt(vec2 uv) { return texture(tHeight, uv).x; }

void main() {
  vec2 p = (vUv - 0.5) * uExtent;
  vec4 w = texture(tWarp, vUv);
  vec4 m = texture(tMask, vUv);
  vec4 h = texture(tHeight, vUv);
  float hue = m.y;
  float heat = m.z;

  // Light falls from one side, bent toward the nearest hot knot.
  vec2 e = 3.0 / vec2(textureSize(tHeight, 0));
  vec2 grad = vec2(bodyAt(vUv + vec2(e.x, 0)) - bodyAt(vUv - vec2(e.x, 0)),
                   bodyAt(vUv + vec2(0, e.y)) - bodyAt(vUv - vec2(0, e.y))) / (2.0 * e * uExtent);
  vec2 toLight = normalize(uLight - p * 0.35 + 1e-4);
  float facing = -dot(grad, toLight) / (3.0 + length(grad));
  float shade = 0.0;
  for (int i = 1; i <= 5; i++) {
    float s = float(i) * float(i) * 0.006;
    shade += max(bodyAt(vUv + toLight * s / uExtent) - h.x, 0.0) / (1.0 + float(i));
  }
  float lit = clamp(0.5 + 0.75 * facing, 0.0, 1.0) * exp(-1.5 * shade);

  float density = smoothstep(-0.04, 0.62, h.x);
  float veil = smoothstep(-0.45, 0.45, h.x);

  // 1. Base: deep space tinted by the palette, never black.
  vec3 deep = mixRoot(uPal[0], uPal[1], 0.22 + 0.25 * smoothstep(-0.7, 0.7, p.y + 0.6 * w.x));
  vec3 color = deep * 0.9;
  color *= 0.55 + 0.75 * smoothstep(-0.7, 0.8, h.z + 0.7 * w.y);
  color += mixRoot(uPal[1], uAcc[2], 0.18 + 0.30 * hue) * 0.30 * smoothstep(-0.15, 0.9, h.z + 0.25 * w.z) * (0.4 + 0.6 * uNebula);

  // 2. Far haze around the river.
  vec3 hazeColor = mixRoot(ramp(uPal, 0.55), ramp(uAcc, 0.6), hue);
  color = mix(color, hazeColor * 0.42, 0.75 * veil * (0.5 + 0.5 * smoothstep(-0.4, 0.5, h.y)));

  // Features that sit behind the main cloud.
  if (uFeatures[1] > 0.0) {
    float d = dot(p + 0.10 * w.xy, vec2(-uBand.y, uBand.x)) - uBand.z;
    float glow = exp(-d * d / 0.045);
    float rift = smoothstep(0.02, 0.10, abs(d + 0.05 * w.z) + 0.10 * h.y + 0.03);
    vec3 band = mixRoot(uPal[3], uPal[4], 0.55 + 0.4 * w.w);
    color += band * glow * (0.18 + 0.5 * exp(-d * d / 0.010)) * mix(0.18, 1.0, rift) * (0.75 + 0.6 * h.z);
  }
  if (uFeatures[2] > 0.0) {
    vec2 g = p - uGalaxy.xy;
    float ca = cos(uGalaxy.w);
    float sa = sin(uGalaxy.w);
    g = vec2(ca * g.x + sa * g.y, (-sa * g.x + ca * g.y) * 1.75) / uGalaxy.z;
    float r = length(g) + 0.03 * h.y;
    float arm = cos(2.0 * atan(g.y, g.x) - 6.0 * log(r + 0.10) + 0.7 * h.z);
    float strands = 0.65 + 0.7 * gnoise(vec2(9.0 * log(r + 0.05) + 0.7 * atan(g.y, g.x), 3.0));
    float disc = exp(-1.7 * r * r) * smoothstep(1.3, 0.7, r);
    vec3 armColor = mixRoot(mixRoot(uAcc[3], uPal[3], smoothstep(0.2, 0.9, r)), uPal[4], exp(-6.0 * r));
    color += armColor * disc * (0.05 + 1.0 * pow(0.5 + 0.5 * arm, 2.2) * strands);
    color += mix(uPal[4], vec3(1.0), 0.3) * 1.5 * exp(-60.0 * r * r) + uPal[4] * uPal[4] * 0.55 * exp(-11.0 * r * r);
  }

  // 3. The main cloud: value from light, hue from the layout, ribbons from height contours.
  float ribbon = 0.5 + 0.5 * sin(h.x * 30.0 + 3.0 * h.y + 2.0 * w.x);
  float fine = 0.5 + 0.5 * sin(h.x * 88.0 + 5.0 * h.y);
  float creases = smoothstep(0.03, 0.34, h.w);
  float value = 0.27 + 0.50 * lit + 0.16 * (ribbon - 0.5) + 0.05 * (fine - 0.5) + 0.14 * h.y;
  value *= mix(0.70, 1.0, creases);
  value *= mix(0.72, 1.0, smoothstep(-0.5, 0.45, h.z + 0.5 * w.x));
  vec3 cloud = mixRoot(ramp(uPal, value), ramp(uAcc, value), hue) * (0.55 + 0.75 * value);

  // Hot cores glow from inside: the accent deepened to a fire tone, going white only at the peak.
  vec3 warm = uPal[4] * uPal[4] * mix(vec3(1.0), uPal[4], 0.6) + 0.10 * uPal[3];
  float core = heat * smoothstep(0.15, 0.75, value) * density;
  cloud = mix(cloud, warm * (0.30 + 1.15 * value), 0.80 * min(core * 1.25, 1.0));
  cloud += uPal[4] * pow(core, 3.0) * smoothstep(0.5, 0.9, value) * 1.1;
  color = mix(color, cloud, density * mix(0.80, 0.97, density));
  color += warm * heat * heat * 0.16;

  // Ionised rims: thin bright lines where the cloud meets open sky on the lit side.
  float rim = smoothstep(0.02, 0.10, h.x) * smoothstep(0.24, 0.10, h.x) * smoothstep(0.15, 0.7, facing);
  vec3 rimColor = mixRoot(uPal[3], uAcc[3], hue);
  color += mix(rimColor * rimColor, warm, 0.6 * heat) * rim * smoothstep(-0.2, 0.4, h.y + 0.6 * w.w) * 0.85;

  // Dark lanes of silk cut through the body.
  float lanes = smoothstep(0.09, 0.0, abs(h.y + 0.12)) * density;
  color = mix(color, uPal[1] * 0.45, 0.32 * lanes);

  if (uFeatures[3] > 0.0) {
    vec2 g = p - uRemnant.xy + 0.05 * w.xy + 0.03 * w.zw;
    float r = length(g) / uRemnant.z;
    float shell = exp(-pow((r - 0.86) / 0.17, 2.0));
    float inside = smoothstep(1.0, 0.3, r);
    vec2 f = g * 7.0 + 1.1 * w.zw;
    float patchy = smoothstep(-0.25, 0.45, gnoise(g * 4.0 + 11.0) + 0.3 * h.y);
    float a = exp(-abs(gnoise(f)) * 26.0);
    float b = exp(-abs(gnoise(f * 2.3 + 40.0)) * 20.0);
    float c = exp(-abs(gnoise(f * 4.9 + 80.0)) * 13.0);
    vec3 cool = mixRoot(uPal[3], uPal[2], 0.4);
    vec3 hot = mixRoot(uAcc[3], uAcc[2], 0.35);
    float net = a * 0.9 + b * 0.55 + c * 0.25;
    color = mix(color, color * 0.55, inside * 0.8);
    color += mix(cool, hot, smoothstep(0.62, 0.98, r)) * net * patchy * (1.15 * shell + 0.30 * inside);
    color += hot * shell * 0.10 * patchy + cool * inside * 0.05;
  }
  if (uFeatures[0] > 0.0) {
    float d = dot(p + 0.16 * w.xy + 0.05 * w.zw, vec2(-uLane.y, uLane.x)) - uLane.z;
    float body = smoothstep(0.17, 0.03, abs(d) + 0.10 * h.y + 0.05 * h.z);
    float edge = body * (1.0 - body) * 4.0;
    color = mix(color, uPal[1] * 0.22 + uPal[0] * 0.5, 0.9 * body);
    color += uPal[4] * edge * 0.10 * (0.5 + 0.5 * lit);
  }
  if (uFeatures[4] > 0.0) {
    vec2 g = (p - vec2(0.05, 0.50)) * vec2(0.8, 1.15);
    float r = length(g) + 0.05 * h.z;
    vec3 warmGlow = mixRoot(uPal[4], uAcc[3], smoothstep(0.1, 0.7, r));
    color += warmGlow * (0.55 * exp(-5.5 * r * r) + 1.1 * exp(-38.0 * r * r)) * (0.55 + 0.6 * lit);
  }
  outColor = vec4(max(color, 0.0), 1.0);
}
