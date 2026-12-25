in float vX;
in float vK;
in float vT;
flat in float vThread;
out vec4 outColor;

void main() {
  float x = vX * vX;
  if (vThread > 0.5) {
    vec3 hue = mix(uNear, uFar, smoothstep(0.05, 0.6, vT));
    float thin = exp(-x * 14.0) + 0.16 * exp(-x * 3.0) * (1.0 - x);
    outColor = vec4(mix(hue, uHot, 0.55 * (1.0 - vT) * exp(-x * 30.0)) * thin * vK * pow(1.0 - vT, 1.5) * smoothstep(0.0, 0.03, vT) * 1.7, 0.0);
    return;
  }
  float core = exp(-x * 26.0);
  float halo = exp(-x * 5.0) * (1.0 - x);
  float ends = smoothstep(0.0, 0.06, vT) * smoothstep(1.0, 0.7, vT);
  outColor = vec4((mix(uHot, uNear, 0.18) * core * 6.5 + uNear * halo * 1.4) * vK * mix(0.3, 1.0, ends), 0.0);
}
