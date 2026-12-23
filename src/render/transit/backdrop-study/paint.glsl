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
// STUDY: kinds of place. 0 nebula, 1 open, 2 plane, 3 cluster, 4 halo, 5 bulge, 6 darkCloud, 7 remnant
uniform float uKind;
uniform vec4 uCloud;     // river, patches, bias, dark
uniform vec4 uHero;      // position.xy, radius, angle
uniform vec4 uHero2;     // squash, variant
uniform vec4 uFar[3];    // small far galaxies: position.xy, radius, angle
uniform vec3 uFarSquash;
uniform sampler2D tWarp;
uniform sampler2D tMask;
uniform sampler2D tHeight;

in vec2 vUv;
out vec4 outColor;

#include <studyNoise>
#include <studyPalette>

// Fire tones: as the accent darkens it turns redder, because dimmed yellow alone reads as olive.
vec3 fire(float v) {
  vec3 a = uPal[4] * uPal[4];
  float cool = smoothstep(0.0, 0.25, a.b - a.r);
  vec3 falloff = mix(vec3(0.50, 1.55, 2.1), vec3(1.5, 1.0, 0.7), cool);
  return a * pow(vec3(clamp(v, 0.0, 1.2)), falloff);
}

const vec3 INDIGO = vec3(0.0052, 0.0048, 0.030);
// Glow levels between which the core glow's skirt fades in: below the first there is none of it.
const vec2 CORE_GLOW_SKIRT = vec2(0.03, 0.5);

float bodyAt(vec2 uv) { return texture(tHeight, uv).x; }

// A spiral galaxy laid in with the brush: arms as strands, dust on their inner edge, knots of new stars.
// `detail` is 0 for a far smudge and 1 for the subject of the picture.
vec3 spiral(vec2 p, vec4 c, float squash, float detail, vec4 h, vec4 w, out float cover) {
  vec2 g = p - c.xy;
  float ca = cos(c.w);
  float sa = sin(c.w);
  g = vec2(ca * g.x + sa * g.y, (-sa * g.x + ca * g.y) * squash) / c.z;
  float wob = mix(0.25, 1.0, detail);
  float r = length(g) + 0.03 * h.y * wob;
  float turn = atan(g.y, g.x) - 3.4 * log(r + 0.10);
  float arm = 0.5 + 0.5 * cos(2.0 * turn + 1.1 * h.z * wob);
  float minor = 0.5 + 0.5 * cos(5.0 * turn + 2.0 * h.z * wob + 1.0);
  vec2 along = r * vec2(cos(turn), sin(turn));
  float strands = 0.5 + 1.3 * fbm(along * mix(9.0, 13.0, detail) + 3.0, 4) + 0.45 * h.y * wob
    + detail * 0.7 * fbm(along * 31.0 + 5.0, 3);
  float disc = exp(-1.9 * r * r) * smoothstep(1.3, 0.6, r);
  float lane = smoothstep(0.25, 0.0, abs(arm - 0.42)) * smoothstep(0.12, 0.35, r);
  vec3 armColor = mix(mixRoot(uAcc[3], uPal[3], smoothstep(0.25, 0.8, r)), fire(0.95), exp(-5.0 * r));
  armColor *= mix(armColor, vec3(1.0), 0.35);
  float light = 0.05 + 0.95 * pow(arm, 1.7) + 0.28 * minor * smoothstep(0.15, 0.5, r);
  vec3 col = armColor * disc * light * clamp(0.35 + strands, 0.15, 1.7) * (1.0 - 0.8 * lane);
  col += mix(uPal[4], vec3(1.0), 0.3) * 1.7 * exp(-60.0 * r * r) + fire(0.7) * 0.6 * exp(-9.0 * r * r);
  if (detail > 0.5) {
    // Knots of new stars ride the arms; fine dust threads cross them.
    vec2 cellP = g * 13.0;
    vec2 cell = floor(cellP);
    vec2 jit = hash22(cell + 7.0);
    vec2 pick = hash22(cell + 91.0);
    float knot = exp(-dot(fract(cellP) - (0.2 + 0.6 * jit), fract(cellP) - (0.2 + 0.6 * jit)) / (0.010 + 0.03 * pick.y));
    vec3 pink = mixRoot(uAcc[2], vec3(1.0, 0.22, 0.42), 0.55);
    col += pink * knot * step(0.45, pick.x) * pow(arm, 3.0) * disc * smoothstep(0.15, 0.4, r) * smoothstep(0.8, 0.45, r) * 1.6;
    float threads = smoothstep(0.10, 0.0, abs(fbm(along * 26.0 + 9.0, 3) - 0.1)) * smoothstep(0.1, 0.3, r);
    col *= 1.0 - 0.45 * threads * arm;
    // A soft outer skirt so the disc does not end on a line.
    col += mixRoot(uPal[1], uPal[2], 0.5) * 0.25 * exp(-1.1 * r * r) * (0.6 + 0.5 * h.z);
  }
  cover = disc;
  return col;
}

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
  // Indigo in the darks gives the warm palettes something cool to glow against.
  color = mix(color, INDIGO, 0.38);
  color *= 0.50 + 0.70 * smoothstep(-0.7, 0.8, h.z + 0.7 * w.y);
  color += mixRoot(uPal[1], uAcc[2], 0.12 + 0.22 * hue) * 0.30 * smoothstep(-0.15, 0.9, h.z + 0.25 * w.z) * (0.4 + 0.6 * uNebula);

  // 2. Far haze around the river.
  vec3 hazeColor = mixRoot(ramp(uPal, 0.55), ramp(uAcc, 0.6), 0.55 * hue);
  color = mix(color, hazeColor * 0.42, 0.75 * veil * (0.5 + 0.5 * smoothstep(-0.4, 0.5, h.y)));

  // Features that sit behind the main cloud.
  if (uFeatures[1] > 0.0) {
    float d = dot(p + 0.10 * w.xy, vec2(-uBand.y, uBand.x)) - uBand.z;
    float glow = exp(-d * d / 0.045);
    float rift = smoothstep(0.02, 0.10, abs(d + 0.05 * w.z) + 0.10 * h.y + 0.03);
    vec3 band = mix(uPal[3] * uPal[3], fire(0.8), 0.5 + 0.5 * w.w);
    color += band * glow * (0.10 + 0.62 * exp(-d * d / 0.009)) * mix(0.18, 1.0, rift) * (0.75 + 0.6 * h.z);
  }
  if (uFeatures[2] > 0.0) {
    vec2 g = p - uGalaxy.xy;
    float ca = cos(uGalaxy.w);
    float sa = sin(uGalaxy.w);
    g = vec2(ca * g.x + sa * g.y, (-sa * g.x + ca * g.y) * 1.75) / uGalaxy.z;
    float r = length(g) + 0.03 * h.y;
    float turn = atan(g.y, g.x) - 3.4 * log(r + 0.10);
    float arm = 0.5 + 0.5 * cos(2.0 * turn + 1.1 * h.z);
    float minor = 0.5 + 0.5 * cos(5.0 * turn + 2.0 * h.z + 1.0);
    // Brush strands follow the spiral.
    vec2 along = r * vec2(cos(turn), sin(turn));
    float strands = 0.5 + 1.3 * fbm(along * 9.0 + 3.0, 3) + 0.45 * h.y;
    float disc = exp(-1.9 * r * r) * smoothstep(1.3, 0.6, r);
    float lane = smoothstep(0.25, 0.0, abs(arm - 0.42)) * smoothstep(0.12, 0.35, r);
    vec3 armColor = mix(mixRoot(uAcc[3], uPal[3], smoothstep(0.25, 0.8, r)), fire(0.95), exp(-5.0 * r));
    armColor *= mix(armColor, vec3(1.0), 0.35);
    float light = 0.05 + 0.95 * pow(arm, 1.7) + 0.28 * minor * smoothstep(0.15, 0.5, r);
    color += armColor * disc * light * clamp(0.35 + strands, 0.15, 1.7) * (1.0 - 0.8 * lane);
    color += mix(uPal[4], vec3(1.0), 0.3) * 1.7 * exp(-60.0 * r * r) + fire(0.7) * 0.6 * exp(-9.0 * r * r);
  }

  // STUDY: subjects that sit behind the cloud.
  for (int i = 0; i < 3; i++) {
    if (uFar[i].z > 0.0) {
      float cv;
      color += 0.85 * spiral(p, uFar[i], uFarSquash[i], 0.0, h, w, cv);
    }
  }
  if (uKind == 1.0) {
    // Thin cirrus: open space is never flat.
    float cirrus = smoothstep(0.1, 0.8, h.z + 0.5 * w.x) * (0.45 + 0.55 * sin(h.y * 9.0 + 4.0 * w.z));
    color += mixRoot(uPal[1], uPal[2], 0.5) * 0.13 * max(cirrus, 0.0);
  }
  if (uKind == 2.0) {
    // The disc of the galaxy seen from inside: a band of unresolved starlight, laid in as strokes that
    // run along it, heaped into star clouds, warm where it is deepest.
    float d = dot(p + 0.10 * w.xy, vec2(-uBand.y, uBand.x)) - uBand.z;
    float wide = exp(-d * d / 0.16);
    float inner = exp(-d * d / 0.030);
    float clouds = smoothstep(-0.55, 0.65, h.z + 0.6 * w.z);
    float heaps = smoothstep(0.25, 0.75, h.w + 0.25 * w.y);
    float strand = 0.5 + 0.5 * sin(h.y * 26.0 + d * 34.0 + 3.0 * w.x);
    float stroke = 0.62 + 0.45 * (strand - 0.5) + 0.55 * h.y + 0.5 * (heaps - 0.5);
    float body = wide * (0.25 + 0.75 * clouds) * clamp(stroke, 0.15, 1.6);
    vec3 cool = mixRoot(uPal[1], uPal[3], 0.35 + 0.4 * clouds);
    color += cool * 0.30 * body;
    vec3 warmBand = mix(uPal[3] * uPal[3], fire(0.55 + 0.4 * heaps), 0.55 + 0.4 * w.w);
    color += warmBand * 0.75 * inner * (0.2 + 0.8 * clouds) * clamp(stroke, 0.1, 1.7);
  }
  if (uKind == 6.0) {
    // A lit wall of far stars and thin gas behind the dark cloud, so that it reads as a shape.
    float back = smoothstep(-0.6, 0.5, h.z + 0.5 * w.x);
    float strand = 0.5 + 0.5 * sin(h.y * 24.0 + 3.0 * w.z);
    color += mixRoot(uPal[2], uAcc[3], 0.35 + 0.3 * w.w) * (0.06 + 0.17 * back) * (0.7 + 0.5 * (strand - 0.5) + 0.4 * h.y);
  }
  if (uKind == 3.0) {
    vec2 g = (p - uHero.xy) / uHero.z;
    float young = step(0.55, uHero2.y);
    float king = pow(1.0 + dot(g, g) / mix(1.0, 9.0, young), -1.5);
    vec3 old = fire(0.9) * 0.55 * king + mix(uPal[4], vec3(1.0), 0.4) * 0.6 * pow(king, 4.0);
    // A young cluster lights the thin dust around it blue.
    vec3 blue = mixRoot(uPal[3], vec3(0.45, 0.70, 1.0), 0.6);
    vec3 fresh = blue * blue * 1.5 * king * (0.35 + 1.0 * smoothstep(-0.35, 0.45, h.y + 0.5 * w.z));
    color += mix(old, fresh, young);
  }
  if (uKind == 4.0) {
    float cv;
    vec3 disc = spiral(p, uHero, uHero2.x, 1.0, h, w, cv);
    color = color * (1.0 - 0.6 * cv) + disc;
  }
  if (uKind == 5.0) {
    // The bulge: a great warm swell of old stars, brightest at its heart, laid in as broken rings.
    vec2 g = p - uHero.xy;
    float ca = cos(uHero.w);
    float sa = sin(uHero.w);
    g = vec2(ca * g.x + sa * g.y, (-sa * g.x + ca * g.y) * uHero2.x) / uHero.z;
    // Boxy, like the real one.
    float r = pow(pow(abs(g.x), 2.6) + pow(abs(g.y), 2.6), 1.0 / 2.6) + 0.09 * h.z + 0.05 * w.x;
    float glow = exp(-2.3 * max(r, 0.0));
    // Short strokes that follow the swell, broken by the cloud contours so they never close into rings.
    float rings = 0.5 + 0.5 * sin(11.0 * r + 16.0 * h.y + 9.0 * w.z + 6.0 * h.z);
    float heaps = smoothstep(0.2, 0.8, h.w + 0.3 * w.y);
    float stroke = clamp(0.78 + 0.16 * (rings - 0.5) + 0.55 * h.y + 0.5 * (heaps - 0.5), 0.25, 1.6);
    float skirt = smoothstep(0.05, 0.5, glow);
    color += fire(0.2 + 0.85 * glow * stroke) * skirt * 0.95 * stroke;
    color += mix(uPal[4], vec3(1.0), 0.35) * 0.8 * exp(-13.0 * r * r) * stroke;
  }

  // 3. The main cloud: value from light, hue from the layout, ribbons from height contours.
  float ribbon = 0.5 + 0.5 * sin(h.x * 30.0 + 3.0 * h.y + 2.0 * w.x);
  float fine = 0.5 + 0.5 * sin(h.x * 88.0 + 5.0 * h.y);
  float creases = smoothstep(0.03, 0.34, h.w);
  float value = 0.27 + 0.50 * lit + 0.16 * (ribbon - 0.5) + 0.05 * (fine - 0.5) + 0.14 * h.y;
  value *= mix(0.70, 1.0, creases);
  value *= mix(0.72, 1.0, smoothstep(-0.5, 0.45, h.z + 0.5 * w.x));
  vec3 cloud = mixRoot(ramp(uPal, value), ramp(uAcc, value), hue) * (0.55 + 0.75 * value);

  // STUDY: the dark kinds paint the cloud as dust in front of the light, not as glowing gas.
  if (uCloud.w > 0.0) {
    vec3 dustC = mixRoot(uPal[0], uPal[1], 0.30 + 0.5 * value) * (0.30 + 0.95 * value);
    dustC = mix(dustC, INDIGO * 1.6, 0.25);
    // Thin dust lets reddened light through at its edges.
    float thin = smoothstep(0.0, 0.3, density) * (1.0 - smoothstep(0.3, 0.8, density));
    dustC += fire(0.42) * 0.30 * thin * (0.4 + 0.6 * lit);
    cloud = mix(cloud, dustC, uCloud.w);
  }

  // Hot cores glow from inside: the accent deepened to a fire tone, going white only at the peak.
  vec3 warm = fire(0.75);
  float core = heat * smoothstep(0.15, 0.75, value) * density;
  cloud = mix(cloud, fire(0.18 + 1.15 * value) * 1.1, 0.85 * min(core * 1.2, 1.0));
  cloud += uPal[4] * pow(core, 3.0) * smoothstep(0.5, 0.9, value) * 1.1;
  color = mix(color, cloud, density * mix(0.80, 0.97, density));
  color += fire(0.45) * heat * heat * 0.22;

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
    float a = exp(-abs(gnoise(f)) * 15.0);
    float b = exp(-abs(gnoise(f * 2.3 + 40.0)) * 13.0);
    float c = exp(-abs(gnoise(f * 4.9 + 80.0)) * 10.0);
    vec3 cool = mixRoot(uPal[3], uPal[2], 0.4);
    vec3 hot = mixRoot(uAcc[3], uAcc[2], 0.35);
    float net = a * 0.9 + b * 0.55 + c * 0.25;
    color = mix(color, color * 0.4, inside);
    color += mix(cool, hot, smoothstep(0.62, 0.98, r)) * net * (0.25 + patchy) * (1.5 * shell + 0.40 * inside);
    color += hot * shell * 0.10 * patchy + cool * inside * 0.05;
  }
  if (uFeatures[0] > 0.0) {
    float d = dot(p + 0.16 * w.xy + 0.05 * w.zw, vec2(-uLane.y, uLane.x)) - uLane.z;
    float body = smoothstep(0.17, 0.03, abs(d) + 0.10 * h.y + 0.05 * h.z);
    float edge = body * (1.0 - body) * 4.0;
    color = mix(color, uPal[1] * 0.22 + uPal[0] * 0.5, 0.9 * body);
    color += fire(0.4) * edge * 0.22 * (0.5 + 0.5 * lit);
  }
  if (uFeatures[4] > 0.0) {
    vec2 g = (p - vec2(0.05, 0.50)) * vec2(0.8, 1.15);
    float r = length(g) + 0.05 * h.z;
    float glow = exp(-7.5 * r * r);
    // The dim tail of a fire tone is pure red and reaches across the whole sky, so it ends early.
    float skirt = smoothstep(CORE_GLOW_SKIRT.x, CORE_GLOW_SKIRT.y, glow);
    color += fire(glow) * skirt * (0.35 + 0.5 * lit) * 0.9 + mix(uPal[4], vec3(1.0), 0.3) * 0.9 * exp(-40.0 * r * r);
  }
  outColor = vec4(max(color, 0.0), 1.0);
}
