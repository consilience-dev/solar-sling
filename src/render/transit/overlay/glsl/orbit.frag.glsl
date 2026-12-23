precision highp float;
in float vAcross;
in float vBehind;
in vec2 vFromBody;
in vec2 vWorld;
flat in float vClear;
flat in vec4 vColor;
uniform float uSuPerPx;
uniform vec3 uShip;
uniform vec3 uBodies[MAX_BODIES];
out vec4 outColor;

void main() {
  float line = 1.0 - smoothstep(0.4, 1.4, abs(vAcross));
  float tail = mix(0.42, 1.0, pow(max(1.0 - vBehind, 0.0), 5.0));
  float clear = smoothstep(vClear, vClear + 3.0 * uSuPerPx, length(vFromBody));
  clear *= smoothstep(1.15, 1.5, distance(vWorld, uShip.xy) / uShip.z);
  for (int i = 0; i < MAX_BODIES; i++) {
    clear *= smoothstep(1.0, 1.15, distance(vWorld, uBodies[i].xy) / max(uBodies[i].z, 1e-3));
  }
  float a = line * tail * clear * vColor.a;
  vec3 rgb = vColor.rgb;
  outColor = vec4(rgb * a, a);
}
