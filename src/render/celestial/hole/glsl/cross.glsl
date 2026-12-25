// Where a path goes in the axes of the disc, and the gas it meets there.
uniform float uTurn;        // 1 or -1: which way the gas goes round
vec3 gE1, gE2;
vec3 placeAt(Path path, float phi) {
  return (cos(phi) * gE1 + sin(phi) * gE2) / max(along(path, phi), 0.004);
}

// The disc where the ray goes through its plane, `middle` from the eye. `tilt` is the sine of the angle between planes.
void crossDisc(Path path, float middle, float tilt, float end, float foot, int pieces, inout vec3 light, inout float through) {
  float half1 = tilt > 2.8 * uGas.z ? asin(2.8 * uGas.z / tilt) : 0.5 * PI;
  vec2 inside = insideOf(path);
  float a = max(middle - half1, inside.x), b = min(min(middle + half1, inside.y), end - 1e-3);
  if (b <= a) return;
  vec3 p = placeAt(path, a);
  for (int i = 1; i <= pieces; i++) {
    vec3 q = placeAt(path, a + (b - a) * float(i) / float(pieces));
    vec4 gas = gasBetween(p, q, uTurn, foot);
    light += through * gas.rgb;
    through *= 1.0 - gas.a;
    p = q;
  }
}
