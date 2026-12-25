precision highp float;
precision highp int;
// A study of a black hole: each ray is bent step by step, through a thin disc of threads of hot gas.
uniform mat4 uUnproject;
uniform vec3 uEye;        // from the hole, in radii of its shadow's horizon
uniform vec3 uUp;         // the axis of the disc
uniform vec3 uIn;         // the colour of the gas at its inner edge, in the middle and at its outer edge
uniform vec3 uMid;
uniform vec3 uOut;
uniform float uJets;
in vec2 vAt;
out vec4 outColor;
#include <study_noise>
const float INNER = 2.6, OUTER = 11.5;

// Threads that run round the hole: fine across, long along, and wound up as the inner gas gains on the outer.
vec2 threads(vec3 p, float r) {
  vec3 a = normalize(cross(uUp, vec3(0.31, 0.2, 0.93))), b = cross(uUp, a);
  float turn = atan(dot(p, b), dot(p, a)) + 9.0 * pow(r, -0.5);
  vec2 c = vec2(cos(turn), sin(turn));
  float wob = 0.10 * n1(vec3(c * 1.6, r * 0.8));
  float fine = 0.0, all = 0.0, k = 2.6, w = 1.0;
  for (int i = 0; i < 6; i++) {
    fine += w * n1(vec3(c * (1.3 + 0.9 * float(i)), (r + wob) * k));
    all += w; k *= 2.15; w *= 0.80;
  }
  float clumps = fbm(vec3(c * 2.6, r * 0.55 + 3.0), 4);
  return vec2(fine / all, clumps);
}

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 v = normalize(far.xyz / far.w), p = uEye, d = v;
  vec3 light = vec3(0.0);
  float through = 1.0, fell = 0.0, nearest = 1e3;
  vec3 turnAxis = cross(p, v);
  float h2 = dot(turnAxis, turnAxis);
  float shake = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, 3.0)).x;
  for (int i = 0; i < 560; i++) {
    float r = length(p);
    nearest = min(nearest, r);
    if (r < 1.02) { fell = 1.0; break; }
    if (r > 60.0 && dot(p, v) > 0.0) break;
    float high = dot(p, uUp);
    float flat1 = length(p - uUp * high);
    float dt = (r < 3.0 ? 0.03 : 0.075) * r;
    // Short steps close to the disc, so that no ray leaps over it.
    if (flat1 < OUTER + 1.5) dt = min(dt, 0.018 * flat1 + 0.35 * abs(high));
    if (i == 0) dt *= shake;
    vec3 pull = -1.5 * h2 * p / pow(r, 5.0);
    v += pull * dt;
    p += v * dt;
    if (flat1 > INNER * 0.8 && flat1 < OUTER) {
      float thick = 0.018 * flat1 + 0.012;
      float body = exp(-high * high / (thick * thick));
      if (body > 0.004) {
        vec2 t = threads(p, flat1);
        float edge = smoothstep(INNER * 0.86, INNER * 1.12, flat1 + 0.35 * t.x) * smoothstep(OUTER, OUTER * 0.42, flat1 + 1.6 * t.y + 1.2 * t.x);
        float dense = body * edge * clamp(0.36 + 3.2 * t.x + 1.5 * t.y, 0.0, 2.0);
        float warm = pow(INNER / flat1, 1.7);
        vec3 hue = flat1 < 4.6 ? mix(uIn, uMid, smoothstep(INNER, 4.6, flat1)) : mix(uMid, uOut, smoothstep(4.6, OUTER * 0.85, flat1));
        // One side comes toward the eye and is a little brighter, as little as in the film.
        vec3 runs = normalize(cross(uUp, p));
        float side = 1.0 - 0.34 * dot(runs, normalize(v));
        vec3 glow = hue * (0.10 + 2.6 * warm) * (0.12 + 1.9 * clamp(0.42 + 3.0 * t.x + 0.8 * t.y, 0.0, 1.9)) * side * side;
        float a = 1.0 - exp(-dense * dt * 5.0 / (0.3 + 0.10 * flat1));
        light += through * a * glow * 1.15;
        through *= 1.0 - 0.80 * a;
      }
    }
    if (uJets > 0.0) {
      float wide = 0.10 + 0.045 * abs(high);
      float jet = exp(-flat1 * flat1 / (wide * wide)) * smoothstep(1.0, 3.0, abs(high)) * exp(-abs(high) * 0.075);
      if (jet > 0.01) light += through * uJets * jet * dt * uIn.bgr * vec3(0.25, 0.45, 1.0) * (0.25 + 1.4 * ridge(vec3(p.xz * 3.0, high * 0.7), 4));
    }
    if (through < 0.01) break;
  }
  // The thin ring of light that has gone round the hole before it came to the eye.
  float ring = exp(-pow((nearest - 1.53) / 0.022, 2.0)) * (1.0 - fell);
  light += through * ring * uIn * 0.9;
  vec3 sky = fell > 0.5 ? vec3(0.0) : farSky(normalize(v));
  outColor = vec4(light + sky * through, 1.0);
}
