precision highp float;
precision highp int;
// A study of the sky close to the speed of light: all stars crowd ahead in a blue glow, with a rainbow round them.
uniform mat4 uUnproject;
uniform vec3 uAhead;
uniform float uRing;      // where the rainbow is, as an angle from straight ahead
uniform float uCloud;     // how much gas there is outside it
in vec2 vAt;
out vec4 outColor;
#include <study_noise>

vec3 rainbow(float t) {
  vec3 c = vec3(0.0);
  c += vec3(0.35, 0.10, 1.10) * exp(-pow((t - 0.08) / 0.13, 2.0));
  c += vec3(0.05, 0.45, 1.20) * exp(-pow((t - 0.25) / 0.12, 2.0));
  c += vec3(0.05, 0.95, 0.55) * exp(-pow((t - 0.43) / 0.10, 2.0));
  c += vec3(1.15, 0.90, 0.15) * exp(-pow((t - 0.60) / 0.10, 2.0));
  c += vec3(1.30, 0.42, 0.06) * exp(-pow((t - 0.78) / 0.12, 2.0));
  c += vec3(0.95, 0.05, 0.05) * exp(-pow((t - 0.98) / 0.16, 2.0));
  return c;
}

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 d = normalize(far.xyz / far.w);
  float a = acos(clamp(dot(d, uAhead), -1.0, 1.0));
  vec3 e1 = normalize(cross(uAhead, vec3(0.0, 1.0, 0.0))), e2 = cross(e1, uAhead);
  vec2 turn = normalize(vec2(dot(d, e1), dot(d, e2)) + 1e-6);
  float x = a / uRing;
  // The sky at rest is squeezed toward the front: a place in it, from the angle as it is seen.
  float slow = tan(a * 0.5) * 3.4;
  float rest = 2.0 * atan(slow);
  vec3 home = uAhead * cos(rest) + (e1 * turn.x + e2 * turn.y) * sin(rest);
  vec3 c = vec3(0.0);
  vec3 blue = vec3(0.30, 0.58, 1.35);
  float inside = 1.0 - smoothstep(0.80, 1.02, x);
  // Ahead: a white heart, a glow that thins out, and clouds of the far sky shone into blue.
  c += vec3(1.0, 1.15, 1.35) * 2.6 * exp(-pow(x / 0.085, 1.3)) + blue * (0.75 * exp(-x * 5.2) + 0.10 * exp(-x * 1.9)) * inside;
  float cloud = ridge(home * 2.4 + 0.5 * grad(home * 2.0).xyz + 4.0, 8);
  c += blue * vec3(0.55, 0.8, 1.0) * cloud * cloud * smoothstep(-0.35, 0.4, n1(home * 1.6 + 2.0)) * 0.42 * inside * (0.35 + 1.2 * exp(-x * 2.0));
  float ray = pow(max(fbm(vec3(turn * 9.0, 1.0), 4) + 0.45, 0.0), 3.0);
  c += blue * ray * 0.40 * exp(-x * 3.0);
  // Stars stay points. Close to the front there are more of them, and they are bluer.
  vec3 points = stars(home, 26.0, 0.55, 0.035) * 2.2 + stars(home, 60.0, 0.6, 0.045) * 1.1 + stars(home, 130.0, 0.55, 0.06) * 0.6;
  vec3 tint = mix(vec3(0.65, 0.85, 1.5), rainbow(clamp((x - 0.72) / 0.42, 0.0, 1.0)) * 1.4, smoothstep(0.62, 0.86, x));
  c += dot(points, vec3(0.4)) * tint * exp(-max(x - 1.0, 0.0) * 5.0) * 2.0;
  // The rainbow: the band of the galaxy, bent into a ring, with its dust and its nests of stars.
  vec3 q = vec3(turn * 3.2, a * 11.0);
  vec3 bent = q + 0.30 * grad(q * 0.9).xyz + 0.10 * grad(q * 3.3).xyz;
  float dust = ridge(bent * 1.7, 9), heaps = fbm(bent * 2.3 + 7.0, 8);
  float t = (x - 0.86 + 0.022 * heaps + 0.035 * n1(vec3(turn * 2.2, 3.0))) / 0.21;
  float body = exp(-pow((t - 0.55) / 0.52, 2.0));
  float uneven = 0.55 + 0.75 * smoothstep(-0.25, 0.35, n1(vec3(turn * 1.1, 5.0)));
  vec3 bow = rainbow(t);
  // Mostly the gold and rust of the galaxy itself, with the rainbow laid through it.
  vec3 gold = mix(vec3(0.9, 0.85, 0.95), mix(vec3(1.25, 0.80, 0.42), vec3(0.95, 0.22, 0.08), smoothstep(0.45, 1.0, t)), smoothstep(0.0, 0.5, t));
  c += mix(bow, gold, 0.42) * body * uneven * (0.22 + 1.5 * dust * dust + 0.9 * max(heaps, 0.0)) * 0.80;
  // The skin of the bubble: a thin line of light, and a glow that gathers inside it.
  float skin = x - 0.80 - 0.012 * n1(vec3(turn * 1.6, 9.0));
  c += vec3(0.45, 0.85, 1.6) * (0.55 * exp(-pow(skin / 0.008, 2.0)) + 0.20 * exp(max(-skin, 0.0) * -14.0) * step(skin, 0.0)) * (0.35 + 0.65 * uneven);
  float grains = dot(stars(vec3(turn * 0.9, a * 1.7 + 0.3), 210.0, 0.8, 0.11), vec3(0.33));
  c += grains * (0.35 + rainbow(t)) * body * uneven * 0.9;
  // Outside: fine red gas that thins into black.
  if (uCloud > 0.0) {
    vec3 w = d * 2.3 + 0.40 * grad(d * 1.9 + 3.0).xyz + 0.13 * grad(d * 6.0).xyz + 0.05 * grad(d * 17.0).xyz;
    float gas = pow(max(fbm(w * 1.7 + 2.0, 10) * 1.25 + 0.38, 0.0), 2.0) * 1.9;
    float hole = smoothstep(-0.05, 0.22, fbm(w * 1.3 + 31.0, 8) + 0.12);
    float silk = ridge(w * 1.8 + 9.0, 9);
    float gone = smoothstep(0.98, 1.35, x) * exp(-max(x - 1.15, 0.0) * 1.35);
    c += 0.62 * uCloud * gone * hole * (vec3(0.80, 0.07, 0.07) * gas * (0.45 + 0.8 * silk) + vec3(1.2, 0.36, 0.16) * gas * gas * (0.25 + 0.6 * silk));
  }
  c += vec3(0.0012, 0.0016, 0.004);
  outColor = vec4(c, 1.0);
}
