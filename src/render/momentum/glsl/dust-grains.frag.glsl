uniform vec3 uPale;
uniform vec3 uBrown;
in vec2 vP;
flat in float vLong;
flat in float vLight;
flat in float vTone;
out vec4 outColor;

void main() {
  float r = length(vec2(max(abs(vP.x) - vLong, 0.0), vP.y));
  float soft = fwidth(vP.y);
  float cover = 1.0 - smoothstep(1.0 - 1.5 * soft, 1.0, r);
  // Lit from above, like the planet.
  vec3 color = mix(uPale, uBrown, 0.6 * vTone) * (1.25 + 0.55 * vP.y);
  outColor = vec4(color, cover * vLight);
}
