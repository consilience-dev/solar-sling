// Stops: 0 deep, 1 shadow, 2 mid, 3 bright, 4 accent. Fill the uniform from PALETTES[id] (linear).

/** t = 0 is deep, 0.25 shadow, 0.5 mid, 0.75 bright, 1 accent. */
vec3 samplePalette(vec3 stops[5], float t) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  vec3 c = mix(stops[0], stops[1], smoothstep(0.0, 1.0, x));
  c = mix(c, stops[2], smoothstep(1.0, 2.0, x));
  c = mix(c, stops[3], smoothstep(2.0, 3.0, x));
  return mix(c, stops[4], smoothstep(3.0, 4.0, x));
}

vec3 cosinePalette(float t, vec3 base, vec3 amplitude, vec3 frequency, vec3 phase) {
  return base + amplitude * cos(6.28318530718 * (frequency * t + phase));
}
