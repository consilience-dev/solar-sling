// Metal that has been out in space for years: chipped paint, bare edges, scratches, stains and dirt in the corners.
float w1(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float wn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(w1(i), w1(i + vec3(1, 0, 0)), f.x), mix(w1(i + vec3(0, 1, 0)), w1(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(w1(i + vec3(0, 0, 1)), w1(i + vec3(1, 0, 1)), f.x), mix(w1(i + vec3(0, 1, 1)), w1(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float wf(vec3 p, int n) { float s = 0.0, k = 0.5; for (int i = 0; i < n; i++) { s += k * wn(p); p = p * 2.07 + 7.1; k *= 0.5; } return s; }
// How far a place is outside the pane, along the frame.
float paneFar(vec2 p, vec3 pane) { vec2 q = abs(p) - pane.xy + pane.z; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - pane.z; }
// Hair-thin lines in a few directions, most of them short, each layer thinner than the last.
float scratches(vec3 p) {
  float s = 0.0;
  for (int i = 0; i < 5; i++) {
    float a = 0.5 + float(i) * 1.13, c = cos(a), d = sin(a); vec2 q = mat2(c, -d, d, c) * p.xy; q.x += 0.02 * wn(vec3(q.y * 3.0, float(i), 1.0));
    float where = smoothstep(0.45, 0.75, wn(vec3(q * vec2(6.0, 4.0), float(i) + 3.0)));
    float lane = q.x * (330.0 + 90.0 * float(i)), id = floor(lane), has = step(0.965, w1(vec3(id, floor(q.y * (3.0 + 6.0 * w1(vec3(id, 4.0, 1.0))) + 9.0 * w1(vec3(id, 1.0, 2.0))), float(i))));
    s = max(s, has * where * smoothstep(0.5, 0.18, abs(fract(lane) - 0.5)) * (1.0 - 0.13 * float(i)));
  }
  return s;
}
