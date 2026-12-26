// The sky behind the attack: veils and the planet. Stars are points of their own, so that they stay sharp.
uniform vec3 uSun;
vec3 veil(vec3 d) {
  vec3 sky = vec3(0.006, 0.010, 0.030);
  float v = ridge(d * 2.6 + 0.5 * grad(d * 3.0).xyz + 4.0, 8) * smoothstep(-0.25, 0.4, n1(d * 1.5 + 2.0));
  sky += 0.6 * v * v * mix(vec3(0.02, 0.10, 0.22), vec3(0.24, 0.04, 0.12), smoothstep(-0.3, 0.3, n1(d * 2.0 + 9.0)));
  return sky;
}
vec3 behind(vec3 d) {
  vec4 p = planet(vec3(0.0), d, vec3(300.0, -900.0, 500.0), 690.0, uSun);
  return veil(d) * (1.0 - p.a) + p.rgb;
}
