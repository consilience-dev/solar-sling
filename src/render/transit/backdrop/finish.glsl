precision highp float;
precision highp int;

// Pass 4: drags the paint along the cloud contours, then sprinkles the faint unresolved stars.
uniform vec2 uExtent;
uniform vec3 uPal[5];
uniform vec4 uOffsets[2];
uniform vec4 uBand;
uniform vec4 uGalaxy;
uniform float uFeatures[5];
uniform float uStars;
uniform sampler2D tHeight;
uniform sampler2D tPaint;

in vec2 vUv;
out vec4 outColor;

#include <backdropNoise>

vec3 starTint(float t) {
  return t < 0.5 ? mix(vec3(1.0, 0.62, 0.38), vec3(1.0, 0.92, 0.82), t * 2.0)
                 : mix(vec3(1.0, 0.92, 0.82), vec3(0.62, 0.76, 1.0), t * 2.0 - 1.0);
}

/** One optional star per cell of a turned grid; `chance` thins them out. */
vec3 dust(vec2 p, float cells, float angle, float chance, float texel, float warmth) {
  float ca = cos(angle);
  float sa = sin(angle);
  vec2 q = mat2(ca, sa, -sa, ca) * p * cells;
  vec2 cell = floor(q);
  vec2 a = hash22(cell + cells);
  vec2 b = hash22(cell + cells + 511.0);
  float d = length(fract(q) - (0.04 + 0.92 * a)) / cells;
  float light = exp(-d * d / (texel * texel));
  return step(b.x, chance) * light * (0.10 + 1.5 * pow(b.y, 6.0)) * starTint(clamp(fract(b.x * 91.7) - warmth, 0.0, 1.0));
}

void main() {
  vec2 p = (vUv - 0.5) * uExtent;
  vec2 size = vec2(textureSize(tPaint, 0));
  vec2 px = 1.0 / size;
  float unit = size.y / 1600.0;
  vec2 e = 4.0 * unit * px;
  vec2 grad = vec2(texture(tHeight, vUv + vec2(e.x, 0)).x - texture(tHeight, vUv - vec2(e.x, 0)).x,
                   texture(tHeight, vUv + vec2(0, e.y)).x - texture(tHeight, vUv - vec2(0, e.y)).x);
  vec2 dir = vec2(-grad.y, grad.x) + vec2(1e-5, 0.0);
  dir /= length(dir);

  vec3 sum = vec3(0.0);
  float bristle = 0.0;
  float total = 0.0;
  for (int i = -5; i <= 5; i++) {
    vec2 at = gl_FragCoord.xy + dir * float(i) * 1.7 * unit;
    float weight = exp(-float(i * i) / 14.0);
    sum += texture(tPaint, at * px).rgb * weight;
    bristle += (hash22(floor(at / (1.6 * unit))).x - 0.5) * weight;
    total += weight;
  }
  vec3 color = sum / total;
  color *= 1.0 + 0.42 * bristle / total;
  // Light bleeds softly out of the bright paint.
  color += 0.20 * textureLod(tPaint, vUv, 5.0).rgb * textureLod(tPaint, vUv, 5.0).rgb;
  color += 0.10 * textureLod(tPaint, vUv, 7.0).rgb;

  // Faint stars hide behind thick cloud.
  float clear = 1.0 - 0.8 * smoothstep(0.05, 0.7, texture(tHeight, vUv).x);
  float crowd = uStars;
  if (uFeatures[1] > 0.0) {
    float d = dot(p, vec2(-uBand.y, uBand.x)) - uBand.z;
    crowd += 0.6 * exp(-d * d / 0.03);
  }
  float cluster = 0.0;
  float heart = 0.0;
  if (uFeatures[2] > 0.0) {
    vec2 g = p + uGalaxy.xy * vec2(0.8, 0.7);
    cluster = 0.9 * exp(-dot(g, g) / 0.0032);
    heart = exp(-dot(g, g) / 0.0006);
    color += uPal[4] * uPal[4] * (0.05 * cluster + 0.55 * heart);
  }
  if (uFeatures[2] > 0.0) {
    float d = length((p - uGalaxy.xy) / uGalaxy.z);
    crowd += 0.55 * exp(-2.5 * d * d);
  }
  float texel = 0.95 * uExtent.y / size.y;
  float warmth = 0.45 * uStars;
  vec3 stars = dust(p, 41.0, 0.3, 0.30 + 0.7 * crowd, texel * 1.35, warmth) * 1.4;
  stars += dust(p, 83.0, 1.1, 0.12 + 0.75 * crowd, texel, warmth);
  stars += dust(p, 150.0, 1.9, 0.75 * crowd * crowd + cluster, texel, warmth) * (0.6 + 2.0 * cluster);
  stars += dust(p, 230.0, 2.6, 0.8 * max(crowd - 0.7, 0.0) + cluster, texel, warmth) * (0.6 + 2.5 * cluster);
  // A coarser bake has fatter texels: dim them so the sky keeps the same amount of starlight.
  stars *= clamp(pow(unit, 1.4), 0.3, 1.0);
  outColor = vec4(color + stars * max(clear, cluster), 1.0);
}
