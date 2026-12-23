// AgX display transform. Matrices and curve fit as in three.js and Filament.
const mat3 SRGB_TO_REC2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
const mat3 REC2020_TO_SRGB = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
const mat3 AGX_INSET = mat3(
  0.856627153315983, 0.137318972929847, 0.11189821299995,
  0.0951212405381588, 0.761241990602591, 0.0767994186031903,
  0.0482516061458583, 0.101439036467562, 0.811302368396859);
const mat3 AGX_OUTSET = mat3(
  1.1271005818144368, -0.1413297634984383, -0.14132976349843826,
  -0.11060664309660323, 1.157823702216272, -0.11060664309660294,
  -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
const float AGX_MIN_EV = -12.47393;
const float AGX_MAX_EV = 4.026069;

vec3 agxCurve(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

/** Pulls out-of-gamut colours toward grey along a soft curve. A hard clamp leaves a visible crease in ramps. */
vec3 compressGamut(vec3 c) {
  const float START = 0.88;
  float luma = max(luminance3(c), 1e-6);
  float reach = (luma - min(c.r, min(c.g, c.b))) / luma; // 1 = the lowest channel is exactly 0
  if (reach <= START) return c;
  float over = (reach - START) / (1.0 - START);
  float wanted = START + (1.0 - START) * over / (1.0 + over);
  return luma + (c - luma) * wanted / reach;
}

/** Linear sRGB in, linear display light 0..1 out. */
vec3 agxTonemap(vec3 c, float saturation, float contrast) {
  c = AGX_INSET * (SRGB_TO_REC2020 * c);
  c = clamp((log2(max(c, 1e-10)) - AGX_MIN_EV) / (AGX_MAX_EV - AGX_MIN_EV), 0.0, 1.0);
  c = pow(max(agxCurve(c), 0.0), vec3(contrast));
  float luma = luminance3(c);
  c = luma + saturation * (c - luma);
  c = pow(max(AGX_OUTSET * c, 0.0), vec3(2.2));
  return clamp(compressGamut(REC2020_TO_SRGB * c), 0.0, 1.0);
}
