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

// The band of the galaxy: star clouds along a leaning line, split by a rift of dust.
void heroPlane(vec3 d, float seed, inout vec4 light, inout vec4 gas) {
  // The lean is a great circle, so the band goes all the way round the sky.
  float lean = uHeroLook.z;
  // The painting's band passes above or below the middle of the picture.
  float lift = uHeroAt.y * max(-d.z, 0.0);
  float y = (d.y - lift - lean * d.x + 0.13 * (fbm(d * 1.7 + seed, 3) - 0.5)) / uHeroAt.w;
  if (abs(y) > 6.0) return;
  vec3 q = domainWarp(vec3(d.x, d.y - lean * d.x, d.z) * vec3(3.4, 5.0, 3.4) + seed, 0.9, 4);
  float heaps = fbm(q, 5);
  float torn = fbm(q * 2.1 + 9.0, 5) - 0.5;
  float strokes = ridgedFbm(q * 1.7 + 3.0, 5);
  float clouds = smoothstep(0.38, 0.72, heaps);
  // Bright parts come and go along the band, and one side outshines the other.
  float along = smoothstep(0.36, 0.64, fbm(d * 1.9 + seed + 5.0, 3));
  float slope = 1.0 + 0.45 * sign(uHeroStars.y - 0.5) * clamp(y, -1.0, 1.0);
  float band = exp(-0.45 * y * y) * slope;
  light.xy += band * (0.02 + 0.36 * clouds * (0.3 + strokes) * (0.35 + along)) * vec2(1.0, 0.47);
  gas.x += 0.32 * band * clouds * strokes;
  // The rift runs beside the middle, swells and pinches off, and throws tendrils.
  float shift = 0.9 * (uHeroStars.y - 0.5) + 1.5 * (fbm(d * 1.3 + seed + 61.0, 3) - 0.5);
  float wide = 1.25 * smoothstep(0.36, 0.66, fbm(d * 2.2 + seed + 17.0, 3)) - 0.10;
  // Torn along the band: four times longer than wide.
  vec3 s = vec3(d.x, (d.y - lean * d.x) * 4.0, d.z) * 3.6 + 0.35 * q + seed;
  float shred = fbm(s, 6) - 0.5 + 0.5 * (ridgedFbm(s * 1.9 + 7.0, 5) - 0.5);
  float field = wide - abs(y - shift + 0.5 * torn) + 2.1 * shred;
  float rift = smoothstep(-0.05, 0.45, field);
  float tendrils = smoothstep(0.52, 0.80, ridgedFbm(vec3(q.x, q.y * 0.6, q.z) * 0.9 + 23.0, 5)) * smoothstep(3.2, 0.6, abs(y - shift));
  shadow(max(rift, 0.7 * tendrils), light, gas);
  // New stars light the gas along the edge of the rift.
  float rim = smoothstep(-0.16, 0.0, field) * (1.0 - smoothstep(0.02, 0.2, field));
  gas.x += 0.5 * rim * smoothstep(0.48, 0.7, fbm(q * 0.7 + 31.0, 3));
}

// Plane coordinates around the subject, flattened, in units of its radius. z is 0 behind it.
vec3 heroSpace(vec3 d) {
  float c = dot(d, uHeroAt.xyz);
  if (c < 0.15) return vec3(0.0);
  vec3 e1 = normalize(cross(uHeroAt.xyz, vec3(0.0, 1.0, 0.0)));
  vec3 e2 = cross(e1, uHeroAt.xyz);
  vec2 q = rotate2(uHeroLook.z) * vec2(dot(d, e1), dot(d, e2)) / (c * uHeroAt.w);
  return vec3(q.x, q.y * uHeroLook.w, 1.0);
}

void heroCluster(vec2 q, float seed, inout vec4 light, inout vec4 gas) {
  float r2 = dot(q, q);
  bool young = uHeroStars.x > 1.0;
  float ball = pow(1.0 + r2 * (young ? 16.0 : 34.0), -1.5) * (1.0 - smoothstep(0.7, 1.7, sqrt(r2)));
  if (young) {
    float dust = fbm(domainWarp(q * 1.8 + seed, 1.0, 4), 5);
    float wisps = ridgedFbm(domainWarp(q * 2.2 + seed + 7.0, 0.8, 3), 5);
    light.zw += ball * (0.10 + 1.1 * dust * wisps) * vec2(1.0, uHeroStars.x);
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
  float body = disc * (0.015 + pow(arm, 2.8) + 0.14 * minor * smoothstep(0.15, 0.5, r)) * (0.35 + 1.2 * strands) * (1.0 - 0.9 * lane);
  // Old red stars and hydrogen between the heart and the blue arms.
  float ring = exp(-pow((r - 0.33) / 0.13, 2.0));
  // The far sky does not show through the disc.
  float cover = min(1.0, 1.2 * disc);
  light.xyz *= 1.0 - 0.8 * cover;
  light.w *= 1.0 - 0.8 * cover;
  gas *= 1.0 - 0.7 * cover;
  float heart = 1.5 * exp(-60.0 * r * r) + 0.35 * exp(-16.0 * r * r) * (0.6 + 0.6 * strands);
  light.xy += (heart + 0.14 * body * exp(-3.0 * r)) * vec2(1.0, 0.47);
  float knots = smoothstep(0.55, 0.78, fbm(along * 11.0 + seed + 3.0, 4)) * pow(arm, 3.0) * disc;
  light.xy += 0.055 * ring * (0.1 + arm) * strands * (1.0 - 0.7 * lane) * vec2(1.0, 0.36);
  gas.x += (0.75 * body * smoothstep(0.08, 0.4, r) + 0.5 * knots) * (1.0 - 0.75 * ring);
  gas.y += (0.45 * body * smoothstep(0.35, 0.8, r) + 0.25 * knots) * (1.0 - ring);
  // Blue stars whiten only the crests of the outer arms.
  light.zw += 0.05 * body * smoothstep(0.4, 0.8, r) * vec2(1.0, 1.6);
}

// The swell of old stars around the centre, boxy, heaped into star clouds, with dust in front.
void heroBulge(vec2 g, float seed, vec3 d, inout vec4 light, inout vec4 gas) {
  vec3 q = domainWarp(d * 3.2 + seed, 0.9, 4);
  float n = fbm(q * 0.6 + 3.0, 4) - 0.5;
  float r = pow(pow(abs(g.x), 2.6) + pow(abs(g.y), 2.6), 1.0 / 2.6) + 0.7 * n;
  float glow = exp(-1.9 * max(r, 0.0)) * (1.0 - smoothstep(1.2, 2.4, r));
  vec2 heap = starClouds(q);
  // Marbled: strokes of light with deep brown between them.
  float veins = ridgedFbm(domainWarp(q * vec3(1.0, 1.6, 1.0) * 0.8 + 17.0, 1.2, 3), 5);
  float marble = smoothstep(0.25, 0.8, veins);
  light.xy += glow * (0.012 + 0.95 * heap.x * marble * (0.3 + heap.y)) * vec2(1.0, 0.42);
  light.xy += 0.9 * exp(-14.0 * r * r) * (0.35 + heap.y) * vec2(1.0, 0.52);
  gas.x += 0.07 * glow * heap.y;
  // Banks of dust in front, with torn, hard edges, thickest around the skirt.
  float torn = fbm(q * 2.3 + 9.0, 5) - 0.5;
  float bank = fbm(vec3(d.x, d.y * 1.8, d.z) * 2.6 + seed + 41.0, 4) - 0.5;
  float field = 2.6 * bank + 0.8 * torn - 0.04 - 0.4 * exp(-9.0 * r * r);
  float dust = smoothstep(-0.05, 0.30, field) * smoothstep(2.6, 1.4, r);
  shadow(0.85 * dust, light, gas);
  // The dust glows brown where light seeps through.
  light.xy += 0.035 * dust * glow * veins * vec2(1.0, 0.30);
  float rim = smoothstep(-0.12, 0.0, field) * (1.0 - smoothstep(0.0, 0.14, field));
  light.xy += 0.18 * rim * smoothstep(1.8, 0.4, r) * heap.y * vec2(1.0, 0.36);
}

// A cloud with no light of its own: a pillar that rises from below in front of a wall of stars.
void heroDark(vec2 g, float seed, vec3 d, inout vec4 light, inout vec4 gas) {
  vec3 q = domainWarp(d * 3.0 + seed, 0.9, 4);
  float strokes = ridgedFbm(q * 1.7 + 3.0, 5);
  float wall = exp(-4.0 * (1.0 - dot(d, uHeroAt.xyz)));
  gas.x += wall * (0.004 + 0.027 * strokes * strokes);
  light.xy += wall * 0.035 * starClouds(q).x * vec2(1.0, 0.48);
  // How far out the foot reaches is an angle on the sky, whatever the size of the head.
  float reach = length(g) * uHeroAt.w;
  if (reach > 3.2) return;
  // Billows grow with the distance from the head: a few large ones, with fine detail in places.
  vec2 u = g / (1.0 + 0.22 * length(g));
  vec2 w = domainWarp(u * 0.8 + seed, 0.7, 3);
  float billow = 2.0 * (fbm(w, 3) - 0.5);
  float detail = (fbm(w * 5.0 + 5.0, 5) - 0.5) * smoothstep(0.42, 0.68, fbm(u * 1.1 + seed + 23.0, 3));
  // Head, neck and a broad foot that leaves the frame.
  float lean = 1.2 * (uHeroStars.y - 0.5);
  vec2 p = vec2(g.x - lean * min(g.y, 0.4) - 0.5 * (fbm(vec2(g.y * 0.7, seed), 3) - 0.5), g.y);
  float width = mix(0.42, 0.95, smoothstep(0.3, -1.6, p.y)) + 0.6 * smoothstep(-1.2, -3.6, p.y) + 0.5 * max(-2.4 - p.y, 0.0);
  // Without a root it is a globule that floats free.
  if (uHeroStars.x < 0.5) width = 0.75 * sqrt(max(1.0 - 0.8 * (p.y + 0.2) * (p.y + 0.2), 0.0));
  float body = width * smoothstep(1.05, 0.55, p.y) - abs(p.x);
  body -= 1.6 * max(p.y - 0.75, 0.0) + 4.0 * smoothstep(1.6, 3.2, reach);
  // Depth into the cloud, in the size of the billows here.
  float grown = 1.0 + 0.22 * length(g);
  float field = (body + 0.55 * grown * billow) / grown + 0.35 * detail;
  float side = smoothstep(-0.5, 0.5, p.x * (uHeroStars.y > 0.5 ? 1.0 : -1.0) / max(width, 0.3) + 0.5 * smoothstep(0.0, 0.9, p.y));
  // Crisp towards the light, thinning out like smoke on the other side.
  float dark = smoothstep(0.0, mix(0.45, 0.10, side), field);
  // The gas right behind it glows, brightest around the head, in shells of brushed strokes.
  vec2 h = g - vec2(0.45 * lean, 0.45);
  float halo = exp(-0.55 * dot(h, h));
  float shells = ridgedFbm(vec2(length(h) * 1.4, atan(h.y, h.x) * 0.5) + 1.3 * w, 5);
  gas.x += halo * (0.02 + 0.17 * shells * shells * (0.5 + 0.5 * billow));
  gas.y += 0.12 * halo * shells * shells;
  // Light spills off the lit side into the gas in front of the wall of stars.
  float strokes2 = ridgedFbm(w * vec2(2.2, 1.3) + 0.8 * field + 15.0, 5);
  gas.x += 0.16 * side * exp(-7.0 * max(-field, 0.0)) * strokes2 * strokes2;
  shadow(dark, light, gas);
  // Brushed folds run along the edge and die away inwards, so it is a volume and not a hole.
  float bands = 0.5 + 0.5 * sin(11.0 * field + 2.5 * billow + 2.0 * strokes2);
  float folds = bands * bands * (0.25 + strokes2) * smoothstep(0.05, 0.25, field);
  float fade = exp(-1.1 * max(field, 0.0));
  gas.w += 0.22 * folds * (0.35 + 0.65 * fade);
  gas.x += 0.06 * folds * fade * (0.2 + 0.8 * side);
  // The bright rim follows the whole lit side, wide in some places and thin in others.
  float broad = mix(0.025, 0.075, smoothstep(0.35, 0.65, fbm(u * 0.9 + seed + 47.0, 3)));
  float rim = exp(-pow((field - 0.03) / broad, 2.0)) * (0.12 + 1.1 * strokes2 * strokes2);
  gas.x += rim * side * mix(0.55, 1.1, halo);
  gas.y += 0.25 * rim * side * halo;
}

// The shell of a supernova: a torn bright rim and a net of filaments inside.
void heroShell(vec2 g, float seed, inout vec4 light, inout vec4 gas) {
  vec2 w = domainWarp(g * 2.0 + seed, 0.9, 4);
  float r = length(g) + 0.24 * (fbm(w, 4) - 0.5);
  float x = (r - 0.82) / 0.17;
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
  // The blast met thicker gas on one side, so the ring is broken.
  float turn = atan(g.y, g.x) + 6.28 * uHeroStars.y;
  float whole = smoothstep(-0.55, 0.35, cos(turn) + 0.9 * (fbm(g * 1.4 + seed + 3.0, 3) - 0.5));
  shell *= whole;
  inside *= 0.35 + 0.65 * whole;
  // Two hues, so that one of them always stands out from the sky.
  float inner = smoothstep(0.94, 0.78, r);
  float rim = 1.6 * shell * net + 0.16 * shell;
  gas.x += patchy * (0.8 * rim * inner + 0.03 * inside * net);
  gas.y += patchy * (1.9 * rim * (1.0 - 0.6 * inner) + 0.02 * inside * b);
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
