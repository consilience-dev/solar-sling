// What a polished hull sees of the Titan close by: its three hulls as boxes, lit by the sun and by the planet below, with plates and lamps.
// o: where the ray starts in the world, d: where it goes, rough: how dull the surface is. a: how much of the ray hits.
float cell(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
vec4 titan(vec3 o, vec3 d, float rough) {
  vec4 seen = vec4(0.0); float first = 1e6; vec3 slope = 1.0 / (d + vec3(1e-5));
  for (int i = 0; i < 3; i++) {
    vec3 mid = i == 0 ? vec3(0.0, 0.15, -2.75) : i == 1 ? vec3(-4.35, -0.5, 2.8) : vec3(3.9, -0.2, -2.0);
    vec3 half1 = i == 0 ? vec3(1.9, 1.4, 19.2) : i == 1 ? vec3(1.9, 1.2, 12.2) : vec3(1.4, 0.9, 16.4);
    vec3 a = (mid - half1 - o) * slope, b = (mid + half1 - o) * slope, lo = min(a, b), hi = max(a, b);
    float t = max(max(lo.x, lo.y), lo.z), out1 = min(min(hi.x, hi.y), hi.z);
    if (t < 0.0 || out1 < t || t > first) continue;
    first = t; vec3 n = -sign(d) * step(lo.yzx, lo.xyz) * step(lo.zxy, lo.xyz), at = o + d * t; vec2 q = abs(n.x) > 0.5 ? at.zy : at.zx;
    float plate = 0.75 + 0.5 * cell(q * vec2(0.9, 1.8)); vec3 paint = mix(vec3(0.30, 0.33, 0.37) * plate, vec3(0.42, 0.12, 0.04), i == 1 && at.z < 7.0 && at.z > -1.0 && n.y > 0.5 ? 0.8 : 0.0);
    vec3 c = paint * (vec3(4.6, 4.2, 3.7) * max(dot(n, uSun), 0.0) / PI + vec3(0.10, 0.15, 0.27) * (0.6 - 0.4 * n.y));
    if (abs(n.x) > 0.5) c += vec3(1.6, 1.15, 0.7) * step(0.8, cell(q * vec2(3.0, 7.0))) * step(abs(at.y - mid.y), 0.45) * 0.5;
    if (i == 1 && n.x < -0.5) c = mix(c, vec3(1.1, 0.72, 0.36), smoothstep(2.3, 2.0, abs(at.z - 2.9)) * smoothstep(0.62, 0.5, abs(at.y + 0.5)));
    seen = vec4(c, clamp((out1 - t) / (0.12 + 0.6 * rough * t), 0.0, 1.0));
  }
  return seen;
}
