uniform vec4 uRing; // inner radius, outer radius (planet radii), seed, 1 when the planet has rings

float prHash(float x) {
  return pnHash3(ivec3(int(floor(x)), int(uRing.z), 17)).x;
}

float prNoise(float x) {
  float f = fract(x);
  return mix(prHash(x), prHash(x + 1.0), f * f * (3.0 - 2.0 * f));
}

// Optical depth at distance r (planet radii) from the centre.
float prDepth(float r) {
  float width = uRing.y - uRing.x;
  float u = (r - uRing.x) / width;
  if (u <= 0.0 || u >= 1.0) return 0.0;
  float broad = prNoise(u * 6.0 + 3.0);
  float mid = mix(0.5, prNoise(u * 22.0 + 40.0), pnResolved(22.0 / width));
  float fine = mix(0.5, prNoise(u * 84.0 + 90.0), pnResolved(84.0 / width));
  float depth = 0.10 + 1.25 * broad * broad + 0.95 * (mid - 0.5) + 0.75 * (fine - 0.5);
  depth = max(depth, 0.05);
  float gapAt = 0.58 + 0.14 * prHash(7.0);
  depth *= 0.06 + 0.94 * smoothstep(0.018, 0.034, abs(u - gapAt));
  depth *= 0.25 + 0.75 * smoothstep(0.004, 0.012, abs(u - 0.9));
  depth *= smoothstep(0.0, 0.10, u) * (1.0 - smoothstep(0.965, 1.0, u));
  return max(depth, 0.0) * 1.3;
}

// Share of light toward `lightDir` that survives the rings, seen from surface point n (planet space).
float prShadow(vec3 n, vec3 lightDir) {
  if (uRing.w < 0.5) return 1.0;
  float slope = dot(lightDir, uAxis);
  slope = abs(slope) < 0.02 ? (slope < 0.0 ? -0.02 : 0.02) : slope;
  float t = -dot(n, uAxis) / slope;
  if (t <= 0.0) return 1.0;
  float depth = prDepth(length(n + t * lightDir));
  return mix(0.16, 1.0, exp(-1.7 * depth));
}
