// What is seen through a gate, and its glow. THROUGH: 0 a funnel of light, 1 the next star.
#include <relativity>
uniform float uTime;
uniform float uOpen;
uniform vec3 uState;
uniform float uHole;
uniform vec3 uEye;
uniform float uPix; // the width of a pixel here, radii
uniform sampler2D uMap; // threads, cloud, veins, specks
in vec2 vP;
in float vShift;
out vec4 outColor;

const float TAU = 6.2831853;
const float NARROWS = 0.3;
const float RIM = 1.2; // where the metal ends

float band(float x, float at, float wide) {
  float d = (x - at) / wide;
  return exp(-d * d);
}
// The rainbow of the sky near light speed, from red outside to violet inside. x is 0 at the edge and 1 in the middle.
vec3 bow(float x) {
  return vec3(1.0, 0.24, 0.05) * band(x, 0.245, 0.040) + vec3(1.0, 0.62, 0.14) * band(x, 0.295, 0.030)
    + vec3(0.62, 0.85, 0.30) * band(x, 0.335, 0.026) + vec3(0.12, 0.62, 0.58) * band(x, 0.370, 0.028)
    + vec3(0.12, 0.34, 1.0) * band(x, 0.415, 0.035) + vec3(0.36, 0.18, 0.90) * band(x, 0.470, 0.045);
}

void main() {
  float r = length(vP);
  if (r > WIDE) discard;
  vec3 c = vec3(0.0);
  float cover = 0.0;
  // Flown through, it gives way to the sky that is there.
  float near = smoothstep(0.12, 0.7, length(uEye));

  float px = max(uPix, fwidth(r));
  float inside = smoothstep(uHole + px, uHole - px, r) * step(0.001, uHole);
  float a = atan(vP.y, vP.x) / TAU;
  if (inside > 0.0) {
    vec3 d = normalize(vec3(vP, 0.0) - uEye);
    float into = max(abs(d.z), 0.08);
#if THROUGH == 0
    // Where the look meets the wall of a funnel that begins at the edge.
    float qa = dot(d.xy, d.xy) - NARROWS * NARROWS * into * into;
    float qb = dot(vP, d.xy) + NARROWS * into;
    float qc = min(r * r - 1.0, -1e-4);
    float t = -qc / max(qb + sqrt(max(qb * qb - qa * qc, 0.0)), 1e-3);
    float x = clamp(NARROWS * into * t, 0.0, 1.0);
    vec2 q = vP + d.xy * t;
    float w = atan(q.y, q.x) / TAU;
    float w2 = fract(w);
    w = fwidth(w) <= fwidth(w2) + 1e-5 ? w : w2;
    // Deeper is farther: what streams by is slow in the depth and fast at the edge.
    float deep = log2(max(1.0 - x, 0.02));
    vec4 slow = texture(uMap, vec2(w * 2.0 + 0.03 * uTime + 0.05 * deep, deep * 0.42 - uTime * 0.09));
    vec4 fast = texture(uMap, vec2(w * 4.0 - 0.02 * uTime + 0.14 * slow.g, deep * 0.30 - uTime * 0.22));
    float ragged = x + (slow.g - 0.5) * 0.17 * smoothstep(0.7, 0.3, x);
    // Fine threads stand out of the dark. Nothing between them is filled in.
    float threads = pow(fast.r, 3.0);
    float cloud = smoothstep(0.35, 0.85, slow.g) * (0.35 + 0.65 * slow.b);
    vec3 red = mix(vec3(0.16, 0.012, 0.012), vec3(0.85, 0.16, 0.06), cloud) * smoothstep(0.34, 0.20, ragged);
    c = red * (0.10 + 0.75 * cloud + 0.9 * threads);
    c += bow(ragged) * (0.10 + 0.45 * slow.b * slow.b + 1.9 * threads);
    // Blue inside, with veins, up to a white star far down.
    float blue = smoothstep(0.42, 0.62, ragged);
    c += vec3(0.02, 0.085, 0.24) * blue * (0.35 + 0.9 * cloud + 2.4 * threads);
    c += vec3(0.42, 0.70, 1.0) * (0.55 * band(x, 1.0, 0.24) + 3.6 * band(x, 1.0, 0.075));
    c += vec3(0.85, 0.93, 1.0) * fast.a * fast.a * 5.0 * smoothstep(0.05, 0.3, x);
    cover = 1.0;
#else
    // A lens: the middle is seen large, and all of the rest is drawn together round the edge.
    float squeeze = pow(r, 6.0);
    vec2 u = vP * (0.72 + 0.9 * squeeze) + d.xy / into * 0.55;
    // The sun that was in the ball goes off, and is the star that the flight goes on to.
    float left = smoothstep(0.35, 1.0, uOpen);
    float size = mix(0.45, 0.14, left);
    vec2 star = u - vec2(-0.18, 0.16) * left;
    float away = length(star);
    vec4 far = texture(uMap, u * 0.17 + vec2(0.13, 0.55 + uTime * 0.0012));
    vec4 mid = texture(uMap, u * 0.42 + 0.26 * far.gb + vec2(uTime * 0.002, 0.3));
    vec4 fine = texture(uMap, u.yx * 1.05 + 0.14 * mid.gb);
    float cloud = smoothstep(0.34, 0.95, 0.62 * far.g + 0.30 * mid.g + 0.22 * fine.b);
    float sheets = 0.10 + 0.9 * mid.b * mid.b + 0.8 * mid.b * fine.b;
    c = vec3(0.003, 0.008, 0.026);
    c += mix(vec3(0.02, 0.26, 0.36), vec3(0.62, 0.16, 0.34), smoothstep(0.34, 0.72, far.g + 0.2 * mid.b - 0.06)) * cloud * sheets * 1.15;
    vec4 dust = texture(uMap, u * 1.55);
    c += vec3(0.9, 0.95, 1.0) * dust.a * dust.a * 4.0;
    float px2 = fwidth(away);
    float limb = smoothstep(size + px2, size - px2, away);
    float high = sqrt(max(1.0 - away * away / (size * size), 0.0));
    vec4 grain = texture(uMap, star / size * 0.55 * (0.62 + 0.38 * (1.0 - high)) + uTime * 0.008);
    vec4 thread = texture(uMap, star / size * 1.3 + 0.35 * grain.gb - uTime * 0.006);
    float fire = grain.b * grain.b * 0.7 + pow(thread.b, 3.0) * (0.35 + grain.g);
    vec3 sun = mix(vec3(0.50, 0.060, 0.008), vec3(1.0, 0.24, 0.03), grain.g) * (0.45 + 0.35 * high) + vec3(1.0, 0.50, 0.12) * fire * 1.5 + vec3(1.0, 0.42, 0.10) * pow(1.0 - high, 3.0);
    c = mix(c, sun, limb);
    vec4 ray = texture(uMap, vec2(atan(star.y, star.x) / TAU * 2.0, 0.5 * away - uTime * 0.02));
    float off2 = max(away - size, 0.0) / size;
    c += vec3(1.0, 0.42, 0.12) * (1.0 - limb) * (1.0 * exp(-off2 * 5.0) * (0.4 + 1.3 * ray.r) + 0.16 * exp(-off2 * 0.9) * (0.6 + 0.5 * ray.g));
    // Bent light: a thin arc along the edge, broken up by what is behind it.
    vec4 arc = texture(uMap, vec2(fract(a) * 3.0 + 0.02 * uTime, 0.4 + r * 0.8));
    c += vec3(0.45, 0.75, 1.0) * band(r, 0.972, 0.010) * (0.15 + 2.2 * arc.g * arc.b) + vec3(1.0, 0.55, 0.25) * band(r, 0.935, 0.007) * arc.r;
    cover = 1.0;
#endif
    float bright = inside * near * smoothstep(0.0, 0.25, uOpen);
    // It flares up as it opens.
    c *= bright * (1.0 + 2.0 * uOpen * (1.0 - uOpen) * 4.0 * 0.6);
    cover *= bright;
  }
  // The glow round it. From afar the ring is thinner than a pixel, and this is what is seen of it.
  float wide = max(0.05, 1.6 * uPix);
  float off = r < 1.0 ? 1.0 - r : max(r - RIM, 0.0);
  float edge = 1.0 - smoothstep(1.25, WIDE, r);
  float far = smoothstep(0.004, 0.025, uPix);
  // Only outside: the opening and what closes it are left as they are.
  float glow = (0.11 * exp(-off / wide) + 0.012 * exp(-off * 5.0)) * mix(0.08, 1.0, smoothstep(0.96, 1.02, r));
#if THROUGH == 1
  // Nothing stands in this plane until the rings have swung into it.
  glow *= max(uOpen, 0.45 * far);
#endif
  c += uState * glow * edge * near * (1.0 + 16.0 * far) * (0.8 + 0.6 * uOpen);
  if (uRelBeta > 0.0) c = relSurface(c, 5800.0, vShift);
  outColor = vec4(c, cover);
}
