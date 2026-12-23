precision highp float;
in float vAlpha;
in float vAfter;
flat in int vKind;
uniform vec3 uLine;
uniform vec3 uGain;
out vec4 outColor;

void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float soft = fwidth(r) * 1.5;
  float disc = 1.0 - smoothstep(1.0 - soft, 1.0, r);
  float ring = disc * smoothstep(0.62 - soft, 0.62, r);
  float shape = vKind == 0 ? disc : (vKind == 1 ? ring : disc * mix(0.35, 1.0, smoothstep(0.6, 0.8, r)));
  float a = shape * vAlpha;
  if (a < 0.01) discard;
  vec3 color = vKind == 2 ? vec3(1.0) : mix(uLine, uGain, vKind == 1 ? 1.0 : vAfter);
  outColor = vec4(color * a, a);
}
