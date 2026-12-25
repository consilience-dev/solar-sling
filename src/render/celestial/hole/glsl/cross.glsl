// Where a path goes in the axes of the disc, and the gas it meets there.
uniform float uTurn;        // 1 or -1: which way the gas goes round
vec3 gE1, gE2;
vec3 placeAt(Path path, float phi) {
  return (cos(phi) * gE1 + sin(phi) * gE2) / max(along(path, phi), 0.004);
}

// Light that goes round more than once comes from bright and dark places of the gas too.
float ringBand(float middle) {
#ifdef GAS
  vec3 p = cos(middle) * gE1 + sin(middle) * gE2;
  return 0.25 + 1.5 * clamp(0.5 + 2.2 * rings(0, log(1.4 * uGas.x), uTurn * atan(p.y, p.x) / 6.2831853).r, 0.0, 1.0);
#else
  return 1.0;
#endif
}

// Thin warm gas far above and below the disc, too faint for threads. It takes the hard edge off.
void crossHalo(Path path, float middle, float tilt, float end, inout vec3 light, float through) {
  const float TALLER = 5.0;
  const int COARSE = 3;
  float high = 2.0 * TALLER * uGas.z;
  float half1 = tilt > high ? asin(high / tilt) : 0.5 * PI;
  vec2 inside = insideOf(path);
  float a = max(middle - half1, inside.x), b = min(min(middle + half1, inside.y), end - 1e-3);
  if (b <= a) return;
  vec3 p = placeAt(path, a), last = placeAt(path, b);
  if (min(length(p.xy), length(last.xy)) > 1.15 * uGas.y) return;
  for (int i = 1; i <= COARSE; i++) {
    vec3 q = i == COARSE ? last : placeAt(path, a + (b - a) * float(i) / float(COARSE));
    vec3 m = 0.5 * (p + q);
    float r = length(m.xy), tall = TALLER * (uGas.z * r + 0.012);
    vec2 h = vec2(p.z, q.z) / tall;
    float body = abs(h.y - h.x) < 0.02 ? exp(-h.x * h.x) : 0.886227 * (gaussSum(h.y) - gaussSum(h.x)) / (h.y - h.x);
    float edge = smoothstep(uGas.x * 0.9, uGas.x * 1.3, r) * smoothstep(uGas.y * 1.15, uGas.y * 0.45, r);
    vec3 hue = mix(uMid, uOut, smoothstep(uGas.x, uGas.y * 0.7, r));
    light += through * uGrade.x * hue * body * edge * pow(uGas.x / r, 1.4) * (1.0 - exp(-0.35 * length(q - p) / r));
    p = q;
  }
}

// The disc where the ray goes through its plane, `middle` from the eye. `tilt` is the sine of the angle between planes.
void crossDisc(Path path, float middle, float tilt, float end, float foot, int pieces, inout vec3 light, inout float through) {
  float half1 = tilt > 2.8 * uGas.z ? asin(2.8 * uGas.z / tilt) : 0.5 * PI;
  vec2 inside = insideOf(path);
  float a = max(middle - half1, inside.x), b = min(min(middle + half1, inside.y), end - 1e-3);
  if (b <= a) return;
  vec3 p = placeAt(path, a), last = placeAt(path, b);
  // A ray that goes steeply through stays over the same threads, and a few pieces show all there is.
  float from = length(p.xy), to = length(last.xy), least = min(from, to);
  if (through < 0.01 || least > max(uGas.w, 1.1 * uGas.y) || max(from, to) < 0.75 * uGas.x) return;
  float along1 = abs(to - from) / least;
  pieces = min(pieces, along1 < 0.08 ? 2 : along1 < 0.4 ? 3 : pieces);
  for (int i = 1; i <= pieces; i++) {
    vec3 q = i == pieces ? last : placeAt(path, a + (b - a) * float(i) / float(pieces));
    vec4 gas = gasBetween(p, q, uTurn, foot);
    light += through * gas.rgb;
    through *= 1.0 - gas.a;
    p = q;
  }
}
