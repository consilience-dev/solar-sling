// The sky behind the attack: nearly black, faint veils, and the planet. Stars are points of their own, so that they stay sharp.
uniform vec3 uSun;
vec3 veil(vec3 d) {
  vec3 sky = vec3(0.0011, 0.0014, 0.0026);
  float v = ridge(d * 2.6 + 0.5 * grad(d * 3.0).xyz + 4.0, 8) * smoothstep(-0.25, 0.4, n1(d * 1.5 + 2.0));
  sky += 0.36 * v * v * mix(vec3(0.055, 0.085, 0.13), vec3(0.135, 0.065, 0.085), smoothstep(-0.3, 0.3, n1(d * 2.0 + 9.0)));
  return sky;
}
vec3 behind(vec3 d) {
  vec4 p = planet(vec3(0.0), d, vec3(300.0, -900.0, 500.0), 690.0, uSun);
  return veil(d) * (1.0 - p.a) + p.rgb;
}
