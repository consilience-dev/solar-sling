in vec2 vUv;
in vec3 vColor;
out vec4 outColor;
void main() {
  // Multisampling reads vUv a little outside the quad, where these would go negative.
  float across = max(1.0 - vUv.y * vUv.y, 0.0);
  float along = max(1.0 - vUv.x * vUv.x * vUv.x * vUv.x, 0.0);
  outColor = vec4(vColor * across * along, 1.0);
}
