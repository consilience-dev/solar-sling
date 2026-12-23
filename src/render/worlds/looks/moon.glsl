// Bare rock with craters of every size down to a few steps across.
// One size of crater. x = height, yzw = slope.
vec4 pits(vec3 p, float freq, float share, float foot) {
  float seen = wnSeen(freq * 1.5, foot);
  if (seen <= 0.0) return vec4(0.0);
  vec3 q = WN_TURN * p * freq + 7.3 * freq;
  vec3 up = WN_TURN * p;
  vec3 cell = floor(q);
  vec3 h = wnHash(cell);
  vec3 k = wnHash(cell + 57.0);
  if (k.x > share) return vec4(0.0);
  float r = 0.20 + 0.20 * k.y;
  vec3 rel = q - (cell + r + (1.0 - 2.0 * r) * h);
  float lift = dot(rel, up);
  float open = r * r - lift * lift;
  if (open <= 0.004) return vec4(0.0);
  float wide = sqrt(open);
  vec3 side = rel - lift * up;
  float d = length(side);
  float x = d / wide;
  if (x >= 1.0) return vec4(0.0);
  float bowl = smoothstep(0.20, 0.74, x);
  float skirt = 1.0 - smoothstep(0.70, 1.0, x);
  float e0 = clamp((x - 0.20) / 0.54, 0.0, 1.0);
  float e1 = clamp((x - 0.70) / 0.30, 0.0, 1.0);
  float height = (bowl * 1.35 - 1.0) * skirt;
  float slope = 6.0 * e0 * (1.0 - e0) / 0.54 * 1.35 * skirt - (bowl * 1.35 - 1.0) * 6.0 * e1 * (1.0 - e1) / 0.30;
  return seen * vec4(height * wide / freq, (side / max(d, 1e-4) * slope) * WN_TURN);
}

Ground lookGround(vec3 p, float foot) {
  vec3 s = p + uSeed;
  vec4 wide = wnLayers(s, 1.2, 4, 0.5, foot);
  vec4 h = wnLayers(s + 0.10 * wide.yzw, 3.0, 11, 0.56, foot);
  vec4 c = vec4(0.0);
  float freq = 1.9;
  float bright = 0.0;
  for (int i = 0; i < 9; i++) {
    vec4 pit = pits(p, freq, 0.72, foot);
    c += pit;
    bright += pit.x * freq;
    freq *= 1.93;
  }
  float plain = smoothstep(-0.05, 0.30, wide.x + 0.25 * h.x);
  Ground g;
  g.color = mix(mix(uTints[0], uTints[1], 0.5 + 0.5 * h.x), mix(uTints[2], uTints[3], 0.5 + 0.6 * h.x), plain);
  g.color *= 0.92 + 0.40 * clamp(bright, -0.6, 0.8);
  g.slope = h.yzw * 0.030 + c.yzw * 0.42;
  g.gloss = 0.0;
  g.glow = vec3(0.0);
  return g;
}
