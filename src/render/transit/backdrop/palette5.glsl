// Five linear-light stops: deep, shadow, mid, bright, accent. Mixing happens in square-root space so
// the in-between tones stay saturated.
vec3 ramp(vec3 pal[5], float t) {
  t = clamp(t, 0.0, 1.0) * 3.0;
  vec3 c = mix(sqrt(pal[0]), sqrt(pal[1]), smoothstep(0.0, 1.0, t));
  c = mix(c, sqrt(pal[2]), smoothstep(1.0, 2.0, t));
  c = mix(c, sqrt(pal[3]), smoothstep(2.0, 3.0, t));
  return c * c;
}

vec3 mixRoot(vec3 a, vec3 b, float t) {
  vec3 c = mix(sqrt(a), sqrt(b), t);
  return c * c;
}
