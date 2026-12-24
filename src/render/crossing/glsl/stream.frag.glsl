in vec2 vAt; // 0 at the tail to 1 at the head, and -1 to 1 across
in vec3 vColor;
out vec4 outColor;
void main() {
  // A thin trace is sampled a little outside its edges, where this would be below 0 and take light away.
  float across = max(0.0, 1.0 - vAt.y * vAt.y);
  outColor = vec4(vColor * across * clamp(vAt.x, 0.0, 1.0) * vAt.x * (1.0 - smoothstep(0.93, 1.0, vAt.x)), 0.0);
}
