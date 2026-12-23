uniform float uTime;
uniform float uPress; // 0 to 1
in vec3 vUnit;
in vec3 vWorld;
in vec3 vNormal;
out vec4 outColor;

/** Distance to the nearest edge of a honeycomb with cells 1 wide, 0 on the edge and 0.5 in the middle. */
float comb(vec2 p) {
  const vec2 S = vec2(1.0, 1.7320508);
  vec2 a = mod(p, S) - 0.5 * S;
  vec2 b = mod(p - 0.5 * S, S) - 0.5 * S;
  vec2 q = abs(dot(a, a) < dot(b, b) ? a : b);
  return 0.5 - max(q.x, dot(q, 0.5 * S));
}

void main() {
  vec3 toEye = normalize(cameraPosition - vWorld);
  float rim = pow(1.0 - abs(dot(normalize(vNormal), toEye)), 2.0);
  float out_ = length(vUnit.xz);
  // It fades into the hull at the top.
  float top = smoothstep(0.0, -0.3, vUnit.y);
  float cells = smoothstep(0.09, 0.02, comb(vUnit.xz * 5.0));
  float wave = pow(0.5 + 0.5 * sin(out_ * 16.0 - uTime * (12.0 + 10.0 * uPress)), 2.0);
  vec3 color = mix(vec3(0.12, 0.6, 1.0), vec3(0.65, 1.0, 1.0), uPress);
  float light = 0.08 + 0.7 * rim + cells * (0.15 + 0.6 * wave) + 0.15 * wave;
  outColor = vec4(color * light * top * GAIN * (0.25 + 0.75 * uPress) * smoothstep(0.0, 0.15, uPress), 1.0);
}
