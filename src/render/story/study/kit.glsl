// Fire, planets and light that the story stills share.
vec2 ballHit(vec3 o, vec3 d, vec3 c, float r) {
  vec3 q = o - c; float b = dot(q, d), h = b * b - dot(q, q) + r * r;
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h); return vec2(-b - h, -b + h);
}
vec3 fireRamp(float t) {
  return mix(mix(vec3(0.16, 0.010, 0.002), vec3(2.6, 0.34, 0.02), smoothstep(0.0, 0.45, t)), vec3(9.0, 5.2, 2.2), smoothstep(0.45, 1.0, t));
}
// A burst of fire at c, thrown toward `push`: white inside, torn into flame and then soot. `age` 0 is the flash, 1 only
// soot. Gives its light and how much it hides.
vec4 burst(vec3 o, vec3 d, float depth, vec3 c, float r, float age, float seed, vec3 push) {
  vec2 t = ballHit(o, d, c, r);
  float a = max(t.x, 0.0), b = min(t.y, depth);
  if (b <= a) return vec4(0.0);
  const int STEPS = 56;
  float dt = (b - a) / float(STEPS), through = 1.0; vec3 light = vec3(0.0);
  float jig = 0.5 + 0.5 * hash3(vec3(gl_FragCoord.xy, seed)).x;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = (o + d * (a + (float(i) + jig) * dt) - c) / r;
    float l = length(p); if (l > 1.0 || through < 0.02) continue;
    // Drawn out along the push, so that it is a plume and not a ball.
    vec3 q = p - push * 0.45 * l; float s0 = length(q) * (1.0 + 0.5 * n1(normalize(q + 1e-3) * 1.7 + seed) + 0.35 * n1(normalize(q + 1e-3) * 4.2 + seed));
    vec3 w = q * 2.7 + seed - push * l * 0.5; w += 0.6 * grad(w * 0.9 + 3.0).xyz;
    float bill = 0.0, k = 0.5; vec3 e = w;
    for (int j = 0; j < 6; j++) { bill += k * (1.0 - abs(n1(e)) * 2.7); e = e * 2.13 + 7.0; k *= 0.54; }
    float body = smoothstep(0.02, 0.30, 0.52 + 0.75 * bill - 1.75 * s0) * smoothstep(1.0, 0.8, l);
    if (body <= 0.0) continue;
    float cool = 0.5 + 0.9 * n1(w * 0.8 + 21.0);
    float heat = clamp(1.12 - s0 * 1.9 - age * 0.8 + 1.5 * (bill - 0.55) - 0.45 * cool, 0.0, 1.0);
    vec3 glow = fireRamp(heat) * smoothstep(0.0, 0.25, heat);
    vec3 soot = vec3(0.020, 0.017, 0.018) * (0.4 + bill) + vec3(0.10, 0.028, 0.008) * smoothstep(0.9, 0.2, s0) * bill;
    float s = 1.0 - exp(-body * 11.0 * dt / r);
    light += through * s * (glow * 0.62 + soot);
    through *= 1.0 - s;
  }
  return vec4(light, 1.0 - through);
}
vec4 over(vec4 below, vec4 top) { return vec4(below.rgb * (1.0 - top.a) + top.rgb, below.a + top.a * (1.0 - below.a)); }
// Light round a point, seen through a lens.
vec3 flare(vec3 o, vec3 d, float depth, vec3 c, float r, vec3 tint) {
  vec3 q = c - o; float z = dot(q, d); if (z < 0.0 || z > depth + r * 2.0) return vec3(0.0);
  float s = length(q - d * z) / r;
  return tint * (exp(-s * s * 5.0) + 0.05 / (0.05 + s * s) * smoothstep(9.0, 0.0, s));
}
// The nearest that the ray comes to a line from a to b: how far, and how far along the ray, and where on the line.
vec3 toLine(vec3 o, vec3 d, vec3 a, vec3 b) {
  vec3 u = b - a, w = o - a; float uu = dot(u, u), ud = dot(u, d), uw = dot(u, w), dw = dot(d, w);
  float k = uu - ud * ud; float s = clamp((uw - ud * dw) / max(k, 1e-6), 0.0, 1.0);
  float t = max(0.0, dot(a + u * s - o, d));
  return vec3(length(o + d * t - a - u * s), t, s);
}
// A living planet: sea, land, ice, cloud, air, and towns on the night side.
vec4 planet(vec3 o, vec3 d, vec3 c, float r, vec3 sun) {
  vec2 t = ballHit(o, d, c, r);
  vec3 q = o - c; float near = length(q + d * max(0.0, -dot(q, d))) / r;
  vec3 mid = normalize(q + d * max(0.0, -dot(q, d)));
  float day0 = smoothstep(-0.25, 0.5, dot(mid, sun));
  vec3 air = vec3(0.16, 0.42, 1.25) * day0 + vec3(1.2, 0.35, 0.1) * 0.35 * smoothstep(-0.25, 0.0, dot(mid, sun)) * smoothstep(0.25, 0.0, dot(mid, sun));
  if (t.x > 1e8 || t.x < 0.0) return vec4(air * (0.9 * exp(-(near - 1.0) * 190.0) + 0.25 * exp(-(near - 1.0) * 50.0)), 0.0);
  vec3 n = normalize(o + d * t.x - c);
  float mu = max(dot(n, -d), 0.0), sd = dot(n, sun);
  vec3 w = n + 0.10 * grad(n * 3.0 + 1.0).xyz;
  float height = fbm(w * 1.9 + 12.0, 12) + 0.02;
  float land = smoothstep(0.0, 0.012, height);
  float dry = fbm(w * 2.7 + 31.0, 8);
  vec3 soil = mix(vec3(0.030, 0.055, 0.022), vec3(0.20, 0.13, 0.07), smoothstep(-0.12, 0.2, dry + height));
  soil = mix(soil, vec3(0.7), smoothstep(0.62, 0.72, abs(n.y) + 0.3 * height));
  vec3 sea = mix(vec3(0.004, 0.020, 0.055), vec3(0.01, 0.09, 0.12), smoothstep(-0.07, 0.0, height));
  vec3 swirl = n * 2.6 + 0.55 * grad(n * 2.1 + 8.0).xyz + 0.16 * grad(n * 6.5).xyz;
  float cl = fbm(vec3(swirl.x, swirl.y * 1.9, swirl.z) + 3.0, 12);
  float cloud = smoothstep(0.03, 0.34, cl + 0.10 * ridge(swirl * 5.0, 6));
  float shade = smoothstep(0.03, 0.34, fbm(vec3(swirl.x, swirl.y * 1.9, swirl.z) + 3.0 + sun * 0.03, 8));
  float light = max(sd, 0.0);
  vec3 low = mix(sea, soil, land) * (1.0 - 0.55 * shade);
  vec3 h = normalize(sun - d);
  low += (1.0 - land) * vec3(1.0, 0.9, 0.75) * pow(max(dot(n, h), 0.0), 90.0) * 1.2;
  vec3 col = mix(low, vec3(0.80, 0.84, 0.90) * (0.62 + 0.5 * (cloud - shade + 0.5)), cloud * 0.94);
  vec3 dusk = mix(vec3(1.0, 0.42, 0.16), vec3(1.0), smoothstep(0.0, 0.28, sd));
  col *= light * dusk * 2.2;
  float town = pow(max(0.0, 0.5 + 0.5 * n1(n * 150.0)), 5.0) * smoothstep(0.05, 0.3, n1(n * 13.0) + 0.3 * n1(n * 40.0)) * land;
  col += vec3(1.6, 0.8, 0.28) * town * 3.0 * smoothstep(0.05, -0.12, sd) * (1.0 - 0.85 * cloud);
  float rim = pow(1.0 - mu, 3.2);
  col = mix(col, vec3(0.18, 0.44, 1.15) * smoothstep(-0.2, 0.5, sd), clamp(rim * 0.9 + 0.07, 0.0, 1.0) * smoothstep(-0.25, 0.25, sd));
  return vec4(col, 1.0);
}
// A shield: nothing until it is hit, then cells of light that spread from the place. `hits` are ways out from its middle.
float hexEdge(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508); vec2 h = s * 0.5;
  vec2 a = mod(p, s) - h, b = mod(p - h, s) - h; vec2 g = dot(a, a) < dot(b, b) ? a : b;
  g = abs(g); return 0.5 - max(dot(g, s * 0.5), g.x);
}
vec3 shield(vec3 o, vec3 d, float depth, vec3 c, vec3 r, vec3 hit, float wide, float ring) {
  vec3 oo = (o - c) / r, dd = d / r; float l = length(dd); dd /= l;
  vec2 t = ballHit(oo, dd, vec3(0.0), 1.0); vec3 sum = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float at = i == 0 ? t.x : t.y; if (at < 0.0 || at > 1e8 || at / l > depth) continue;
    vec3 p = oo + dd * at; float far = acos(clamp(dot(p, normalize(hit)), -1.0, 1.0));
    vec3 e1 = normalize(cross(normalize(hit), vec3(0.0, 1.0, 0.1))), e2 = cross(e1, normalize(hit));
    float e = hexEdge(vec2(dot(p, e1), dot(p, e2)) * 26.0);
    float line = 1.0 - smoothstep(0.02, 0.09, e);
    float wave = exp(-pow((far - ring) / (0.10 * wide), 2.0)) + 0.6 * exp(-pow((far - ring * 0.6) / (0.05 * wide), 2.0));
    float core = exp(-pow(far / (0.35 * wide), 2.0));
    float fleck = 0.35 + 1.3 * max(0.0, fbm(p * 7.0 + 3.0, 5) + 0.35);
    float rim = 0.25 + 1.6 * pow(1.0 - abs(dot(normalize(p / r), d)), 2.0);
    sum += vec3(0.16, 0.55, 1.6) * (wave + 1.5 * core) * fleck * rim * (0.16 + 1.5 * line) + vec3(1.2, 1.7, 2.4) * exp(-pow(far / (0.09 * wide), 2.0)) * 2.0;
  }
  return sum;
}
vec3 beam(vec3 o, vec3 d, float depth, vec3 a, vec3 b, float r, vec3 tint) {
  vec3 q = toLine(o, d, a, b); if (q.y > depth) return vec3(0.0);
  float s = q.x / r; return vec3(1.0, 0.8, 0.7) * 9.0 * exp(-s * s * 3.0) + tint * (1.6 * exp(-s * 0.9) + 0.18 * exp(-s * 0.14)) * (0.8 + 0.5 * n1(vec3(q.z * 60.0, 1.0, 2.0)));
}
