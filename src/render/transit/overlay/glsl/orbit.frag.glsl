precision highp float;
in float vAcross;
in float vBehind;
in vec2 vFromBody;
flat in float vClear;
flat in vec4 vColor;
uniform float uSuPerPx;
out vec4 outColor;

void main() {
  float line = 1.0 - smoothstep(0.4, 1.4, abs(vAcross));
  float tail = mix(0.42, 1.0, pow(1.0 - vBehind, 5.0));
  float clear = smoothstep(vClear, vClear + 3.0 * uSuPerPx, length(vFromBody));
  float a = line * tail * clear * vColor.a;
  vec3 rgb = vColor.rgb;
  outColor = vec4(rgb * a, a);
}
