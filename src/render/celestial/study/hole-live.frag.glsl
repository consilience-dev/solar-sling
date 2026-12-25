precision highp float;
precision highp int;
// The black hole of hole.frag.glsl in motion. The disc is so thin that a ray meets it at a point, not along a stretch, so a
// ray needs far fewer steps, and one that passes at a distance is bent by the plain formula at once.
uniform mat4 uUnproject;
uniform vec3 uEye;        // from the hole, in radii of its horizon
uniform vec3 uUp;         // the axis of the disc
uniform vec3 uIn;
uniform vec3 uMid;
uniform vec3 uOut;
uniform float uJets;
uniform float uClock;
uniform float uPixel;
in vec2 vAt;
out vec4 outColor;
#include <study_noise>
#include <study_volume>
const float INNER = 2.6, OUTER = 11.5;
// How long the threads are wound up before they begin anew, unseen, s.
const float SPELL = 16.0;

vec2 wound(float turn, float r, float foot) {
  vec2 c = vec2(cos(turn), sin(turn));
  float wob = 0.10 * n1T(vec3(c * 1.6, r * 0.8), 0.0);
  float fine = 0.0, all = 0.0, k = 2.6, w = 1.0;
  for (int i = 0; i < 6; i++) {
    fine += w * n1T(vec3(c * (1.3 + 0.9 * float(i)), (r + wob) * k), k * foot);
    all += w; k *= 2.15; w *= 0.80;
  }
  return vec2(fine / all, fbmT(vec3(c * 2.6, r * 0.55 + 3.0), 0.0, 4));
}
// Gas close to the hole goes round faster. Two pictures of it take turns, so that it never winds up without end.
vec2 threads(vec3 p, float r, float foot) {
  vec3 a = normalize(cross(uUp, vec3(0.31, 0.2, 0.93))), b = cross(uUp, a);
  float at = atan(dot(p, b), dot(p, a)) + 9.0 * pow(r, -0.5);
  float speed = 3.4 * pow(r, -1.5);
  float t1 = fract(uClock / SPELL), t2 = fract(uClock / SPELL + 0.5);
  float share = abs(2.0 * t1 - 1.0);
  float base = 0.12 * uClock;
  vec2 one = wound(at - base - (t1 - 0.5) * SPELL * speed, r, foot);
  vec2 two = wound(at - base - (t2 - 0.5) * SPELL * speed + 2.0, r, foot);
  // Two half pictures would be flatter than one.
  return mix(one, two, share) / sqrt(share * share + (1.0 - share) * (1.0 - share));
}

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 v = normalize(far.xyz / far.w), p = uEye, d = v;
  vec3 light = vec3(0.0);
  float through = 1.0, fell = 0.0, nearest = 1e3;
  float ahead = -dot(p, v);
  vec3 side0 = p + v * ahead;
  float b = length(side0);
  if (b > OUTER * 1.35 || ahead < 0.0) {
    // Far past it: bent toward the hole by twice its size over the distance.
    if (ahead > 0.0) v = normalize(v - side0 / b * (2.0 / b) * (1.0 + 1.47 / b) * 0.5 * (1.0 + ahead / length(uEye)));
    outColor = vec4(farSkyT(v, uPixel), 1.0);
    return;
  }
  vec3 turnAxis = cross(p, v);
  float h2 = dot(turnAxis, turnAxis);
  // Straight to where the bending begins to matter.
  float r = length(p);
  float way = length(uEye);
  for (int i = 0; i < STEPS; i++) {
    r = length(p);
    if (r < 1.02) { fell = 1.0; break; }
    if (r > way + 0.5 && dot(p, v) > 0.0) break;
    float dt = r * mix(0.05, 0.13, smoothstep(2.0, 8.0, r)) * float(SCALE);
    float r2 = r * r;
    vec3 was = p;
    float before = dot(p, uUp);
    v += -1.5 * h2 * p / (r2 * r2 * r) * dt * 0.5;
    p += v * dt;
    r2 = dot(p, p);
    v += -1.5 * h2 * p / (r2 * r2 * sqrt(r2)) * dt * 0.5;
    float after = dot(p, uUp);
    // The closest it came within this step, and not only at its ends.
    vec3 step1 = p - was;
    nearest = min(nearest, length(was + step1 * clamp(-dot(was, step1) / dot(step1, step1), 0.0, 1.0)));
    if (before * after <= 0.0) {
      vec3 hit = mix(was, p, before / (before - after));
      float flat1 = length(hit);
      if (flat1 > INNER * 0.8 && flat1 < OUTER) {
        float slant = max(abs(dot(normalize(v), uUp)), 0.05);
        float foot = length(hit - uEye) * uPixel / sqrt(slant);
        vec2 t = threads(hit, flat1, foot);
        float edge = smoothstep(INNER * 0.86, INNER * 1.12, flat1 + 0.35 * t.x) * smoothstep(OUTER, OUTER * 0.42, flat1 + 1.6 * t.y + 1.2 * t.x);
        float dense = edge * clamp(0.36 + 3.2 * t.x + 1.5 * t.y, 0.0, 2.0);
        float warm = pow(INNER / flat1, 1.7);
        vec3 hue = flat1 < 4.6 ? mix(uIn, uMid, smoothstep(INNER, 4.6, flat1)) : mix(uMid, uOut, smoothstep(4.6, OUTER * 0.85, flat1));
        vec3 runs = normalize(cross(uUp, hit));
        float side = 1.0 - 0.34 * dot(runs, normalize(v));
        vec3 glow = hue * (0.10 + 2.6 * warm) * (0.12 + 1.9 * clamp(0.42 + 3.0 * t.x + 0.8 * t.y, 0.0, 1.9)) * side * side;
        float thick = 0.018 * flat1 + 0.012;
        float a = 1.0 - exp(-dense * thick * 1.77 / slant * 5.0 / (0.3 + 0.10 * flat1));
        light += through * a * glow * 1.15;
        through *= 1.0 - 0.80 * a;
      }
    }
    if (uJets > 0.0) {
      float high = after, flat2 = length(p - uUp * high);
      float wide = 0.10 + 0.045 * abs(high);
      // The jet is thinner than a step: how close the step comes to it counts.
      float jet = exp(-flat2 * flat2 / (wide * wide + dt * dt * 0.12)) * smoothstep(1.0, 3.0, abs(high)) * exp(-abs(high) * 0.075) * wide / sqrt(wide * wide + dt * dt * 0.12);
      if (jet > 0.01) light += through * uJets * jet * dt * uIn.bgr * vec3(0.25, 0.45, 1.0) * (0.25 + 1.4 * ridgeT(vec3(p.xz * 3.0, high * 0.7 - sign(high) * uClock * 2.0), 0.02, 3));
    }
    if (through < 0.01) break;
  }
  float ring = exp(-pow((nearest - 1.53) / 0.03, 2.0)) * (1.0 - fell);
  light += through * ring * uIn * 0.9;
  vec3 sky = fell > 0.5 ? vec3(0.0) : farSkyT(normalize(v), uPixel);
  outColor = vec4(light + sky * through, 1.0);
}
