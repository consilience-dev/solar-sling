precision highp float;
precision highp int;
// A study of clouds of gas and of a galaxy: marched through in depth, with dust in front of their light.
uniform mat4 uUnproject;
uniform int uKind;        // 0 a cloud where stars are born, 1 a ring, 2 a spiral galaxy
uniform vec3 uAt;         // which way it lies
in vec2 vAt;
out vec4 outColor;
#include <study_noise>

void main() {
  vec4 far = uUnproject * vec4(vAt, 1.0, 1.0);
  vec3 d = normalize(far.xyz / far.w);
  vec3 e1 = normalize(cross(uAt, vec3(0.0, 1.0, 0.0))), e2 = cross(e1, uAt);
  float c = dot(d, uAt);
  vec2 q = vec2(dot(d, e1), dot(d, e2)) / max(c, 0.05);
  vec3 sky = farSky(d);
  vec3 light = vec3(0.0);
  float through = 1.0;

  if (uKind == 0) {
    // Gas lit from inside by a knot of young stars, with walls of dust between it and the eye.
    vec3 sun = vec3(0.10, 0.16, 0.0);
    for (int i = 0; i < 56; i++) {
      float z = -1.1 + 2.2 * (float(i) + 0.5) / 56.0;
      vec3 p = vec3(q * (1.0 - 0.18 * z) * 1.25, z);
      float edge = length(p * vec3(0.62, 0.85, 0.8));
      if (edge > 1.25 || through < 0.01) continue;
      vec3 l = vec3(p.xy, p.z * 0.45);
      vec3 w = l + 0.30 * grad(l * 1.4 + 3.0).xyz + 0.09 * grad(l * 4.3 + 8.0).xyz + 0.02 * grad(l * 13.0).xyz;
      float to = length(p - sun);
      // A hollow round the stars, blown out by their light; its walls are the brightest.
      float hollow = smoothstep(0.16, 0.46, to + 0.35 * n1(p * 3.1 + 1.0));
      float body = fbm(w * 2.1 + 5.0, 8) + 0.36 - 0.72 * edge * edge;
      float thread = ridge(w * 3.0 + 2.0, 8);
      float gas = pow(max(body + 0.35 * (thread - 0.45), 0.0), 1.8) * 2.2 * hollow;
      float dust = smoothstep(0.03, 0.17, fbm(w * 1.9 + 21.0, 8) + 0.16 * thread - 0.10 + 0.10 * z) * smoothstep(1.2, 0.6, edge) * hollow;
      float lit = 1.0 / (0.16 + 5.0 * to * to);
      vec3 hue = mix(vec3(0.20, 0.85, 1.05), mix(vec3(1.25, 0.32, 0.42), vec3(0.55, 0.12, 0.75), smoothstep(0.55, 1.15, to)), smoothstep(0.16, 0.62, to + 0.4 * n1(p * 2.0)));
      light += through * hue * gas * (0.06 + 3.2 * thread * thread * thread) * lit * 0.096;
      // The side of the dust that faces the stars glows like an ember.
      vec4 g = grad(w * 1.7 + 21.0);
      float face = clamp(0.5 - 0.9 * dot(g.xyz, normalize(p - sun)), 0.0, 1.0);
      light += through * vec3(1.15, 0.50, 0.20) * dust * (1.0 - dust) * face * lit * thread * 0.205;
      through *= exp(-(0.20 * gas + 5.5 * dust * dust) * 0.109);
    }
    for (int i = 0; i < 26; i++) {
      vec3 h = hash3(vec3(float(i), 7.0, 3.0));
      vec2 at = sun.xy / 1.25 + 0.17 * h.xy * abs(h.z);
      float r = length(q - at);
      light += (0.4 + 0.6 * through) * vec3(0.75, 0.88, 1.15) * (0.0000022 / (r * r + 0.0000009)) * (0.3 + h.x * h.x * 2.0) + vec3(0.08, 0.16, 0.24) * exp(-r * 26.0) * 0.07;
    }
  } else if (uKind == 1) {
    // The shell that an old star has thrown off: rings in rings, combed outward.
    vec3 lean = normalize(vec3(0.25, 0.42, 1.0));
    for (int i = 0; i < 64; i++) {
      float z = -1.2 + 2.4 * (float(i) + 0.5) / 64.0;
      vec3 p = vec3(q * 2.9, z);
      float along = dot(p, lean);
      vec3 l = vec3(p.xy, p.z * 0.35);
      float across = length(p - lean * along);
      float r = length(vec2(across, along * 0.62)) * (1.0 + 0.30 * n1(l * 1.6 + 3.0) + 0.10 * n1(l * 5.0));
      if (r > 1.45) continue;
      vec3 out1 = normalize(p);
      vec3 w = l + 0.07 * grad(l * 3.0).xyz + 0.03 * grad(l * 9.0).xyz;
      float comb = ridge(vec3(normalize(l + 1e-4) * 6.0) + 1.1 * w + 0.16 * grad(l * 4.0).xyz + 0.05 * grad(l * 11.0).xyz, 8);
      float knot = ridge(w * 4.0 + 3.0, 8);
      float shell = exp(-pow((r - 0.62) / 0.085, 2.0)) * smoothstep(1.0, 0.15, abs(along));
      float outer = exp(-pow((r - 0.92) / 0.16, 2.0));
      float inner = exp(-pow(r / 0.42, 2.0));
      light += shell * mix(vec3(0.10, 0.62, 1.25), vec3(0.95, 0.35, 0.30), smoothstep(0.60, 0.78, r)) * (0.03 + 2.6 * knot * knot * knot + 0.45 * comb * comb) * 0.105;
      light += outer * mix(vec3(0.75, 0.16, 0.30), vec3(0.10, 0.22, 0.85), smoothstep(0.80, 1.05, r)) * comb * comb * comb * (0.15 + 1.9 * knot * knot) * 0.07;
      light += inner * vec3(0.10, 0.25, 1.1) * (0.06 + 1.5 * knot * knot) * 0.028;
      through *= exp(-0.018 * (shell + 0.4 * outer));
    }
    float r = length(q);
    light += vec3(0.8, 0.92, 1.2) * (0.0000050 / (r * r + 0.0000012));
  } else {
    // A spiral, laid over and seen a little from the side. Its arms are stars, not smoke.
    float turn0 = -0.55;
    vec2 u = mat2(cos(turn0), sin(turn0), -sin(turn0), cos(turn0)) * q * 2.0;
    for (int layer = 0; layer < 1; layer++) {
      float h = 0.0;
      vec2 g = vec2(u.x, (u.y + h) * 2.05);
      float r = length(g) + 1e-4;
      if (r > 1.5) continue;
      vec3 bend = grad(vec3(g * 3.0, 1.0)).xyz * 0.05 + grad(vec3(g * 9.0, 4.0)).xyz * 0.014;
      vec2 b = g + bend.xy * 0.6;
      float rb = length(b) + 1e-4;
      float a = atan(b.y, b.x) + 3.3 * log(rb + 0.05);
      float arm = 0.5 + 0.5 * cos(2.0 * a), minor = 0.5 + 0.5 * cos(4.0 * a + 1.3);
      // Coordinates that run along the arms, so that what is in them is drawn out with them.
      vec3 s = vec3(cos(a), sin(a), 0.0) * 1.6 + vec3(0.0, 0.0, 6.0 * log(rb + 0.05));
      float clot = fbm(vec3(b * 24.0, 2.0), 6) * 1.3 + 0.5;
      float thread = ridge(s * 2.6 + 1.0, 8);
      float disc = exp(-2.7 * r) * smoothstep(1.45, 0.7, r);
      float stream = pow(arm, 2.2) + 0.32 * pow(minor, 3.0) * smoothstep(0.15, 0.5, r);
      float lane = smoothstep(0.30, 0.75, ridge(s * 3.1 + 9.0, 7) + 0.42 * exp(-pow((arm - 0.55) / 0.2, 2.0)) - 0.12) * smoothstep(0.06, 0.2, r) * smoothstep(1.2, 0.5, r);
      vec3 young = vec3(0.42, 0.66, 1.25), old = vec3(1.25, 0.82, 0.45);
      vec3 hue = mix(old, young, smoothstep(0.08, 0.55, r + 0.12 * arm));
      vec3 glow = hue * disc * (0.10 + 1.6 * stream * (0.25 + thread) * clot) * 1.15;
      float nest = smoothstep(0.80, 1.0, fbm(vec3(b * 26.0, 7.0), 6) + 0.5 + 0.22 * arm) * stream * smoothstep(0.12, 0.3, r);
      glow += vec3(1.5, 0.25, 0.45) * nest * disc * 2.6;
      glow *= 1.0 - 0.80 * lane;
      // Its stars, down to single points.
      vec2 cell = floor(b * 210.0);
      vec3 k = 0.5 + 0.5 * hash3(vec3(cell, float(layer)));
      float point = length(b * 210.0 - cell - 0.25 - 0.5 * k.xy);
      glow += step(k.z, 0.10 + 0.8 * stream * disc) * hue * exp(-point * point * 22.0) * (0.25 + 5.0 * pow(k.x, 9.0)) * (0.10 + 1.4 * disc) * (1.0 - 0.7 * lane);
      light += glow * 3.0;
      through *= 1.0 - 0.92 * min(1.0, 1.8 * disc);
    }
    float r = length(u * vec2(1.0, 1.55));
    light += vec3(1.5, 1.05, 0.62) * (0.55 * exp(-r * 16.0) + 1.6 * exp(-r * 60.0) + 0.05 * exp(-r * 4.0));
  }
  outColor = vec4(sky * through + light, 1.0);
}
