// One function family for all eight planet classes. PLANET_CLASS is a compile-time define.
// Input p is the unit surface point in the planet's own spinning frame, pole on +Z.

uniform vec3 uSeed;
uniform float uCityLights;

struct Surface {
  vec3 albedo;
  vec3 slope;     // gradient of the height field, in the spinning frame
  float gloss;    // 0..1 strength of the liquid or ice glint
  vec3 emissive;
};

vec3 pcRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  return t < 0.5 ? mix(uPalette[0], uPalette[1], smoothstep(0.0, 0.5, t))
                 : mix(uPalette[1], uPalette[2], smoothstep(0.5, 1.0, t));
}

vec3 pcTurnZ(vec3 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
}

// Point number i on the sphere, latitude limited to |z| < reach.
vec3 pcSpot(int i, float reach) {
  vec3 h = pnHash3(ivec3(uSeed * 40.0) + ivec3(i * 13, 5, 91));
  float z = (h.x * 2.0 - 1.0) * reach;
  float a = 6.2831853 * h.y;
  return vec3(sqrt(1.0 - z * z) * vec2(cos(a), sin(a)), z);
}

// Smooth bend for domain warping. Low frequency only: warping by fine detail draws worm-like contours.
vec3 pcBend(vec3 s, float freq) {
  return pnNoise(s * freq + 3.7).yzw * 0.62 + 0.30 * pnNoise(s * freq * 2.3 + 8.1).yzw;
}

// Twists the sphere around a few centres so clouds and bands curl.
vec3 pcSwirl(vec3 p, int first, int count, float reach, float size, float turn) {
  for (int i = first; i < first + count; i++) {
    vec3 c = pcSpot(i, reach);
    float d = length(p - c) / size;
    float a = turn * exp(-d * d * 1.5) * (c.z < 0.0 ? -1.0 : 1.0);
    p = p * cos(a) + cross(c, p) * sin(a) + c * dot(c, p) * (1.0 - cos(a));
  }
  return p;
}

// Craters: x = height, yzw = its gradient. One candidate per cell, cut by the sphere's surface.
vec4 pcCraters(vec3 p, float freq, float share, float salt) {
  float keep = pnResolved(freq * 1.6);
  if (keep <= 0.0) return vec4(0.0);
  vec3 q = PN_TURN * (p * freq) + salt;
  vec3 cell = floor(q);
  vec3 h = pnHash3(ivec3(cell) + ivec3(uSeed * 40.0));
  vec3 g = pnHash3(ivec3(cell) + ivec3(uSeed * 40.0) + 57);
  if (g.x > share) return vec4(0.0);
  float r = 0.20 + 0.18 * g.y;
  vec3 c = cell + r + (1.0 - 2.0 * r) * h;
  vec3 rel = q - c;
  vec3 up = PN_TURN * p;
  float lift = dot(rel, up);
  float open = r * r - lift * lift;
  if (open <= 0.004) return vec4(0.0);
  float re = sqrt(open);
  vec3 flat_ = rel - lift * up;
  float dist = length(flat_);
  float x = dist / re;
  if (x >= 1.0) return vec4(0.0);
  // Bowl up to x = 0.72, raised rim, then a skirt that reaches zero at the edge.
  float bowl = smoothstep(0.25, 0.78, x);
  float skirt = 1.0 - smoothstep(0.78, 1.0, x);
  float height = (bowl * 1.35 - 1.0) * skirt;
  float e0 = clamp((x - 0.25) / 0.53, 0.0, 1.0);
  float e1 = clamp((x - 0.78) / 0.22, 0.0, 1.0);
  float dBowl = 6.0 * e0 * (1.0 - e0) / 0.53 * 1.35;
  float dSkirt = -6.0 * e1 * (1.0 - e1) / 0.22;
  float dx = dBowl * skirt + (bowl * 1.35 - 1.0) * dSkirt;
  vec3 grad = transpose(PN_TURN) * (flat_ / max(dist, 1e-4)) * dx;
  return keep * re * vec4(height, grad);
}

// Painted cloud deck. x = cover, yzw = gradient of the cover.
vec4 pcClouds(vec3 p, float freq, float amount) {
  vec3 q = pcSwirl(p, 0, 4, 0.75, 0.42, 2.6);
  q = pcTurnZ(q, 0.05 * uCloudTime);
  vec3 s = q * vec3(1.0, 1.0, 1.9) + uSeed.yzx;
  vec3 bent = s + 0.30 * pcBend(s, freq * 0.7) / freq;
  vec4 n = pnFbm(bent, freq, 4);
  vec4 wisps = pnFbm(bent * vec3(1.0, 1.0, 1.6), freq * 3.4, 4);
  float belts = 0.16 * cos(p.z * 9.0 + 1.0) - 0.05;
  float raw = n.x + 0.62 * wisps.x + belts + amount;
  float cover = smoothstep(0.02, 0.46, raw);
  return vec4(cover, (n.yzw + 0.3 * wisps.yzw) * cover * (1.0 - cover) * 4.0);
}

#if PLANET_CLASS == 0 // rocky
Surface pcSurface(vec3 p) {
  vec3 s = p + uSeed;
  vec4 warp = pnFbm(s, 1.3, 3);
  vec4 h = pnFbm(s + 0.10 * pcBend(s, 1.3), 2.1, 6);
  float maria = smoothstep(-0.05, 0.16, warp.x + 0.35 * h.x);
  vec4 c = pcCraters(p, 1.7, 0.75, 3.0) + pcCraters(p, 3.1, 0.7, 11.0) +
           pcCraters(p, 6.3, 0.75, 23.0) * 1.1 + pcCraters(p, 12.7, 0.8, 41.0) * 1.2;
  float tone = 0.20 + 0.44 * maria + 0.42 * h.x + 0.45 * clamp(c.x * 1.6, -0.3, 0.45);
  Surface o;
  o.albedo = pcRamp(mix(tone, pnStrokes(tone, 6.0, 0.28), 0.45));
  o.slope = h.yzw * 0.13 + c.yzw * 0.95;
  o.gloss = 0.0;
  o.emissive = vec3(0.0);
  return o;
}

#elif PLANET_CLASS == 1 // lava
Surface pcSurface(vec3 p) {
  vec3 s = p + uSeed;
  vec4 warp = pnFbm(s, 1.5, 3);
  vec3 q = s + 0.13 * pcBend(s, 1.5);
  vec4 h = pnFbm(q, 2.4, 5);
  float low = smoothstep(0.10, -0.34, warp.x + 0.25 * h.x);
  float big = pnRidge(pnNoise(q * 1.9 + 5.0).x + 0.07 * h.x, 0.060 + 0.10 * low, 1.9);
  float small = pnRidge(pnNoise(q * 4.6 + 9.0).x + 0.10 * h.x, 0.085, 4.6) * pnResolved(7.0);
  float lake = smoothstep(0.62, 0.95, low + 0.35 * h.x);
  float heat = max(max(big, 0.62 * small * (0.25 + low)), lake * (0.75 + 0.6 * h.x));
  heat *= 0.8 + 0.2 * sin(uCloudTime * 0.6 + 9.0 * warp.x);
  float tone = 0.12 + 0.30 * smoothstep(-0.3, 0.5, h.x);
  Surface o;
  o.albedo = pcRamp(tone) * (1.0 - 0.6 * heat);
  o.slope = h.yzw * 0.16;
  o.gloss = 0.0;
  // Glow around the cracks in the mid tone, light tone in the crack, white-hot in the middle.
  vec3 hot = uPalette[1] * 1.5 * smoothstep(0.05, 0.6, heat) + uPalette[2] * 2.2 * smoothstep(0.45, 0.95, heat);
  o.emissive = hot + uPalette[1] * 0.10 * low;
  return o;
}

#elif PLANET_CLASS == 2 // desert
Surface pcSurface(vec3 p) {
  vec3 s = p + uSeed;
  vec4 warp = pnFbm(s, 1.4, 3);
  vec3 q = s + 0.14 * pcBend(s, 1.4);
  vec4 h = pnFbm(q * vec3(1.0, 1.0, 2.4), 2.0, 6);
  float strata = pnNoise(vec3(uSeed.xy * 3.0, (p.z + 0.16 * warp.x + 0.05 * h.x) * 5.5)).x;
  float canyon = pnRidge(pnNoise(q * 1.9 + 4.0).x + 0.14 * h.x, 0.06, 1.9) * smoothstep(0.0, 0.25, warp.x);
  vec4 c = pcCraters(p, 2.6, 0.35, 3.0) + pcCraters(p, 7.1, 0.35, 19.0);
  float dunes = sin(38.0 * (q.z + 0.35 * q.x) + 14.0 * warp.x) * pnResolved(12.0) * smoothstep(0.05, -0.25, warp.x);
  float tone = 0.52 + 0.55 * strata + 0.34 * h.x - 0.42 * canyon + 0.05 * dunes + 0.4 * c.x;
  tone = mix(tone, pnStrokes(tone, 7.0, 0.30), 0.5);
  float cap = 0.72 * smoothstep(0.93, 1.02, abs(p.z) + 0.20 * h.x);
  Surface o;
  o.albedo = mix(pcRamp(tone), mix(uPalette[2], vec3(1.0), 0.45), cap);
  o.slope = h.yzw * vec3(1.0, 1.0, 2.4) * 0.08 + c.yzw * 0.22;
  o.gloss = 0.0;
  o.emissive = vec3(0.0);
  return o;
}

#elif PLANET_CLASS == 3 || PLANET_CLASS == 4 // ocean, terran
Surface pcSurface(vec3 p) {
  vec3 s = p + uSeed;
  vec4 warp = pnFbm(s, 1.1, 3);
#if PLANET_CLASS == 3
  const float SEA = 0.30;
  vec4 h = pnFbm(s + 0.10 * pcBend(s, 1.1), 2.3, 6);
#else
  const float SEA = 0.02;
  vec4 h = pnFbm(s + 0.13 * pcBend(s, 1.1), 1.35, 6);
#endif
  float up = h.x - SEA;
  float land = smoothstep(-0.006, 0.018, up);
  float shallow = exp(-max(-up, 0.0) * 13.0);
  float current = pnFbm(pcSwirl(p, 5, 3, 0.7, 0.6, 2.0) * vec3(1.0, 1.0, 3.0) + uSeed.zxy, 2.6, 3).x;

#if PLANET_CLASS == 3
  vec3 sea = mix(uPalette[0], uPalette[1], clamp(0.42 + 0.75 * current, 0.0, 1.0));
  sea = mix(sea, mix(uPalette[1], uPalette[2], 0.45), 0.75 * shallow * shallow);
  vec3 ground = mix(uPalette[2], uPalette[1], 0.35 + smoothstep(0.02, 0.2, up) * 0.4) * vec3(1.0, 0.88, 0.62);
#else
  vec3 sea = uPalette[0] * (1.0 + 0.7 * current) + 0.05 * uPalette[2] * smoothstep(0.0, 0.4, current);
  sea = mix(sea, mix(uPalette[0], uPalette[2], 0.42), 0.8 * shallow);
  float dry = smoothstep(-0.05, 0.40, pnNoise(s * 2.1 + 8.0).x + 0.25 - 0.9 * abs(p.z) + 0.3 * h.x);
  vec3 ground = mix(uPalette[1] * 0.38, uPalette[1] * 0.88, smoothstep(-0.02, 0.20, up + 0.25 * warp.x));
  ground = mix(ground, mix(uPalette[1], uPalette[2], 0.55) * vec3(1.12, 0.92, 0.62), 0.75 * dry);
  ground = mix(ground, uPalette[2] * 0.9, smoothstep(0.24, 0.40, up));
#endif
  vec3 snow = mix(uPalette[2], vec3(1.0), 0.55);
  // Ragged polar ice with drifts and blue shade in it, never a flat white sticker.
  float cap = smoothstep(0.915, 0.985, abs(p.z) + 0.24 * h.x + 0.08 * warp.x);
  cap *= mix(0.62, 1.0, smoothstep(-0.12, 0.10, h.x + 0.5 * (abs(p.z) - 0.93) * 4.0));
  float drift = clamp(0.62 + 1.1 * h.x + 0.7 * current, 0.0, 1.0);
  vec3 ice = mix(mix(uPalette[0], uPalette[2], 0.62), snow, drift);
  vec3 albedo = mix(mix(sea, ground, land), ice, cap);

  vec4 cloud = pcClouds(p, 2.5, PLANET_CLASS == 3 ? 0.0 : -0.04);
  float cover = cloud.x * 0.94;
  Surface o;
  // Thick cloud is bright, thin cloud keeps a little of the air's tint.
  o.albedo = mix(albedo, snow * mix(0.72, 1.0, cloud.x), cover);
  o.slope = mix(h.yzw * mix(0.13 * land, 0.05, cap), cloud.yzw * 0.17, cover);
  o.gloss = (1.0 - land) * (1.0 - cap) * (1.0 - cover);

  o.emissive = vec3(0.0);
  if (uCityLights < 0.5) return o;
  vec3 cell = p * 58.0 + uSeed;
  vec3 dotAt = pnHash3(ivec3(floor(cell)));
  float town = smoothstep(0.42, 0.05, length(fract(cell) - 0.3 - 0.4 * dotAt)) * step(0.45, dotAt.x);
  float region = smoothstep(0.02, 0.35, pnFbm(s + 3.0, 3.2, 3).x + 0.10);
  float coast = exp(-abs(up - 0.03) * 9.0);
  float city = land * (1.0 - cap) * region * mix(0.025, town, pnResolved(30.0)) * (0.35 + coast);
  o.emissive = (1.0 - 0.8 * cover) * city * vec3(3.4, 1.75, 0.62);
  return o;
}

#elif PLANET_CLASS == 5 // ice
Surface pcSurface(vec3 p) {
  vec3 s = p + uSeed;
  vec4 warp = pnFbm(s, 1.2, 3);
  vec3 q = s + 0.10 * pcBend(s, 1.2);
  vec4 h = pnFbm(q, 2.2, 6);
  float rough = smoothstep(-0.10, 0.22, warp.x + 0.3 * h.x);
  // Long fractures at three scales, stretched so they sweep across the globe.
  float a = pnRidge(pnNoise(q * vec3(1.0, 1.7, 0.8) * 1.5).x + 0.05 * h.x, 0.030, 2.0);
  float b = pnRidge(pnNoise(q.yzx * vec3(1.8, 0.8, 1.0) * 2.6 + 7.0).x + 0.07 * h.x, 0.034, 3.4) * pnResolved(5.0);
  float c = pnRidge(pnNoise(q.zxy * vec3(1.0, 2.0, 1.0) * 5.2 + 13.0).x + 0.09 * h.x, 0.05, 7.0) * pnResolved(11.0);
  float crack = max(a, max(0.75 * b, 0.45 * c));
  vec4 pits = pcCraters(p, 5.1, 0.3, 7.0);
  float tone = 0.78 - 0.34 * rough + 0.42 * h.x + 0.5 * pits.x;
  tone = mix(tone, pnStrokes(tone, 6.0, 0.3), 0.4);
  Surface o;
  o.albedo = mix(pcRamp(tone), mix(uPalette[0], uPalette[1], 0.35), 0.82 * crack);
  o.albedo = mix(o.albedo, mix(uPalette[2], vec3(1.0), 0.6), 0.6 * smoothstep(0.88, 0.97, abs(p.z) + 0.15 * h.x));
  o.slope = h.yzw * 0.10 + pits.yzw * 0.5;
  o.gloss = 0.35 * (1.0 - crack);
  o.emissive = vec3(0.0);
  return o;
}

#else // gas giant (6), ice giant (7)
Surface pcSurface(vec3 p) {
#if PLANET_CLASS == 6
  const float BANDS = 4.6;
  const float TURBULENCE = 1.0;
  const float STORM = 0.30;
#else
  const float BANDS = 2.5;
  const float TURBULENCE = 0.65;
  const float STORM = 0.20;
#endif
  // The great storm: an oval stretched along its latitude, with bands flowing around it.
  vec3 c = pcSpot(1, 0.42);
  vec3 east = normalize(cross(vec3(0.0, 0.0, 1.0), c));
  vec3 north = cross(c, east);
  vec2 oval = vec2(dot(p, east) / 1.75, dot(p, north)) / STORM;
  // Pushing d out before the far side keeps the storm's pull from ending at a visible seam.
  float d = length(oval) + 7.0 * smoothstep(0.75, 0.35, dot(p, c));

  vec3 q = pcSwirl(p, 2, 6, 0.8, 0.17, 2.4);
  float a = -3.4 * exp(-d * d * 1.1);
  q = q * cos(a) + cross(c, q) * sin(a) + c * dot(c, q) * (1.0 - cos(a));
  float push = 0.55 * STORM * sign(oval.y) * exp(-d * d * 0.55) * smoothstep(0.0, 0.5, abs(oval.y));

  float flow = 0.10 * sin(0.05 * uCloudTime + 7.0 * p.z);
  vec3 s = pcTurnZ(q, flow) + uSeed;
  float broad = pnFbm(s * vec3(1.0, 1.0, 2.2), 1.7, 3).x;
  float curl = pnFbm(s * vec3(1.0, 1.0, 2.8) + 0.35 * broad, 4.2, 4).x;
  float lat = q.z - push + TURBULENCE * (0.055 * broad + 0.045 * curl);

  float band = pnNoise(vec3(uSeed.xy * 5.0, lat * BANDS + uSeed.z)).x;
  float thin = pnNoise(vec3(uSeed.yz * 5.0, lat * BANDS * 3.3 + uSeed.x)).x;
  float tone = 0.52 + 0.88 * band + 0.30 * thin;
  float painted = pnStrokes(tone, 5.0, 0.20);
  // Long brush streaks that follow the bands.
  float streak = pnFbm(vec3(s.xy * 0.55, lat * 7.0 + uSeed.z), 3.4, 4).x;
#if PLANET_CLASS == 6
  tone = mix(tone, painted, 0.62) + 0.34 * streak + 0.16 * curl;
#else
  tone = mix(tone, painted, 0.45) * 0.85 + 0.03 + 0.24 * streak;
#endif
  tone -= 0.16 * smoothstep(0.72, 1.0, abs(p.z));

  vec3 color = pcRamp(tone);
  float eye = smoothstep(1.0, 0.72, d);
  float collar = smoothstep(1.5, 1.05, d) * (1.0 - eye);
  float spiral = 0.5 + 0.5 * sin(9.0 * d + atan(oval.y, oval.x) * 2.0 + 5.0 * curl);
#if PLANET_CLASS == 6
  vec3 stormColor = mix(uPalette[1] * vec3(1.15, 0.62, 0.5), uPalette[2], 0.30 * spiral + 0.25 * smoothstep(0.5, 0.0, d));
  color = mix(color, uPalette[2] * 1.04, 0.72 * collar);
  color = mix(color, stormColor, 0.92 * eye);
#else
  color = mix(color, uPalette[0] * 1.25, 0.72 * eye);
  color = mix(color, mix(uPalette[2], vec3(1.0), 0.5), 0.7 * collar * smoothstep(0.1, 0.8, oval.y));
  float wisp = pnFbm(vec3(s.xy, lat * 5.0) + 4.0, 1.7, 5).x;
  color = mix(color, mix(uPalette[2], vec3(1.0), 0.5), 0.6 * smoothstep(0.16, 0.50, wisp));
#endif
  Surface o;
  o.albedo = color;
  o.slope = vec3(0.0);
  o.gloss = 0.0;
  o.emissive = vec3(0.0);
  return o;
}
#endif
