// The subject of a place, painted on the sky around uHeroAt: what the 2D painting of the same
// system shows. Numbers match place.ts: 1 plane, 2 cluster, 3 halo, 4 bulge, 5 dark cloud, 6 remnant.

// Star clouds: light heaped into lumps with brushed strokes. x is the light, y the strokes.
vec2 starClouds(vec3 q) {
  float strokes = ridgedFbm(q * 1.7 + 3.0, 5);
  float clouds = smoothstep(0.36, 0.7, fbm(q, 5));
  return vec2(clouds * (0.3 + strokes), strokes);
}

// Takes light away behind dust. `dark` is 0..1.
void shadow(float dark, inout vec4 light, inout vec4 gas) {
  float through = 1.0 - 0.95 * dark;
  light *= vec4(through, through * mix(1.0, 0.75, dark), through, through);
  gas.xyw *= 1.0 - 0.9 * dark;
  gas.z += HIDE * dark;
}

// The band of the galaxy as a wall of star clouds, split by a rift of dust.
void heroPlane(vec3 d, float seed, inout vec4 light, inout vec4 gas) {
  // The band leans, as it does in the painting.
  float y = (d.y - uHeroLook.z * 0.5 * d.x + 0.16 * (fbm(d * 1.7 + seed, 3) - 0.5)) / uHeroAt.w;
  if (abs(y) > 5.0) return;
  vec3 q = domainWarp(vec3(d.x, d.y * 1.6, d.z) * 3.4 + seed, 0.9, 4);
  float heaps = fbm(q, 5);
  float torn = fbm(q * 2.3 + 9.0, 5) - 0.5;
  float strokes = ridgedFbm(q * 1.7 + 3.0, 5);
  float band = exp(-0.55 * y * y);
  float heart = exp(-2.6 * y * y);
  float clouds = smoothstep(0.36, 0.7, heaps);
  light.xy += (0.05 * band + 0.42 * band * clouds * (0.35 + strokes) + 0.75 * heart * clouds * clouds) * vec2(1.0, 0.47);
  gas.x += 0.30 * band * (0.25 + clouds) * strokes;
  // The rift: one main lane with ragged edges that opens and closes, and threads that leave it.
  float wide = 0.30 + 0.75 * smoothstep(0.35, 0.65, fbm(d * 2.6 + seed + 17.0, 3));
  float field = wide - abs(y + 1.4 * torn) + 1.1 * torn;
  float rift = smoothstep(0.0, 0.22, field);
  float threads = smoothstep(0.50, 0.80, ridgedFbm(q * 1.2 + 23.0, 5)) * smoothstep(3.0, 0.8, abs(y));
  float dust = max(rift, 0.75 * threads);
  shadow(dust, light, gas);
  // New stars light the gas along the edge of the rift.
  float rim = smoothstep(-0.16, 0.0, field) * (1.0 - smoothstep(0.02, 0.2, field));
  gas.x += 0.9 * rim * smoothstep(0.46, 0.68, fbm(q * 0.7 + 31.0, 3));
}

// Plane coordinates around the subject, flattened, in units of its radius. z is 0 behind it.
vec3 heroSpace(vec3 d) {
  float c = dot(d, uHeroAt.xyz);
  if (c < 0.15) return vec3(0.0);
  vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), uHeroAt.xyz));
  vec3 e2 = cross(uHeroAt.xyz, e1);
  vec2 q = rotate2(uHeroLook.z) * vec2(dot(d, e1), dot(d, e2)) / (c * uHeroAt.w);
  return vec3(q.x, q.y * uHeroLook.w, 1.0);
}

void heroCluster(vec2 q, float seed, inout vec4 light, inout vec4 gas) {
  float r2 = dot(q, q);
  bool young = uHeroStars.x > 1.0;
  float ball = pow(1.0 + r2 * (young ? 9.0 : 34.0), -1.5) * (1.0 - smoothstep(0.7, 1.7, sqrt(r2)));
  if (young) {
    float dust = fbm(domainWarp(q * 1.8 + seed, 1.0, 4), 5);
    float wisps = ridgedFbm(domainWarp(q * 2.2 + seed + 7.0, 0.8, 3), 5);
    light.zw += ball * (0.22 + 1.5 * dust * wisps) * vec2(1.0, uHeroStars.x);
    gas.x += 0.9 * ball * wisps * dust;
  } else {
    light.xy += 1.4 * ball * vec2(1.0, CLUSTER_K);
  }
}

// A whole spiral, seen from above its disc.
void heroSpiral(vec2 g, float seed, inout vec4 light, inout vec4 gas) {
  float r = length(g) + 1e-3;
  vec2 w = domainWarp(g * 2.6 + seed, 0.6, 4);
  float ragged = fbm(w, 5);
  float turn = atan(g.y, g.x) + 3.6 * log(r + 0.08);
  float arm = 0.5 + 0.5 * cos(2.0 * turn + 1.5 * (ragged - 0.5));
  float minor = 0.5 + 0.5 * cos(5.0 * turn + 3.0 * (ragged - 0.5) + 1.0);
  // Brush strands run along the arms.
  vec2 along = vec2(cos(turn), sin(turn)) * r;
  float strands = ridgedFbm(along * 7.0 + seed, 5);
  float disc = exp(-2.0 * r * r) * (1.0 - smoothstep(0.7, 1.35, r));
  float lane = smoothstep(0.26, 0.0, abs(arm - 0.42)) * smoothstep(0.12, 0.35, r);
  float body = disc * (0.06 + pow(arm, 1.7) + 0.3 * minor * smoothstep(0.15, 0.5, r)) * (0.35 + 1.2 * strands) * (1.0 - 0.85 * lane);
  // The far sky does not show through the disc.
  float cover = min(1.0, 1.2 * disc);
  light.xyz *= 1.0 - 0.8 * cover;
  light.w *= 1.0 - 0.8 * cover;
  gas *= 1.0 - 0.7 * cover;
  float heart = 1.5 * exp(-60.0 * r * r) + 0.75 * exp(-10.0 * r * r) * (0.6 + 0.6 * strands);
  light.xy += (heart + 0.30 * body * exp(-3.0 * r)) * vec2(1.0, 0.47);
  float knots = smoothstep(0.55, 0.78, fbm(along * 11.0 + seed + 3.0, 4)) * pow(arm, 3.0) * disc;
  gas.x += 1.5 * body * smoothstep(0.08, 0.4, r) + 0.9 * knots;
  gas.y += 0.9 * body * smoothstep(0.35, 0.8, r) + 0.5 * knots;
}

// The swell of old stars around the centre, boxy, heaped into star clouds, with dust in front.
void heroBulge(vec2 g, float seed, vec3 d, inout vec4 light, inout vec4 gas) {
  vec3 q = domainWarp(d * 3.2 + seed, 0.9, 4);
  float n = fbm(q * 0.6 + 3.0, 4) - 0.5;
  float r = pow(pow(abs(g.x), 2.6) + pow(abs(g.y), 2.6), 1.0 / 2.6) + 0.7 * n;
  float glow = exp(-1.9 * max(r, 0.0)) * (1.0 - smoothstep(1.2, 2.4, r));
  vec2 heap = starClouds(q);
  light.xy += glow * (0.03 + 1.0 * heap.x * heap.x) * vec2(1.0, 0.45);
  light.xy += 0.9 * exp(-14.0 * r * r) * (0.35 + heap.y) * vec2(1.0, 0.52);
  gas.x += 0.25 * glow * heap.y;
  // Banks of dust in front, with torn, hard edges, thickest around the skirt.
  float torn = fbm(q * 2.3 + 9.0, 5) - 0.5;
  float bank = fbm(vec3(d.x, d.y * 1.8, d.z) * 2.6 + seed + 41.0, 4) - 0.5;
  float field = 2.6 * bank + 0.8 * torn - 0.04 - 0.4 * exp(-9.0 * r * r);
  float dust = smoothstep(-0.05, 0.30, field) * smoothstep(2.6, 1.4, r);
  shadow(0.8 * dust, light, gas);
  gas.w += 0.12 * dust * heap.y;
  float rim = smoothstep(-0.12, 0.0, field) * (1.0 - smoothstep(0.0, 0.14, field));
  light.xy += 0.18 * rim * smoothstep(1.8, 0.4, r) * heap.y * vec2(1.0, 0.36);
}

// A cloud with no light of its own, cut out of a wall of stars, one edge lit.
void heroDark(vec2 g, float seed, vec3 d, inout vec4 light, inout vec4 gas) {
  vec3 q = domainWarp(d * 3.0 + seed, 0.9, 4);
  float away = 1.0 - dot(d, uHeroAt.xyz);
  float wall = exp(-6.0 * away);
  vec2 heap = starClouds(q);
  light.xy += wall * (0.02 + 0.42 * heap.x * heap.x) * vec2(1.0, 0.48);
  gas.x += wall * (0.05 + 0.34 * heap.y * heap.y);
  if (dot(g, g) > 16.0) return;
  // A few merged lobes with fingers and torn edges.
  vec2 w = domainWarp(g * 1.3 + seed, 0.9, 5);
  float torn = fbm(w, 6) - 0.5;
  float lobes = 0.0;
  for (int i = 0; i < 5; i++) {
    vec2 c = (hash22(vec2(float(i), seed)) - 0.5) * vec2(2.1, 1.2);
    float size = 0.36 + 0.30 * hash21(vec2(seed, float(i) + 3.0));
    lobes += exp(-dot(g - c, g - c) / (size * size));
  }
  float field = min(lobes, 1.2) - 0.45 + 1.7 * torn * smoothstep(0.05, 0.5, lobes);
  float dark = smoothstep(0.0, 0.20, field);
  float wisps = smoothstep(-0.40, 0.0, field) * smoothstep(0.45, 0.8, ridgedFbm(w * 1.9, 5));
  shadow(max(dark, 0.7 * wisps), light, gas);
  // Inside, folds of barely lit dust keep it from being a hole.
  gas.w += 0.16 * dark * smoothstep(0.35, 0.75, ridgedFbm(w * 1.4 + 11.0, 5));
  vec2 lit = vec2(cos(seed), sin(seed));
  float side = smoothstep(-0.2, 0.9, dot(normalize(g + 1e-3), lit));
  float rim = smoothstep(-0.10, 0.02, field) * (1.0 - smoothstep(0.04, 0.34, field));
  gas.x += 1.6 * rim * side * (0.35 + ridgedFbm(w * 4.0, 4));
}

// The shell of a supernova: a torn bright rim and a net of filaments inside.
void heroShell(vec2 g, float seed, inout vec4 light, inout vec4 gas) {
  vec2 w = domainWarp(g * 2.0 + seed, 0.9, 4);
  float r = length(g) + 0.24 * (fbm(w, 4) - 0.5);
  float x = (r - 0.84) / 0.13;
  float shell = exp(-x * x);
  float inside = smoothstep(0.98, 0.35, r);
  // Filaments: the zero lines of noise at three sizes.
  float a = exp(-13.0 * abs(snoise(w * 0.9)));
  float b = exp(-10.0 * abs(snoise(w * 1.9 + 40.0)));
  float c = exp(-8.0 * abs(snoise(w * 3.7 + 80.0)));
  float net = 0.9 * a + 0.65 * b + 0.35 * c;
  float patchy = 0.3 + 1.1 * smoothstep(0.35, 0.65, fbm(g * 2.2 + seed + 11.0, 3));
  float cover = smoothstep(1.0, 0.8, r);
  light *= 1.0 - 0.8 * cover;
  gas.xyw *= 1.0 - 0.85 * cover;
  gas.x += patchy * (1.1 * shell * net + 0.12 * shell + 0.10 * inside * net);
  gas.y += patchy * (0.30 * inside * net + 0.05 * inside + 0.25 * shell * b);
}

void addHero(vec3 d, inout vec4 light, inout vec4 gas) {
  int kind = int(uHeroLook.x + 0.5);
  float seed = uHeroLook.y;
  if (kind == 0) return;
  if (kind == 1) {
    heroPlane(d, seed, light, gas);
    return;
  }
  vec3 q = heroSpace(d);
  if (kind == 5) {
    heroDark(q.z == 0.0 ? vec2(9.0) : q.xy, seed, d, light, gas);
    return;
  }
  if (q.z == 0.0 || dot(q.xy, q.xy) > 16.0) return;
  if (kind == 2) heroCluster(q.xy, seed, light, gas);
  else if (kind == 3) heroSpiral(q.xy, seed, light, gas);
  else if (kind == 4) heroBulge(q.xy, seed, d, light, gas);
  else heroShell(q.xy, seed, light, gas);
}
