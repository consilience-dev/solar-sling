// The colour of a cloud: how much of each kind of light a ray gathered, times what each looks like at this shift.
uniform vec3 uLightColor[2];
uniform vec3 uHot;
uniform vec3 uSkin;
uniform vec3 uBody;
uniform vec3 uDust;
uniform float uLightK;
uniform float uGain;
uniform sampler2D uLines; // rows: hot, skin, body; columns: ln D

bool isLit(int k) { return uLightColor[k].r + uLightColor[k].g + uLightColor[k].b > 0.0; }

// Light scattered by fine dust. Grains scatter as a power of the wavelength, and a power law keeps its colour
// when it is shifted, so only the starlight on it changes: a blackbody at D * T.
// relSurface would fade the colour to neutral outside the visible band, which turned blue clouds olive.
vec3 scatter(vec3 rgb, vec3 starlightGain) { return rgb * starlightGain; }

// `glow` is hot, skin, body, dust, and `rim` the dust that each of the outside stars lights. The Doppler factor
// depends only on direction, so each gas has one colour along the whole ray.
vec3 cloudLight(vec4 glow, vec2 rim, float D) {
  vec3 starlightGain = uRelBeta == 0.0 ? vec3(1.0) : relBlackbody(uLightK, D) / max(relBlackbodyTexel(uLightK).rgb, REL_MIN_CHROMA);
#ifdef LINES
  // relLine over all lines of each gas, summed ahead of time (lines.ts).
  float u = clamp((log(D) - TABLE_MIN_LN) / (TABLE_MAX_LN - TABLE_MIN_LN), 0.0, 1.0);
  u = (u * (TABLE_SIZE - 1.0) + 0.5) / TABLE_SIZE;
  float exact = pow(D, 4.0 * uRelBeam - TABLE_GAIN);
  vec3 hot = textureLod(uLines, vec2(u, 1.0 / 6.0), 0.0).rgb * exact;
  vec3 skin = textureLod(uLines, vec2(u, 0.5), 0.0).rgb * exact;
  vec3 body = textureLod(uLines, vec2(u, 5.0 / 6.0), 0.0).rgb * exact;
#else
  vec3 hot = scatter(uHot, starlightGain);
  vec3 skin = scatter(uSkin, starlightGain);
  vec3 body = scatter(uBody, starlightGain);
#endif
  vec3 dust = scatter(uDust, starlightGain);
  vec3 stars = rim.x * scatter(uLightColor[0], starlightGain) + rim.y * scatter(uLightColor[1], starlightGain);
  return uGain * (hot * glow.x + skin * glow.y + body * glow.z + dust * (glow.w + RIM * stars));
}
