// Shadows of the field on anything in it: up to three boxes round the eye, each wider and coarser than the last.
#ifndef SHADES
#define SHADES 3
#endif
uniform highp sampler2DShadow uShade0;
#if SHADES > 1
uniform highp sampler2DShadow uShade1;
#endif
#if SHADES > 2
uniform highp sampler2DShadow uShade2;
#endif
uniform mat4 uShadeView[SHADES];
uniform float uShadeTexel[SHADES]; // world size of a texel of each
uniform float uShadeSize;
uniform vec4 uShip;       // the ship's middle, and its radius: 0 for none
uniform vec4 uShipUp;     // its own up, and its height for its width
// The ship's own shadow, worked out as that of a flat round thing: softer the farther it falls.
float shipShade(vec3 world, vec3 toSun) {
  if (uShip.w <= 0.0) return 1.0;
  float k = 1.0 / uShipUp.w - 1.0;
  vec3 off = world - uShip.xyz;
  off += uShipUp.xyz * dot(off, uShipUp.xyz) * k;
  vec3 way = toSun + uShipUp.xyz * dot(toSun, uShipUp.xyz) * k;
  float t = -dot(off, way) / dot(way, way);
  if (t <= 0.0) return 1.0;
  float soft = min(0.06 + 0.004 * t, 0.8);
  return smoothstep(1.0 - soft, 1.0 + soft, length(off + way * t) / uShip.w);
}
float shadeIn(highp sampler2DShadow map, vec3 at, float wide) {
  // Nine reads, each a soft one, a little apart.
  float e = wide / uShadeSize, sum = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) sum += texture(map, vec3(at.xy + e * vec2(x, y), at.z));
  return sum / 9.0;
}
// 1 in the light and 0 in a shadow. `lift` moves the place off its own surface, so that a rock does not spot itself.
float rockShade(vec3 world, vec3 lift) {
  float lit = 0.0, left = 1.0;
  for (int i = 0; i < SHADES && left > 0.0; i++) {
    vec3 at = (uShadeView[i] * vec4(world + lift * uShadeTexel[i], 1.0)).xyz;
    vec3 off = abs(at);
    float in01 = (1.0 - smoothstep(0.82, 0.96, max(off.x, off.y))) * step(off.z, 1.0);
    if (in01 <= 0.0) continue;
    at = at * 0.5 + 0.5;
    float here = 1.0;
    if (i == 0) here = shadeIn(uShade0, at, 1.5);
#if SHADES > 1
    if (i == 1) here = shadeIn(uShade1, at, 1.0);
#endif
#if SHADES > 2
    if (i == 2) here = shadeIn(uShade2, at, 0.8);
#endif
    lit += left * in01 * here;
    left *= 1.0 - in01;
  }
  return lit + left;
}
