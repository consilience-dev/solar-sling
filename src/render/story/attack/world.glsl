// The planet of the new look, seen from orbit. Its clouds are a thick layer that the eye goes into: towers, banks and thin
// veils at their own heights, each in the others' shade, and all of them over the sea. It is worked out once.
const float TOP = 0.02; // How high the highest clouds stand, for a planet of size 1.
vec3 around(vec3 n, vec3 eye, float wide, float turn) {
  float c = clamp(dot(n, eye), -1.0, 1.0), a = acos(c), t = turn * exp(-a * a / (wide * wide)); float s = sin(t), k = cos(t);
  return n * k + cross(eye, n) * s + eye * dot(eye, n) * (1.0 - k);
}
// Where there is weather, -1 to 1, drawn out along the winds and wound up round a few storms.
vec3 winds(vec3 n) {
  n = around(n, normalize(vec3(-0.42, 0.80, -0.42)), 0.20, 2.6); n = around(n, normalize(vec3(0.16, 0.92, -0.36)), 0.15, -2.2); n = around(n, normalize(vec3(-0.75, 0.62, 0.20)), 0.22, 2.4);
  vec3 q = n * 2.2 + 0.34 * grad(n * 1.7 + 8.0).xyz; return q + 0.12 * grad(q * 2.4 + 3.0).xyz;
}
float weather(vec3 q) { vec3 w = vec3(q.x, q.y * 1.7, q.z); return fbm(w * 1.35 + 3.0, 5) + 0.55 * n1(w * 0.8 + 21.0) + 0.34 * fbm(w * 7.0 + 5.0, 6); }
// Round heads like a cauliflower's: high in the middle of each, creased between them.
float heads(vec3 p, int many) { float s = 0.0, a = 0.5; for (int i = 0; i < many; i++) { float v = abs(n1(p)) * 2.5; s += a * (v * (2.0 - min(v, 1.0)) > 1.0 ? 1.0 : v * (2.0 - v)); p = p * 2.13 + 4.7; a *= 0.52; } return s; }
// How high the cloud stands over a place, and how high clouds there grow at most.
vec2 topAt(vec3 n, float w, bool fine) {
  // Weather that is strong enough builds towers. Round them lie low banks.
  float strong = smoothstep(-0.06, 0.50, w + 0.10 * n1(n * 33.0)), tower = smoothstep(0.12, 0.75, w + 0.62 * n1(n * 8.0 + 2.0)), high = mix(0.16, 1.0, tower * tower);
  float body = heads(n * 17.0, fine ? 7 : 4);
  return vec2(high * (strong * 1.45 + body * 0.95 - 0.95), high);
}
// How thick the cloud is at a height `h`, 0 to 1, under a top.
float cloudAt(vec3 n, float h, float w, vec2 top, bool fine) {
  float thick = smoothstep(0.0, 0.03 + 0.10 * top.y, top.x - h) * smoothstep(0.0, 0.03, h), veil1 = 0.0;
  // Thin veils that the wind combs out.
  if (h > 0.10 && h < 0.26) { vec3 q = winds(n); float combed = fbm(vec3(q.x * 2.0, q.y * 13.0, q.z * 2.0) + 0.6 * grad(q * 3.0).xyz, fine ? 8 : 3); veil1 = 0.13 * smoothstep(0.05, 0.6, combed + 0.35 * w + 0.45 * n1(n * 5.0 + 4.0)) * smoothstep(0.10, 0.17, h) * smoothstep(0.26, 0.19, h); }
  return max(thick, veil1);
}
float toSun(vec3 p, vec3 sun, float jig) {
  float sum = 0.0, l = 0.0009;
  for (int i = 0; i < 6; i++) { vec3 q = p + sun * l * (0.7 + 0.6 * jig); float r = length(q), h = (r - 1.0) / TOP; if (h > 1.0) break; if (h > 0.0) { vec3 n = q / r; float w = weather(winds(n)); sum += cloudAt(n, h, w, topAt(n, w, false), false) * l; } l *= 1.9; }
  return sum;
}
vec4 world(vec3 o, vec3 d, vec3 c, float r, vec3 sun) {
  o = (o - c) / r; vec2 t = ballHit(o, d, vec3(0.0), 1.0), u = ballHit(o, d, vec3(0.0), 1.0 + TOP);
  float b = dot(o, d), near = length(o - d * b); vec3 mid = normalize(o - d * b); float mu0 = dot(mid, sun);
  // Air: blue by day, a thin red line where the sun goes down.
  float day0 = smoothstep(-0.16, 0.35, mu0), dusk0 = smoothstep(-0.22, 0.02, mu0) * smoothstep(0.28, 0.02, mu0);
  vec3 air = vec3(0.13, 0.40, 1.20) * day0 + vec3(1.1, 0.34, 0.09) * 0.45 * dusk0;
  vec3 halo = near > 1.0 ? air * (0.95 * exp(-(near - 1.0) * 230.0) + 0.20 * exp(-(near - 1.0) * 62.0)) : vec3(0.0);
  if (u.x > 1e8) return vec4(halo, 0.0);
  bool isHit = t.x < 1e8; vec3 col = vec3(0.0); float cover = isHit ? 1.0 : 0.0;
  vec3 light1 = vec3(1.0);
  if (isHit) {
    vec3 n = normalize(o + d * t.x); float sd = dot(n, sun), mu = max(dot(n, -d), 0.0);
    vec3 w = n + 0.10 * grad(n * 3.0 + 1.0).xyz; float height = fbm(w * 1.9 + 12.0, 12) - 0.05, land = smoothstep(0.0, 0.006, height);
    // Mountains lean the ground, so that the low sun draws them.
    vec3 slope = grad(w * 31.0).xyz * 0.5 + grad(w * 67.0).xyz * 0.35 + grad(w * 140.0).xyz * 0.25; slope -= n * dot(slope, n); vec3 lean = normalize(n - slope * 0.22 * land * smoothstep(0.0, 0.12, height));
    float dry = fbm(w * 2.7 + 31.0, 8);
    vec3 soil = mix(vec3(0.022, 0.042, 0.020), vec3(0.17, 0.115, 0.066), smoothstep(-0.12, 0.2, dry + height)); soil = mix(soil, vec3(0.62), smoothstep(0.16, 0.24, height + 0.05 * n1(w * 60.0)));
    vec3 sea = mix(vec3(0.0025, 0.013, 0.042), vec3(0.008, 0.075, 0.105), smoothstep(-0.05, 0.0, height));
    float l = max(dot(mix(n, lean, land), sun), 0.0); vec3 h1 = normalize(sun - d), ripple = normalize(n + 0.007 * grad(n * 260.0).xyz);
    vec3 dusk = mix(vec3(1.0, 0.40, 0.15), vec3(1.0, 0.97, 0.92), smoothstep(0.0, 0.32, sd));
    float shade = exp(-190.0 * toSun(n * 1.0006, sun, 0.5));
    col = mix(sea, soil, land) * l * dusk * 2.6 * (0.16 + 0.84 * shade);
    col += (1.0 - land) * dusk * shade * (0.50 * pow(max(dot(ripple, h1), 0.0), 60.0) + 1.1 * pow(max(dot(ripple, h1), 0.0), 420.0)) * smoothstep(0.0, 0.1, sd);
    // Towns by night: grains of light along the coasts and in the plains, never a glowing patch.
    float grain1 = pow(max(0.0, 0.5 + 0.5 * n1(n * 420.0)), 9.0) + 0.5 * pow(max(0.0, 0.5 + 0.5 * n1(n * 190.0)), 11.0), town = grain1 * smoothstep(0.02, 0.45, n1(n * 17.0) + 0.5 * n1(n * 52.0)) * land;
    col += vec3(1.5, 0.82, 0.34) * town * 2.2 * smoothstep(0.03, -0.12, sd);
    float haze1 = 0.05 + 0.95 * pow(1.0 - mu, 3.0); col = mix(col, vec3(0.10, 0.30, 0.86) * smoothstep(-0.12, 0.5, sd), clamp(haze1, 0.0, 1.0) * 0.72);
  }
  // Through the clouds, from their top to the ground.
  float a = max(u.x, 0.0), e = isHit ? t.x : u.y, through = 1.0; const int STEPS = 60; vec3 sum = vec3(0.0); float jig = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, 5.0)).x, dt = (e - a) / float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = o + d * (a + (float(i) + jig) * dt); float l = length(p), h = (l - 1.0) / TOP; if (h <= 0.0 || h >= 1.0) continue; vec3 n = p / l; float w = weather(winds(n));
    vec2 top = topAt(n, w, true); float k = cloudAt(n, h, w, top, true); if (k <= 0.002) continue;
    float s = 1.0 - exp(-k * dt * 900.0), sd = dot(n, sun), deep = toSun(p, sun, jig);
    // A side that leans to the sun is bright, and one that leans away is not.
    float side = topAt(normalize(n + sun * 0.0022), w, true).x - top.x, leans = clamp(0.60 - side * 3.4, 0.08, 1.35);
    // Light finds its way through a cloud by many turns: some of it goes far.
    float got = 0.72 * exp(-deep * 520.0) + 0.28 * exp(-deep * 70.0), powder = 0.72 + 0.28 * smoothstep(0.0, 0.7, h);
    vec3 dusk = mix(vec3(1.0, 0.42, 0.17), vec3(1.0, 0.97, 0.93), smoothstep(-0.02, 0.30, sd)), sky1 = vec3(0.16, 0.26, 0.46) * smoothstep(-0.12, 0.5, sd) * (0.25 + 0.75 * h);
    vec3 lit = dusk * got * powder * leans * 1.9 * smoothstep(-0.10, 0.30, sd) + sky1 * 0.42;
    float mu = max(dot(n, -d), 0.0); lit = mix(lit, vec3(0.11, 0.31, 0.84) * smoothstep(-0.12, 0.5, sd), 0.60 * pow(1.0 - mu, 3.6));
    sum += through * s * lit; through *= 1.0 - s; if (through < 0.015) break;
  }
  col = col * through + sum; float rim = isHit ? 0.0 : 1.0;
  if (!isHit) { col += halo * through; cover = 1.0 - through; }
  else col += air * 0.42 * exp((near - 1.0) * 110.0);
  return vec4(col, cover);
}
