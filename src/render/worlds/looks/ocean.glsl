// Seas, painted land, ice, weather, and towns that light up at night.
const float CLOUD_HEIGHT = 0.0045;
const vec3 CLOUD_COLOR = vec3(0.96, 0.93, 0.98);

Ground lookGround(vec3 p, float foot) {
  vec3 s = p + uSeed;
  vec4 wide = wnLayers(s, 0.9, 3, 0.5, foot);
  vec3 q = wnDrift(s, 2.2, 0.10);
  vec4 h = wnLayers(q, 1.25, 12, 0.52, foot);
  vec4 fold = wnLayers(q + 3.1, 9.0, 8, 0.55, foot);
  float ridge = 1.0 - 2.0 * abs(fold.x);
  float up = h.x + 0.35 * wide.x - 0.05;
  float land = smoothstep(-0.004, 0.012, up);
  float hills = smoothstep(0.06, 0.45, up);
  float cold = smoothstep(0.80, 0.93, abs(p.z) + 0.16 * h.x);

  float dry = smoothstep(-0.25, 0.45, wide.x + 0.5 * wnNoise(s * 2.6 + 9.0).x + 0.25 - 0.8 * abs(p.z));
  vec3 ground = mix(uTints[2], uTints[3], clamp(dry + 0.28 * ridge * hills, 0.0, 1.0));
  ground *= 0.72 + 0.34 * fold.x + 0.35 * hills;
  ground = mix(ground, uTints[4], smoothstep(0.50, 0.85, up + 0.22 * ridge * hills));

  float shoal = exp(-max(-up, 0.0) * 16.0);
  float drift = wnLayers(s * vec3(1.0, 1.0, 2.6) + 0.03 * wide.yzw, 3.0, 5, 0.55, foot).x;
  vec3 sea = mix(uTints[0], uTints[1], clamp(0.25 + 0.5 * drift, 0.0, 1.0) * 0.55 + 0.6 * shoal * shoal);

  Ground g;
  g.color = mix(mix(sea, ground, land), uTints[4] * (0.8 + 0.2 * h.x), cold);
  g.slope = land * (h.yzw * 0.030 + fold.yzw * 0.020 * hills) + cold * h.yzw * 0.01;
  g.gloss = (1.0 - land) * (1.0 - cold);

  // Towns: districts on the coasts and plains, made of streets, made of lamps.
  float where = smoothstep(0.10, 0.55, wnNoise(s * 6.0 + 2.0).x + 0.6 * wnNoise(s * 17.0).x) * land * (1.0 - cold);
  where *= 1.0 - smoothstep(0.10, 0.35, up);
  float lamps = 0.030 + 0.09 * smoothstep(0.15, 0.7, wnNoise(s * 45.0).x);
  if (where > 0.0) {
    float streets = wnSeen(230.0, foot);
    float single = wnSeen(1100.0, foot);
    float net = pow(max(1.0 - 2.2 * abs(wnNoise(s * 230.0).x), 0.0), 3.0) + 0.4 * smoothstep(0.2, 0.7, wnNoise(s * 90.0).x);
    lamps = mix(lamps, net * 0.55, streets);
    lamps *= mix(1.0, 2.4 * smoothstep(0.05, 0.6, wnNoise(s * 1100.0).x), single);
  }
  g.glow = vec3(1.0, 0.56, 0.20) * 1.3 * where * lamps;
  return g;
}

// x = cover, yzw = slope of its top.
vec4 lookCloud(vec3 p, float foot) {
  vec3 still = p;
  p = wnCurl(p, normalize(vec3(0.55, -0.62, 0.40) + 0.2 * uSeed), 0.30, 3.2);
  p = wnCurl(p, normalize(vec3(-0.75, 0.30, -0.42)), 0.24, -3.4);
  p = wnCurl(p, normalize(vec3(0.15, 0.95, 0.20)), 0.26, 3.0);
  p = wnCurl(p, normalize(vec3(0.75, 0.45, -0.50)), 0.22, -3.0);
  vec3 s = (p + uSeed.zxy) * vec3(1.0, 1.0, 1.35) + vec3(0.0, 0.002, 0.0) * uClock;
  vec3 q = wnDrift(s, 1.7, 0.16);
  vec4 c = wnLayers(q, 2.1, 5, 0.58, foot);
  // The fine layers keep to the ground's own shape, since a storm's turn would comb them into threads.
  vec4 fine = wnLayers(still + 0.35 * (q - still), 62.0, 7, 0.60, foot);
  float thick = c.x + 0.20 * cos(p.z * 8.0) - 0.05 + 0.25 * wnNoise(s * 1.1 + 7.0).x;
  thick += fine.x * 0.20 * smoothstep(-0.25, 0.10, thick);
  c.yzw += 0.10 * fine.yzw;
  float cover = smoothstep(0.04, 0.60, thick);
  return vec4(cover * 0.96, c.yzw * 0.012 * cover);
}
