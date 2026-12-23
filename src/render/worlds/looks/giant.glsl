// Bold bands of cloud, torn along their edges, with great storms.
vec3 band(float t) {
  t = fract(t) * 5.0;
  int i = int(t);
  return mix(uTints[i], uTints[(i + 1) % 5], smoothstep(0.15, 0.85, fract(t)));
}

Ground lookGround(vec3 p, float foot) {
  vec3 still = p;
  vec3 eye = normalize(vec3(0.55, -0.70, -0.36));
  float storm = length((p - eye) * vec3(1.0, 1.0, 1.9));
  p = wnCurl(p, eye, 0.24, 5.0);
  p = wnCurl(p, normalize(vec3(-0.35, -0.85, 0.42)), 0.12, -4.5);
  p = wnCurl(p, normalize(vec3(-0.80, 0.55, 0.20)), 0.10, 4.5);
  vec3 s = p + uSeed;
  // Eddies: the bands are bent by noise that is itself bent, longer than it is high.
  vec3 q = s * vec3(1.0, 1.0, 2.6);
  q = wnDrift(q, 3.0, 0.11);
  q = wnDrift(q, 8.0, 0.045);
  vec4 e = wnLayers(q, 4.0, 5, 0.60, foot);
  // The fine layers are not turned with the storms, which would comb them into threads.
  vec4 fine = wnLayers((still + uSeed) * vec3(1.0, 1.0, 1.7) + 0.25 * (q - s), 120.0, 7, 0.60, foot);
  e += vec4(0.09 * fine.x, 0.012 * fine.yzw);
  vec4 streak = wnLayers(s * vec3(1.0, 1.0, 9.0) + vec3(0.0, 0.0, 0.30 * e.x), 2.2, 5, 0.62, foot);
  float lat = p.z + 0.034 * e.x + 0.050 * wnNoise(q * 1.6).x;
  float t = 0.75 * lat + 0.55 * wnNoise(vec3(uSeed.xy, lat * 5.2)).x + 0.26 * wnNoise(vec3(uSeed.yz, lat * 13.0)).x;
  float shade = 0.82 + 0.16 * streak.x + 0.20 * e.x;
  vec3 color = band(t + 0.030 * e.x) * shade;
  float ring = smoothstep(0.17, 0.10, storm);
  vec3 red = mix(uTints[3], uTints[4], clamp(0.35 + 0.8 * e.x + 0.4 * sin(storm * 90.0 + 3.0 * e.x), 0.0, 1.0));
  color = mix(color, red * (0.8 + 0.3 * e.x), ring);
  color = mix(color, mix(uTints[0], uTints[1], 0.5 + 0.5 * e.x), smoothstep(0.78, 0.97, abs(p.z)));

  Ground g;
  g.color = color;
  g.slope = e.yzw * vec3(1.0, 1.0, 2.6) * 0.012 + streak.yzw * vec3(1.0, 1.0, 9.0) * 0.0012;
  g.gloss = 0.0;
  g.glow = vec3(0.0);
  return g;
}
