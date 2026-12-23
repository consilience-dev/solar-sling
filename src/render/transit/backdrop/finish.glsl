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
#include <backdropPlace>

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

// Gameplay happens over the middle of the painting, so broad bright areas are exposed down there, the
// way a painter keys a background. The gain follows the neighbourhood, not the pixel, so ribbons keep
// their contrast and dark skies are left alone.
const float CALM_LUMA = 0.050;
const float CALM_CENTRE = 0.75;
const float CALM_EDGE = 0.08;
// Dimmed paint loses richness, so some saturation is given back.
const float CALM_SATURATION = 0.3;

float calmGain(vec2 p) {
  vec3 around = 0.5 * (textureLod(tPaint, vUv, 7.0).rgb + textureLod(tPaint, vUv, 8.0).rgb);
  float luma = dot(around, vec3(0.2126, 0.7152, 0.0722));
  float edge = smoothstep(0.22, 0.50, length(p * vec2(0.62, 1.0)));
  return pow(CALM_LUMA / max(luma, CALM_LUMA), mix(CALM_CENTRE, CALM_EDGE, edge));
}

// The bulge is bright and marbled over much of the frame, so where play happens it is laid in
// softer and darker: thin orbit lines and an orange star have to stand out against it.
const float BULGE_CALM = 0.42;
const float BULGE_SOFT = 0.30;
// Dark ribbons combed through the soft paint keep it marbled. They only take light away.
const float BULGE_RIBBONS = 0.72;

float bulgeRibbons(vec2 p, float silk) {
  vec2 q = p + uSubject.xy * 3.0;
  vec2 fold = vec2(fbm(q * 1.6 + 3.0, 3), fbm(q * 1.6 + 47.0, 3));
  float flow = fbm(q * 1.5 + 1.5 * fold, 4);
  // A few broad ribbons with a soft edge on one side, streaked inside like a loaded brush.
  float wave = fract(flow * 2.6 + 0.10 * silk);
  float ribbon = smoothstep(0.0, 0.10, wave) * smoothstep(0.62, 0.12, wave);
  float streaks = 0.72 + 0.28 * sin(flow * 75.0 + 5.0 * silk);
  float some = smoothstep(-0.28, 0.22, fbm(q * 1.3 + 0.8 * fold + 90.0, 3));
  return ribbon * streaks * some;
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

  if (uPlace == BULGE) {
    float play = smoothstep(0.80, 0.30, length(p * vec2(0.62, 1.0)));
    color = mix(color, textureLod(tPaint, vUv, 6.0).rgb, BULGE_SOFT * play) * (1.0 - BULGE_CALM * play);
    color *= 1.0 - BULGE_RIBBONS * bulgeRibbons(p, texture(tHeight, vUv).y);
  }
  float gain = calmGain(p);
  float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = gain * max(mix(vec3(grey), color, 1.0 + CALM_SATURATION * (1.0 - gain)), 0.0);

  // Faint stars hide behind thick cloud.
  float clear = 1.0 - mix(0.8, 0.985, uCloud.w) * smoothstep(0.05, mix(0.7, 0.4, uCloud.w), texture(tHeight, vUv).x);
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
  if (uPlace == PLANE) {
    float d = acrossBand(p) / uSubject.z;
    crowd += 0.45 * exp(-d * d / 1.6);
  }
  if (uPlace == CLUSTER) {
    vec2 g = (p - uSubject.xy) / uSubject.z;
    bool young = uSubject2.y > YOUNG_CLUSTER;
    cluster = (young ? 0.35 : 0.6) * pow(1.0 + dot(g, g) / (young ? 6.0 : 1.0), -1.5);
    // The heart is carried by the glow, so that a ship in front of it stands out.
    cluster *= mix(0.25, 1.0, smoothstep(0.3, 1.6, length(g)));
  }
  if (uPlace == BULGE) crowd += 0.45 * exp(-1.4 * length(toSubject(p)));
  if (uPlace == DARK_CLOUD) crowd += 0.15;
  float texel = 0.95 * uExtent.y / size.y;
  float warmth = 0.45 * uStars;
  vec3 stars = dust(p, 41.0, 0.3, 0.30 + 0.7 * crowd, texel * 1.35, warmth) * 1.4;
  stars += dust(p, 83.0, 1.1, 0.12 + 0.75 * crowd, texel, warmth);
  stars += dust(p, 150.0, 1.9, 0.75 * crowd * crowd + cluster, texel, warmth) * (0.6 + 2.0 * cluster);
  stars += dust(p, 230.0, 2.6, 0.8 * max(crowd - 0.7, 0.0) + cluster, texel, warmth) * (0.6 + 2.5 * cluster);
  // A coarser bake has fatter texels: dim them so the sky keeps the same amount of starlight.
  stars *= clamp(pow(unit, 1.4), 0.3, 1.0);
  color += stars * max(clear, cluster);
  // The packed target has 5 to 6 mantissa bits: dither by one step so smooth gradients cannot band.
  vec2 noise = hash22(gl_FragCoord.xy + 977.0) - 0.5;
  color *= 1.0 + vec3(noise.x / 64.0, noise.y / 64.0, noise.x / 32.0);
  outColor = vec4(color, 1.0);
}
