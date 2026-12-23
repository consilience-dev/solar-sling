#include <noise>
#include <relativity>
#include <small-body-light>
uniform float uTime;
uniform float uCalm; // 1 = no flicker, for the reduced flashing setting
uniform vec4 uLampAt; // world position, reach
uniform vec3 uLampColor;
uniform float uSeed;
in vec3 vRest;
in vec3 vNormal;
in vec3 vLocal;
in vec2 vUv;
flat in vec3 vColor;
flat in vec3 vData;
out vec4 outColor;

const float SUN_K = 5800.0;
const vec3 WARM = vec3(1.0, 0.5, 0.17);
const vec3 INK = vec3(0.03, 0.012, 0.06);

float hash1(float x) { return hash11(x + uSeed); }

/** Filtered square wave: 0 or 1 in cells of width 1, fading to the average when cells get thin. */
float cells(float x) {
  float w = max(fwidth(x), 1e-4);
  float tri = abs(fract(x * 0.5) * 2.0 - 1.0) - 0.5;
  return mix(smoothstep(-w, w, tri), 0.5, smoothstep(0.35, 0.9, w));
}

float seam(float x, float halfWidth) {
  float w = max(fwidth(x), 1e-4);
  float d = abs(fract(x + 0.5) - 0.5);
  return (1.0 - smoothstep(halfWidth - w, halfWidth + w, d)) * min(1.0, halfWidth * 2.0 / w);
}

// Painted surroundings for the metal: plum ground, a hard dark horizon, copper glow, then teal to lilac sky.
vec3 chromeWorld(vec3 r) {
  float h = r.y * 0.85 + r.z * 0.35 + 0.04 * snoise(r.xz * 1.3);
  vec3 ground = mix(vec3(0.05, 0.02, 0.16), vec3(0.75, 0.3, 0.42), smoothstep(-0.9, -0.08, h));
  vec3 sky = mix(vec3(0.03, 0.05, 0.2), vec3(0.25, 0.5, 0.8), smoothstep(0.02, 0.4, h));
  sky = mix(sky, vec3(1.0, 0.95, 1.12), smoothstep(0.4, 0.75, h));
  return mix(ground, sky, smoothstep(-0.05, 0.03, h));
}

/** Diners behind the glass. `p` is one pane, 0..1. Returns their silhouette. */
float customer(vec2 p, float id) {
  float kind = hash1(id * 3.1);
  if (kind > 0.72) return 0.0;
  float x = p.x - mix(0.3, 0.7, hash1(id * 5.3));
  float bob = 0.02 * sin(uTime * mix(1.0, 3.0, kind) + id);
  float y = p.y - bob;
  float tall = mix(0.4, 0.56, hash1(id * 7.7));
  float head = length(vec2(x * 1.15, y - tall) / vec2(0.17, 0.15)) - 1.0;
  float body = max(length(vec2(x, y - 0.1) / vec2(0.21, 0.3)) - 1.0, y - tall);
  float d = min(head, body);
  if (kind < 0.3) {
    // Antennae with bobbles.
    for (float s = -1.0; s < 2.0; s += 2.0) {
      vec2 q = vec2(x - s * 0.09, y - tall - 0.2);
      d = min(d, length(q / vec2(0.035, 0.04)) - 1.0);
      d = min(d, max(abs(x - s * (0.05 + 0.2 * (y - tall - 0.05))) - 0.012, abs(y - tall - 0.13) - 0.07) * 12.0);
    }
  } else if (kind < 0.5) {
    // One big ear on each side.
    d = min(d, length(vec2(abs(x) - 0.17, y - tall - 0.07) / vec2(0.05, 0.1)) - 1.0);
  }
  float w = max(fwidth(p.y) * 6.0, 0.08);
  return 1.0 - smoothstep(-w, w, d);
}

vec3 windowGlass(vec2 uv, vec3 n, vec3 v, float ndv, float phase) {
  float id = floor(uv.x) + phase * 17.0;
  // Walls seen from the inside run top to bottom and carry a negative v.
  vec2 p = vec2(fract(uv.x), uv.y < 0.0 ? 1.0 + uv.y : uv.y);
  float detail = 1.0 - smoothstep(0.08, 0.3, fwidth(uv.x));
  // The room: bright under the lamps, copper toward the booths, slightly different in each bay.
  vec3 room = mix(vec3(0.85, 0.2, 0.09), vec3(2.0, 1.05, 0.36), smoothstep(0.0, 0.85, p.y));
  room *= 0.85 + 0.3 * hash1(id * 1.7);
  float lampX = p.x - 0.5;
  room += vec3(1.7, 1.1, 0.5) * exp(-(lampX * lampX * 26.0 + (p.y - 0.86) * (p.y - 0.86) * 60.0));
  float booth = step(p.y, 0.17) * detail;
  room = mix(room, vec3(0.42, 0.035, 0.12), booth * 0.75);
  room = mix(room, vec3(0.2, 0.03, 0.1), customer(p, id) * detail * 0.93);
  float frame = max(seam(uv.x, 0.045), step(0.94, p.y));
  room = mix(room, vec3(0.24, 0.15, 0.24), frame * mix(0.35, 0.9, detail));
  // Two slanted streaks of reflected sky on each pane.
  float slant = fract(p.x * 0.8 + p.y * 0.35 + 0.1);
  float streak = smoothstep(0.42, 0.45, slant) * smoothstep(0.55, 0.52, slant);
  room += vec3(0.2, 0.3, 0.42) * streak * detail;
  return room + chromeWorld(reflect(-v, n)) * pow(1.0 - ndv, 3.0) * 0.5;
}

/** Brightness of a neon circuit: steady, with a mains shimmer and a rare stutter. */
float neonLevel(float circuit) {
  float t = uTime + circuit * 7.3 + uSeed;
  float shimmer = 0.97 + 0.03 * sin(t * 47.0);
  float beat = floor(t * 0.4);
  float inBeat = fract(t * 0.4);
  float stutter = step(0.8, hash1(beat + circuit * 31.0)) * step(inBeat, 0.1);
  float drop = stutter * step(0.5, hash1(floor(t * 18.0) + circuit));
  return mix(shimmer * (1.0 - 0.55 * drop), 0.98, uCalm);
}

float segmentDistance(vec2 p, vec2 a, vec2 b) {
  vec2 d = b - a;
  return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0));
}

vec3 signBoard(vec2 p, vec3 base) {
  float letter = min(segmentDistance(p, vec2(-0.36, -0.55), vec2(0.0, 0.5)), segmentDistance(p, vec2(0.36, -0.55), vec2(0.0, 0.5)));
  letter = min(letter, segmentDistance(p, vec2(-0.2, -0.2), vec2(0.2, -0.2)));
  float star = length(p - STAR_AT);
  // Sunburst rays painted on the panel, fanning out from the foot of the letter.
  vec2 q = p - vec2(0.0, -0.95);
  float ray = cells(atan(q.x, q.y) * 8.0 + 0.5);
  vec3 c = base * mix(0.55, 1.0, ray) * 0.5;
  c += vec3(1.0, 0.11, 0.36) * (exp(-letter * 7.0) * 0.75 + exp(-letter * 2.2) * 0.12) * neonLevel(0.0);
  c += vec3(1.0, 0.45, 0.1) * exp(-max(star - 0.12, 0.0) * 9.0) * 0.7 * neonLevel(2.0);
  return c;
}

void main() {
  vec3 v = bodyViewDir(vRest);
  vec3 n = normalize(vNormal);
  float ndv = clamp(dot(n, v), 0.0, 1.0);
  int mat = int(vData.x + 0.5);
  float spill = vData.y;
  float phase = vData.z;
  vec3 base = vColor;
  vec3 surface = vec3(0.0); // continuum light: stays visible at any speed
  vec3 lines = vec3(0.0); // neon lines: shift out of sight at high speed
  bool lit = false;
  float metal = 0.0;
  float gloss = 0.35;

  if (mat == 0) {
    lit = true;
  } else if (mat == 1) {
    lit = true;
    metal = 1.0;
    gloss = 1.0;
  } else if (mat == 2) {
    surface = windowGlass(vUv, n, v, ndv, phase);
  } else if (mat == 3) {
    float on = neonLevel(phase);
    float core = pow(ndv, 5.0);
    lines = vColor * mix(1.1, 1.9, core) * on;
    surface = mix(vColor, vec3(1.0, 0.95, 0.9), 0.6) * core * 1.5 * on + vColor * 0.3;
  } else if (mat == 4) {
    float wave = fract(phase - uTime * 0.8);
    float on = mix(0.3 + 0.7 * smoothstep(0.35, 0.65, abs(wave * 2.0 - 1.0)), 0.8, uCalm);
    surface = vColor * (0.4 + 2.6 * on) * (0.55 + 0.45 * ndv) + vec3(1.0, 0.9, 0.75) * on * pow(ndv, 3.0) * 1.6;
  } else if (mat == 5) {
    float check = abs(cells(vUv.x) - cells(vUv.y));
    base = mix(vec3(0.055, 0.014, 0.075), vColor, check);
    lit = true;
    gloss = 0.6;
  } else if (mat == 6) {
    if (phase > 0.5) {
      surface = vColor * (phase > 1.5 ? 2.1 : 1.15);
      if (dot(vLocal, vec3(0.0, 1.0, 1.0)) < 0.5) surface *= 0.35;
    } else {
      // Welcome mat: the diner's star between two rows of light that roll toward the door.
      vec2 p = (vUv - 0.5) * vec2(5.0, 3.0);
      float a = atan(p.x, p.y);
      float fold = abs(mod(a + 0.6283, 1.2566) - 0.6283);
      float w = max(fwidth(p.y), 0.02);
      // Edge of a five-pointed star: a straight line from the tip to the notch.
      float edge = length(p) * (cos(fold) + 1.55 * sin(fold)) - 0.98;
      float star = 1.0 - smoothstep(-w, w, edge);
      float roll = 0.5 + 0.5 * sin(vUv.x * 40.0 - uTime * 4.0);
      float hem = smoothstep(1.12 - w, 1.12 + w, abs(p.y));
      surface = vColor * mix(0.55, 0.7 + 1.1 * roll, hem);
      surface = mix(surface, vec3(2.4, 1.3, 0.42), star);
    }
  } else if (mat == 7 || mat == 10) {
    float stripe = cells(vUv.x);
    base = mix(vec3(1.0, 0.86, 0.66), vColor, stripe);
    if (mat == 10) {
      // Scalloped hem: one round tongue per stripe.
      float across = fract(vUv.x) - 0.5;
      if (vUv.y < 0.62 - 0.62 * sqrt(max(1.0 - across * across * 4.0, 0.0))) discard;
    }
    lit = true;
  } else if (mat == 8) {
    // The lamp is brightest where its two beams leave.
    float beam = pow(abs(vLocal.x), 3.0);
    surface = vColor * (1.4 + 1.4 * beam) + vec3(1.0, 0.95, 0.85) * (pow(ndv, 3.0) * 1.8 + beam * 2.0);
  } else if (mat == 9) {
    bool face = vLocal.z > 0.5;
    if (face) surface = signBoard(vUv, vColor);
    base = vColor * (face ? 0.35 : 0.8);
    lit = true;
  } else if (mat == 11) {
    float line = max(seam(vUv.x, 0.02), seam(vUv.y, 0.012));
    base *= (1.0 + 0.16 * (hash1(floor(vUv.x) * 1.3) - 0.5)) * (1.0 - 0.6 * line);
    lit = true;
    gloss = 0.7;
  } else {
    base = mix(vColor, vec3(0.15, 0.5, 0.75), 0.4);
    surface = mix(WARM * 1.1, vColor * 0.4, ndv * 0.6) * (0.35 + 0.65 * smoothstep(0.9, 0.0, vLocal.y));
    lit = true;
    gloss = 1.4;
  }

  if (lit) {
    vec3 light = bodyLight(n, vRest, 0.05, 0.68, 0.09);
    vec3 diffuse = base * (SHADE * 1.35 + light * 1.25);
    float fresnel = pow(1.0 - ndv, 3.0);
    vec3 mirror = chromeWorld(reflect(-v, n));
    vec3 shine = mirror * (SHADE * 1.2 + 0.4 + light * 0.75) * mix(vec3(1.0), base, 0.6);
    vec3 c = mix(diffuse + mirror * gloss * (0.05 + 0.4 * fresnel) * (0.3 + light), shine, metal * 0.86);
    for (int i = 0; i < 2; i++) {
      if (uLightPos[i].w <= 0.0) continue;
      vec3 h = normalize(bodyLightDir(i, vRest) + v);
      float spec = smoothstep(0.35, 0.65, pow(max(dot(n, h), 0.0), 60.0));
      c += uLightColor[i] * uLightPos[i].w * spec * gloss * 1.1;
    }
    c += (base * 0.6 + 0.2) * bodyRim(n, vRest, ndv, 0.5) * 0.7;
    // Window light on whatever hangs beside a window, and the sign's or hatch's own light on the rest.
    c += base * WARM * spill * 0.75;
    vec3 toLamp = uLampAt.xyz - vRest;
    float away = length(toLamp) / uLampAt.w;
    float facing = clamp(dot(n, toLamp / max(length(toLamp), 1e-4)) * 0.7 + 0.3, 0.0, 1.0);
    c += (base + 0.05) * uLampColor * facing * 1.5 / (1.0 + away * away * away);
    surface += c;
  }

  float D = relDoppler(normalize(vRest - uRelCamPos));
  outColor = vec4(relSurface(surface, SUN_K, D) + relShiftRGB(lines, D), 1.0);
}
