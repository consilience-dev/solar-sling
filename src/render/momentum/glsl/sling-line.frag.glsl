uniform float uTime;
uniform float uPull;
uniform float uGain;
in vec2 vAt;
out vec4 outColor;

void main() {
  float across = exp(-3.5 * vAt.y * vAt.y);
#ifdef ARC
  // Fades out ahead, and is made of short strokes, so that nobody takes it for a thing.
  float stroke = smoothstep(0.5, 0.42, abs(fract(vAt.x * 14.0) - 0.5) + 0.12);
  float light = stroke * smoothstep(0.0, 0.06, vAt.x) * (1.0 - vAt.x);
#else
  // Light runs along it to the anchor, faster under a stronger pull.
  float run = pow(0.5 + 0.5 * sin(vAt.x * 40.0 - uTime * (14.0 + 26.0 * uPull)), 4.0);
  float light = uPull * (0.7 + 0.6 * run) * smoothstep(0.0, 0.03, vAt.x);
#endif
  outColor = vec4(vec3(0.72, 1.0, 1.0) * across * light * uGain, 1.0);
}
