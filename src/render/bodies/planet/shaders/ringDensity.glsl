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
  float hair = mix(0.5, prNoise(u * 210.0 + 150.0), pnResolved(210.0 / width));
  float depth = 0.10 + 1.25 * broad * broad + 1.15 * (mid - 0.5) + 1.15 * (fine - 0.5) + 0.7 * (hair - 0.5);
  depth = max(depth, 0.05);
  float gapAt = 0.58 + 0.14 * prHash(7.0);
  float wideGap = 0.94 * pnResolved(12.0 / width);
  float thinGap = 0.75 * pnResolved(40.0 / width);
  depth *= 1.0 - wideGap * (1.0 - smoothstep(0.018, 0.034, abs(u - gapAt)));
  depth *= 1.0 - thinGap * (1.0 - smoothstep(0.004, 0.012, abs(u - 0.9)));
  depth *= smoothstep(0.0, 0.10, u) * (1.0 - smoothstep(0.965, 1.0, u));
  return max(depth, 0.0) * 1.3;
}

// Share of light toward `lightDir` that survives the rings, seen from surface point n (planet space).
float prShadow(vec3 n, vec3 lightDir) {
  if (uRing.w < 0.5) return 1.0;
  float slope = dot(lightDir, uAxis);
  slope = abs(slope) < 0.02 ? (slope < 0.0 ? -0.02 : 0.02) : slope;
  float t = -dot(n, uAxis) / slope;
  float r = length(n + t * lightDir);
  // With the sun near the ring plane the whole shadow squeezes into a pixel or less. Drop detail
  // by how fast r changes across the screen, then the shadow itself, so no dotted line is left.
  float spread = max(fwidth(r), 1e-5);
  float surfaceDetail = pnDetail;
  pnDetail = min(pnDetail, 1.0 / spread);
  float depth = prDepth(r) * (1.0 - smoothstep(0.03, 0.15, spread));
  pnDetail = surfaceDetail;
  return t > 0.0 ? mix(0.16, 1.0, exp(-1.7 * depth)) : 1.0;
}
