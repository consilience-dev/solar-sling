// The rags in the gas of the great blast. They are soft and wide, so they are worked out once at half the size, for a ray
// that nothing stops. Where something stands inside the gas, `lay.glsl` works them out itself.
float gasRag(vec3 way, float age) { return 0.72 + 0.9 * fbm(way * 2.4 + vec3(0.0, 0.0, age * 0.12), 4) + 0.5 * ridge(way * 3.1 + 2.0, 4); }
float shellAhead(vec3 side) { return fbm(side * 2.6 + 5.0, 4); }
float shellWhole(vec3 side, float age) { return smoothstep(-0.12, 0.38, fbm(side * 3.1 + vec3(0.0, 0.0, 9.0 + age * 0.25), 4)); }
// Dust in the shell: streaks that point away from the blast.
float shellDust(vec3 way, vec3 side, float share, float past) {
  vec3 up = normalize(side + 1e-4); float streak = smoothstep(0.35, 0.75, fbm(vec3(up.xy * 9.0, share * 2.0 + up.z * 9.0), 4) * 0.5 + 0.55);
  float rays = (0.35 + 1.3 * smoothstep(0.3, 0.7, fbm(way * 2.2 + 3.0, 4) * 0.5 + 0.5)) * (0.6 + 0.7 * max(0.0, n1(way * 12.0)) + 0.35 * max(0.0, n1(way * 40.0)));
  return mix(max(0.0, rays), 2.2 * pow(max(0.0, rays - 0.35), 2.0), smoothstep(0.0, 4.0, past)) * (0.25 + 1.0 * streak);
}
float gasFar(float age) { return 95.0 * (1.0 - exp(-age * 0.75)) + 3.0; }
