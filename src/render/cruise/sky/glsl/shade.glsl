// Turns the stored physics of one rest-frame direction into the light the crew sees.
uniform samplerCube uLightA;
uniform samplerCube uGasA;
uniform samplerCube uLightB;
uniform samplerCube uGasB;
uniform float uMix;          // 0 = start of the leg, 1 = its end
uniform vec3 uDeep;
uniform vec3 uCloudDark;
uniform vec3 uCloudLight;
uniform vec3 uTintH;         // region colours of the two kinds of gas, brightest channel 1
uniform vec3 uTintO;
uniform vec3 uTintBright;     // where the gas is densest
uniform float uGlowCap;      // brightest the glow can get
uniform float uPaint;        // share of the painted region colour in the gas
uniform sampler2D uGasLines; // rows: hydrogen, oxygen, dust; columns: ln D

vec3 gasLines(float row, float D) {
  float u = clamp((log(D) - GAS_MIN_LN) / (GAS_MAX_LN - GAS_MIN_LN), 0.0, 1.0);
  return textureLod(uGasLines, vec2(u, (row + 0.5) / 3.0), 0.0).rgb;
}

// Painted region colour near rest. The real lines take over as the shift or the speed grows,
// so a fast ship gets its rainbow ring in every region.
vec3 gasColor(float row, vec3 tint, float D) {
  vec3 lines = gasLines(row, D);
  float x = log(D) * TINT_RANGE;
  return mix(lines, tint * luminance3(lines) / luminance3(tint) * TINT_GAIN, uPaint * exp(-x * x));
}

// Starlight near rest is painted too: rose where it is faint, orange, then pale gold at the
// heart. `hot` is the share of blue stars, which stay blue.
vec3 paintStarlight(vec3 light, float hot, float D) {
  float bright = luminance3(light);
  float level = bright / (bright + uGlowCap);
  vec3 tint = mix(BAND_FAINT, BAND_MID, smoothstep(0.1, 0.6, level));
  tint = mix(tint, BAND_HEART, smoothstep(0.65, 0.97, level));
  float x = log(D) * BAND_RANGE;
  float share = exp(-x * x);
  // Halfway from gold to blue-white it would turn grey, so it passes through rose and lilac.
  vec3 seen = mix(light, BAND_TURN * bright / luminance3(BAND_TURN), BAND_TURN_SHARE * 4.0 * share * (1.0 - share) * uPaint);
  return mix(light, mix(seen, tint * bright / luminance3(tint), uPaint * share), 1.0 - hot);
}

vec3 shadeSky(vec3 rest, float D) {
  vec4 light = texture(uLightA, rest);
  vec4 gas = texture(uGasA, rest);
  vec4 lightB = texture(uLightB, rest);
  vec4 gasB = texture(uGasB, rest);
  light = mix(light, lightB, uMix);
  gas = mix(gas, gasB, uMix);

  vec3 color = STARLIGHT * (light.x * relBlackbody(light.y * 1e4, D) + light.z * relBlackbody(light.w * 1e4, D));
  color = paintStarlight(color, smoothstep(0.95, 1.4, light.w) * light.z / max(light.x + light.z, 1e-6), D);
  vec3 cloud = mix(uCloudDark, uCloudLight, smoothstep(0.1, 0.9, gas.w));
  // Dust piles up without end towards the heart, where its shifted colour would turn the gold green.
  float haze = gas.w / sqrt(1.0 + gas.w * gas.w / (HAZE_MOST * HAZE_MOST));
  color += HAZE * haze * relSurface(cloud, HAZE_K, D);
  float dense = smoothstep(0.15, 1.3, gas.x + gas.y);
  vec3 glow = gas.x * gasColor(0.0, mix(uTintH, uTintBright, dense), D) + gas.y * gasColor(1.0, mix(uTintO, uTintBright, 0.35 * dense), D) + LINE_HAZE * gas.w * gasLines(2.0, D);
  color += GAS * glow * pow(D, 4.0 * uRelBeam - GAS_LUT_GAIN);
#ifdef REL_BOOST
  // The table of the gas ends in the blue of its longest wave. Past that every line is ultraviolet, and the
  // canopy darkens the blue-hot rest, which would be one flat colour over all that is magnified.
  color *= 1.0 - smoothstep(0.5, 1.0, D * exp(-GAS_MAX_LN));
#endif
  // The glow never gets bright enough to hide what is in front of it. What counts is brightness to
  // the eye, so a white glow is held lower than a golden one. The hue deepens as it is held back.
  float peak = max(color.r, max(color.g, max(color.b, 1e-6)));
  float over = mix(peak, luminance3(color), EYE) / uGlowCap;
  float hold = pow(1.0 + pow(over, GLOW_KNEE), -1.0 / GLOW_KNEE);
  color = pow(color / peak, vec3(1.0 + GLOW_DEEPEN * over * hold)) * peak * hold;
  // The darkest value of the display, not light from the scene, so it does not shift.
  // It sinks at high speed to let the rainbow ring stand out.
  return color + uDeep * (FLOOR_FAST + FLOOR_PAINT * uPaint);
}
