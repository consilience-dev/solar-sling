// The light of the blast runs out over the planet as a ring. `from` is where the blast is, `now` how long ago and how bright.
vec3 blastOnPlanet(vec3 d, vec3 sky, vec3 from, vec2 now) {
  const vec3 mid = vec3(300.0, -900.0, 500.0); const float r = 690.0;
  float b = dot(d, mid), h = b * b - dot(mid, mid) + r * r; if (h < 0.0) return sky;
  vec3 p = d * (b - sqrt(h)), l = from - p; float far = length(l), front = 330.0 + 270.0 * now.x;
  float lit = max(0.0, dot(normalize(p - mid), l / far)) * pow(390.0 / far, 1.4) * smoothstep(front + 50.0, front - 50.0, far);
  float ring = exp(-pow((far - front) / 45.0, 2.0));
  return sky + (sky + 0.02) * vec3(1.0, 0.62, 0.34) * now.y * (lit * 2.6 + ring * 1.3);
}
// The night side of the planet behind a shot with a long lens: dark, faint clouds, and a thin blue edge of air.
vec3 nightSide(vec3 d, vec3 sky) {
  float a = acos(clamp(dot(d, uNight.xyz), -1.0, 1.0)) - uNight.w;
  // The sun is behind one end of the edge, so the air is brighter there.
  vec3 along = normalize(cross(uNight.xyz, vec3(0.0, 1.0, 0.0)));
  float day = 0.55 + 0.45 * clamp(dot(normalize(d - uNight.xyz * dot(d, uNight.xyz)), along) * 9.0, -1.0, 1.0);
  vec3 air = mix(vec3(0.10, 0.24, 0.62), vec3(0.32, 0.62, 1.35), day);
  if (a > 0.0) return sky + air * (0.46 * exp(-a / 0.0009) + 0.085 * exp(-a / 0.0036));
  // Weather in long bands and swirls, with clear sea between, seen flat near the edge. The stars and the air's edge light it.
  float big = sin(uNight.w), b = dot(d, uNight.xyz); vec3 p = (d * (b - sqrt(max(0.0, b * b - 1.0 + big * big))) - uNight.xyz) / big;
  vec3 q = p * 46.0; q += 0.22 * grad(q * 0.7).xyz; float deep = -a;
  float bank = fbm(q, 5) + 0.35 * fbm(q * 7.0 + 2.0, 6), cloud = smoothstep(-0.05, 0.55, bank) * (0.6 + 0.55 * smoothstep(-0.35, 0.45, fbm(q * 13.0 + 3.0, 5)));
  float lit = 0.75 * exp(-deep / 0.02) * day + 0.34;
  vec3 ground = vec3(0.0022, 0.0045, 0.0105) + vec3(0.020, 0.034, 0.062) * cloud * lit * 3.6;
  // Towns: fine points of light, thick in the middle of a town and thin round it, never in a round patch.
  float where = n1(d * 70.0) + 0.6 * n1(d * 190.0) + 0.4 * n1(d * 520.0), near = smoothstep(0.25, 0.95, where);
  float town = near * near * smoothstep(0.42 - 0.25 * near, 0.62, n1(d * 5200.0) + 0.35 * n1(d * 2100.0)) * (1.0 - 0.8 * cloud);
  return ground + vec3(1.0, 0.56, 0.24) * town * 0.8 + air * (0.36 * exp(-deep / 0.0011) + 0.06 * exp(-deep / 0.006));
}
