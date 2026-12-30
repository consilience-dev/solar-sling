// The shadows that single trees throw, round the place that the eye looks at. Metres from the eye.
#ifdef CASTS
precision highp sampler2DShadow;
uniform sampler2DShadow uShade;
uniform vec3 uShadeSide;   // the two ways across the light, unit
uniform vec3 uShadeRise;
uniform vec3 uShadeAt;     // the middle of the map: across, across, and along the light, m
uniform vec3 uShadeSize;   // half its width, half its depth, m, and 1 if there is one
float treeOpen(vec3 fromEye, float off) {
  if (uShadeSize.z <= 0.0) return 1.0;
  vec3 p = vec3(dot(fromEye, uShadeSide), dot(fromEye, uShadeRise), dot(fromEye, uAirSun)) - uShadeAt;
  vec2 at = p.xy / uShadeSize.x;
  float edge = smoothstep(1.0, 0.8, max(abs(at.x), abs(at.y)));
  if (edge <= 0.0) return 1.0;
  float deep = 0.5 - 0.5 * (p.z + off) / uShadeSize.y;
  at = at * 0.5 + 0.5;
  vec2 texel = 1.0 / vec2(textureSize(uShade, 0));
  float open = 0.0;
  for (int i = 0; i < 4; i++) open += texture(uShade, vec3(at + (vec2(i & 1, i >> 1) * 1.6 - 0.8) * texel, deep));
  return mix(1.0, 0.25 * open, edge);
}
#endif
